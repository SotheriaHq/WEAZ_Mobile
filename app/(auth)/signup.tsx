/**
 * Signup Screen — REDESIGNED
 *
 * Fashion + Social Fusion:
 * - Same editorial background variant (alt image) for visual continuity with Login
 * - Shared glass panel architecture
 * - AccountTypeSelector (Shopper vs Brand) with spring-animated cards
 * - Brand field reveal — smooth height animation, not a jarring reflow
 * - FloatingLabelInput across all fields
 * - Premium checkbox for Terms (emoji-based)
 * - Gold gradient CTA for Brand, Purple for Shopper
 * - Staggered entrance with same timing curve as Login
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, LayoutAnimation, Platform, Pressable, StyleSheet, UIManager, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { KeyboardAwareFormScroll } from '@/components/ui/KeyboardAwareFormScroll';
import { router, useLocalSearchParams } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/src/theme/ThemeProvider';
import { tokens } from '@/src/styles/tokens';
import { useAuth } from '@/src/auth/AuthContext';
import { useToast } from '@/src/toast/ToastContext';
import AruMark from '@/src/brand/AruMark';
import { FloatingLabelInput } from '@/components/auth/FloatingLabelInput';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { AccountTypeSelector } from '@/components/auth/AccountTypeSelector';
import { PrimaryAuthButton } from '@/components/auth/PrimaryAuthButton';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { WiezLiquidGlass } from '@/components/ui/WiezLiquidGlass';
import { useGoogleIdTokenRequest } from '@/src/auth/useGoogleIdTokenRequest';
import { useAuthFlowLock } from '@/src/auth/useAuthFlowLock';
import {
  AuthRequestError,
  getAuthErrorMessage,
  GoogleSignInError,
} from '@/src/auth/authErrors';
import {
  getRequiredLegalAcceptances,
  LEGAL_SIGNUP_DOCUMENT_KEYS,
} from '@/src/api/LegalApi';
import { isValidEmail } from '@/src/utils/emailValidation';
import { getSignupPersonNameError } from '@/src/utils/personName';

// Enable LayoutAnimation on Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type UserType = 'REGULAR' | 'BRAND' | null;

const PASSWORD_MIN_LENGTH = 12;

const SIGNUP_FIELD_BY_API_PROPERTY: Readonly<Record<string, string>> = {
  type: 'userType',
  firstName: 'firstName',
  lastName: 'lastName',
  brandFullName: 'brandName',
  email: 'email',
  password: 'password',
};

function getSignupFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof AuthRequestError)) return {};
  return Object.fromEntries(
    Object.entries(error.fieldErrors).flatMap(([property, message]) => {
      const field = SIGNUP_FIELD_BY_API_PROPERTY[property];
      return field ? [[field, message]] : [];
    }),
  );
}

function clearError(
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>,
  key: string,
) {
  setErrors((current) => {
    if (!current[key]) return current;
    const next = { ...current };
    delete next[key];
    return next;
  });
}

export default function SignupScreen() {
  const { theme, scheme } = useTheme();
  const isDark = scheme === 'dark';
  const { signUp, signInWithGoogle, status } = useAuth();
  const toast = useToast();
  const params = useLocalSearchParams<{ next?: string }>();
  const insets = useSafeAreaInsets();

  const [userType, setUserType] = useState<UserType>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const googleTokenRequest = useGoogleIdTokenRequest();

  /** Same app-wide exclusion the login screen uses — see `authFlowLock.ts`. */
  const authFlow = useAuthFlowLock();

  // Field errors
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Staggered entrance
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const headlineOpacity = useRef(new Animated.Value(0)).current;
  const headlineSlide = useRef(new Animated.Value(30)).current;
  const formOpacity = useRef(new Animated.Value(0)).current;
  const formSlide = useRef(new Animated.Value(40)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 600,
        delay: 0,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(headlineOpacity, {
        toValue: 1,
        duration: 600,
        delay: 80,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(headlineSlide, {
        toValue: 0,
        duration: 600,
        delay: 80,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(formOpacity, {
        toValue: 1,
        duration: 600,
        delay: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(formSlide, {
        toValue: 0,
        duration: 600,
        delay: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]).start();
  }, []);

  // Brand name field animated reveal
  const brandReveal = useRef(new Animated.Value(0)).current;
  const prevUserType = useRef<UserType>(null);

  useEffect(() => {
    if (userType === prevUserType.current) return;
    prevUserType.current = userType;

    LayoutAnimation.configureNext(
      LayoutAnimation.create(280, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity)
    );

    Animated.timing(brandReveal, {
      toValue: userType === 'BRAND' ? 1 : 0,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    }).start();
  }, [userType]);

  const nextPath = useMemo(() => {
    const next = typeof params.next === 'string' ? params.next : undefined;
    return next || '/(tabs)/me';
  }, [params.next]);

  // Route the instant the session is established (signUp/Google resolve only
  // after the auth context has set the token + user), so the destination paints
  // its own skeleton immediately and the welcome toast lands over it — instead
  // of leaving the user on the signup form waiting for a status-driven effect.
  const signupMounted = useRef(false);
  useEffect(() => {
    signupMounted.current = true;
    return () => { signupMounted.current = false; };
  }, []);

  const navigateAfterAuth = useCallback((submittedType: Exclude<UserType, null>) => {
    if (!signupMounted.current) return;
    router.replace(submittedType === 'BRAND' ? '/catalog' : '/(tabs)/me');
  }, []);

  const onSubmit = async () => {
    const newErrors: Record<string, string> = {};
    const trimmedFirstName = firstName.trim().normalize('NFC');
    const trimmedLastName = lastName.trim().normalize('NFC');
    const trimmedBrandName = brandName.trim();
    const trimmedEmail = email.trim();
    const trimmedPassword = password;
    const trimmedConfirmPassword = confirmPassword;

    if (!userType) {
      newErrors.userType = 'Choose an account type.';
    }
    const firstNameError = getSignupPersonNameError('First name', trimmedFirstName);
    const lastNameError = getSignupPersonNameError('Last name', trimmedLastName);
    if (firstNameError) newErrors.firstName = firstNameError;
    if (lastNameError) newErrors.lastName = lastNameError;
    if (userType === 'BRAND' && trimmedBrandName.length < 2) {
      newErrors.brandName = 'Brand name must be at least 2 characters.';
    }
    if (!isValidEmail(trimmedEmail)) {
      newErrors.email = 'Please enter a valid email address (e.g. name@example.com).';
    }
    if (trimmedPassword.length < PASSWORD_MIN_LENGTH) {
      newErrors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
    } else if (/\s/.test(trimmedPassword)) {
      newErrors.password = 'Password cannot contain spaces';
    }
    if (!trimmedConfirmPassword) {
      newErrors.confirmPassword = 'Please confirm your password.';
    } else if (trimmedPassword !== trimmedConfirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match.';
    }

    if (!acceptedTerms) {
      newErrors.acceptedTerms = 'Accept the Terms and Privacy Policy to continue.';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    const submittedType = userType ?? 'REGULAR';
    setErrors({});
    setSubmitting(true);
    try {
      const legalAcceptances = await getRequiredLegalAcceptances(
        LEGAL_SIGNUP_DOCUMENT_KEYS,
      );
      const outcome = await signUp({
        firstName: trimmedFirstName,
        lastName: trimmedLastName,
        email: trimmedEmail,
        password: trimmedPassword,
        type: submittedType,
        ...(submittedType === 'BRAND' ? { brandFullName: trimmedBrandName } : {}),
        legalAcceptances,
      });
      if (!signupMounted.current) return;
      showSignupDelivery(outcome.deliveryStatus);
      if (outcome.signInRequired) {
        toast.success('Account created. Please sign in to continue.');
        router.replace('/(auth)/login');
        return;
      }
      navigateAfterAuth(submittedType);
      toast.success('Welcome to ARU! 🎉');
    } catch (e: any) {
      const message =
        typeof e?.message === 'string' ? e.message : 'Signup failed. Please try again.';
      const serverErrors = getSignupFieldErrors(e);
      if (Object.keys(serverErrors).length > 0) {
        setErrors((current) => ({ ...current, ...serverErrors }));
      } else if (/email/i.test(message)) {
        setErrors((current) => ({ ...current, email: message }));
      } else if (/password/i.test(message)) {
        setErrors((current) => ({ ...current, password: message }));
      }
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const showSignupDelivery = (deliveryStatus?: string) => {
    if (deliveryStatus === 'QUEUED') {
      toast.info('Verification email queued. Check your inbox in a moment.');
    } else if (deliveryStatus === 'FAILED' || deliveryStatus === 'SUPPRESSED' || deliveryStatus === 'SKIPPED') {
      toast.info('Verification email was not sent. You can request another link after signing in.');
    }
  };

  const onGoogleSignup = async () => {
    const newErrors: Record<string, string> = {};
    const trimmedBrandName = brandName.trim();

    if (!userType) {
      newErrors.userType = 'Choose an account type.';
    }
    if (userType === 'BRAND' && trimmedBrandName.length < 2) {
      newErrors.brandName = 'Brand name must be at least 2 characters.';
    }
    if (!acceptedTerms) {
      newErrors.acceptedTerms = 'Accept the Terms and Privacy Policy to continue.';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    const submittedType = userType ?? 'REGULAR';
    setErrors({});
    setGoogleSubmitting(true);
    try {
      const idToken = await googleTokenRequest.requestGoogleIdToken({
        intent: 'SIGNUP',
        type: submittedType,
        ...(submittedType === 'BRAND' ? { brandFullName: trimmedBrandName } : {}),
      });
      const legalAcceptances = await getRequiredLegalAcceptances(
        LEGAL_SIGNUP_DOCUMENT_KEYS,
      );
      const outcome = await signInWithGoogle({
        idToken,
        intent: 'SIGNUP',
        type: submittedType,
        ...(submittedType === 'BRAND' ? { brandFullName: trimmedBrandName } : {}),
        legalAcceptances,
      });
      if (!signupMounted.current) return;
      showSignupDelivery(outcome.deliveryStatus);
      if (outcome.signInRequired) {
        toast.success('Account created. Please sign in to continue.');
        router.replace('/(auth)/login');
        return;
      }
      navigateAfterAuth(submittedType);
      toast.success('Welcome to ARU!');
    } catch (error) {
      // Backing out of the Google sheet is a decision, not a failure.
      if (error instanceof GoogleSignInError && error.reason === 'cancelled') {
        return;
      }

      // The mirror of login's `GOOGLE_NO_ACCOUNT`: this email already has an
      // ARU account, and signup will never quietly log into it. Send them to
      // the screen that can actually get them in.
      if (error instanceof AuthRequestError && error.code === 'EMAIL_ALREADY_EXISTS') {
        toast.info('That email already has an ARU account — log in to continue.');
        router.replace('/(auth)/login');
        return;
      }

      toast.error(getAuthErrorMessage(error));
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const isBrand = userType === 'BRAND';
  const ctaTitle = isBrand ? 'CREATE BRAND' : 'JOIN ARU';

  // Theme-derived colors
  const bgGradient = [theme.colors.bg, theme.colors.bg, theme.colors.bg] as const;
  const accentGradient = [theme.colors.surface, theme.colors.surfaceAlt, theme.colors.surface] as const;

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.bg }]}>
      {/* ── Theme-adaptive gradient background ── */}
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
          {
            paddingTop: insets.top + tokens.spacing.lg,
            // Floor the inset before padding on top of it. Android edge-to-edge
            // with gesture nav reports a bottom inset of ~16 while the swipe
            // handle occupies more than that, so `insets.bottom + 3xl` left the
            // "SIGN IN" link sitting in the gesture strip — tappable in theory,
            // swipe-to-home in practice.
            paddingBottom: Math.max(insets.bottom, tokens.spacing.xl) + tokens.spacing['3xl'],
          },
        ]}
      >
        {/* ── Logo — icon only, top left ── */}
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

        {/* ── Editorial Headline ── */}
        <Animated.View
          style={[
            styles.headlineBlock,
            {
              opacity: headlineOpacity,
              transform: [{ translateY: headlineSlide }],
            },
          ]}
        >
          <AppText variant="caption" tone="primary" style={styles.editorialTag}>JOIN THE MOVEMENT</AppText>
          <AppText variant="display">
            Start Your{'\n'}
            Journey.
          </AppText>
          <AppText variant="subtitle" tone="muted" style={styles.tagline}>Fashion meets your social world.</AppText>
        </Animated.View>

        {/* ── Glass Form Panel ── */}
        <Animated.View
          style={[
            styles.formPanel,
            {
              opacity: formOpacity,
              transform: [{ translateY: formSlide }],
            },
          ]}
        >
          {/* Borderless Strong Lens glass (same material as Card liquidGlass). */}
          <WiezLiquidGlass
            mode="lightweight"
            intensity="prominent"
            tintAlpha={scheme === 'dark' ? tokens.liquidGlass.fallbackTint.cardDark : tokens.liquidGlass.fallbackTint.cardLight}
            highlightIntensity={tokens.liquidGlass.fallbackTint.surfaceHighlight}
            borderRadius={tokens.radius.xl}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          />

          {/* Purple → Gold accent line (reflects journey: Shopper → Brand) */}
          <LinearGradient
            colors={[theme.colors.primary, theme.colors.primaryActive]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.gradientAccentLine}
          />

          <View style={styles.formInner}>
            {/* Account type selector */}
            <AppText variant="bodyBold" style={styles.sectionLabel}>Choose your account type</AppText>
            <AccountTypeSelector
              value={userType}
              disabled={authFlow.busy || submitting || googleSubmitting}
              onChange={authFlow.guard((nextType: Exclude<UserType, null>) => {
                setUserType(nextType);
                clearError(setErrors, 'userType');
                if (nextType !== 'BRAND') {
                  clearError(setErrors, 'brandName');
                }
              })}
            />
            {errors.userType ? (
              <AppText variant="caption" tone="danger" style={styles.inlineError}>
                {errors.userType}
              </AppText>
            ) : null}

            <View style={styles.fieldsContainer}>
              {/* Name row */}
              <View style={styles.nameRow}>
                <View style={{ flex: 1 }}>
                  <FloatingLabelInput
                    label="First Name"
                    value={firstName}
                    onChangeText={(value) => {
                      setFirstName(value);
                      const issue = getSignupPersonNameError('First name', value);
                      if (issue) setErrors((current) => ({ ...current, firstName: issue }));
                      else clearError(setErrors, 'firstName');
                    }}
                    autoCapitalize="words"
                    error={errors.firstName}
                    testID="signup-firstname-input"
                  />
                </View>
                <View style={{ width: tokens.spacing.md }} />
                <View style={{ flex: 1 }}>
                  <FloatingLabelInput
                    label="Last Name"
                    value={lastName}
                    onChangeText={(value) => {
                      setLastName(value);
                      const issue = getSignupPersonNameError('Last name', value);
                      if (issue) setErrors((current) => ({ ...current, lastName: issue }));
                      else clearError(setErrors, 'lastName');
                    }}
                    autoCapitalize="words"
                    error={errors.lastName}
                    testID="signup-lastname-input"
                  />
                </View>
              </View>

              {/* Brand name — animated reveal */}
              {userType === 'BRAND' && (
                <Animated.View style={{ opacity: brandReveal }}>
                  <FloatingLabelInput
                    label="Brand Name"
                    icon="✨"
                    value={brandName}
                    onChangeText={(value) => {
                      setBrandName(value);
                      clearError(setErrors, 'brandName');
                    }}
                    autoCapitalize="words"
                    error={errors.brandName}
                    testID="signup-brandname-input"
                  />
                </Animated.View>
              )}

              <FloatingLabelInput
                label="Email Address"
                icon="📧"
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  clearError(setErrors, 'email');
                }}
                keyboardType="email-address"
                error={errors.email}
                testID="signup-email-input"
              />

              <FloatingLabelInput
                label="Password"
                icon="🔑"
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  clearError(setErrors, 'password');
                  clearError(setErrors, 'confirmPassword');
                }}
                isPassword
                compactFeedback
                error={errors.password}
                testID="signup-password-input"
              />

              <FloatingLabelInput
                label="Confirm Password"
                icon="🔒"
                value={confirmPassword}
                onChangeText={(value) => {
                  setConfirmPassword(value);
                  clearError(setErrors, 'confirmPassword');
                }}
                isPassword
                compactFeedback
                error={errors.confirmPassword}
                testID="signup-confirm-password-input"
              />
            </View>

            {/* Terms checkbox */}
            <Pressable
              onPress={() => {
                setAcceptedTerms((v) => !v);
                clearError(setErrors, 'acceptedTerms');
              }}
              style={styles.termsRow}
              accessibilityRole="checkbox"
              accessibilityLabel="Accept terms and privacy"
              accessibilityState={{ checked: acceptedTerms }}
            >
              <View style={styles.checkbox}>
                <AppText style={styles.checkEmoji}>{acceptedTerms ? '✅' : '⬜'}</AppText>
              </View>
              <AppText variant="caption" tone="muted" style={styles.termsText}>
                I agree to the{' '}
                <AppText variant="captionBold" tone="primary">Terms</AppText> &{' '}
                <AppText variant="captionBold" tone="primary">Privacy Policy</AppText>
              </AppText>
            </Pressable>
            <View style={styles.legalLinksRow}>
              <Pressable
                onPress={authFlow.guard(() => drillDownPush('/legal/terms' as never))}
                disabled={authFlow.busy}
                style={authFlow.busy ? styles.linkBlocked : undefined}
                accessibilityRole="button"
                accessibilityLabel="View Terms of Service"
                accessibilityState={{ disabled: authFlow.busy }}
              >
                <AppText variant="captionBold" tone="primary">View Terms</AppText>
              </Pressable>
              <Pressable
                onPress={authFlow.guard(() => drillDownPush('/legal/privacy' as never))}
                disabled={authFlow.busy}
                style={authFlow.busy ? styles.linkBlocked : undefined}
                accessibilityRole="button"
                accessibilityLabel="View Privacy Policy"
                accessibilityState={{ disabled: authFlow.busy }}
              >
                <AppText variant="captionBold" tone="primary">View Privacy</AppText>
              </Pressable>
            </View>
            {errors.acceptedTerms ? (
              <AppText variant="caption" tone="danger" style={styles.inlineError}>
                {errors.acceptedTerms}
              </AppText>
            ) : null}

            {/* CTA */}
            <View style={styles.primaryAction}>
              <PrimaryAuthButton
                title={ctaTitle}
                onPress={() => authFlow.run('signup', onSubmit)}
                loading={submitting || status === 'loading'}
                disabled={authFlow.busy || submitting || status === 'loading'}
              />
            </View>

            <View style={styles.googleAction}>
              <GoogleSignInButton
                onPress={() => authFlow.run('google', onGoogleSignup)}
                loading={googleSubmitting}
                disabled={authFlow.busy && !googleSubmitting}
                label="Sign up with Google"
                testID="signup-google-button"
              />
              {/* See the twin in login.tsx — deliberately not __DEV__-gated. */}
              {!googleTokenRequest.configured ? (
                <AppText variant="caption" tone="warning" style={styles.googleConfigText}>
                  Google sign-up isn&apos;t available in this version of the app.
                  {__DEV__ ? ' Set EXPO_PUBLIC_GOOGLE_*_CLIENT_ID and restart Metro.' : ''}
                </AppText>
              ) : null}
            </View>

            {/* Back to Login */}
            <View style={styles.footerRow}>
              <AppText variant="body" tone="muted">Already a member?</AppText>
              <Pressable
                onPress={authFlow.guard(() =>
                  router.replace({ pathname: '/(auth)/login', params: { next: nextPath } }),
                )}
                disabled={authFlow.busy}
                style={authFlow.busy ? styles.linkBlocked : undefined}
                accessibilityRole="button"
                accessibilityLabel="Sign in to existing account"
                accessibilityState={{ disabled: authFlow.busy }}
              >
                <AppText variant="bodyBold" tone="primary" style={styles.footerLink}>{'  '}SIGN IN →</AppText>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </KeyboardAwareFormScroll>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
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
    gap: tokens.spacing.md,
    alignSelf: 'flex-start',
    marginBottom: tokens.spacing['3xl'],
  },
  headlineBlock: {
    marginBottom: tokens.spacing.xl,
  },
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
    // iOS keeps the lift; Android draws no elevation behind translucent glass.
    shadowColor: tokens.colors.shadow,
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.40,
    shadowRadius: 24,
  },
  gradientAccentLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    borderTopLeftRadius: tokens.radius.xl,
    borderTopRightRadius: tokens.radius.xl,
    zIndex: 2,
  },
  formInner: {
    paddingVertical: tokens.spacing.xl2,
    paddingHorizontal: tokens.spacing.xl,
  },
  sectionLabel: {
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    marginBottom: tokens.spacing.md,
  },
  fieldsContainer: {
    gap: 0,
  },
  nameRow: {
    flexDirection: 'row',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    marginTop: tokens.spacing.xs,
    marginBottom: tokens.spacing.xs,
  },
  checkbox: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkEmoji: {
    fontSize: 20,
  },
  termsText: {
    flex: 1,
  },
  legalLinksRow: {
    flexDirection: 'row',
    gap: tokens.spacing.lg,
    marginTop: tokens.spacing.xs,
    paddingLeft: 36,
  },
  inlineError: {
    marginTop: -tokens.spacing.xs,
    marginBottom: tokens.spacing.xs,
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
  footerRow: {
    marginTop: tokens.spacing['2xl'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  /** See the twin in `login.tsx` — the visible half of `authFlow.guard`. */
  linkBlocked: {
    opacity: 0.4,
  },
  footerLink: {
    letterSpacing: 0.5,
  },
});
