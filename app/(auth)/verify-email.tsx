import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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

type VerifyEmailState = 'confirm' | 'verifying' | 'success' | 'error';

const SUCCESS_REDIRECT_DELAY_MS = 1_200;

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
  const activeToken = useRef(token);
  activeToken.current = token;

  const [state, setState] = useState<VerifyEmailState>(explicitConfirm ? 'confirm' : 'verifying');
  const [confirmedAccount, setConfirmedAccount] = useState<string | null>(null);
  const submission = useRef(false);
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

  const confirmByButton = async () => {
    if (!token || submission.current || status === 'loading') return;
    submission.current = true;
    const actor = isAuthenticated ? user?.id : undefined;
    setState('verifying');
    setRetryable(false);
    setConfirmedAccount(null);
    try {
      const result = await confirmEmailFromAppLink(token, actor);
      if (activeToken.current !== token) return;
      if (actor && result.accountMatches) {
        const refreshed = await validateToken({ forceRefresh: true }).catch(() => false);
        if (activeToken.current !== token) return;
        if (refreshed) setConfirmedAccount(actor);
      }
      setMessage(result.message || 'Your email has been verified.');
      setState('success');
    } catch (error) {
      if (activeToken.current !== token) return;
      setRetryable(!(error instanceof Error) || error.message !== 'invalid');
      setMessage(error instanceof Error && error.message === 'invalid'
        ? 'This link is invalid or expired. Request a new verification email to continue.'
        : 'Verification did not finish. Please try again.');
      setState('error');
    } finally {
      submission.current = false;
    }
  };

  // New HTTPS links must never enter the legacy eager verification path.
  useEffect(() => {
    if (explicitConfirm) {
      setState(token ? 'confirm' : 'error');
      setMessage(token ? '' : 'Open the original link in your browser or request a new verification email.');
      setConfirmedAccount(null);
    }
  }, [explicitConfirm, token]);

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
          title="Back to login"
          onPress={goToLogin}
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

  /**
   * Verification is the last step, not a checkpoint.
   *
   * The screen used to end on a "Go to profile" button, which asks the person
   * to confirm something they already confirmed by tapping the link in their
   * email. There is no decision to make here and no other destination, so the
   * app takes them there itself.
   *
   * The short pause is deliberate: the confirmation has to be readable, or the
   * screen flashes and the user cannot tell whether it worked.
   */
  useEffect(() => {
    if (state !== 'success' || (explicitConfirm && (status === 'loading' || (isAuthenticated && confirmedAccount !== user?.id)))) return;
    const timer = setTimeout(() => {
      router.replace(destinationAfterVerification);
    }, SUCCESS_REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [confirmedAccount, explicitConfirm, isAuthenticated, state, status, user?.id, destinationAfterVerification]);

  const renderConfirm = () => (
    <View style={[styles.formInner, { backgroundColor: theme.colors.surface }]}>
      <View style={styles.stateBlock}>
        <AppText variant="title">Verify your email</AppText>
        <AppText variant="body" tone="muted">Confirm the email address on this link.</AppText>
        <Button title="Verify email" disabled={status === 'loading'} onPress={() => void confirmByButton()} fullWidth />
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
        {explicitConfirm && isAuthenticated && confirmedAccount !== user?.id ? (
          <>
            <AppText variant="caption" tone="muted">Your current sign-in was not changed.</AppText>
            <Button title="Back to ARu" onPress={goToLogin} fullWidth />
          </>
        ) : <View style={styles.successHandoff}>
          <MuseLoader size={20} />
          <AppText variant="caption" tone="muted">
            {isAuthenticated ? 'Taking you to your profile…' : 'Sign in to continue. Taking you there…'}
          </AppText>
        </View>}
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
            onPress={() => explicitConfirm ? void confirmByButton() : setRetryNonce((nonce) => nonce + 1)}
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
            : state === 'confirm'
              ? renderConfirm()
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
  successHandoff: {
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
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
