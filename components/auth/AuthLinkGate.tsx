import { useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { router, useRootNavigationState } from 'expo-router';

import { useAuth } from '@/src/auth/AuthContext';
import {
  drainPendingEmailVerification,
  spendEmailVerificationToken,
} from '@/src/auth/pendingEmailVerification';
import { isReplayedLaunchUrl, markLaunchUrlHandled } from '@/src/navigation/launchLinkLedger';
import { useToast } from '@/src/toast/ToastContext';
import { resolveMobileAuthRoute, type MobileAuthRoute } from '@/src/utils/authLinkRouting';

const VERIFY_EMAIL_ROUTE = '/(auth)/verify-email';

export function AuthLinkGate() {
  const { localSessionReady, status, updateUser, validateToken } = useAuth();
  const toast = useToast();
  const navigationReady = Boolean(useRootNavigationState()?.key);
  const [pendingRoute, setPendingRoute] = useState<MobileAuthRoute | null>(null);
  const [verified, setVerified] = useState<{ announce: boolean } | null>(null);

  useEffect(() => {
    let mounted = true;

    const accept = (route: MobileAuthRoute, { navigate }: { navigate: boolean }) => {
      const token = route.params?.token;
      if (route.pathname === VERIFY_EMAIL_ROUTE && token) {
        void spendEmailVerificationToken(token).then((outcome) => {
          if (mounted && outcome?.status === 'verified') setVerified({ announce: navigate });
        });
      }
      if (navigate) setPendingRoute(route);
    };

    const subscription = Linking.addEventListener('url', ({ url }) => {
      const route = resolveMobileAuthRoute(url);
      if (route) accept(route, { navigate: true });
    });

    void (async () => {
      const url = await Linking.getInitialURL();
      const route = resolveMobileAuthRoute(url);
      if (!mounted || !route) return;

      const replayed = await isReplayedLaunchUrl(url);
      if (!replayed) void markLaunchUrlHandled(url);
      if (mounted) accept(route, { navigate: !replayed });
    })();

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!pendingRoute || !localSessionReady || !navigationReady) return;
    setPendingRoute(null);
    router.push(pendingRoute as never);
  }, [localSessionReady, navigationReady, pendingRoute]);

  useEffect(() => {
    if (!localSessionReady) return;
    let active = true;
    void drainPendingEmailVerification()
      .then((outcome) => {
        if (active && outcome?.status === 'verified') setVerified({ announce: false });
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [localSessionReady]);

  useEffect(() => {
    if (!verified || status !== 'authenticated') return;
    const announce = verified.announce;
    setVerified(null);
    void (async () => {
      await validateToken({ forceRefresh: true }).catch(() => false);
      updateUser({ isEmailVerified: true }, 'auth/AuthLinkGate');
      if (announce) toast.success('Email verified.');
    })();
  }, [status, toast, updateUser, validateToken, verified]);

  return null;
}
