import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Linking from 'expo-linking';
import { router, useGlobalSearchParams, usePathname, useRootNavigationState } from 'expo-router';

import { getApiEnvironmentKey, getApiSessionScope } from '@/src/api/httpClient';
import { useAuthSession } from '@/src/auth/AuthContext';
import { isNonDestinationUrl, isReplayedLaunchUrl } from '@/src/navigation/launchLinkLedger';
import {
  ROUTE_RESTORE_MAX_AGE_MS,
  buildRestorableHref,
  clearRouteSnapshot,
  currentBuildId,
  isSafeSnapshotScopeRoot,
  saveRouteSnapshot,
  takeRouteSnapshot,
} from '@/src/navigation/routeRestoration';
import { handleInitialNotification } from '@/src/utils/notificationRouting';

/**
 * Survive the app being killed in the background.
 *
 * Reported as "I minimised the app to verify my email, came back, it showed the
 * loader and dropped me on the Runway". The SIT request log shows a full
 * cold-start fan-out on every one of those returns: Android had killed the
 * process while the person was in Gmail. Nothing the app does can stop the OS
 * from doing that, so the app has to come back to the same place instead.
 *
 * - SAVE: when the app goes to the background, remember the current route.
 * - RESTORE: on the next cold start, if that was recent, for the same account,
 *   and this launch was not itself a fresh link or notification tap, go back.
 *
 * Rendered next to the root navigator; renders nothing.
 */
export function RouteRestorationGate() {
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const { localSessionReady, status, userId, activeBrandId, sessionRecoveryPending } = useAuthSession();
  const navigationReady = Boolean(useRootNavigationState()?.key);

  const currentScope=getApiSessionScope(),environment=getApiEnvironmentKey();
  const scopeKey=JSON.stringify([currentScope,userId,activeBrandId,environment]);
  const latestRef=useRef({pathname,params,userId,activeBrandId,environment,sessionRecoveryPending,currentScope,scopeKey});
  latestRef.current={pathname,params,userId,activeBrandId,environment,sessionRecoveryPending,currentScope,scopeKey};
  // A private path can linger through an account/brand transition. Do not
  // relabel it for the new actor; wait until navigation reaches a safe root.
  const scopeFence=useRef({scopeKey,ready:isSafeSnapshotScopeRoot(pathname,params)});
  if(scopeFence.current.scopeKey!==scopeKey) scopeFence.current={scopeKey,ready:isSafeSnapshotScopeRoot(pathname,params)};
  else if(!scopeFence.current.ready&&isSafeSnapshotScopeRoot(pathname,params))scopeFence.current.ready=true;

  const restoreAttemptedRef = useRef(false);
  // Until the restore decision is made the app is sitting on its cold-start
  // route; backgrounding during that window must not overwrite the snapshot we
  // are about to restore with "/".
  const restoreSettledRef = useRef(false);
  const lastClearedScope=useRef(scopeKey);
  useEffect(()=>{
    if(lastClearedScope.current!==scopeKey&&restoreSettledRef.current) void clearRouteSnapshot();
    lastClearedScope.current=scopeKey;
  },[scopeKey]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'background' || !restoreSettledRef.current || latestRef.current.sessionRecoveryPending) return;
      const current = latestRef.current;
      if(current.currentScope!==getApiSessionScope()||current.environment!==getApiEnvironmentKey()||scopeFence.current.scopeKey!==current.scopeKey||!scopeFence.current.ready){void clearRouteSnapshot();return;}
      const href = buildRestorableHref(current.pathname, current.params);
      if (href) {
        void saveRouteSnapshot({ href, userId: current.userId, brandId: current.activeBrandId, environment: current.environment, savedAt: Date.now(), build: currentBuildId() });
      } else {
        void clearRouteSnapshot();
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (restoreAttemptedRef.current) return;
    if (!navigationReady || !localSessionReady || status === 'loading' || sessionRecoveryPending) return;
    restoreAttemptedRef.current = true;
    const restoreScope=currentScope;

    void (async () => {
      try {
        const snapshot = await takeRouteSnapshot();
        if (!snapshot) return;
        if (Date.now() - snapshot.savedAt > ROUTE_RESTORE_MAX_AGE_MS) return;
        // Signed out, or a different account, since: their old screen is not theirs.
        if (latestRef.current.currentScope!==restoreScope || getApiSessionScope()!==restoreScope || snapshot.userId !== latestRef.current.userId || snapshot.brandId !== latestRef.current.activeBrandId || snapshot.environment !== latestRef.current.environment) return;

        // A fresh link or notification tap is a destination the person just
        // chose; it wins over where they used to be. A REPLAYED launch link is
        // Android reviving the task, which is exactly the case to restore.
        const launchUrl = await Linking.getInitialURL();
        if (
          launchUrl &&
          !isNonDestinationUrl(launchUrl) &&
          !(await isReplayedLaunchUrl(launchUrl))
        ) {
          return;
        }
        const { notification } = await handleInitialNotification();
        if (notification) return;

        // Something already moved the app off its cold-start route.
        if (latestRef.current.currentScope!==restoreScope || getApiSessionScope()!==restoreScope || latestRef.current.environment!==getApiEnvironmentKey() || latestRef.current.pathname !== '/' || latestRef.current.userId !== snapshot.userId || latestRef.current.activeBrandId !== snapshot.brandId || latestRef.current.environment !== snapshot.environment || latestRef.current.sessionRecoveryPending) return;
        if (snapshot.href === latestRef.current.pathname) return;

        scopeFence.current.ready=true; // exact same actor/session authorized the restored route
        router.navigate(snapshot.href as never);
      } catch {
        // Restoration is a convenience; failing to restore is today's behaviour.
      } finally {
        restoreSettledRef.current = true;
      }
    })();
  }, [localSessionReady, navigationReady, status, sessionRecoveryPending]);

  return null;
}
