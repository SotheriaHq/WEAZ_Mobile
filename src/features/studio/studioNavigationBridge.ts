import type { Href } from 'expo-router';

import { env } from '@/src/config/env';
import { getTrustedStudioOrigins } from '@/src/features/studio/studioRoutes';
import {
  STUDIO_SURFACE_PARAM,
  STUDIO_SURFACE_PARAM_VALUE,
} from '@/src/navigation/nativeIslandConfig';
import {
  getMessageNotificationTarget,
  routeForDesignTarget,
  routeForStoreCollectionTarget,
} from '@/src/utils/mobileRouting';

export type StudioWebNavigationClassification =
  | { type: 'studio'; path: string }
  | { type: 'native'; nativeRoute: Href; path: string }
  | { type: 'external'; url: string }
  | { type: 'blocked'; reason: string; path?: string };

/**
 * Every `?tab=` value `StudioHome` (web) can render, MINUS `finance`, which is
 * a native screen.
 *
 * This list is a contract with `fthreadly/src/pages/studio/StudioHome.tsx` — a
 * tab missing here is not a small gap. `StudioHome` writes the tab with
 * `setSearchParams(..., { replace: true })`, the injected history shim reports
 * every replaceState as `ROUTE_CHANGED`, and anything that classified as
 * `blocked` used to raise "Open this from the ARU app" at a user who was
 * already inside the app and had gone nowhere. `overview` and `store` were both
 * absent, so the Dashboard and Manage Store tabs — the two most-used screens in
 * Studio — each fired that toast on arrival.
 */
const STUDIO_TAB_VALUES = new Set([
  'overview',
  'dashboard',
  'store',
  'shop',
  'products',
  'orders',
  'customers',
  'analytics',
  'messages',
  'reviews',
]);
const UUID_LIKE_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATIC_STUDIO_PATHS = new Set([
  '/studio',
  '/studio/store',
  '/studio/store/products/new',
  '/studio/store/collections/new',
  '/studio/verification',
  '/studio/verification/apply',
  '/studio/verification/submitted',
  '/studio/custom-orders',
  '/studio/messages',
  '/studio/staff',
  '/studio/store/setup',
  '/studio/store/essentials',
]);

function normalizeAppUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    try {
      return new URL(value, env.webAppUrl);
    } catch {
      return null;
    }
  }
}

function pathWithSearch(url: URL): string {
  return `${url.pathname}${url.search}${url.hash}`;
}

function singleSegmentAfter(pathname: string, prefix: string): string | null {
  if (!pathname.startsWith(prefix)) return null;
  const rest = pathname.slice(prefix.length).replace(/^\/+|\/+$/g, '');
  if (!rest || rest.includes('/')) return null;
  return decodeURIComponent(rest);
}

function isAllowedStudioRoute(url: URL): boolean {
  const pathname = url.pathname.replace(/\/+$/g, '') || '/';
  if (pathname === '/settings/collections') return true;
  if (pathname === '/studio') {
    const tab = url.searchParams.get('tab');
    // finance is native-owned; do not keep it inside the Studio WebView.
    if (tab === 'finance') return false;
    return !tab || STUDIO_TAB_VALUES.has(tab);
  }

  // Store-management settings (store-general, store-hours, store-policies,
  // store-payments, …) are web-app screens owned by the studio. Render them
  // inside the studio WebView rather than bouncing to the NATIVE user-settings
  // screen (which the generic `/settings` block would do). This is what makes
  // the Business Hours capture — and the working-hours hard-gate redirect —
  // reachable on mobile without a separate native screen.
  if (pathname === '/settings') {
    const tab = url.searchParams.get('tab');
    if (tab && (tab.startsWith('store-') || tab === 'billing')) return true;
  }

  if (STATIC_STUDIO_PATHS.has(pathname)) return true;
  if (/^\/studio\/store\/products\/[^/]+$/.test(pathname)) return true;
  if (/^\/studio\/store\/products\/[^/]+\/edit$/.test(pathname)) return true;
  if (/^\/studio\/custom-orders\/[^/]+$/.test(pathname)) return true;

  return false;
}

function classifyNativeOwnedPath(
  url: URL,
): StudioWebNavigationClassification | null {
  const pathname = url.pathname.replace(/\/+$/g, '') || '/';
  const path = pathWithSearch(url);
  if (pathname === '/settings/account-security' ||
    (pathname === '/settings' && ['security', 'account-security'].includes(url.searchParams.get('tab') ?? ''))) {
    return { type: 'native', path, nativeRoute: '/settings/account-security' as Href };
  }
  if (
    (pathname === '/settings' &&
      url.searchParams.get('tab') === 'subscription-billing') ||
    (pathname === '/studio' && url.searchParams.get('tab') === 'subscription')
  ) {
    const reference =
      url.searchParams.get('subscriptionReference') ||
      url.searchParams.get('reference') ||
      url.searchParams.get('trxref');
    const brandId = url.searchParams.get('brandId');
    return {
      type: 'native',
      path,
      nativeRoute:
        reference || brandId
          ? ({
              pathname: '/settings/subscriptions',
              params: {
                ...(reference ? { reference } : {}),
                ...(brandId ? { brandId } : {}),
              },
            } as Href)
          : ('/settings/subscriptions' as Href),
    };
  }

  // Native brand finance (held funds, incoming, payouts) — not WebView.
  if (pathname === '/studio/finance') {
    return { type: 'native', path, nativeRoute: '/studio/finance' as Href };
  }
  if (pathname === '/studio' && url.searchParams.get('tab') === 'finance') {
    return { type: 'native', path, nativeRoute: '/studio/finance' as Href };
  }

  if (pathname === '/') {
    return { type: 'native', path, nativeRoute: '/(tabs)' as Href };
  }

  if (
    pathname === '/market' ||
    pathname === '/market' ||
    pathname === '/marketplace'
  ) {
    return { type: 'native', path, nativeRoute: '/(tabs)/discover' as Href };
  }

  if (pathname === '/catalog') {
    return { type: 'native', path, nativeRoute: '/catalog' as Href };
  }

  if (pathname === '/messages') {
    return { type: 'native', path, nativeRoute: '/(tabs)/inbox' as Href };
  }

  if (pathname === '/search') {
    const query =
      url.searchParams.get('q') || url.searchParams.get('query') || undefined;
    return {
      type: 'native',
      path,
      nativeRoute: query
        ? ({ pathname: '/search', params: { q: query } } as Href)
        : ('/search' as Href),
    };
  }

  if (pathname === '/orders' || pathname === '/custom-orders') {
    return {
      type: 'native',
      path,
      nativeRoute: '/orders' as Href,
    };
  }

  const orderId = singleSegmentAfter(pathname, '/orders/');
  const customOrderId = singleSegmentAfter(pathname, '/custom-orders/');
  if (orderId || customOrderId) {
    return {
      type: 'native',
      path,
      nativeRoute: {
        pathname: '/orders/[orderId]',
        params: { orderId: orderId ?? customOrderId },
      } as Href,
    };
  }

  if (pathname === '/profile') {
    const tab = url.searchParams.get('tab');
    const normalizedTab = tab?.toLowerCase();
    if (normalizedTab === 'orders') {
      return {
        type: 'native',
        path,
        nativeRoute: '/orders' as Href,
      };
    }
    if (normalizedTab === 'saved') {
      return {
        type: 'native',
        path,
        nativeRoute: {
          pathname: '/(tabs)/me',
          params: { tab: 'saved' },
        } as Href,
      };
    }
    return {
      type: 'native',
      path,
      nativeRoute: {
        pathname: '/catalog',
        params:
          normalizedTab === 'store' || normalizedTab === 'shop'
            ? { tab: 'Shop' }
            : undefined,
      } as Href,
    };
  }

  if (pathname === '/profile/collections/create') {
    return { type: 'native', path, nativeRoute: '/designs/create' as Href };
  }

  const designEditId = singleSegmentAfter(
    pathname,
    '/profile/collections/edit/',
  );
  if (designEditId) {
    return {
      type: 'native',
      path,
      nativeRoute: {
        pathname: '/designs/[designId]/edit',
        params: { designId: designEditId },
      } as unknown as Href,
    };
  }

  if (pathname === '/designs/create') {
    return { type: 'native', path, nativeRoute: '/designs/create' as Href };
  }

  const designEditAliasMatch = pathname.match(/^\/designs\/([^/]+)\/edit$/);
  if (designEditAliasMatch?.[1]) {
    return {
      type: 'native',
      path,
      nativeRoute: {
        pathname: '/designs/[designId]/edit',
        params: { designId: decodeURIComponent(designEditAliasMatch[1]) },
      } as unknown as Href,
    };
  }

  const designId = singleSegmentAfter(pathname, '/designs/');
  if (designId) {
    return {
      type: 'native',
      path,
      nativeRoute: routeForDesignTarget(designId, {
        openComments: Boolean(
          url.searchParams.get('commentId') ||
            url.searchParams.get('openComments'),
        ),
        commentId: url.searchParams.get('commentId'),
      }),
    };
  }

  const profileId = singleSegmentAfter(pathname, '/profile/');
  if (profileId) {
    return {
      type: 'native',
      path,
      nativeRoute: {
        pathname: '/catalog/[brandId]',
        params: {
          brandId: profileId,
          tab: url.searchParams.get('tab') || undefined,
        },
      } as unknown as Href,
    };
  }

  if (pathname === '/products/create') {
    return { type: 'studio', path: '/studio/store/products/new' };
  }

  const productEditMatch = pathname.match(/^\/products\/([^/]+)\/edit$/);
  if (productEditMatch?.[1]) {
    return {
      type: 'studio',
      path: `/studio/store/products/${encodeURIComponent(decodeURIComponent(productEditMatch[1]))}/edit`,
    };
  }

  const productId = singleSegmentAfter(pathname, '/products/');
  if (productId) {
    return {
      type: 'native',
      path,
      nativeRoute: {
        pathname: '/products/[productId]',
        params: { productId },
      } as Href,
    };
  }

  if (pathname === '/collections/create') {
    return { type: 'native', path, nativeRoute: '/collections/create' as Href };
  }

  const collectionEditMatch = pathname.match(/^\/collections\/([^/]+)\/edit$/);
  if (collectionEditMatch?.[1]) {
    return {
      type: 'native',
      path,
      nativeRoute: {
        pathname: '/collections/[collectionId]/edit',
        params: { collectionId: decodeURIComponent(collectionEditMatch[1]) },
      } as unknown as Href,
    };
  }

  const collectionId = singleSegmentAfter(pathname, '/collections/');
  if (collectionId) {
    return {
      type: 'native',
      path,
      nativeRoute: routeForStoreCollectionTarget(collectionId),
    };
  }

  const storeBrandId = singleSegmentAfter(pathname, '/store/');
  if (storeBrandId && UUID_LIKE_RE.test(storeBrandId)) {
    return {
      type: 'native',
      path,
      nativeRoute: {
        pathname: '/catalog/[brandId]',
        params: { brandId: storeBrandId, tab: 'Shop' },
      } as Href,
    };
  }

  if (pathname === '/subscriptions') {
    return {
      type: 'blocked',
      path,
      reason: 'subscriptions_native_route_missing',
    };
  }

  if (
    pathname.startsWith('/u/') ||
    pathname.startsWith('/brand/') ||
    pathname.startsWith('/p/')
  ) {
    return { type: 'blocked', path, reason: 'slug_native_route_missing' };
  }

  if (
    pathname.startsWith('/settings') ||
    pathname.startsWith('/bag') ||
    pathname.startsWith('/size-charts') ||
    pathname.startsWith('/help/')
  ) {
    return {
      type: 'blocked',
      path,
      reason: 'native_route_not_supported_from_studio',
    };
  }

  return null;
}

function classifyMessagePath(
  url: URL,
): StudioWebNavigationClassification | null {
  const pathname = url.pathname.replace(/\/+$/g, '') || '/';
  const path = pathWithSearch(url);

  // Message list paths
  const messageListPaths = new Set([
    '/studio/messages',
    '/studio/inbox',
    '/messages',
    '/message',
    '/chats',
    '/chat',
    '/inbox',
    '/conversation',
    '/thread',
    '/brand/messages',
    '/brand/inbox',
  ]);

  // Detail path patterns
  const detailPatterns = [
    { pattern: /^\/studio\/messages\/([^/]+)$/, param: 'threadId' },
    { pattern: /^\/studio\/inbox\/([^/]+)$/, param: 'threadId' },
    { pattern: /^\/messages\/([^/]+)$/, param: 'threadId' },
    { pattern: /^\/message\/([^/]+)$/, param: 'messageId' },
    { pattern: /^\/chats\/([^/]+)$/, param: 'threadId' },
    { pattern: /^\/chat\/([^/]+)$/, param: 'threadId' },
    { pattern: /^\/conversation\/([^/]+)$/, param: 'conversationId' },
    { pattern: /^\/thread\/([^/]+)$/, param: 'threadId' },
    { pattern: /^\/brand\/messages\/([^/]+)$/, param: 'threadId' },
    { pattern: /^\/brand\/inbox\/([^/]+)$/, param: 'threadId' },
  ];

  const params: Record<string, unknown> = {};

  // Check for detail path
  for (const { pattern, param } of detailPatterns) {
    const match = pathname.match(pattern);
    if (match) {
      params[param] = match[1];
      break;
    }
  }

  // Add query params
  for (const [key, value] of url.searchParams) {
    if (
      [
        'threadId',
        'conversationId',
        'messageId',
        'orderId',
        'customOrderId',
        'brandId',
        'customerId',
        'actorUserId',
      ].includes(key)
    ) {
      params[key] = value;
    }
  }

  /**
   * A messaging link that came from inside Studio is still Studio.
   *
   * The native inbox doubles as the shopper's inbox, so the island picks its
   * dock from this flag rather than from the pathname (which cannot tell the
   * two apart). Without it, following "Messages" out of Studio silently swapped
   * the Studio dock for the shopper one.
   */
  const fromStudio = pathname === '/studio' || pathname.startsWith('/studio/');
  const surfaceParams = fromStudio
    ? { [STUDIO_SURFACE_PARAM]: STUDIO_SURFACE_PARAM_VALUE }
    : {};
  const inboxRoute = (
    fromStudio
      ? { pathname: '/(tabs)/inbox', params: surfaceParams }
      : '/(tabs)/inbox'
  ) as Href;

  // If it's a message list path or has params, intercept
  if (messageListPaths.has(pathname) || Object.keys(params).length > 0) {
    const target = getMessageNotificationTarget(params);
    if (!target) {
      return { type: 'native', path, nativeRoute: inboxRoute };
    }

    if (target.type === 'thread') {
      const routeParams: Record<string, string> = {};
      if (target.params.threadId) routeParams.threadId = target.params.threadId;
      if (target.params.conversationId)
        routeParams.conversationId = target.params.conversationId;
      if (target.params.messageId)
        routeParams.messageId = target.params.messageId;
      if (target.params.orderId) routeParams.orderId = target.params.orderId;
      if (target.params.customOrderId)
        routeParams.customOrderId = target.params.customOrderId;
      if (target.params.brandId) routeParams.brandId = target.params.brandId;
      if (target.params.customerId)
        routeParams.customerId = target.params.customerId;
      if (params.actorUserId)
        routeParams.actorUserId = params.actorUserId as string;

      return {
        type: 'native',
        path,
        nativeRoute: {
          pathname: '/messages/[threadId]',
          params: { ...routeParams, ...surfaceParams },
        } as Href,
      };
    }

    if (target.type === 'inbox' || target.type === 'unsupported') {
      return { type: 'native', path, nativeRoute: inboxRoute };
    }
  }

  return null;
}

export function classifyStudioWebUrl(
  value: string,
  trustedOrigins: Set<string> = getTrustedStudioOrigins(),
): StudioWebNavigationClassification {
  const url = normalizeAppUrl(value);
  if (!url) {
    return { type: 'blocked', reason: 'invalid_url' };
  }

  if (!trustedOrigins.has(url.origin)) {
    // Only web links leave Studio for the system browser. `intent:`, `file:`,
    // `content:`, `javascript:` and other app schemes reached from a page
    // (a link in brand content, or an OPEN_EXTERNAL message) are refused.
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return { type: 'blocked', reason: 'unsupported_external_scheme' };
    }
    return { type: 'external', url: url.toString() };
  }

  // Billing callbacks carry brandId too; this is not a conversation target.
  const billingPath = url.pathname.replace(/\/+$/g, '');
  if (
    (billingPath === '/settings' &&
      url.searchParams.get('tab') === 'subscription-billing') ||
    (billingPath === '/studio' &&
      url.searchParams.get('tab') === 'subscription')
  ) {
    return classifyNativeOwnedPath(url)!;
  }

  const messageRoute = classifyMessagePath(url);
  if (messageRoute) {
    return messageRoute;
  }

  if (isAllowedStudioRoute(url)) {
    return { type: 'studio', path: pathWithSearch(url) };
  }

  const nativeRoute = classifyNativeOwnedPath(url);
  if (nativeRoute) {
    return nativeRoute;
  }

  return {
    type: 'blocked',
    path: pathWithSearch(url),
    reason: 'non_studio_route_not_allowed',
  };
}

/**
 * The Studio WebView's `originWhitelist`. react-native-webview hands every
 * navigation that misses the whitelist straight to `Linking.openURL`, before
 * `onShouldStartLoadWithRequest` runs. A list of only the trusted origins
 * therefore let `intent:`, `market:`, `content:` or another app's scheme launch
 * an app without passing through `classifyStudioWebUrl`. Every navigation
 * reaches the Studio handler instead, and the handler decides (CYCLE-H-H16-02).
 */
export const STUDIO_WEBVIEW_NAVIGATION_GATE: readonly string[] = ['*'];

/**
 * Sub-frame loads are not taps, so they never open anything outside the app.
 * They load only from a trusted ARU origin (or `about:blank`), which is what
 * the old origin whitelist allowed.
 */
export function shouldLoadStudioSubFrame(
  value: string,
  trustedOrigins: Set<string> = getTrustedStudioOrigins(),
): boolean {
  if (value === 'about:blank') return true;
  const url = normalizeAppUrl(value);
  return Boolean(url && trustedOrigins.has(url.origin));
}
