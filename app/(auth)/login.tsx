import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { KeyboardAwareFormScroll } from '@/components/ui/KeyboardAwareFormScroll';
import { Redirect, router, useLocalSearchParams, useNavigation, type Href } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FloatingLabelInput } from '@/components/auth/FloatingLabelInput';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { PrimaryAuthButton } from '@/components/auth/PrimaryAuthButton';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { InlineNavLink } from '@/components/ui/InlineNavLink';
import AruMark from '@/src/brand/AruMark';
import { useAuth } from '@/src/auth/AuthContext';
import { isBrandAccount } from '@/src/auth/brandAccess';
import { useGoogleIdTokenRequest } from '@/src/auth/useGoogleIdTokenRequest';
import { useAuthFlowLock } from '@/src/auth/useAuthFlowLock';
import {
  AuthRequestError,
  getAuthErrorMessage,
  GoogleSignInError,
} from '@/src/auth/authErrors';
import {
  confirmEmailLoginCode,
  confirmDirectLoginCode,
  getLoginOptions,
  requestEmailLoginCode,
  setupPassword as setupAccountPassword,
  type LoginOptionsResponse,
} from '@/src/api/AuthApi';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { isValidEmail } from '@/src/utils/emailValidation';

const INVISIBLE_AUTH_SPACING_REGEX =
  /[\u00A0\u1680\u180E\u2000-\u200D\u202F\u205F\u2060\u3000\uFEFF]/g;
const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_SETUP_PURPOSE = 'PASSWORD_SETUP' as const;
const STAGGER_LOGO = 0;
const STAGGER_HEADLINE = 80;
const STAGGER_FORM = 200;

type LoginStep =
  | 'email'
  | 'password'
  | 'google-only'
  | 'code-login'
  | 'generic'
  | 'code'
  | 'password-setup'
  | 'setup-success';

function stripInvisibleAuthSpacing(value: string): string {
  return String(value ?? '').normalize('NFKC').replace(INVISIBLE_AUTH_SPACING_REGEX, '');
}

function getErrorMessage(error: unknown, fallback: string): string {
  // Check structured field-level errors from backend ValidationPipe
  const errors = (error as any)?.response?.data?.errors;
  if (Array.isArray(errors) && errors.length > 0) {
    const first = errors[0];
    const prop = (first?.property || '').toLowerCase();
    const msg = first?.messages?.[0] || first?.constraints?.[0];
    if (prop === 'email' || prop.endsWith('.email')) {
      return 'Please enter a valid email address (e.g. name@example.com).';
    }
    if (prop === 'password' || prop.endsWith('.password')) {
      return 'Password must be at least 12 characters.';
    }
    if (typeof msg === 'string' && msg.trim()) {
      return msg.trim();
    }
  }

  const candidates = [
    (error as any)?.response?.data?.message,
    (error as any)?.response?.data?.error,
    (error as any)?.message,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const trimmed = candidate.trim();
      if (
        trimmed.toLowerCase() === 'validation failed' ||
        trimmed.toLowerCase() === 'bad request'
      ) {
        return 'Please enter a valid email address (e.g. name@example.com).';
      }
      return trimmed;
    }
  }
  return fallback;
}

function isCredentialFailure(error: unknown) {
  const message = getErrorMessage(error, '').toLowerCase();
  return (
    message.includes('invalid') ||
    message.includes('credential') ||
    message.includes('password') ||
    message.includes('unauthorized') ||
    message.includes('not found')
  );
}

export default function LoginScreen() {
  const { theme } = useTheme();
  const { signIn, signInWithGoogle, status, sessionSettled, user } = useAuth();
  const toast = useToast();
  const params = useLocalSearchParams<{ reason?: string; next?: string }>();
  const insets = useSafeAreaInsets();

  /**
   * One auth action at a time. Every control below either runs THROUGH
   * `authFlow.run` (submissions) or THROUGH `authFlow.guard` (navigation), so
   * a second press during the Google account chooser does nothing instead of
   * quietly pushing a route behind it.
   */
  const authFlow = useAuthFlowLock();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loginStep, setLoginStep] = useState<LoginStep>('email');
  const [signInHelpExpanded, setSignInHelpExpanded] = useState(false);
  const [loginOptions, setLoginOptions] = useState<LoginOptionsResponse | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [flowError, setFlowError] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailCodeLoading, setEmailCodeLoading] = useState(false);
  const [directLoginSendLoading, setDirectLoginSendLoading] = useState(false);
  const [directLoginConfirmLoading, setDirectLoginConfirmLoading] = useState(false);
  const [passwordSetupToken, setPasswordSetupToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordSetupLoading, setPasswordSetupLoading] = useState(false);
  const [credentialFailures, setCredentialFailures] = useState<{ email: string; count: number }>({
    email: '',
    count: 0,
  });

  const googleTokenRequest = useGoogleIdTokenRequest({
    loginHint: stripInvisibleAuthSpacing(email).trim() || undefined,
  });

  const logoOpacity = useRef(new Animated.Value(0)).current;
  const headlineOpacity = useRef(new Animated.Value(0)).current;
  const headlineSlide = useRef(new Animated.Value(24)).current;
  const formOpacity = useRef(new Animated.Value(0)).current;
  const formSlide = useRef(new Animated.Value(36)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 500,
        delay: STAGGER_LOGO,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(headlineOpacity, {
        toValue: 1,
        duration: 500,
        delay: STAGGER_HEADLINE,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(headlineSlide, {
        toValue: 0,
        duration: 500,
        delay: STAGGER_HEADLINE,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(formOpacity, {
        toValue: 1,
        duration: 500,
        delay: STAGGER_FORM,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(formSlide, {
        toValue: 0,
        duration: 500,
        delay: STAGGER_FORM,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]).start();
  }, [formOpacity, formSlide, headlineOpacity, headlineSlide, logoOpacity]);

  const navigation = useNavigation();
  const nextPath = useMemo(() => {
    const next = typeof params.next === 'string' ? params.next : undefined;
    return next?.startsWith('/') && !next.startsWith('//') && !next.includes('\\') &&
      !/^\/(?:\(auth\)(?:\/|$)|login(?:[/?#]|$))/.test(next)
      ? next
      : '/(tabs)/me';
  }, [params.next]);

  const normalizedEmail = stripInvisibleAuthSpacing(email).trim().toLowerCase();
  const showAuthRequired = params.reason === 'auth_required';
  // The server gives every address the same sign-in options (it used to reveal
  // whether an account existed), so password setup is offered from the code
  // sign-in step rather than only when the server flagged the account.
  const canRequestPasswordSetup =
    Boolean(loginOptions?.methods.passwordSetupAvailable) || loginStep === 'code-login';
  const showGoogleAction =
    loginStep === 'email' ||
    loginStep === 'google-only' ||
    Boolean(loginOptions?.methods.google);
  const showSignupHint =
    credentialFailures.email === normalizedEmail && credentialFailures.count >= 3;

  const recordCredentialFailure = () => {
    setCredentialFailures((current) =>
      current.email === normalizedEmail
        ? { email: normalizedEmail, count: current.count + 1 }
        : { email: normalizedEmail, count: 1 },
    );
  };

  const resetProgressiveFlow = () => {
    setSignInHelpExpanded(false);
    setLoginStep('email');
    setLoginOptions(null);
    setPassword('');
    setPasswordError('');
    setFlowError('');
    setEmailCode('');
    setPasswordSetupToken('');
    setNewPassword('');
    setConfirmNewPassword('');
  };

  const continueWithEmail = async () => {
    if (!isValidEmail(normalizedEmail)) {
      setEmailError('Please enter a valid email address (e.g. name@example.com).');
      return;
    }

    setEmailError('');
    setPasswordError('');
    setFlowError('');
    setOptionsLoading(true);
    try {
      const options = await getLoginOptions(normalizedEmail);
      setLoginOptions(options);
      if (options.methods.password) {
        setLoginStep('password');
      } else if (options.methods.google || options.methods.passwordSetupAvailable) {
        if (await sendDirectLoginCode(normalizedEmail, options.requestId)) {
          setLoginStep('code-login');
        }
      } else {
        recordCredentialFailure();
        toast.error('Invalid credentials');
        setLoginStep('email');
      }
    } catch (error) {
      if (isCredentialFailure(error)) {
        recordCredentialFailure();
        toast.error('Invalid credentials');
      } else {
        setFlowError(getErrorMessage(error, 'Unable to check sign-in options. Try again.'));
      }
    } finally {
      setOptionsLoading(false);
    }
  };

  const sendDirectLoginCode = async (emailToUse: string, requestId?: string): Promise<boolean> => {
    setDirectLoginSendLoading(true);
    try {
      await requestEmailLoginCode({
        email: emailToUse,
        purpose: 'DIRECT_LOGIN',
        requestId,
      });
      if (!navigation.isFocused()) return false;
      setEmailCode('');
      toast.success("If there’s an account for this email, we’ll send a sign-in code.");
      return true;
    } catch (error) {
      if (!navigation.isFocused()) return false;
      const message = getErrorMessage(error, 'We could not send a sign-in code. Try again.');
      setFlowError(message);
      toast.error(message);
      return false;
    } finally {
      setDirectLoginSendLoading(false);
    }
  };

  // Every address now lands on the password step, so the code sign-in that
  // Google accounts were routed to automatically is offered from there.
  const startCodeLogin = async () => {
    setFlowError('');
    setPasswordError('');
    if (await sendDirectLoginCode(normalizedEmail, loginOptions?.requestId)) {
      setSignInHelpExpanded(false);
      setLoginStep('code-login');
    }
  };

  const confirmDirectLoginCodeFn = async () => {
    const code = emailCode.trim();
    if (!code) {
      setFlowError('Enter the code from your inbox.');
      return;
    }
    setFlowError('');
    setDirectLoginConfirmLoading(true);
    try {
      const result = await confirmDirectLoginCode(normalizedEmail, code);
      await signIn({ email: normalizedEmail, tokenPayload: result });
      toast.success('Welcome back!');
    } catch (error) {
      setFlowError(getErrorMessage(error, 'Invalid or expired code.'));
    } finally {
      setDirectLoginConfirmLoading(false);
    }
  };

  const submitPasswordLogin = async () => {
    const normalizedPassword = stripInvisibleAuthSpacing(password);
    let hasError = false;

    if (!isValidEmail(normalizedEmail)) {
      setEmailError('Please enter a valid email address (e.g. name@example.com).');
      hasError = true;
    } else {
      setEmailError('');
    }

    if (!normalizedPassword.trim()) {
      setPasswordError('Password is required.');
      hasError = true;
    } else {
      setPasswordError('');
    }

    if (hasError) return;

    setSubmitting(true);
    try {
      await signIn({ email: normalizedEmail, password: normalizedPassword });
      toast.success('Welcome back!');
    } catch (error) {
      const responseData = (error as any)?.response?.data;
      const structuredErrors =
        responseData &&
        typeof responseData.errors === 'object' &&
        responseData.errors !== null &&
        !Array.isArray(responseData.errors)
          ? (responseData.errors as Record<string, unknown>)
          : undefined;
      const structuredCode =
        typeof structuredErrors?.code === 'string' ? structuredErrors.code : undefined;

      if (
        structuredCode === 'LOGIN_TEMPORARILY_LOCKED' ||
        structuredCode === 'ACCOUNT_SUSPENDED_LOGIN_LOCKOUT'
      ) {
        // Progressive lockout: surface the backend wait/suspension guidance.
        const message =
          (typeof responseData?.message === 'string' && responseData.message) ||
          'Too many failed sign-in attempts. Try again later.';
        setFlowError(message);
        toast.error(message);
      } else {
        recordCredentialFailure();
        const attemptsRemaining =
          typeof structuredErrors?.attemptsRemaining === 'number'
            ? structuredErrors.attemptsRemaining
            : null;
        if (attemptsRemaining !== null && attemptsRemaining <= 5) {
          const warning =
            attemptsRemaining <= 1
              ? 'Invalid credentials — one more failed attempt will suspend this account.'
              : `Invalid credentials — ${attemptsRemaining} attempts remaining before this account is suspended.`;
          setFlowError(warning);
          toast.error(warning);
        } else {
          toast.error('Invalid credentials');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setFlowError('');
    setGoogleLoading(true);
    try {
      const idToken = await googleTokenRequest.requestGoogleIdToken({ intent: 'LOGIN' });
      await signInWithGoogle({ idToken, intent: 'LOGIN' });
      toast.success('Welcome back!');
    } catch (error) {
      // Backing out of the Google sheet is a decision, not a failure. Toasting
      // it just nags someone who already knows what they did.
      if (error instanceof GoogleSignInError && error.reason === 'cancelled') {
        return;
      }

      // No ARU account for this Google email. The API refuses to create one
      // from the login screen on purpose — an account needs a type and current
      // legal acceptances — so hand the user to signup instead of showing them
      // a dead end they cannot resolve from here.
      if (error instanceof AuthRequestError && error.code === 'GOOGLE_NO_ACCOUNT') {
        toast.info("No ARU account for that Google email yet — let's get you signed up.");
        router.replace('/(auth)/signup');
        return;
      }

      toast.error(getAuthErrorMessage(error));
    } finally {
      setGoogleLoading(false);
    }
  };

  const requestPasswordSetupCode = async () => {
    if (!isValidEmail(normalizedEmail)) {
      setEmailError('Please enter a valid email address (e.g. name@example.com).');
      return;
    }

    setEmailError('');
    setFlowError('');
    setEmailCodeLoading(true);
    try {
      await requestEmailLoginCode({
        email: normalizedEmail,
        purpose: PASSWORD_SETUP_PURPOSE,
        requestId: loginOptions?.requestId,
      });
      setEmailCode('');
      setLoginStep('code');
      toast.success('If eligible, a password setup code has been sent.');
    } catch (error) {
      setFlowError(getErrorMessage(error, 'Unable to send a password setup code.'));
    } finally {
      setEmailCodeLoading(false);
    }
  };

  const confirmPasswordSetupCode = async () => {
    const code = emailCode.trim();
    if (!code) {
      setFlowError('Enter the verification code from your email.');
      return;
    }

    setFlowError('');
    setEmailCodeLoading(true);
    try {
      const result = await confirmEmailLoginCode({
        email: normalizedEmail,
        code,
        purpose: PASSWORD_SETUP_PURPOSE,
      });
      setPasswordSetupToken(result.passwordSetupToken);
      setEmailCode('');
      setLoginStep('password-setup');
    } catch (error) {
      setFlowError(getErrorMessage(error, 'Invalid or expired verification code.'));
    } finally {
      setEmailCodeLoading(false);
    }
  };

  const submitPasswordSetup = async () => {
    setFlowError('');
    if (!passwordSetupToken) {
      setFlowError('Your password setup session expired. Request a new code.');
      setLoginStep('code');
      return;
    }
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setFlowError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters.`);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setFlowError('Passwords do not match.');
      return;
    }

    setPasswordSetupLoading(true);
    try {
      await setupAccountPassword({
        passwordSetupToken,
        newPassword,
      });
      setPasswordSetupToken('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPassword('');
      setLoginStep('setup-success');
      toast.success('Password created. Sign in with your new password.');
    } catch (error) {
      setFlowError(getErrorMessage(error, 'Unable to create your password.'));
    } finally {
      setPasswordSetupLoading(false);
    }
  };

  const bgGradient = [theme.colors.bg, theme.colors.bg, theme.colors.bg] as const;
  const accentGradient = [theme.colors.surface, theme.colors.surfaceAlt, theme.colors.surface] as const;

  if (status === 'loading' || (status === 'authenticated' && !sessionSettled)) return null;
  if (status === 'authenticated' && user) {
    const destination = isBrandAccount(user) && nextPath.split('?')[0] === '/(tabs)/me'
      ? '/catalog'
      : nextPath;
    return <Redirect href={destination as Href} />;
  }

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
          { paddingTop: insets.top + tokens.spacing.lg, paddingBottom: insets.bottom + tokens.spacing['3xl'] },
        ]}
      >
        <Animated.View style={[styles.logoRow, { opacity: logoOpacity }]}>
          <Pressable
            onPress={authFlow.guard(() => router.replace('/'))}
            disabled={authFlow.busy}
            style={({ pressed }) => [
              pressed && { opacity: 0.7 },
              authFlow.busy && styles.linkBlocked,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Go to home"
            accessibilityState={{ disabled: authFlow.busy }}
          >
            <AruMark size={36} />
          </Pressable>
        </Animated.View>

        <Animated.View
          style={[
            styles.headlineBlock,
            { opacity: headlineOpacity, transform: [{ translateY: headlineSlide }] },
          ]}
        >
          <AppText variant="caption" tone="primary" style={styles.editorialTag}>
            FASHION SOCIAL
          </AppText>
          <AppText variant="display">
            Welcome{'\n'}
            Back.
          </AppText>
          <AppText variant="subtitle" tone="muted" style={styles.tagline}>
            Use the email you signed up with.
          </AppText>
        </Animated.View>

        <Animated.View
          style={[
            styles.formPanel,
            { opacity: formOpacity, transform: [{ translateY: formSlide }] },
          ]}
        >
          <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.surfaceAlt }]} />
          <View style={[styles.formPanelBorder, { borderColor: theme.colors.border }]} />
          <View style={styles.goldAccentLine} />

          <View style={[styles.formInner, { backgroundColor: theme.colors.surface }]}>
            {showAuthRequired ? (
              <View style={styles.notice}>
                <AppText style={styles.noticeText}>Please sign in to continue</AppText>
              </View>
            ) : null}

            <View style={styles.fieldsContainer}>
              <FloatingLabelInput
                label="Email"
                placeholder="Email"
                hideLabel
                icon="@"
                value={email}
                onChangeText={(value) => {
                  setEmail(stripInvisibleAuthSpacing(value));
                  setEmailError('');
                  if (loginStep !== 'email') {
                    resetProgressiveFlow();
                  }
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                error={emailError}
                testID="login-email-input"
              />

              {loginStep === 'password' ? (
                <FloatingLabelInput
                  label="Password"
                  placeholder="Password"
                  hideLabel
                  icon="*"
                  value={password}
                  onChangeText={(value) => {
                    setPassword(stripInvisibleAuthSpacing(value));
                    setPasswordError('');
                  }}
                  isPassword
                  error={passwordError}
                  testID="login-password-input"
                />
              ) : null}
            </View>

            {loginStep === 'google-only' ? (
              <View style={styles.statePanel}>
                <AppText variant="bodyBold">This account uses Google sign-in.</AppText>
                <AppText variant="caption" tone="muted" style={styles.statePanelText}>
                  Continue with Google, or verify your email to create an ARU password.
                </AppText>
              </View>
            ) : null}

            {loginStep === 'code-login' ? (
              <View style={styles.inlineFlow}>
                <AppText variant="bodyBold">Enter your sign-in code</AppText>
                <AppText variant="caption" tone="muted">
                  If there’s an account for this email, we’ll send a sign-in code.
                </AppText>
                <FloatingLabelInput
                  label="Verification Code"
                  value={emailCode}
                  onChangeText={(value) => {
                    setEmailCode(value);
                    setFlowError('');
                  }}
                  keyboardType="numeric"
                  isPassword
                  testID="direct-login-code-input"
                />
                <View style={styles.inlineActions}>
                  <Button
                    title="Verify code"
                    onPress={() => authFlow.run('login-code-confirm', confirmDirectLoginCodeFn)}
                    loading={directLoginConfirmLoading}
                    disabled={authFlow.busy || directLoginConfirmLoading || directLoginSendLoading}
                    fullWidth
                  />
                  <Button
                    title="Resend code"
                    variant="outline"
                    onPress={() =>
                      authFlow.run('login-code-send', async () => {
                        await sendDirectLoginCode(normalizedEmail, loginOptions?.requestId);
                      })
                    }
                    loading={directLoginSendLoading}
                    disabled={authFlow.busy || directLoginConfirmLoading || directLoginSendLoading}
                    fullWidth
                  />
                </View>
              </View>
            ) : null}

            {loginStep === 'code' ? (
              <View style={styles.inlineFlow}>
                <AppText variant="bodyBold">Enter your email code</AppText>
                <AppText variant="caption" tone="muted">
                  Use the code sent to your inbox to create your first password.
                </AppText>
                <FloatingLabelInput
                  label="Verification Code"
                  value={emailCode}
                  onChangeText={(value) => {
                    setEmailCode(value);
                    setFlowError('');
                  }}
                  keyboardType="numeric"
                  isPassword
                  testID="password-setup-code-input"
                />
                <View style={styles.inlineActions}>
                  <Button
                    title="Verify code"
                    onPress={() => authFlow.run('password-setup-confirm', confirmPasswordSetupCode)}
                    loading={emailCodeLoading}
                    disabled={authFlow.busy || emailCodeLoading}
                    fullWidth
                  />
                  <Button
                    title="Resend code"
                    variant="outline"
                    onPress={() => authFlow.run('password-setup-request', requestPasswordSetupCode)}
                    disabled={authFlow.busy || emailCodeLoading}
                    fullWidth
                  />
                </View>
              </View>
            ) : null}

            {loginStep === 'password-setup' ? (
              <View style={styles.inlineFlow}>
                <AppText variant="bodyBold">Create your password</AppText>
                <AppText variant="caption" tone="muted">
                  This creates your first ARU password. You will sign in after it is saved.
                </AppText>
                <FloatingLabelInput
                  label="New Password"
                  value={newPassword}
                  onChangeText={(value) => {
                    setNewPassword(value);
                    setFlowError('');
                  }}
                  isPassword
                  testID="password-setup-new-password-input"
                />
                <FloatingLabelInput
                  label="Confirm Password"
                  value={confirmNewPassword}
                  onChangeText={(value) => {
                    setConfirmNewPassword(value);
                    setFlowError('');
                  }}
                  isPassword
                  testID="password-setup-confirm-password-input"
                />
                <AppText variant="caption" tone="muted">
                  Use at least {PASSWORD_MIN_LENGTH} characters.
                </AppText>
                <PrimaryAuthButton
                  title="CREATE PASSWORD"
                  onPress={() => authFlow.run('password-setup-submit', submitPasswordSetup)}
                  loading={passwordSetupLoading}
                  disabled={authFlow.busy || passwordSetupLoading}
                />
              </View>
            ) : null}

            {loginStep === 'setup-success' ? (
              <View style={styles.successPanel}>
                <AppText variant="bodyBold">Password created</AppText>
                <AppText variant="caption" tone="muted" style={styles.statePanelText}>
                  Sign in with your email and new password, or continue with Google.
                </AppText>
                <Button
                  title="Back to sign in"
                  variant="outline"
                  onPress={() => {
                    setLoginOptions({
                      requestId: '',
                      methods: {
                        password: true,
                        google: Boolean(loginOptions?.methods.google),
                        passwordSetupAvailable: false,
                      },
                      message: '',
                    });
                    setLoginStep('password');
                  }}
                  fullWidth
                />
              </View>
            ) : null}

            {flowError ? (
              <View style={styles.errorPanel}>
                <AppText variant="caption" tone="danger">
                  {flowError}
                </AppText>
              </View>
            ) : null}

            {loginStep === 'password' ? (
              /*
                A link, drawn as one: the shared single-line link primitive.

                This was a ghost Button aligned to the right with no width of
                its own. On Android its wrapping label measured against nothing
                and the button grew taller than the screen — invisible, because
                its label was centred far below the fold — pushing SIGN IN, the
                Google button and "Create an account" out of reach, and turning
                every tap on the apparently empty card into "Forgot password".
              */
              <InlineNavLink
                label="Forgot password?"
                wrap
                onPress={authFlow.guard(() =>
                  drillDownPush({
                    pathname: '/forgot-password',
                    params: { email: normalizedEmail },
                  }),
                )}
                disabled={authFlow.busy}
                style={styles.forgotBtn}
              />
            ) : null}

            {loginStep === 'email' ? (
              <View style={styles.primaryAction}>
                <PrimaryAuthButton
                  title="CONTINUE"
                  onPress={() => authFlow.run('email-continue', continueWithEmail)}
                  loading={optionsLoading}
                  disabled={authFlow.busy || optionsLoading}
                />
              </View>
            ) : null}

            {loginStep === 'password' ? (
              <View style={styles.primaryAction}>
                <PrimaryAuthButton
                  title="SIGN IN"
                  onPress={() => authFlow.run('password-login', submitPasswordLogin)}
                  loading={submitting}
                  disabled={authFlow.busy || submitting}
                />
              </View>
            ) : null}

            {loginStep === 'password' ? (
              <View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: signInHelpExpanded }}
                  onPress={() => setSignInHelpExpanded((expanded) => !expanded)}
                  style={styles.forgotBtn}
                >
                  <AppText variant="captionBold" tone="primary">Trouble signing in?</AppText>
                </Pressable>
                {signInHelpExpanded ? (
                  <InlineNavLink
                    label="Email me a code"
                    wrap
                    onPress={() => authFlow.run('login-code-send', startCodeLogin)}
                    disabled={authFlow.busy || directLoginSendLoading}
                    style={styles.forgotBtn}
                  />
                ) : null}
              </View>
            ) : null}

            {showGoogleAction ? (
              <View style={styles.googleAction}>
                <GoogleSignInButton
                  onPress={() => authFlow.run('google', handleGoogleSignIn)}
                  loading={googleLoading}
                  disabled={authFlow.busy && !googleLoading}
                  testID="login-google-button"
                />
                {/*
                  Not dev-gated. This hint used to be, which meant the one build
                  shape with no console and no Metro log was also the one that
                  said nothing — a release build just failed with a generic
                  "try again in a moment" for a fault no retry can clear.
                */}
                {!googleTokenRequest.configured ? (
                  <AppText variant="caption" tone="warning" style={styles.googleConfigText}>
                    Google sign-in isn&apos;t available in this version of the app.
                    {__DEV__ ? ' Set EXPO_PUBLIC_GOOGLE_*_CLIENT_ID and restart Metro.' : ''}
                  </AppText>
                ) : null}
              </View>
            ) : null}

            {showSignupHint ? (
              <View style={styles.signupHint}>
                <AppText variant="captionRegular" tone="muted">
                  New here?{' '}
                </AppText>
                <Pressable
                  onPress={authFlow.guard(() =>
                    drillDownPush({ pathname: '/(auth)/signup', params: { next: nextPath } }),
                  )}
                  disabled={authFlow.busy}
                  style={authFlow.busy ? styles.linkBlocked : undefined}
                  accessibilityRole="button"
                  accessibilityLabel="Create an account"
                  accessibilityState={{ disabled: authFlow.busy }}
                >
                  <AppText variant="captionBold" tone="primary">
                    Create an account.
                  </AppText>
                </Pressable>
              </View>
            ) : null}

            {canRequestPasswordSetup &&
            loginStep !== 'code' &&
            loginStep !== 'password-setup' &&
            loginStep !== 'setup-success' ? (
              <Button
                title="Create a password with email code"
                variant="outline"
                onPress={() => authFlow.run('password-setup-request', requestPasswordSetupCode)}
                loading={emailCodeLoading}
                disabled={authFlow.busy || emailCodeLoading}
                fullWidth
                style={styles.passwordSetupButton}
              />
            ) : null}

            <View style={styles.footerRow}>
              <AppText variant="body" tone="muted">
                New to ARU?
              </AppText>
              <Pressable
                onPress={authFlow.guard(() =>
                  drillDownPush({ pathname: '/(auth)/signup', params: { next: nextPath } }),
                )}
                disabled={authFlow.busy}
                style={authFlow.busy ? styles.linkBlocked : undefined}
                accessibilityRole="button"
                accessibilityLabel="Create account"
                accessibilityState={{ disabled: authFlow.busy }}
              >
                <AppText variant="bodyBold" tone="primary" style={styles.footerLink}>
                  {'  '}CREATE ACCOUNT
                </AppText>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </KeyboardAwareFormScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: tokens.spacing.xl,
    justifyContent: 'flex-start',
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: tokens.spacing['3xl'],
  },
  headlineBlock: { marginBottom: tokens.spacing.xl },
  editorialTag: {
    letterSpacing: 3,
    textTransform: 'uppercase',
    marginBottom: tokens.spacing.sm,
  },
  tagline: {
    marginTop: tokens.spacing.sm,
  },
  formPanel: {
    borderRadius: tokens.radius.xl,
    overflow: 'hidden',
    position: 'relative',
    marginTop: tokens.spacing.xs,
    shadowColor: tokens.colors.shadow,
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
  },
  formPanelBorder: {
    ...StyleSheet.absoluteFill,
    borderRadius: tokens.radius.xl,
    borderWidth: 2,
  },
  goldAccentLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: tokens.auth.gold,
    borderTopLeftRadius: tokens.radius.xl,
    borderTopRightRadius: tokens.radius.xl,
    zIndex: 2,
  },
  formInner: {
    paddingVertical: tokens.spacing.xl2,
    paddingHorizontal: tokens.spacing.xl,
  },
  notice: {
    paddingVertical: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.lg,
    backgroundColor: tokens.auth.plate,
    borderRadius: tokens.radius.md,
    borderWidth: 2,
    borderColor: tokens.auth.edge,
    marginBottom: tokens.spacing.xl2,
  },
  noticeText: {
    color: tokens.auth.gold,
    fontSize: tokens.typography.caption.size,
    fontWeight: '600',
    textAlign: 'center',
  },
  fieldsContainer: {
    gap: tokens.spacing.xs,
  },
  statePanel: {
    marginTop: tokens.spacing.lg,
    gap: tokens.spacing.xs,
    padding: tokens.spacing.lg,
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    borderColor: tokens.auth.noticeGoldBorder,
    backgroundColor: tokens.auth.noticeGoldFill,
  },
  statePanelText: {
    lineHeight: 19,
  },
  inlineFlow: {
    marginTop: tokens.spacing.lg,
    gap: tokens.spacing.md,
    padding: tokens.spacing.lg,
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    borderColor: tokens.auth.noticeInfoBorder,
    backgroundColor: tokens.auth.noticeInfoFill,
  },
  inlineActions: {
    gap: tokens.spacing.sm,
  },
  successPanel: {
    marginTop: tokens.spacing.lg,
    gap: tokens.spacing.md,
    padding: tokens.spacing.lg,
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    borderColor: tokens.auth.noticeSuccessBorder,
    backgroundColor: tokens.auth.noticeSuccessFill,
  },
  errorPanel: {
    marginTop: tokens.spacing.md,
    padding: tokens.spacing.md,
    borderRadius: tokens.radius.md,
    borderWidth: 2,
    borderColor: tokens.auth.noticeDangerBorder,
    backgroundColor: tokens.auth.noticeDangerFill,
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    maxWidth: '100%',
    marginTop: tokens.spacing.xs,
    paddingVertical: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.xs,
  },
  primaryAction: {
    marginTop: tokens.spacing.sm,
  },
  googleAction: {
    marginTop: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  googleConfigText: {
    textAlign: 'center',
  },
  signupHint: {
    marginTop: tokens.spacing.md,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  passwordSetupButton: {
    marginTop: tokens.spacing.md,
  },
  footerRow: {
    marginTop: tokens.spacing['2xl'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  /**
   * Held while another auth action owns the flow lock. Dimming is the visible
   * half of the guard: `authFlow.guard` already refuses the press, and this is
   * what tells someone why before they make it.
   */
  linkBlocked: {
    opacity: 0.4,
  },
  footerLink: {
    letterSpacing: 0.5,
  },
});
