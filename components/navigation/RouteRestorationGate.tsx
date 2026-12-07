import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Linking from 'expo-linking';
import { router, useGlobalSearchParams, usePathname, useRootNavigationState } from 'expo-router';

import { useAuthSession } from '@/src/auth/AuthContext';
import { isNonDestinationUrl, isReplayedLaunchUrl } from '@/src/navigation/launchLinkLedger';
import {
  ROUTE_RESTORE_MAX_AGE_MS,
  buildRestorableHref,
  clearRouteSnapshot,
  currentBuildId,
  saveRouteSnapshot,
  takeRouteSnapshot,
} from '@/src/navigation/routeRestoration';
import { handleInitialNotification } from '@/src/utils/notificationRouting';

export function RouteRestorationGate() {
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const { localSessionReady, status, userId } = useAuthSession();
  const navigationReady = Boolean(useRootNavigationState()?.key);

  const latestRef = useRef({ pathname, params, userId });
  latestRef.current = { pathname, params, userId };

  const restoreAttemptedRef = useRef(false);
  const restoreSettledRef = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'background' || !restoreSettledRef.current) return;
      const current = latestRef.current;
      const href = buildRestorableHref(current.pathname, current.params);
      if (href) {
        void saveRouteSnapshot({ href, userId: current.userId, savedAt: Date.now(), build: currentBuildId() });
      } else {
        void clearRouteSnapshot();
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (restoreAttemptedRef.current) return;
    if (!navigationReady || !localSessionReady || status === 'loading') return;
    restoreAttemptedRef.current = true;

    void (async () => {
      try {
        const snapshot = await takeRouteSnapshot();
        if (!snapshot) return;
        if (Date.now() - snapshot.savedAt > ROUTE_RESTORE_MAX_AGE_MS) return;
        if (snapshot.userId !== latestRef.current.userId) return;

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

        if (latestRef.current.pathname !== '/') return;
        if (snapshot.href === latestRef.current.pathname) return;

        router.navigate(snapshot.href as never);
      } catch {
        // Restoration is a convenience; failing to restore is today's behaviour.
      } finally {
        restoreSettledRef.current = true;
      }
    })();
  }, [localSessionReady, navigationReady, status]);

  return null;
}
