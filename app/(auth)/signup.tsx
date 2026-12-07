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

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type UserType = 'REGULAR' | 'BRAND' | null;

const PASSWORD_MIN_LENGTH = 12;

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

  const authFlow = useAuthFlowLock();

  const [errors, setErrors] = useState<Record<string, string>>({});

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

  const navigateAfterAuth = useCallback(() => {
    const target = userType === 'BRAND' ? '/catalog' : '/(tabs)/me';
    router.replace(target as any);
  }, [userType]);

  const onSubmit = async () => {
    const newErrors: Record<string, string> = {};
    const trimmedFirstName = firstName.trim();
    const trimmedLastName = lastName.trim();
    const trimmedBrandName = brandName.trim();
    const trimmedEmail = email.trim();
    const trimmedPassword = password;
    const trimmedConfirmPassword = confirmPassword;

    if (!userType) {
      newErrors.userType = 'Choose an account type.';
    }
    if (trimmedFirstName.length < 2) newErrors.firstName = 'First name must be at least 2 characters.';
    if (trimmedLastName.length < 2) newErrors.lastName = 'Last name must be at least 2 characters.';
    if (userType === 'BRAND' && trimmedBrandName.length < 2) {
      newErrors.brandName = 'Brand name must be at least 2 characters.';
    }
    if (!isValidEmail(trimmedEmail)) {
      newErrors.email = 'Please enter a valid email address (e.g. name@example.com).';
    }
    if (trimmedPassword.length < PASSWORD_MIN_LENGTH) {
      newErrors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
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

    setErrors({});
    setSubmitting(true);
    try {
      const legalAcceptances = await getRequiredLegalAcceptances(
        LEGAL_SIGNUP_DOCUMENT_KEYS,
      );
      await signUp({
        firstName: trimmedFirstName,
        lastName: trimmedLastName,
        email: trimmedEmail,
        password: trimmedPassword,
        type: userType ?? 'REGULAR',
        ...(userType === 'BRAND' ? { brandFullName: trimmedBrandName } : {}),
        legalAcceptances,
      });
      navigateAfterAuth();
      toast.success('Welcome to ARU! 🎉');
    } catch (e: any) {
      const message =
        typeof e?.message === 'string' ? e.message : 'Signup failed. Please try again.';
      if (/email/i.test(message)) {
        setErrors((current) => ({ ...current, email: message }));
      } else if (/password/i.test(message)) {
        setErrors((current) => ({ ...current, password: message }));
      }
      toast.error(message);
    } finally {
      setSubmitting(false);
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

    setErrors({});
    setGoogleSubmitting(true);
    try {
      const idToken = await googleTokenRequest.requestGoogleIdToken({
        intent: 'SIGNUP',
        type: userType ?? 'REGULAR',
        ...(userType === 'BRAND' ? { brandFullName: trimmedBrandName } : {}),
      });
      const legalAcceptances = await getRequiredLegalAcceptances(
        LEGAL_SIGNUP_DOCUMENT_KEYS,
      );
      await signInWithGoogle({
        idToken,
        intent: 'SIGNUP',
        type: userType ?? 'REGULAR',
        ...(userType === 'BRAND' ? { brandFullName: trimmedBrandName } : {}),
        legalAcceptances,
      });
      navigateAfterAuth();
      toast.success('Welcome to ARU!');
    } catch (error) {
      if (error instanceof GoogleSignInError && error.reason === 'cancelled') {
        return;
      }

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
            <AppText variant="caption" tone="muted" style={styles.sectionLabel}>I AM A...</AppText>
            <AccountTypeSelector
              value={userType}
              onChange={(nextType) => {
                setUserType(nextType);
                clearError(setErrors, 'userType');
                if (nextType !== 'BRAND') {
                  clearError(setErrors, 'brandName');
                }
              }}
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
                      clearError(setErrors, 'firstName');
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
                      clearError(setErrors, 'lastName');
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
            <View style={{ marginTop: tokens.spacing.xl }}>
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
    gap: tokens.spacing.md,
  },
  nameRow: {
    flexDirection: 'row',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    marginTop: tokens.spacing.md,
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
  linkBlocked: {
    opacity: 0.4,
  },
  footerLink: {
    letterSpacing: 0.5,
  },
});
