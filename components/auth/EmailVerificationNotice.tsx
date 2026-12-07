import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { resendVerificationEmail } from '@/src/api/AuthApi';
import { useAuth } from '@/src/auth/AuthContext';
import { drainPendingEmailVerification } from '@/src/auth/pendingEmailVerification';
import { resyncNotifications } from '@/src/realtime/notifications';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';

function maskEmail(email?: string | null) {
  const value = String(email ?? '').trim();
  if (!value || !value.includes('@')) return 'your inbox';
  const [local, domain] = value.split('@');
  const domainName = domain?.split('.')[0] ?? '';
  const domainSuffix = domain?.split('.').slice(1).join('.') ?? '';
  const maskedLocal =
    local.length <= 2 ? `${local.slice(0, 1)}*` : `${local.slice(0, 2)}***`;
  const maskedDomain =
    domainName.length <= 2
      ? `${domainName.slice(0, 1)}*`
      : `${domainName.slice(0, 2)}***`;

  return `${maskedLocal}@${maskedDomain}${domainSuffix ? `.${domainSuffix}` : ''}`;
}

type EmailVerificationNoticeProps = {
  userId?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
  context?: 'profile' | 'catalog';
};

const VERIFICATION_POLL_MS = 60_000;

let watcherCount = 0;
let watcherInterval: ReturnType<typeof setInterval> | null = null;
let watcherSubscription: { remove: () => void } | null = null;
let watcherRefresh: (() => void) | null = null;
let watcherOnVerified: (() => void) | null = null;

function subscribeToVerificationWatch(
  validateToken: (options?: { forceRefresh?: boolean }) => Promise<boolean>,
  onVerified: () => void,
): () => void {
  watcherOnVerified = onVerified;
  watcherCount += 1;

  if (watcherCount === 1) {
    watcherRefresh = () => {
      void (async () => {
        const outcome = await drainPendingEmailVerification().catch(() => null);
        await validateToken({ forceRefresh: true }).catch(() => false);
        if (outcome?.status === 'verified') watcherOnVerified?.();
      })();
    };

    const startPolling = () => {
      if (watcherInterval) return;
      watcherInterval = setInterval(() => watcherRefresh?.(), VERIFICATION_POLL_MS);
    };
    const stopPolling = () => {
      if (!watcherInterval) return;
      clearInterval(watcherInterval);
      watcherInterval = null;
    };

    watcherRefresh();
    if (AppState.currentState === 'active') startPolling();

    watcherSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        watcherRefresh?.();
        startPolling();
        return;
      }
      stopPolling();
    });
  }

  return () => {
    watcherCount -= 1;
    if (watcherCount > 0) return;
    watcherSubscription?.remove();
    watcherSubscription = null;
    if (watcherInterval) clearInterval(watcherInterval);
    watcherInterval = null;
    watcherRefresh = null;
    watcherOnVerified = null;
  };
}

export function EmailVerificationNotice({
  userId,
  email,
  emailVerified,
  context = 'profile',
}: EmailVerificationNoticeProps) {
  const { theme } = useTheme();
  const toast = useToast();
  const { validateToken, updateUser } = useAuth();
  const [sending, setSending] = useState(false);
  const markVerifiedRef = useRef(updateUser);
  markVerifiedRef.current = updateUser;

  const shouldWatch = Boolean(userId) && emailVerified === false;

  useEffect(() => {
    if (!shouldWatch) return;
    return subscribeToVerificationWatch(validateToken, () => {
      markVerifiedRef.current({ isEmailVerified: true });
      resyncNotifications();
    });
  }, [shouldWatch, validateToken]);

  const handleResend = useCallback(async () => {
    if (sending) return;
    setSending(true);
    try {
      const response = await resendVerificationEmail();
      toast.success(
        response.message ||
          'Verification email sent. Check your inbox and spam folder.',
      );
    } catch (error: any) {
      const message =
        error?.response?.data?.message ||
        error?.response?.data?.data?.message ||
        'Unable to resend verification email right now.';
      toast.error(message);
    } finally {
      setSending(false);
    }
  }, [sending, toast]);

  if (!userId || emailVerified !== false) {
    return null;
  }

  const title =
    context === 'catalog'
      ? 'Verify email to publish and create'
      : 'Verify your email';

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.colors.surfaceAlt,
          borderColor: theme.colors.border,
          borderLeftColor: theme.colors.warning,
        },
      ]}
      accessibilityRole="alert"
      accessibilityLabel={`${title}. Sent to ${maskEmail(email)}.`}
    >
      <AppText variant="subtitle" style={styles.marker}>
        ✉️
      </AppText>
      <View style={styles.copy}>
        <AppText variant="captionBold">
          {title}
        </AppText>
        <AppText variant="captionRegular" tone="muted">
          Sent to {maskEmail(email)}
        </AppText>
      </View>
      <Button
        title={sending ? 'Sending' : 'Resend'}
        size="sm"
        variant="secondary"
        onPress={handleResend}
        loading={sending}
        disabled={sending}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    borderWidth: 2,
    borderLeftWidth: 3,
    borderRadius: tokens.radius.md,
    paddingLeft: tokens.spacing.md,
    paddingRight: tokens.spacing.sm,
    paddingVertical: tokens.spacing.sm,
  },
  marker: {
    marginTop: 2,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
});

export default EmailVerificationNotice;
