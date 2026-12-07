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
  jumpToIslandTabRoot,
  isIslandTabAtRoot,
  registerIslandTabNavigation,
} from '@/src/navigation/islandTabStack';
import { requestStudioInPlaceNav } from '@/src/features/studio/studioNavController';
import { isStudioFocusedFlow, isStudioRouteKey } from '@/src/features/studio/studioRoutes';
import {
  fetchShopperProfileWarmState,
  shopperProfileWarmStateKey,
} from '@/src/profile/shopperProfileWarmup';
import { persistScreenState } from '@/src/state/persistentScreenCache';
import { freezeHiddenTabLayout } from '@/src/navigation/freezeHiddenTabs';
import { warmNotificationsList } from '@/src/features/notifications/notificationsQuery';

export const unstable_settings = {
  initialRouteName: 'index',
};

const FOCUSED_CATALOG_FLOW = /^\/catalog\/(view|create-design|create-collection|edit-profile)(\/|$)/;
const ISLAND_BACKDROP_STYLE = { flex: 1 } as const;

type ExpoTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
type HiddenTabNavigation = ExpoTabBarProps['navigation'];
type TabNavigationActionType = 'JUMP_TO' | 'PRELOAD';

const TAB_PRELOAD_FALLBACK_DELAY_MS = 8_000;

const NOTIFICATIONS_WARM_DELAY_MS = 1_500;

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
  useCommitCost('TabShell');
  const { theme } = useTheme();
  const { status, token, user } = useAuth();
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
  const inStoreSetupRoute =
    studioRouteKeyParam === 'setup' || studioRouteKeyParam === 'essentials';
  const lastBackPressAtRef = useRef(0);
  const lastMessageRefreshAttemptAtRef = useRef(0);
  const pendingRouteFrameRef = useRef<number | null>(null);
  const tabNavigationRef = useRef<HiddenTabNavigation | null>(null);
  const preloadedTabNamesRef = useRef<Set<string>>(new Set());
  const [optimisticActiveKey, setOptimisticActiveKey] = useState<AnyIslandKey | null>(null);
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
  const optimisticFromPathnameRef = useRef<string | null>(null);
  const optimisticExpiryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const isBrand = isBrandAccount(user);
  const canShop = Boolean(user) && !isBrand && status !== 'unauthenticated';

  useEffect(() => {
    if (status !== 'authenticated' || !user?.id || isBrand) return;
    void hydratePatchStore(user.id);
  }, [isBrand, status, user?.id]);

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

  const canOpenProfileMenu = status === 'authenticated';
  const profileNavLabel = status === 'loading' || canOpenProfileMenu ? 'Me' : 'Sign In';
  const profileNavEmoji = status === 'loading' || canOpenProfileMenu
    ? NATIVE_ISLAND_ICONS.profile
    : NATIVE_ISLAND_ICONS.signIn;
  const profileNavIcon = status === 'loading' || canOpenProfileMenu ? 'me' as const : undefined;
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
  const islandRefracts = Platform.OS === 'android' && !inStudioIsland;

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
    cancelPendingRouteFrame();
    navPerf.routeScheduled(navFlow);
    navPerf.frameYieldBeforeRoute(navFlow);
    run();
  }, [cancelPendingRouteFrame]);

  useEffect(() => cancelPendingRouteFrame, [cancelPendingRouteFrame]);

  useEffect(() => {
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
        if (cancelled || !recent || !STUDIO_WARM_SURFACES.has(pathnameRef.current)) return;
        preloadIslandTab('studio');
      });
    }, STUDIO_WARM_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [hasBrandWorkspace, isBrand, pathname, preloadIslandTab, status, storeSetupComplete, user?.id]);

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

    const normTarget = target.replace('/(tabs)', '');
    const normCurrent = String(pathname).replace('/(tabs)', '');
    if (normTarget === normCurrent && isIslandTabAtRoot(isBrand ? 'catalog' : 'me')) {
      navPerf.mark?.('navigation_same_target_ignored', target);
      return;
    }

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
    [canOpenProfileMenu, navigateToProfile, scheduleRouteAfterFrame],
  );

  const clearSelectionState = useCallback(() => {
    optimisticFromPathnameRef.current = null;
    setOptimisticActiveKey(null);
  }, []);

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

  useEffect(() => {
    navPerf.setContext(null, null, pathname);
    navPerf.pathChanged(pathname);
    (global as any).__navCurrentPathname =
      inStudioIsland && studioRouteKeyParam ? `${pathname}?routeKey=${studioRouteKeyParam}` : pathname;
    releaseNavigationLock('path_match');
  }, [inStudioIsland, pathname, studioRouteKeyParam]);

  const handleSelect = useCallback(
    (item: NativeIslandNavItem) => {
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
        navPerf.setContext(pathname, String(nextRoute), pathname);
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

  const tabNavigatorTree = useMemo(
    () => (
      <Tabs
        tabBar={renderHiddenTabBar}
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
        />
      ) : null}
    </>
  );
}
