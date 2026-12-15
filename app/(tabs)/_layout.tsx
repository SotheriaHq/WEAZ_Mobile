import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Platform } from 'react-native';
import { Tabs, router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';

import {
  NativeIslandBottomNav,
  type NativeIslandNavItem,
} from '@/components/navigation/NativeIslandBottomNav';
import {
  WiezLiquidGlassBackdrop,
  useLiquidGlassBlurTarget,
} from '@/components/ui/WiezLiquidGlass';
import { useAuth } from '@/src/auth/AuthContext';
import { hasActiveBrandMembership, isBrandAccount } from '@/src/auth/brandAccess';
import {
  shouldConsiderStudioWarm,
  STUDIO_WARM_DELAY_MS,
  STUDIO_WARM_SURFACES,
  wasStudioOpenedRecently,
} from '@/src/features/studio/studioWarmEntry';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useBagCount } from '@/src/features/bagging/BagCountContext';
import { useBagFlow } from '@/src/features/bagging/BagFlowProvider';
import { useToast } from '@/src/toast/ToastContext';
import { hydratePatchStore } from '@/src/features/patches/patchStore';
import { useStoreSetupStatus } from '@/src/hooks/useStoreSetupStatus';
import {
  refreshUnreadNotificationCount as refreshSharedUnreadNotificationCount,
  resyncNotifications,
  useNotificationRealtimeChannel,
  useUnreadNotificationCount,
} from '@/src/realtime/notifications';
import {
  refreshUnreadMessageCount as refreshSharedUnreadMessageCount,
  useMessagingRealtimeChannel,
  useUnreadMessageCount,
} from '@/src/realtime/messaging';
import { resolveProfileImageSource } from '@/src/utils/profileImage';
import { useResolvedImageAsset } from '@/src/hooks/useResolvedImageUri';
import { navDevLog } from '@/src/features/feed/utils/feedDiagnostics';
import { navPerf } from '@/src/utils/navPerf';
import { useCommitCost, useRenderCause } from '@/src/perf/commitCost';
import {
  getRunwayFirstMediaVisible,
  subscribeRunwayFirstMediaVisible,
} from '@/src/features/feed/utils/runwayReadiness';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { WIEZ_COUNT_STALE_TIME_MS } from '@/src/query/queryClient';
import {
  NATIVE_ISLAND_ICONS,
  NATIVE_ISLAND_KEYS,
  buildNativeIslandItems,
  buildStudioIslandItems,
  getNativeIslandRoute,
  isStudioIslandKey,
  isStudioIslandPath,
  mapPathnameToIslandKey,
  mapPathnameToStudioIslandKey,
  type AnyIslandKey,
  type NativeIslandKey,
} from '@/src/navigation/nativeIslandConfig';
import { withNavigationLock, releaseNavigationLock } from '@/src/utils/mobileNavigation';
import {
  focusedIslandTabName,
  jumpToIslandTabRoot,
  isIslandTabAtRoot,
  registerIslandTabNavigation,
} from '@/src/navigation/islandTabStack';
import { requestStudioInPlaceNav } from '@/src/features/studio/studioNavController';
import { useStudioPageRefractsIsland } from '@/src/features/studio/studioIslandGlass';
import { noteStudioPathChange } from '@/src/features/studio/studioVisit';
import { isStudioFocusedFlow, isStudioRouteKey } from '@/src/features/studio/studioRoutes';
import {
  fetchShopperProfileWarmState,
  shopperProfileWarmStateKey,
} from '@/src/profile/shopperProfileWarmup';
import { persistScreenState } from '@/src/state/persistentScreenCache';
import { freezeHiddenTabLayout } from '@/src/navigation/freezeHiddenTabs';
import { warmNotificationsList } from '@/src/features/notifications/notificationsQuery';

// Keep Runway (`index`) as the tab shell's anchor route now that Catalogue is
// also a (hidden) tab — without this, adding sibling screens can shift Expo
// Router's default/initial tab.
export const unstable_settings = {
  initialRouteName: 'index',
};

// Focused catalogue sub-flows are full-screen editors/viewers that must not be
// covered by the floating island (matches the pre-migration behaviour when
// catalogue rendered its own island and hid it for these routes). `/catalog`
// and the visitor `/catalog/[brandId]` keep the island.
const FOCUSED_CATALOG_FLOW = /^\/catalog\/(view|create-design|create-collection|edit-profile)(\/|$)/;
/** The navigator fills the screen exactly as before; the wrapper only adds the island backdrop. */
const ISLAND_BACKDROP_STYLE = { flex: 1 } as const;

type ExpoTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type HiddenTabNavigation = ExpoTabBarProps['navigation'];
type TabNavigationActionType = 'JUMP_TO' | 'PRELOAD';

// Route preload mounts an entire hidden screen and begins its own queries. On a
// constrained phone, doing that while the first Runway image is decoding turns
// startup into a CPU, memory, and network contention storm. Market is the only
// automatic warm target, and only after the reader has seen Runway; every other
// island tab mounts on the tap that opens it.
const TAB_PRELOAD_FALLBACK_DELAY_MS = 8_000;

/** After the Market warm (80ms), so the two fetches do not land together. */
const NOTIFICATIONS_WARM_DELAY_MS = 1_500;

/**
 * The root path of every island destination, with `/(tabs)` stripped.
 *
 * `JUMP_TO` is only safe from one of these — see the note in
 * `jumpToIslandTab`. Keep in step with `getNativeIslandRoute`.
 */
const TAB_ROOT_PATHS = new Set(['/', '/(tabs)', '/discover', '/inbox', '/charts', '/catalog', '/me']);

function createTabNavigationAction(type: TabNavigationActionType, name: string) {
  return {
    type,
    payload: { name },
  };
}

function getFocusedTabName(navigation: HiddenTabNavigation | null) {
  const state = navigation?.getState();
  if (!state) return null;
  return state.routes[state.index]?.name ?? null;
}

function hasTabRoute(navigation: HiddenTabNavigation | null, name: string) {
  const state = navigation?.getState();
  if (!state) return false;
  return state.routeNames.includes(name) || state.routes.some((route) => route.name === name);
}

function getIslandTabRouteName(key: string, isBrand: boolean) {
  if (key === NATIVE_ISLAND_KEYS.designs) return 'index';
  if (key === NATIVE_ISLAND_KEYS.market) return 'discover';
  if (key === NATIVE_ISLAND_KEYS.inbox) return 'inbox';
  if (key === NATIVE_ISLAND_KEYS.charts) return 'charts';
  if (key === NATIVE_ISLAND_KEYS.profile) return isBrand ? 'catalog' : 'me';
  return null;
}

function getIslandNavFlow(item: NativeIslandNavItem, isBrand: boolean, isAuthenticated: boolean) {
  if (item.key === NATIVE_ISLAND_KEYS.designs) return 'tabs→runway';
  if (item.key === NATIVE_ISLAND_KEYS.market) return 'tabs→market';
  if (item.key === NATIVE_ISLAND_KEYS.inbox) return 'tabs→inbox';
  if (item.key === NATIVE_ISLAND_KEYS.bag) return 'tabs→bag';
  if (item.key === NATIVE_ISLAND_KEYS.charts) return 'tabs→charts';
  if (item.key === NATIVE_ISLAND_KEYS.profile) {
    if (!isAuthenticated) return 'tabs→login';
    return isBrand ? 'tabs→catalog' : 'tabs→me';
  }
  return `tabs→${item.key}`;
}

export default function TabLayout() {
  /*
    First, so the measurement covers this whole render.

    This component is the prime suspect for T1->T3 and has to be able to clear
    itself or be convicted. It holds `optimisticActiveKey` in state AND renders
    the `<Tabs>` navigator with all ten screens, so every island press sets
    state on the owner of the navigator — in the same batch as the navigation
    dispatch, which expo-router forces synchronous. If that is where the time
    goes, this label carries it. If it does not, the number says so and the
    suspicion is dropped rather than acted on.
  */
  useCommitCost('TabShell');
  const { theme } = useTheme();
  const { status, sessionSettled, token, user } = useAuth();
  const toast = useToast();
  const bagFlow = useBagFlow();
  const { count: bagCount } = useBagCount();
  const pathname = usePathname();
  const globalParams = useGlobalSearchParams<{
    routeKey?: string | string[];
    surface?: string | string[];
  }>();
  const studioRouteKeyParam = Array.isArray(globalParams.routeKey)
    ? globalParams.routeKey[0]
    : globalParams.routeKey;
  /**
   * Set by `getStudioIslandTarget` when a Studio chip leads to a native screen
   * that does not live under `/studio/...` — currently Messages. It is what
   * keeps the Studio dock on screen instead of the shopper one.
   */
  const studioSurfaceParam = Array.isArray(globalParams.surface)
    ? globalParams.surface[0]
    : globalParams.surface;
  const { windowWidth, islandLayout } = useScreenChrome();
  const unreadNotificationCount = useUnreadNotificationCount();
  const unreadMessageCount = useUnreadMessageCount();
  const [notificationCountReady, setNotificationCountReady] = useState(false);
  const [messageCountReady, setMessageCountReady] = useState(false);
  const inStudioIsland = isStudioIslandPath(pathname, studioSurfaceParam);
  const { isSetupComplete: storeSetupComplete } = useStoreSetupStatus();
  /**
   * The Studio's setup routes. Being on one is proof setup is unfinished and
   * needs no network to establish — `storeSetupComplete` is null for as long as
   * /store/status is in flight, which is exactly the window a brand spends
   * walking through setup with every dock chip live.
   */
  const inStoreSetupRoute =
    studioRouteKeyParam === 'setup' || studioRouteKeyParam === 'essentials';
  const lastBackPressAtRef = useRef(0);
  const lastMessageRefreshAttemptAtRef = useRef(0);
  const pendingRouteFrameRef = useRef<number | null>(null);
  const tabNavigationRef = useRef<HiddenTabNavigation | null>(null);
  const preloadedTabNamesRef = useRef<Set<string>>(new Set());
  const [optimisticActiveKey, setOptimisticActiveKey] = useState<AnyIslandKey | null>(null);
  /*
    Every input this component reads, compared against the last render.

    The 2026-10-12 capture put `TabShell`, `Runway` and `Market` at identical
    counts — 18, 21, 24 on separate flows — with no `P:*` provider label
    recording anything at all. That combination disproved the context-broadcast
    reading twice inferred from it, and left no candidate, because the ledger
    cannot tell a component that re-rendered on its own input from one an
    ancestor re-rendered. This names which.

    `TabShell:parent` would mean nothing below is at fault and the cause is
    above this file; any other key names the input to stabilise. The list is
    deliberately exhaustive — a missing input would be silently misreported as
    `parent` and send the search one level too high.
  */
  useRenderCause('TabShell', {
    pathname,
    routeKey: studioRouteKeyParam,
    surface: studioSurfaceParam,
    theme,
    authStatus: status,
    token,
    user,
    toast,
    bagFlow,
    bagCount,
    windowWidth,
    islandLayout,
    notifCount: unreadNotificationCount,
    msgCount: unreadMessageCount,
    notifReady: notificationCountReady,
    msgReady: messageCountReady,
    storeSetupComplete,
    optimisticActiveKey,
  });
  // Pathname a prediction was made from. Island presses no longer predict
  // (the chip paints from the island's UI-thread `pressedKey`), so this and
  // `optimisticActiveKey` stay null; the retirement effects below are kept as
  // the guard for any future caller that sets one.
  const optimisticFromPathnameRef = useRef<string | null>(null);
  const optimisticExpiryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest pathname, readable from stable callbacks without making them churn.
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  /*
    Identity, not capability. The Profile chip picks between `/catalog` and
    `/(tabs)/me` from this, and `hasActiveBrandMembership` is false until a
    store exists — so a brand that had just verified its email was sent to the
    shopper screen, which then requested buyer-only endpoints and got
    `400 Endpoint requires user type REGULAR`.
  */
  const isBrand = isBrandAccount(user);
  /*
    Bag is a shopper surface. Guests and brands do not get the chip at all.

    Decided from the account itself, cached or live, so it does not depend on
    `status`: while a session restores, a returning shopper keeps the chip and
    a brand never shows it. It used to be shown whenever the user was not yet
    known to be a brand, so on a cold start a brand's dock drew five chips,
    then lost Bag when the profile landed and every chip slid sideways under
    the indicator.
  */
  const canShop = Boolean(user) && !isBrand && status !== 'unauthenticated';

  // The patched-brands store, loaded once per shopper session for every
  // screen (Runway, catalogue, design viewer) instead of per screen.
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id || isBrand) return;
    void hydratePatchStore(user.id);
  }, [isBrand, status, user?.id]);

  /**
   * A freshly signed-in shopper has no on-disk snapshot (it was deliberately
   * cleared on the previous sign-out). Warm the complete Me payload from the
   * tab shell, before they tap the profile island item. The cancellation guard
   * is an account-isolation boundary: an old request may finish, but it can
   * never repopulate the cache after its owner signs out or switches account.
   */
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id || isBrand) return undefined;

    let active = true;
    const userId = user.id;
    void fetchShopperProfileWarmState(userId)
      .then((snapshot) => {
        if (!active || !snapshot) return;
        persistScreenState(shopperProfileWarmStateKey(userId), snapshot);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [isBrand, status, user?.id]);

  const canOpenProfileMenu = status === 'authenticated' && sessionSettled && Boolean(user?.id);
  const profileNavLabel = status === 'loading' || canOpenProfileMenu ? 'Me' : 'Sign In';
  const profileNavEmoji = status === 'loading' || canOpenProfileMenu
    ? NATIVE_ISLAND_ICONS.profile
    : NATIVE_ISLAND_ICONS.signIn;
  const profileNavIcon = status === 'loading' || canOpenProfileMenu ? 'me' as const : undefined;
  // Resolve the signed-in user's profile photo so the "Me" island item shows the
  // real avatar instead of the default 👤 emoji. Falls back to the emoji when no
  // image is available or while it resolves.
  const profileAvatarSource = resolveProfileImageSource(user);
  const { uri: profileAvatarResolvedUri } = useResolvedImageAsset({
    src: profileAvatarSource.src,
    fileId: profileAvatarSource.fileId,
    enabled: canOpenProfileMenu && Boolean(profileAvatarSource.src || profileAvatarSource.fileId),
  });
  const profileNavAvatarUri = canOpenProfileMenu
    ? profileAvatarResolvedUri ?? profileAvatarSource.src ?? null
    : null;
  const { islandWidth } = islandLayout;
  const isRootTabPath =
    pathname === '/' ||
    pathname === '/discover' ||
    pathname === '/inbox' ||
    pathname === '/me' ||
    pathname === '/(tabs)';

  const activeIslandKey = useMemo(() => {
    if (inStudioIsland) {
      return mapPathnameToStudioIslandKey(pathname, studioRouteKeyParam);
    }
    return mapPathnameToIslandKey(pathname);
  }, [inStudioIsland, pathname, studioRouteKeyParam]);
  const displayedActiveKey = bagFlow?.isMyBagOpen && !inStudioIsland
    ? NATIVE_ISLAND_KEYS.bag
    : optimisticActiveKey ?? activeIslandKey;
  const hideIslandForFocusedFlow =
    FOCUSED_CATALOG_FLOW.test(pathname) ||
    (inStudioIsland && isStudioFocusedFlow(studioRouteKeyParam));

  const {
    targetRef: islandBackdropRef,
    blurTargetRef: islandLensTarget,
    onTargetLayout: onIslandBackdropLayout,
  } = useLiquidGlassBlurTarget();
  const onStudioWebView = pathname.endsWith('/studio/webview');
  const islandRefracts = Platform.OS === 'android' && !onStudioWebView;
  const studioPageRefractsIsland = useStudioPageRefractsIsland();

  const refreshUnreadNotificationCount = useCallback(async () => {
    const ready = await refreshSharedUnreadNotificationCount({
      authenticated: status === 'authenticated',
    });
    setNotificationCountReady(ready);
  }, [status]);

  const refreshUnreadMessageCount = useCallback(async () => {
    lastMessageRefreshAttemptAtRef.current = Date.now();
    const ready = await refreshSharedUnreadMessageCount({
      authenticated: status === 'authenticated',
    });
    setMessageCountReady(ready);
  }, [status]);

  const cancelPendingRouteFrame = useCallback(() => {
    if (pendingRouteFrameRef.current === null) return;
    cancelAnimationFrame(pendingRouteFrameRef.current);
    pendingRouteFrameRef.current = null;
  }, []);

  const renderHiddenTabBar = useCallback((props: ExpoTabBarProps) => {
    tabNavigationRef.current = props.navigation;
    registerIslandTabNavigation(
      props.navigation as Parameters<typeof registerIslandTabNavigation>[0],
    );
    return null;
  }, []);

  const dispatchTabNavigationAction = useCallback((type: TabNavigationActionType, name: string) => {
    const navigation = tabNavigationRef.current;
    if (!hasTabRoute(navigation, name)) {
      return false;
    }

    if (type === 'PRELOAD' && getFocusedTabName(navigation) === name) {
      return true;
    }

    navigation?.dispatch(createTabNavigationAction(type, name));
    return true;
  }, []);

  const jumpToIslandTab = useCallback(
    (tabName: string, fallbackRoute: string) => {
      navPerf.routeCallStart(tabName, { target: fallbackRoute });
      // Select the owner root and focus the tab in one request. Preserve its
      // mounted root key, including when a visitor was the whole nested stack.
      const selectedRoot = jumpToIslandTabRoot(tabName);
      const normCurrent = String(pathnameRef.current ?? '').replace('/(tabs)', '');
      const atTabRoot = TAB_ROOT_PATHS.has(normCurrent);
      if ((atTabRoot || normCurrent.startsWith('/catalog/')) && selectedRoot) {
        navPerf.routeCallEnd(tabName, { target: fallbackRoute });
        return;
      }
      if (!atTabRoot) {
        navPerf.mark?.('tab_jump_needs_pop', normCurrent);
      }

      router.dismissTo(fallbackRoute as any);
      navPerf.routeCallEnd(tabName, { target: fallbackRoute });
    },
    [dispatchTabNavigationAction],
  );

  const preloadIslandTab = useCallback(
    (tabName: string) => {
      if (preloadedTabNamesRef.current.has(tabName)) {
        navDevLog('tab-preload-skipped', { tabName, reason: 'already-preloaded' });
        return false;
      }

      if (dispatchTabNavigationAction('PRELOAD', tabName)) {
        preloadedTabNamesRef.current.add(tabName);
        navDevLog('tab-preload-start', { tabName, startedAt: Date.now() });
        return true;
      }
      navDevLog('tab-preload-skipped', { tabName, reason: 'tab-navigation-not-ready' });
      return false;
    },
    [dispatchTabNavigationAction],
  );

  const scheduleRouteAfterFrame = useCallback((navFlow: string, run: () => void) => {
    // Run in the tap turn. Yielding a frame let the pill paint on the screen
    // being left — Me stayed lit on Runway for as long as the feed kept the
    // JavaScript thread busy, which on device was many seconds.
    cancelPendingRouteFrame();
    navPerf.routeScheduled(navFlow);
    navPerf.frameYieldBeforeRoute(navFlow);
    run();
  }, [cancelPendingRouteFrame]);

  useEffect(() => cancelPendingRouteFrame, [cancelPendingRouteFrame]);

  useEffect(() => {
    // Only Market. Mounting Inbox, Me, and Charts beside a live Runway feed
    // saturated the JavaScript thread, so a tap's route could not run and the
    // pill sat on the screen being left. Those tabs mount on the tap itself.
    const nextTabsToWarm = ['discover'];

    let cancelled = false;
    let preloadTimers: Array<ReturnType<typeof setTimeout>> = [];
    let earlyTimer: ReturnType<typeof setTimeout> | null = null;
    let scheduled = false;

    const schedulePreloads = (reason: string, firstMediaAt?: number) => {
      if (cancelled || scheduled || preloadTimers.length > 0) return;
      scheduled = true;
      if (earlyTimer) {
        clearTimeout(earlyTimer);
        earlyTimer = null;
      }
      navDevLog('tab-preload-scheduled', {
        scheduledAt: Date.now(),
        reason,
        firstMediaAt: firstMediaAt ?? null,
        tabNames: nextTabsToWarm,
      });
      // Stagger lightly but do not wait for InteractionManager — that API can
      // delay many seconds while Runway carousels keep interactions busy.
      preloadTimers = nextTabsToWarm.map((tabName, index) =>
        setTimeout(() => {
          if (!cancelled) preloadIslandTab(tabName);
        }, 80 + index * 180),
      );
    };

    const firstMedia = getRunwayFirstMediaVisible();
    const unsubscribe = firstMedia
      ? (() => {
          schedulePreloads('first-media-visible', firstMedia.timestamp);
          return () => undefined;
        })()
      : subscribeRunwayFirstMediaVisible((event) => {
          schedulePreloads('first-media-visible', event.timestamp);
        });

    // An empty or offline Runway still receives a bounded, delayed warm.
    earlyTimer = setTimeout(() => {
      schedulePreloads('early-warm');
    }, TAB_PRELOAD_FALLBACK_DELAY_MS);

    return () => {
      cancelled = true;
      unsubscribe();
      if (earlyTimer) clearTimeout(earlyTimer);
      preloadTimers.forEach((timer) => clearTimeout(timer));
    };
  }, [preloadIslandTab]);

  /*
    Warm Studio from the brand's profile — see `studioWarmEntry.ts`.

    The first Studio entry after launch was ~5s of splash (handoff, then the
    web app booting in the WebView). Booting it hidden while the brand is on
    their profile, the screen the Studio entry lives on, turns that tap into
    an instant switch. Never from the Runway; never for a store still in
    setup; only for a brand who opened Studio in the last two weeks.
  */
  const hasBrandWorkspace = hasActiveBrandMembership(user);
  useEffect(() => {
    const eligible = shouldConsiderStudioWarm({
      authenticated: status === 'authenticated',
      isBrand,
      hasBrandWorkspace,
      storeSetupComplete,
      pathname,
      alreadyWarmed: preloadedTabNamesRef.current.has('studio'),
    });
    if (!eligible) return undefined;

    let cancelled = false;
    const userId = user?.id ?? null;
    const timer = setTimeout(() => {
      void wasStudioOpenedRecently(userId).then((recent) => {
        // Still on the profile when the answer lands; otherwise do nothing.
        if (cancelled || !recent || !STUDIO_WARM_SURFACES.has(pathnameRef.current)) return;
        preloadIslandTab('studio');
      });
    }, STUDIO_WARM_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [hasBrandWorkspace, isBrand, pathname, preloadIslandTab, status, storeSetupComplete, user?.id]);

  /*
    Warm the Notifications list after Runway has painted.

    The bell pushes a screen whose first open was a cache miss: a loader, then
    the whole list in the commit that delivered it. Fetched here, after the
    first Runway image (or the same fallback the Market warm uses), the open is
    a cache hit. Once per signed-in account; the screen revalidates on its own.
  */
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id) return undefined;
    const userId = user.id;
    let warmTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleWarm = () => {
      if (warmTimer !== null) return;
      warmTimer = setTimeout(() => warmNotificationsList(userId), NOTIFICATIONS_WARM_DELAY_MS);
    };
    const unsubscribe = getRunwayFirstMediaVisible()
      ? (scheduleWarm(), () => undefined)
      : subscribeRunwayFirstMediaVisible(scheduleWarm);
    const fallbackTimer = setTimeout(scheduleWarm, TAB_PRELOAD_FALLBACK_DELAY_MS);
    return () => {
      unsubscribe();
      clearTimeout(fallbackTimer);
      if (warmTimer !== null) clearTimeout(warmTimer);
    };
  }, [status, user?.id]);

  const navigateToProfile = useCallback(() => {
    const target = isBrand ? '/catalog' : '/(tabs)/me';

    // The `profile` key returns early in `handleSelect`, so it never reached the
    // same-target check or the navigation lock that every other island key gets.
    // Tapping Profile while already on Profile re-navigated, and rapid taps were
    // not deduped at all — the one island key exempt from both protections.
    const normTarget = target.replace('/(tabs)', '');
    const normCurrent = String(pathname).replace('/(tabs)', '');
    if (normTarget === normCurrent && isIslandTabAtRoot(isBrand ? 'catalog' : 'me')) {
      navPerf.mark?.('navigation_same_target_ignored', target);
      return;
    }

    // No `predictActiveKey` here any more: the island lights the chip from its
    // UI-thread `pressedKey`, and setting then clearing this React state cost
    // two shell + dock commits per Profile tap (`TabShell:self=151.9ms`,
    // `causes=TabShell:optimisticActiveKey×2`, 2026-10-18 capture).
    // navigate (not push) so an already-mounted Catalogue/Me instance is reused
    // instead of mounting a fresh copy on every visit.
    const navFlow = isBrand ? 'tabs→catalog' : 'tabs→me';
    navPerf.setContext(pathname, target, pathname);
    const locked = withNavigationLock(target as Href, () => {
      scheduleRouteAfterFrame(navFlow, () => {
        navPerf.navigationCalled(navFlow);
        navPerf.routeCallStart(navFlow, { target });
        jumpToIslandTab(isBrand ? 'catalog' : 'me', target);
        navPerf.routeCallEnd(navFlow, { target });
      });
      return true;
    }, { force: false, allowSamePath: true });
    if (!locked) {
      navPerf.mark?.('navigation_ignored_duplicate', target);
    }
  }, [isBrand, jumpToIslandTab, pathname, scheduleRouteAfterFrame]);

  const handleProfilePress = useCallback(
    () => {
      if (!sessionSettled) return;
      if (!canOpenProfileMenu) {
        const navFlow = 'tabs→login';
        scheduleRouteAfterFrame(navFlow, () => {
          navPerf.navigationCalled(navFlow);
          navPerf.routeCallStart(navFlow, { target: '/(auth)/login' });
          router.replace({ pathname: '/(auth)/login', params: { next: '/(tabs)/me' } } as any);
          navPerf.routeCallEnd(navFlow, { target: '/(auth)/login' });
        });
        return;
      }

      navigateToProfile();
    },
    [canOpenProfileMenu, navigateToProfile, scheduleRouteAfterFrame, sessionSettled],
  );

  const clearSelectionState = useCallback(() => {
    optimisticFromPathnameRef.current = null;
    setOptimisticActiveKey(null);
  }, []);

  /*
    Two docks, both kept mounted once used.

    Inside Studio the dock must show Studio destinations (Dashboard, Store,
    Orders, …) — same contract as web StudioSidebar / IslandBottomNav. Leaving
    the main ARU island up made the surface look like the brand never left
    the consumer app.

    They used to be one dock whose `items` swapped, which unmounted every chip
    and mounted the other set — six or nine chips, each with four animated
    styles — on every Studio entry and exit. Now the dock that is not in use is
    hidden (and skips its renders), so crossing over is a visibility change.
    The Studio dock mounts on the first Studio visit, never for a shopper.
  */
  const studioDockMountedRef = useRef(false);
  if (inStudioIsland) studioDockMountedRef.current = true;
  const studioDockMounted = studioDockMountedRef.current;

  const studioIslandItems = useMemo<NativeIslandNavItem[]>(() => {
    if (!studioDockMounted) return [];
    return buildStudioIslandItems({
      activeKey: String(displayedActiveKey),
      messagesBadge:
        canOpenProfileMenu && messageCountReady ? unreadMessageCount : undefined,
      storeSetupComplete,
      isOnSetupRoute: inStoreSetupRoute,
    });
  }, [
    canOpenProfileMenu,
    displayedActiveKey,
    inStoreSetupRoute,
    messageCountReady,
    storeSetupComplete,
    studioDockMounted,
    unreadMessageCount,
  ]);

  // While Studio is up the shopper dock is hidden; holding its active key
  // still keeps its items stable instead of rebuilding on every Studio hop.
  const shopperActiveKey = inStudioIsland ? null : displayedActiveKey;
  const shopperIslandItems = useMemo<NativeIslandNavItem[]>(() => {
    return buildNativeIslandItems({
      activeKey: shopperActiveKey as NativeIslandKey,
      isBrand,
      canShop,
      profileLabel: profileNavLabel,
      profileIcon: profileNavEmoji,
      profileIconName: profileNavIcon,
      profileAvatarUri: profileNavAvatarUri,
      profileBadge: canOpenProfileMenu && notificationCountReady ? unreadNotificationCount : undefined,
      inboxBadge: canOpenProfileMenu && messageCountReady ? unreadMessageCount : undefined,
      bagBadge: bagCount.combinedCount,
    }).map((item) => ({
      ...item,
      disabled:
        status === 'loading' &&
        (item.key === NATIVE_ISLAND_KEYS.inbox || item.key === NATIVE_ISLAND_KEYS.profile),
      navFlow: getIslandNavFlow(item, isBrand, canOpenProfileMenu),
      targetRoute: getNativeIslandRoute(item.key, isBrand),
    }));
  }, [
    bagCount.combinedCount,
    canOpenProfileMenu,
    canShop,
    isBrand,
    messageCountReady,
    notificationCountReady,
    profileNavAvatarUri,
    profileNavEmoji,
    profileNavIcon,
    profileNavLabel,
    shopperActiveKey,
    status,
    unreadMessageCount,
    unreadNotificationCount,
  ]);
  const islandItems = inStudioIsland ? studioIslandItems : shopperIslandItems;

  useEffect(() => {
    navDevLog('island-layout', {
      pathname,
      itemCount: islandItems.length,
      keys: islandItems.map((item) => item.key),
      labels: islandItems.map((item) => item.label),
      activeKey: displayedActiveKey,
      compact: islandItems.length >= 6 || windowWidth < 380,
      windowWidth,
      islandWidth,
    });
  }, [displayedActiveKey, islandItems, islandWidth, pathname, windowWidth]);

  const studioVisitPathRef = useRef<string | null>(null);
  useEffect(() => {
    noteStudioPathChange(studioVisitPathRef.current, pathname, focusedIslandTabName());
    studioVisitPathRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    navPerf.setContext(null, null, pathname);
    navPerf.pathChanged(pathname);
    // Sync for central guard same-target check.
    //
    // Inside Studio the destination identity is (pathname + routeKey), not the
    // pathname alone — every section lives at `/studio`. Publishing the bare
    // pathname made the guard compare `/studio?routeKey=store` against
    // `/studio` for section chips (always different, so they worked) but
    // `/studio` against `/studio` for the Dashboard chip (always equal, so it
    // never fired). Carry the routeKey so both sides describe the same thing.
    (global as any).__navCurrentPathname =
      inStudioIsland && studioRouteKeyParam ? `${pathname}?routeKey=${studioRouteKeyParam}` : pathname;
    // Release lock if matches pending target.
    //
    // `studioRouteKeyParam` is in the deps on purpose: a Studio section switch
    // keeps `pathname` at `/studio` and only swaps `?routeKey=`, so a
    // pathname-only effect never fired and the lock sat until its 1100ms
    // timeout — making consecutive dock taps feel dead.
    releaseNavigationLock('path_match');
  }, [inStudioIsland, pathname, studioRouteKeyParam]);

  const handleSelect = useCallback(
    (item: NativeIslandNavItem) => {
      // Studio dock: WebView sections switch in-place; Finance/Messages leave
      // the WebView. Going through `router.navigate` for a WebView chip waited
      // a React commit before the injector ran, and mashed taps stacked reloads.
      if (isStudioIslandKey(item.key) || inStudioIsland) {
        const nextPath = item.targetRoute;
        if (!nextPath) return;
        const nextHref = item.targetParams
          ? ({ pathname: nextPath, params: item.targetParams } as Href)
          : (nextPath as Href);
        const lockKey = item.targetParams
          ? `${nextPath}?${Object.entries(item.targetParams)
              .map(([k, v]) => `${k}=${v}`)
              .join('&')}`
          : nextPath;
        const activeNow = mapPathnameToStudioIslandKey(pathname, studioRouteKeyParam);
        if (activeNow === item.key) {
          navPerf.mark?.('navigation_same_target_ignored', lockKey);
          return;
        }
        const navFlow = item.navFlow ?? `studio→${item.key}`;
        navPerf.setContext(pathname, lockKey, pathname);

        const webviewRouteKey = item.targetParams?.routeKey
          ?? (item.key === 'overview' ? 'overview' : undefined);
        const onStudioWebView =
          pathname === '/studio' ||
          pathname === '/studio/webview' ||
          (pathname.startsWith('/studio') &&
            !pathname.startsWith('/studio/finance') &&
            !pathname.startsWith('/studio/staff') &&
            !pathname.startsWith('/studio/resolve-alias'));
        const canInjectWebView =
          Boolean(webviewRouteKey && isStudioRouteKey(webviewRouteKey)) &&
          item.key !== 'finance' &&
          item.key !== 'messages';

        const locked = withNavigationLock(lockKey as Href, () => {
          navPerf.navigationCalled(navFlow);
          navPerf.routeCallStart(navFlow, { target: lockKey });

          if (canInjectWebView && isStudioRouteKey(webviewRouteKey)) {
            const injected = requestStudioInPlaceNav(webviewRouteKey);
            if (injected && onStudioWebView) {
              router.setParams({
                routeKey: webviewRouteKey === 'overview' ? '' : webviewRouteKey,
                studioRouteReport: '',
              } as any);
              releaseNavigationLock('studio_in_place');
              navPerf.routeCallEnd(navFlow, { target: lockKey });
              return true;
            }
            if (injected) {
              /*
                The WebView already has the hop; now show it.

                From Finance/Staff (native screens pushed ON TOP of the WebView
                in the Studio stack) this POPS back down to it. It used to
                `router.navigate('/studio')`, which pushed a SECOND Studio screen
                over Finance: a cold handoff and reload, Back from it landed on
                Finance again, and the new copy stalled while the real one sat
                frozen underneath — "the island takes presses but the screens
                are stuck" (device log 2026-10-17 21:40:41 / 21:41:04, two cold
                route-opens after Finance).
              */
              const onNativeStudioSubScreen =
                pathname.startsWith('/studio/finance') ||
                pathname.startsWith('/studio/staff') ||
                pathname.startsWith('/studio/resolve-alias');
              if (onNativeStudioSubScreen && router.canDismiss()) {
                router.dismissAll();
                router.setParams({
                  routeKey: webviewRouteKey === 'overview' ? '' : webviewRouteKey,
                  studioRouteReport: '',
                } as any);
              } else {
                router.navigate(nextHref as any);
              }
              releaseNavigationLock('studio_in_place_focus');
              navPerf.routeCallEnd(navFlow, { target: lockKey });
              return true;
            }
          }

          router.navigate(nextHref as any);
          navPerf.routeCallEnd(navFlow, { target: lockKey });
          return true;
        }, { force: false });
        if (!locked) {
          navPerf.mark?.('navigation_ignored_duplicate', lockKey);
        }
        return;
      }

      if (item.key === 'profile') {
        handleProfilePress();
        return;
      }

      if (item.key === 'bag') {
        cancelPendingRouteFrame();
        bagFlow?.openMyBag();
        navPerf.bagSheetOpened();
        return;
      }

      const nextRoute = item.targetRoute ?? getNativeIslandRoute(item.key, isBrand);
      if (nextRoute) {
        const normNext = String(nextRoute).replace('/(tabs)', '');
        const normCurrent = String(pathname).replace('/(tabs)', '');
        if (normNext === normCurrent && item.key !== 'bag') {
          navPerf.mark?.('navigation_same_target_ignored', String(nextRoute));
          return;
        }
        const navFlow = item.navFlow ?? getIslandNavFlow(item, isBrand, canOpenProfileMenu);
        const tabRouteName = getIslandTabRouteName(item.key, isBrand);
        // Always seed the nav-perf context so every event in this flow carries
        // source/target/pathname (Phase 2: "ensure setContext is always passed").
        navPerf.setContext(pathname, String(nextRoute), pathname);
        // Phase 2: use the central lock to dedupe rapid island taps. The action
        // returns a truthy sentinel so a successful dispatch is distinguishable
        // from a deduped tap (which returns undefined) — without it the duplicate
        // marker would fire on every successful navigation.
        const locked = withNavigationLock(nextRoute as Href, () => {
          scheduleRouteAfterFrame(navFlow, () => {
            navPerf.navigationCalled(navFlow);
            navPerf.routeCallStart(navFlow, { target: nextRoute });
            if (tabRouteName) {
              jumpToIslandTab(tabRouteName, nextRoute);
              releaseNavigationLock('tab_jump');
              navPerf.routeCallEnd(navFlow, { target: nextRoute });
              return;
            }

            router.navigate(nextRoute as any);
            navPerf.routeCallEnd(navFlow, { target: nextRoute });
          });
          return true;
        }, { force: false });
        if (!locked) {
          navPerf.mark?.('navigation_ignored_duplicate', String(nextRoute));
        }
      }
    },
    [
      bagFlow,
      cancelPendingRouteFrame,
      canOpenProfileMenu,
      handleProfilePress,
      inStudioIsland,
      isBrand,
      jumpToIslandTab,
      pathname,
      scheduleRouteAfterFrame,
      studioRouteKeyParam,
    ],
  );

  /*
    Retire the prediction once the route has actually moved.

    This used to clear ONLY on `resolved === optimisticActiveKey` — i.e. only
    when the guess came true. A guess that came out wrong was never retired, so
    the stale chip kept outranking the real one for the rest of the session.

    That is not a corner case. Tap Me with an expired session: the prediction
    says `profile`, the screen resolves to the guest state, and its "Back to
    Runway" lands on `designs`. Runway is on screen with Me still lit, and
    every later navigation stays wrong too, because nothing clears it.

    A prediction is pending only while the route has not moved. Once `pathname`
    differs from where the guess was made, the answer is in — whether or not it
    is the answer we predicted.
  */
  useEffect(() => {
    if (!optimisticActiveKey) return;
    const resolved = inStudioIsland
      ? mapPathnameToStudioIslandKey(pathname, studioRouteKeyParam)
      : mapPathnameToIslandKey(pathname);
    if (resolved === optimisticActiveKey) {
      clearSelectionState();
      return;
    }
    const predictedFrom = optimisticFromPathnameRef.current;
    if (predictedFrom !== null && pathname !== predictedFrom) {
      clearSelectionState();
    }
  }, [clearSelectionState, inStudioIsland, optimisticActiveKey, pathname, studioRouteKeyParam]);

  /*
    Backstop for a navigation that never happens at all — bounced by a guard,
    swallowed by the navigation lock, or landing back on the route it started
    from. Those leave the route unmoved, so the check above cannot fire, and
    the chip would stay wrong indefinitely.

    The window is deliberately far longer than any real tab mount (a cold lazy
    scene can take seconds) so this never cuts a legitimate prediction short.
    It only exists so that "wrong forever" is not reachable.
  */
  useEffect(() => {
    if (!optimisticActiveKey) return undefined;
    optimisticExpiryRef.current = setTimeout(clearSelectionState, 5000);
    return () => {
      if (optimisticExpiryRef.current === null) return;
      clearTimeout(optimisticExpiryRef.current);
      optimisticExpiryRef.current = null;
    };
  }, [clearSelectionState, optimisticActiveKey]);

  useEffect(() => {
    if (optimisticActiveKey === NATIVE_ISLAND_KEYS.bag && bagFlow?.isMyBagOpen === false) {
      clearSelectionState();
    }
  }, [bagFlow?.isMyBagOpen, clearSelectionState, optimisticActiveKey]);

  /*
    A count is blanked only when it belongs to somebody else.

    Both of these used to call `setXCountReady(false)` on every run, and the
    badges render as `ready ? count : undefined` — so the badge VANISHED and
    stayed gone until the refresh resolved. The effects re-run whenever their
    refresh callback's identity changes (it depends on `status`), which happens
    around auth settling and tab transitions, so the counts blinked out exactly
    when the screen was busiest and came back once it settled.

    Nothing about the number was uncertain during that window. The shared count
    is module-scoped and still held the last known value; only the flag saying
    "we know it" was being thrown away. Revalidation is not ignorance — the badge
    keeps showing what it knows and moves when a real number arrives.

    The one case that IS ignorance is a different account, so the flag resets on
    an actual `user.id` change and nowhere else. `undefined` (signed out, id
    unchanged at null) does not count as a change.
  */
  const countsOwnerRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const owner = user?.id ?? null;
    if (countsOwnerRef.current !== owner) {
      countsOwnerRef.current = owner;
      setNotificationCountReady(false);
      setMessageCountReady(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void refreshUnreadNotificationCount();
  }, [refreshUnreadNotificationCount, user?.id]);

  useEffect(() => {
    void refreshUnreadMessageCount();
  }, [refreshUnreadMessageCount, user?.id]);

  /*
    Coming back to the app ALWAYS re-reads the count. It used to skip when the
    last read was under 30s old — and the commonest return trip, leaving to tap
    a verification link in Gmail and coming straight back, is well under 30s,
    so the badge kept the count from before. The socket was down meanwhile and
    delivered nothing, so there was no other path to the new count.
  */
  useEffect(() => {
    if (status !== 'authenticated') return;

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') resyncNotifications();
    });

    return () => subscription.remove();
  }, [status]);

  useEffect(() => {
    if (status !== 'authenticated') return;

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        if (Date.now() - lastMessageRefreshAttemptAtRef.current < WIEZ_COUNT_STALE_TIME_MS) {
          return;
        }
        void refreshUnreadMessageCount();
      }
    });

    return () => subscription.remove();
  }, [refreshUnreadMessageCount, status]);

  useNotificationRealtimeChannel({
    enabled: status === 'authenticated' && Boolean(user?.id),
    token: token ?? null,
    userId: user?.id ?? null,
  });

  useMessagingRealtimeChannel({
    enabled: status === 'authenticated' && Boolean(user?.id),
    token: token ?? null,
    userId: user?.id ?? null,
  });

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isRootTabPath) {
        return false;
      }

      const now = Date.now();
      if (now - lastBackPressAtRef.current < 1800) {
        BackHandler.exitApp();
        return true;
      }

      lastBackPressAtRef.current = now;
      toast.info('Press back again to exit');
      return true;
    });

    return () => subscription.remove();
  }, [isRootTabPath, toast]);

  /*
    The navigator subtree, held stable across this component's own re-renders.

    MEASURED, 2026-10-09 capture on `d1a7b65`: `worstCommit=TabShell` on all
    fifteen flows at 406-683ms, tracking `T1->T3` (422-568ms) roughly 1:1, with
    `requests=0` and `T5->T6=0.0ms` on half of them. Neither network nor cache.
    `handlerMs` was 0.4-1.3ms, so the cost is not in the press handler either —
    it lands in the commit React flushes straight after.

    This component re-renders far more often than the navigator's contents
    change. It subscribes to `usePathname` and `useGlobalSearchParams` (which
    Expo Router re-runs on EVERY url change anywhere in the app), and it holds
    `optimisticActiveKey`, which an island press sets on every tap. None of
    those change which screens the navigator has. But a re-render recreated the
    `<Tabs>` element and all ten `<Tabs.Screen>` children, so React reconciled
    the entire navigator — and with `freezeOnBlur` keeping every visited tab
    mounted, that reaches every screen the session has opened. An island
    highlight was re-rendering Runway, Market, Catalogue and Inbox.

    Holding the element identity stable is what stops that: React compares the
    child element to the previous render's and skips the subtree when it is the
    same reference. The navigator still updates from its OWN state — a real
    navigation is its own store change, not a parent re-render — so nothing
    about routing behaviour changes. Only the parent's ability to force
    reconciliation for reasons that have nothing to do with it.

    The dependency list is therefore the complete set of things inside the tree
    that can actually differ: the hidden tab bar callback (stable, `[]`), the
    scene background, and the Profile tab's title.
  */
  const tabNavigatorTree = useMemo(
    () => (
      <Tabs
        // Render no default tab bar; the floating island owns the visible UI and
        // uses this hidden tabbar's navigation object for direct JUMP_TO/PRELOAD
        // actions.
        tabBar={renderHiddenTabBar}
        // Keep visited tabs attached. The default (`true` on iOS and Android)
        // detaches the native view on blur, so a return to Market/Inbox/Me/Studio
        // rebuilt the scene — including destroying the Studio WebView and
        // forcing a cold handoff. NOTE: with detaching off, `freezeOnBlur` below
        // does NOTHING (react-native-screens only freezes enabled screens) —
        // `screenLayout` is what actually stops hidden tabs re-rendering.
        detachInactiveScreens={false}
        screenLayout={freezeHiddenTabLayout}
        screenOptions={{
          headerShown: false,
          lazy: true,
          freezeOnBlur: true,
          animation: 'none',
          tabBarStyle: {
            display: 'none',
          },
          sceneStyle: { backgroundColor: theme.colors.surface },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Runway',
          }}
        />

        <Tabs.Screen
          name="discover"
          options={{
            title: 'Market',
          }}
        />

        <Tabs.Screen
          name="create"
          options={{
            title: '',
            href: null,
          }}
        />

        <Tabs.Screen
          name="inbox"
          options={{
            title: 'Messages',
          }}
        />

        <Tabs.Screen
          name="me"
          options={{
            title: canOpenProfileMenu ? 'Profile' : 'Sign In',
          }}
        />

        <Tabs.Screen
          name="two"
          options={{
            href: null,
          }}
        />

        {/* Size charts. Reached from the island, so it lives in (tabs) to keep
            the island on screen and survive a round trip to /fittings with its
            state intact. URL stays /charts; hidden from any tab bar. */}
        <Tabs.Screen
          name="charts"
          options={{
            href: null,
          }}
        />

        <Tabs.Screen
          name="me-edit"
          options={{
            href: null,
          }}
        />

        {/* Catalogue is a first-class, persistent top-level destination but is
            navigated to programmatically via the island (brand "Profile"), so it
            is hidden from the tab bar with href: null. Living inside (tabs) gives
            it tab-level lifetime while keeping the public /catalog URL (the
            (tabs) route group is omitted from the path). */}
        <Tabs.Screen
          name="catalog"
          options={{
            href: null,
          }}
        />

        {/* Studio follows the Catalogue pattern: it lives inside (tabs) so it
            keeps the floating island (its own island bar used to vanish the
            moment Studio opened) and gets tab-level lifetime, so returning to
            Store does not re-run the handoff and reload the whole web bundle.
            The /studio URL is unchanged — route groups are omitted from the
            path — and it stays out of the visible bar via href: null. */}
        <Tabs.Screen
          name="studio"
          options={{
            href: null,
          }}
        />
      </Tabs>
    ),
    [canOpenProfileMenu, renderHiddenTabBar, theme.colors.surface],
  );

  return (
    <>
      <WiezLiquidGlassBackdrop
        targetRef={islandBackdropRef}
        onLayout={onIslandBackdropLayout}
        style={ISLAND_BACKDROP_STYLE}
      >
        {tabNavigatorTree}
      </WiezLiquidGlassBackdrop>

      {/* The island resolves the ambient scheme on every route. It used to be
          forced dark over the Runway, whose stage was black in both themes;
          the stage is themed now, so a themed island matches it. */}
      {/* Focused flows HIDE the dock rather than unmount it: coming back from
          a Studio product editor remounted every chip, measured at
          `Island:self=238ms` and `1781ms` (2026-10-18). */}
      <NativeIslandBottomNav
        items={shopperIslandItems}
        onSelect={handleSelect}
        hidden={inStudioIsland || hideIslandForFocusedFlow}
        lensTarget={islandRefracts ? islandLensTarget : null}
        // No optimistic React state on press. The chip lights from the
        // island's UI-thread `pressedKey` the instant the finger lands, and
        // stays lit until the route confirms. Setting `optimisticActiveKey`
        // here too cost two extra TabShell + island commits per tap (set,
        // then clear: `causes=TabShell:optimisticActiveKey×2`) right when
        // the destination screen needed the JS thread, and drew nothing the
        // shared value had not already drawn.
      />
      {studioDockMounted ? (
        <NativeIslandBottomNav
          items={studioIslandItems}
          onSelect={handleSelect}
          hidden={!inStudioIsland || hideIslandForFocusedFlow}
          pageBackdropBlurred={Platform.OS === 'android'}
          pageBackdropRefracts={Platform.OS === 'android' && onStudioWebView && studioPageRefractsIsland}
          lensTarget={islandRefracts ? islandLensTarget : null}
        />
      ) : null}
    </>
  );
}
