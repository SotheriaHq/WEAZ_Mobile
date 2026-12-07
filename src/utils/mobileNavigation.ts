import { router, type Href } from 'expo-router';

import { navPerf, setDrillDownFlowReadyListener } from '@/src/utils/navPerf';
import { measureSyncBlock } from '@/src/perf/commitCost';


let inFlightTarget: string | null = null;
let lockTimeoutId: ReturnType<typeof setTimeout> | null = null;
let pushQuietUntil = 0;
let drillQuietFloorUntil = 0;
let lockIsSingleFlight = false;
const PUSH_BURST_MS = 600;
const PUSH_QUIET_MAX_MS = 1_200;
const DRILL_DOWN_SETTLE_FLOWS = new Set([
  'market→section',
  'product_detail',
  'collection_viewer',
  'create_design',
  'profile_detail',
  'inbox→thread',
  'bag→checkout',
  'tabs→search',
  'tabs→catalog',
]);

const DRILL_DOWN_SETTLE_PREFIXES = [
  '/catalog/',
  '/products/',
  '/collection-viewer',
  '/market-viewer',
  '/market/sections/',
  '/profile/',
  '/messages/',
  '/search',
  '/checkout',
];
const DRILL_QUIET_CLEAR_PATHS = new Set([
  '/',
  '/discover',
  '/inbox',
  '/charts',
  '/catalog',
  '/me',
  '/market',
]);

function expectsSettleSignal(target: string): boolean {
  return DRILL_DOWN_SETTLE_PREFIXES.some((prefix) => target.startsWith(prefix));
}

function armDrillDownQuiet(target: string) {
  const now = Date.now();
  drillQuietFloorUntil = now + PUSH_BURST_MS;
  pushQuietUntil = now + (expectsSettleSignal(target) ? PUSH_QUIET_MAX_MS : PUSH_BURST_MS);
}

function noteDrillDownSettled() {
  if (pushQuietUntil === 0) return;
  const now = Date.now();
  const floor = Math.max(now, drillQuietFloorUntil);
  pushQuietUntil = Math.min(pushQuietUntil, floor);
  if (pushQuietUntil <= now) {
    pushQuietUntil = 0;
    drillQuietFloorUntil = 0;
  }
}

setDrillDownFlowReadyListener((flow) => {
  if (DRILL_DOWN_SETTLE_FLOWS.has(flow)) noteDrillDownSettled();
});
const LOCK_TIMEOUT_MS = 2500;

function normalizeTarget(href: Href): string {
  if (typeof href === 'string') {
    const [path, query] = href.split('?');
    const base = path || '/';
    if (!query) return base;
    const sorted = query.split('&').filter(Boolean).sort().join('&');
    return sorted ? `${base}?${sorted}` : base;
  }
  const p = href as any;
  let base = (p.pathname || '').split('?')[0];
  if (p.params && Object.keys(p.params).length) {
    const sorted = Object.entries(p.params).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${k}=${v}`).join('&');
    base += `?${sorted}`;
  }
  return base || '/';
}

function clearLock(reason: string) {
  if (lockTimeoutId) {
    clearTimeout(lockTimeoutId);
    lockTimeoutId = null;
  }
  const prev = inFlightTarget;
  inFlightTarget = null;
  lockIsSingleFlight = false;
  if (prev) {
    navPerf.navigation_lock_released?.(prev, reason);
  }
}

export function releaseNavigationLock(reason = 'manual') {
  const landingSingleFlight = reason === 'path_match' && Boolean(inFlightTarget) && lockIsSingleFlight;
  if (reason === 'path_match' && !landingSingleFlight && pushQuietUntil) {
    const path = String((global as { __navCurrentPathname?: string }).__navCurrentPathname || '');
    const norm = path.replace('/(tabs)', '').split('?')[0] || '/';
    if (DRILL_QUIET_CLEAR_PATHS.has(norm)) {
      const now = Date.now();
      if (now >= drillQuietFloorUntil) {
        pushQuietUntil = 0;
        drillQuietFloorUntil = 0;
      } else {
        pushQuietUntil = drillQuietFloorUntil;
      }
    }
  }
  clearLock(reason);
}

export function withNavigationLock<T>(
  href: Href,
  action: () => T,
  opts: { force?: boolean; singleFlight?: boolean; allowSamePath?: boolean } = {},
): T | undefined {
  const target = normalizeTarget(href);
  const current = (global as any).__navCurrentPathname || null;

  if (!opts.force && inFlightTarget === target) {
    navPerf.mark?.('navigation_ignored_duplicate', target);
    return undefined;
  }

  if (current && normalizeTarget(current) === target && !opts.force && !opts.allowSamePath) {
    navPerf.mark?.('navigation_same_target_ignored', target);
    return undefined;
  }

  if (!opts.force && opts.singleFlight && Date.now() < pushQuietUntil) {
    navPerf.mark?.('navigation_ignored_in_flight', target);
    return undefined;
  }

  if (inFlightTarget && !opts.force && opts.singleFlight) {
    navPerf.mark?.('navigation_ignored_in_flight', target);
    return undefined;
  }

  if (inFlightTarget && !opts.force) {
    clearLock('replaced');
  }

  inFlightTarget = target;
  lockIsSingleFlight = Boolean(opts.singleFlight);
  navPerf.mark?.('navigation_locked', target);

  if (lockTimeoutId) clearTimeout(lockTimeoutId);
  lockTimeoutId = setTimeout(() => {
    navPerf.navigation_lock_released?.(target, 'timeout');
    inFlightTarget = null;
    lockIsSingleFlight = false;
    lockTimeoutId = null;
  }, LOCK_TIMEOUT_MS);

  try {
    return action();
  } finally {
    // release happens via path match or timeout
  }
}

export function topLevelNavigate(href: Href) {
  const target = normalizeTarget(href);
  const result = withNavigationLock(href, () => {
    navPerf.routeCallStart(undefined, { target });
    navPerf.navigationCalled();
    router.navigate(href as never);
    navPerf.routeCallEnd(undefined, { target });
  });
  return result;
}

export function drillDownPush(href: Href) {
  const target = normalizeTarget(href);
  const result = withNavigationLock(href, () => {
    armDrillDownQuiet(target);
    navPerf.routeCallStart(undefined, { target });
    navPerf.navigationCalled();
    measureSyncBlock('RoutePush', () => router.push(href as never));
    navPerf.routeCallEnd(undefined, { target });
  }, { singleFlight: true });
  return result;
}

export function backOrNavigate(fallback: Href) {
  const target = normalizeTarget(fallback);
  const result = withNavigationLock(fallback, () => {
    navPerf.routeCallStart(undefined, { target: 'backOrNavigate' });
    navPerf.navigationCalled();
    if (router.canGoBack()) {
      router.back();
      navPerf.routeCallEnd(undefined, { target: 'back' });
      clearLock('back');
      return;
    }
    navPerf.routeCallStart(undefined, { target });
    router.navigate(fallback as never);
    navPerf.routeCallEnd(undefined, { target });
  });
  return result;
}

export function dismissToSource(href: Href) {
  const target = normalizeTarget(href);
  const result = withNavigationLock(href, () => {
    navPerf.routeCallStart(undefined, { target });
    navPerf.navigationCalled();
    const dismissTo = (router as unknown as { dismissTo?: (href: never) => void }).dismissTo;
    if (typeof dismissTo === 'function') {
      dismissTo.call(router, href as never);
      navPerf.routeCallEnd(undefined, { target });
      clearLock('dismiss');
      return;
    }
    router.navigate(href as never);
    navPerf.routeCallEnd(undefined, { target });
  });
  return result;
}
