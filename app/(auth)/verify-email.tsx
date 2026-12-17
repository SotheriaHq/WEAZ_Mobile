import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { KeyboardAwareFormScroll } from '@/components/ui/KeyboardAwareFormScroll';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/src/auth/AuthContext';
import { confirmEmailFromAppLink } from '@/src/auth/confirmEmailFromAppLink';
import { spendEmailVerificationToken } from '@/src/auth/pendingEmailVerification';
import { isBrandAccount } from '@/src/auth/brandAccess';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import AruMark from '@/src/brand/AruMark';
import { MuseLoader } from '@/components/ui/MuseLoader';

type VerifyEmailState = 'verifying' | 'success' | 'error';

const firstParamValue = (value: string | string[] | undefined): string => {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
};

export default function VerifyEmailScreen() {
  const { theme, scheme } = useTheme();
  const isDark = scheme === 'dark';
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ token?: string | string[]; explicitConfirm?: string }>();
  const explicitConfirm = params.explicitConfirm === '1';
  const { isAuthenticated, status, user, validateToken } = useAuth();
  const verificationStartedRef = useRef<number | null>(null);

  const token = useMemo(() => firstParamValue(params.token).trim(), [params.token]);
  const [state, setState] = useState<VerifyEmailState>('verifying');
  const confirmedToken = useRef<string | null>(null);
  const [message, setMessage] = useState('Verifying your email address...');
  /**
   * A request that never reached the server is a different failure from a link
   * the server rejected, and only one of them is worth trying again. Tapping a
   * verification link is exactly when the connection is least settled — the app
   * is usually cold starting — so this screen offers the retry rather than
   * sending someone back to login to request a whole new email.
   */
  const [retryable, setRetryable] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const bgGradient = isDark
    ? tokens.auth.screenGradientDark
    : tokens.auth.screenGradientLight;

  const accentGradient = isDark
    ? tokens.auth.cardGradientDark
    : tokens.auth.cardGradientLight;

  const goToLogin = () => {
    if (isAuthenticated && router.canGoBack()) router.back();
    else router.replace((isAuthenticated ? '/(tabs)/me' : '/login') as Href);
  };

  /**
   * Where a verified account belongs.
   *
   * `isBrandAccount` and not `hasActiveBrandMembership`: this screen is reached
   * moments after signup, when a brand has no store yet, and the capability
   * predicate is false for exactly that window. Using it sent a brand that had
   * just verified its email to the shopper profile.
   */
  const destinationAfterVerification = useMemo(
    () =>
      (!isAuthenticated
        ? '/login'
        : isBrandAccount(user)
          ? '/catalog'
          : '/(tabs)/me') as Href,
    [isAuthenticated, user],
  );

  useEffect(() => {
    if (!explicitConfirm || !token) return;
    let started = false;
    let mounted = true;
    const confirmInForeground = () => {
      if (!mounted || started || AppState.currentState !== 'active') return;
      started = true;
      setState('verifying');
      setRetryable(false);
      void confirmEmailFromAppLink(token).then((result) => {
        if (!mounted) return;
        confirmedToken.current = token;
        setMessage(result.message || 'Your email has been verified.');
        setState('success');
      }).catch((error: unknown) => {
        if (!mounted) return;
        const invalid = error instanceof Error && error.message === 'invalid';
        setRetryable(!invalid);
        setMessage(invalid
          ? 'This link is invalid or expired. Sign in to the account you signed up with, then choose Resend email on your profile.'
          : 'Verification did not finish. Please try again.');
        setState('error');
      });
    };
    const subscription = AppState.addEventListener('change', confirmInForeground);
    confirmInForeground();
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [explicitConfirm, retryNonce, token]);

  // The link response never sets a flag or creates a session. A fresh profile
  // read can update only the actual signed-in account, even after a cold launch.
  const refreshed = useRef<{ token: string; userId: string } | null>(null);
  useEffect(() => {
    if (!explicitConfirm || state !== 'success' || confirmedToken.current !== token || status !== 'authenticated' || !user?.id) return;
    if (refreshed.current?.token === token && refreshed.current.userId === user.id) return;
    refreshed.current = { token, userId: user.id };
    void validateToken({ forceRefresh: true }).catch(() => false);
  }, [explicitConfirm, state, status, token, user?.id, validateToken]);

  useEffect(() => {
    if (explicitConfirm) return;
    if (!token) {
      verificationStartedRef.current = null;
      setState('error');
      setMessage('This verification link is missing a valid token. Request a new verification email before trying again.');
      return;
    }

    if (verificationStartedRef.current === retryNonce) return;
    verificationStartedRef.current = retryNonce;

    const verifyToken = async () => {
      setState('verifying');
      setRetryable(false);
      setMessage('Verifying your email address...');

      /*
        The same request `AuthLinkGate` already started for this link, not a
        second one: the gate spends the token the moment the link arrives, so
        verification survives this screen never mounting, or mounting twice.
        The gate also owns the "Email verified." toast.
      */
      const outcome = await spendEmailVerificationToken(token);
      if (outcome?.status === 'verified') {
        if (isAuthenticated) {
          await validateToken({ forceRefresh: true }).catch(() => false);
        }
        setState('success');
        setMessage(outcome.message);
        return;
      }

      setState('error');
      setRetryable(outcome?.status === 'failed' && outcome.retryable);
      setMessage(outcome?.message ?? 'Unable to verify email right now.');
      // A current session may be for a different account. Refresh it from the
      // server, but never use its status to infer the result of this link.
      if (isAuthenticated) {
        await validateToken({ forceRefresh: true }).catch(() => false);
      }
    };

    void verifyToken();
  }, [explicitConfirm, isAuthenticated, retryNonce, token, validateToken]);

  const renderMissingToken = () => (
    <View style={[styles.formInner, { backgroundColor: theme.colors.surface }]}>
      <View style={styles.stateBlock}>
        <AppText variant="title">Invalid verification link</AppText>
        <AppText variant="body" tone="muted">
          Open the original email link in your browser, or request a fresh verification email before continuing.
        </AppText>
        <Button
          title={isAuthenticated ? 'Open profile to resend' : 'Sign in to request a new link'}
          onPress={() => router.replace(destinationAfterVerification)}
          size="lg"
          fullWidth
          style={styles.primaryButton}
          textStyle={styles.primaryButtonText}
          testID="verify-email-login"
        />
      </View>
    </View>
  );

  const renderVerifying = () => (
    <View style={[styles.formInner, { backgroundColor: theme.colors.surface }]}>
      <View style={styles.stateBlock}>
        <MuseLoader size={20} />
        <AppText variant="title">Verifying email</AppText>
        <AppText variant="body" tone="muted">
          Keep this screen open while ARU confirms your email address.
        </AppText>
      </View>
    </View>
  );

  const renderSuccess = () => (
    <View style={[styles.formInner, { backgroundColor: theme.colors.surface }]}>
      <View style={styles.stateBlock}>
        <AppText variant="title">Email verified</AppText>
        <AppText variant="body" tone="muted">
          {message}
        </AppText>
        {isAuthenticated ? (
          <AppText variant="caption" tone="muted">Your current sign-in was not changed. If you verified a different address, sign in with that address separately.</AppText>
        ) : null}
        <Button
          title={isAuthenticated ? 'Continue in ARu' : 'Sign in'}
          disabled={status === 'loading'}
          onPress={() => router.replace(destinationAfterVerification)}
          fullWidth
          testID="verify-email-continue"
        />
      </View>
    </View>
  );

  const renderError = () => (
    <View style={[styles.formInner, { backgroundColor: theme.colors.surface }]}>
      <View style={styles.stateBlock}>
        <AppText variant="title">Verification unavailable</AppText>
        <View
          style={[
            styles.errorBox,
            { borderColor: theme.colors.danger, backgroundColor: theme.colors.surfaceAlt },
          ]}
        >
          <AppText variant="caption" tone="danger">
            {message}
          </AppText>
        </View>
        {retryable ? (
          <Button
            title="Try again"
            onPress={() => setRetryNonce((nonce) => nonce + 1)}
            size="lg"
            fullWidth
            style={styles.primaryButton}
            textStyle={styles.primaryButtonText}
            testID="verify-email-retry"
          />
        ) : null}
        <Button
          title="Back to login"
          onPress={goToLogin}
          size="lg"
          variant={retryable ? 'secondary' : 'primary'}
          fullWidth
          style={retryable ? undefined : styles.primaryButton}
          textStyle={styles.primaryButtonText}
          testID="verify-email-login"
        />
      </View>
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.bg }]}>
      <LinearGradient
        colors={bgGradient}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={accentGradient}
        start={{ x: 1, y: 0 }}
        end={{ x: 0, y: 0.6 }}
        style={StyleSheet.absoluteFill}
      />

      <KeyboardAwareFormScroll
        bottomOffset={tokens.spacing['2xl']}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 36 },
        ]}
      >
        <View style={styles.logoRow}>
          <Pressable
            onPress={goToLogin}
            style={({ pressed }) => [pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel="Back to login"
          >
            <AruMark size={36} />
          </Pressable>
        </View>

        <View style={styles.spacer} />

        <View style={styles.headlineBlock}>
          <AppText variant="captionBold" tone="primary" style={styles.kicker}>
            EMAIL VERIFICATION
          </AppText>
          <AppText variant="display">Confirm your email</AppText>
          <AppText variant="body" muted style={styles.subtitle}>
            Use the secure link from your email to finish verifying your ARU account.
          </AppText>
        </View>

        <View style={styles.formPanel}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.surfaceAlt }]} />
          <View style={[styles.formPanelBorder, { borderColor: theme.colors.border }]} />
          <View style={styles.gradientAccentLine} />
          {!token
            ? renderMissingToken()
            : state === 'success'
              ? renderSuccess()
              : state === 'error'
                ? renderError()
                : renderVerifying()}
        </View>
      </KeyboardAwareFormScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    justifyContent: 'flex-end',
  },
  logoRow: {
    alignSelf: 'flex-start',
  },
  spacer: {
    minHeight: 120,
  },
  headlineBlock: {
    marginBottom: 20,
  },
  kicker: {
    marginBottom: 8,
    letterSpacing: 3,
    textTransform: 'uppercase',
  },
  subtitle: {
    marginTop: 8,
  },
  formPanel: {
    borderRadius: 28,
    overflow: 'hidden',
    position: 'relative',
    marginTop: 4,
    shadowColor: tokens.colors.shadow,
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
  },
  formPanelBorder: {
    ...StyleSheet.absoluteFill,
    borderRadius: 28,
    borderWidth: 2,
  },
  gradientAccentLine: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: tokens.auth.gold,
    opacity: 0.7,
    zIndex: 2,
  },
  formInner: {
    paddingTop: 28,
    paddingBottom: 24,
    paddingHorizontal: 24,
  },
  stateBlock: {
    gap: tokens.spacing.lg,
  },
  errorBox: {
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    padding: tokens.spacing.md,
  },
  primaryButton: {
    marginTop: tokens.spacing.xl,
    shadowColor: tokens.colors.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 8,
  },
  primaryButtonText: {
    letterSpacing: 2.5,
    textTransform: 'uppercase',
  },
});
