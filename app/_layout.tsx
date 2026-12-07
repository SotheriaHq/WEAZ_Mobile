import { SubscriptionNotice } from '@/components/subscriptions/SubscriptionNotice';
import { Roboto_400Regular } from '@expo-google-fonts/roboto/400Regular';
import { Roboto_500Medium } from '@expo-google-fonts/roboto/500Medium';
import { Roboto_600SemiBold } from '@expo-google-fonts/roboto/600SemiBold';
import { Roboto_700Bold } from '@expo-google-fonts/roboto/700Bold';
import { Roboto_800ExtraBold } from '@expo-google-fonts/roboto/800ExtraBold';
import { Roboto_400Regular_Italic } from '@expo-google-fonts/roboto/400Regular_Italic';
import { Roboto_600SemiBold_Italic } from '@expo-google-fonts/roboto/600SemiBold_Italic';
import { useFonts } from 'expo-font';
import { router, Stack, usePathname } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import 'react-native-reanimated';

import { installPrefetchAppStateBridge } from '@/src/prefetch/prefetchAppState';
import { ThemeProvider, useTheme, type ThemeMode } from '@/src/theme/ThemeProvider';
import { ThemeBackendSync } from '@/src/theme/ThemeBackendSync';
import { normalizeThemePreference } from '@/src/types/theme';
import { AuthProvider } from '@/src/auth/AuthContext';
import { GenderPromptSheet } from '@/components/profile/GenderPromptSheet';
import { setNetworkTraceScreen } from '@/src/api/networkTrace';
import { setFontFallbackMode } from '@/src/styles/FontMode';
import { startJsThreadMonitor } from '@/src/perf/jsThreadMonitor';
import { primePersistentScreenCache } from '@/src/state/persistentScreenCache';

import { ToastProvider } from '@/src/toast/ToastContext';
import { useToast } from '@/src/toast/ToastContext';
import { useAuth } from '@/src/auth/AuthContext';
import { getAuthErrorMessage, AuthRequestError } from '@/src/auth/authErrors';
import {
  captureGoogleAuthRedirectIfLive,
  isGoogleAuthRedirectUrl,
  recoverGoogleAuthRedirect,
} from '@/src/auth/googleRedirectRecovery';
import { acquireAuthFlowLock } from '@/src/auth/authFlowLock';
import {
  getRequiredLegalAcceptances,
  LEGAL_SIGNUP_DOCUMENT_KEYS,
} from '@/src/api/LegalApi';
import { BagCountProvider } from '@/src/features/bagging/BagCountContext';
import { BagFlowProvider } from '@/src/features/bagging/BagFlowProvider';
import * as Linking from 'expo-linking';
import Constants from 'expo-constants';
import { initMobileSentry } from '@/src/observability/sentry';
import { startConsentEffects } from '@/src/privacy/consentEffects';
import { AnalyticsConsentSheet } from '@/components/privacy/AnalyticsConsentSheet';

initMobileSentry();
startConsentEffects();

import { handleInitialNotification, setupNotificationListeners } from '@/src/utils/notificationRouting';
import { AuthLinkGate } from '@/components/auth/AuthLinkGate';
import { RouteRestorationGate } from '@/components/navigation/RouteRestorationGate';
import { claimFreshLaunchUrl } from '@/src/navigation/launchLinkLedger';
import { useNotificationRouting } from '@/src/utils/notificationRouting';
import { useAuthenticatedPushTokenRegistration } from '@/src/notifications/pushTokenRegistration';
import {
  isMessageThreadActive,
  shouldShowMessageForegroundAlert,
  useMessagingRealtimeChannel,
} from '@/src/realtime/messaging';
import type { MessageCreatedRealtimeEvent } from '@/src/types/messaging';
import {
  applyAndroidSystemBarsPolicy,
  getInitialAndroidSystemScheme,
  useAndroidSystemBars,
} from '@/src/system/AndroidSystemBars';
import { ScreenChromeProvider } from '@/src/system/ScreenChrome';
import { QueryProvider } from '@/src/query/QueryProvider';
import { useCommitCost } from '@/src/perf/commitCost';
import { useAndroidDoubleBackExit } from '@/src/hooks/useAndroidDoubleBackExit';
import { isWiezDebugEnabled } from '@/src/features/feed/utils/feedDiagnostics';
import { tokens } from '@/src/styles/tokens';
import { resyncNotifications } from '@/src/realtime/notifications';


export {
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

void SplashScreen.preventAutoHideAsync();

const THEME_MODE_KEY = 'wiez.theme.mode';
const BOOT_BACKGROUND = tokens.colors.bootBackground;
const SPLASH_LOGO_SIZE = 116; // matches app.json splash plugin `imageWidth: 116`

function StartupFallback() {
  return (
    <View style={[styles.appRoot, { backgroundColor: BOOT_BACKGROUND, alignItems: 'center', justifyContent: 'center' }]}>
      <Image
        source={require('../assets/images/wiez-splash-icon.png')}
        style={{ width: SPLASH_LOGO_SIZE, height: SPLASH_LOGO_SIZE }}
        contentFit="contain"
      />
    </View>
  );
}

void applyAndroidSystemBarsPolicy(getInitialAndroidSystemScheme(), 'module-load');

let rootLayoutMountCount = 0;
let rootBootstrapMountCount = 0;
let splashHideCallCount = 0;
let splashHidden = false;
const bootStartedAt = Date.now();

function devBootLog(event: string, details?: Record<string, unknown>) {
  if (!isWiezDebugEnabled('boot')) return;
  console.log('[boot]', details ? { event, ...details } : { event });
}

function hideNativeSplashOnce(reason: string) {
  if (splashHidden) return;
  splashHidden = true;
  splashHideCallCount += 1;
  devBootLog('hide-native-splash', {
    reason,
    splashHideCallCount,
    splashVisibleMs: Date.now() - bootStartedAt,
  });
  void SplashScreen.hideAsync().catch((error) => {
    if (__DEV__) {
      console.warn('[boot] hide-native-splash failed', error);
    }
  });
}

function NotificationSetup() {
  const routing = useNotificationRouting();
  const routingRef = useRef(routing);
  routingRef.current = routing;

  useEffect(() => {
    const handleNotification: typeof routing.handleNotification = (notification) =>
      routingRef.current.handleNotification(notification);
    const handleDeepLink: typeof routing.handleDeepLink = (url) =>
      routingRef.current.handleDeepLink(url);

    let isMounted = true;
    let cleanupNotificationHandling: (() => void) | null = null;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const schedule = (callback: () => void, delay: number) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (isMounted) {
          callback();
        }
      }, delay);
      timers.add(timer);
    };

    const initializeNotificationHandling = async () => {
      try {
        const { notification, error } = await handleInitialNotification();
        if (error) {
          console.warn('Error handling initial notification:', error);
        }
        if (notification) {
          schedule(() => {
            handleNotification(notification);
          }, 100);
        }

        const isExpoGoAndroid = Constants.executionEnvironment === 'storeClient' && Platform.OS === 'android';
        const unsubscribe = isExpoGoAndroid ? () => {} : setupNotificationListeners(
          () => {
            resyncNotifications();
            if (isWiezDebugEnabled('boot')) {
              console.log('Notification received while foreground');
            }
          },
          (response) => {
            handleNotification(response.notification);
          },
        );

        const handleUrl = ({ url }: { url: string }) => {
          if (isGoogleAuthRedirectUrl(url)) return;
          handleDeepLink(url);
        };

        const urlSubscription = Linking.addEventListener('url', handleUrl);

        const initialUrl = await claimFreshLaunchUrl(await Linking.getInitialURL());
        if (initialUrl && !isGoogleAuthRedirectUrl(initialUrl)) {
          schedule(() => {
            handleDeepLink(initialUrl);
          }, 100);
        }

        const cleanup = () => {
          unsubscribe();
          urlSubscription.remove();
        };

        if (isMounted) {
          cleanupNotificationHandling = cleanup;
        } else {
          cleanup();
        }
      } catch (error) {
        console.warn('Failed to initialize notification handling:', error);
      }
    };

    void initializeNotificationHandling();

    return () => {
      isMounted = false;
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      cleanupNotificationHandling?.();
    };
  }, []);

  return null;
}

function GoogleAuthRedirectRecoveryGate() {
  const { localSessionReady, signInWithGoogle } = useAuth();
  const toast = useToast();
  const processingRef = useRef(false);

  useEffect(() => {
    if (!localSessionReady) return;

    let mounted = true;

    const completeRedirect = async (url: string | null | undefined) => {
      const isGoogleCallback = __DEV__ && isGoogleAuthRedirectUrl(url);

      if (captureGoogleAuthRedirectIfLive(url)) {
        if (isGoogleCallback) {
          console.log('[google-auth] callback handed to the live session');
        }
        return;
      }
      if (isGoogleCallback) {
        console.log(
          '[google-auth] callback arrived with no live session — attempting cold recovery',
        );
      }

      if (processingRef.current) return;
      processingRef.current = true;

      const releaseAuthFlow = acquireAuthFlowLock('google');
      if (!releaseAuthFlow) {
        processingRef.current = false;
        return;
      }

      try {
        const recovered = await recoverGoogleAuthRedirect(url);
        if (isGoogleCallback) {
          console.log(
            `[google-auth] cold recovery ${
              recovered
                ? 'exchanged the code — completing sign-in'
                : 'found no usable pending record (expired, already spent, or state mismatch)'
            }`,
          );
        }
        if (!recovered || !mounted) return;

        const legalAcceptances =
          recovered.continuation.intent === 'SIGNUP'
            ? await getRequiredLegalAcceptances(LEGAL_SIGNUP_DOCUMENT_KEYS)
            : undefined;
        if (!mounted) return;

        await signInWithGoogle({
          idToken: recovered.idToken,
          ...recovered.continuation,
          ...(legalAcceptances ? { legalAcceptances } : {}),
        });
        if (!mounted) return;

        const isNewBrand =
          recovered.continuation.intent === 'SIGNUP' &&
          recovered.continuation.type === 'BRAND';
        router.replace((isNewBrand ? '/catalog' : '/(tabs)/me') as any);
        toast.success(
          recovered.continuation.intent === 'SIGNUP' ? 'Welcome to ARU!' : 'Welcome back!',
        );
      } catch (error) {
        if (!mounted) return;

        if (error instanceof AuthRequestError) {
          if (error.code === 'GOOGLE_NO_ACCOUNT') {
            router.replace('/(auth)/signup');
            toast.info("No ARU account for that Google email yet — let's get you signed up.");
            return;
          }
          if (error.code === 'EMAIL_ALREADY_EXISTS') {
            router.replace('/(auth)/login');
            toast.info('That email already has an ARU account — log in to continue.');
            return;
          }
        }

        toast.error(getAuthErrorMessage(error));
      } finally {
        releaseAuthFlow();
        processingRef.current = false;
      }
    };

    const subscription = Linking.addEventListener('url', ({ url }) => {
      void completeRedirect(url);
    });
    void Linking.getInitialURL().then((url) => completeRedirect(url));

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [localSessionReady, signInWithGoogle, toast]);

  return null;
}

function PushTokenRegistrationGate() {
  const { status, token, user } = useAuth();

  useAuthenticatedPushTokenRegistration({
    authenticated: status === 'authenticated',
    userId: user?.id ?? null,
    authToken: token,
  });

  return null;
}

function isMessagesInboxPath(pathname: string) {
  return pathname === '/inbox' || pathname === '/(tabs)/inbox';
}

function getPathThreadId(pathname: string) {
  const match = pathname.match(/^\/messages\/([^/?#]+)/);
  const routeThreadId = match?.[1] ? decodeURIComponent(match[1]) : null;
  return routeThreadId && routeThreadId !== 'resolve' ? routeThreadId : null;
}

function ForegroundMessagingSetup() {
  const { status, token, user } = useAuth();
  const toast = useToast();
  const pathname = usePathname();

  const handleMessageCreated = useCallback(
    (payload: MessageCreatedRealtimeEvent) => {
      const threadId = payload.threadId ?? payload.conversationId ?? null;
      const routeThreadId = getPathThreadId(pathname);
      const isViewingThread =
        Boolean(threadId && routeThreadId && threadId === routeThreadId) ||
        isMessageThreadActive(threadId);

      if (isViewingThread || isMessagesInboxPath(pathname)) {
        return;
      }

      if (!shouldShowMessageForegroundAlert(payload)) {
        return;
      }

      toast.info('New message received', 2800);
    },
    [pathname, toast],
  );

  useMessagingRealtimeChannel({
    enabled: status === 'authenticated' && Boolean(user?.id),
    token: token ?? null,
    userId: user?.id ?? null,
    onMessageCreated: handleMessageCreated,
  });

  return null;
}

function NetworkTraceRouteSync() {
  const pathname = usePathname();

  useEffect(() => {
    setNetworkTraceScreen(pathname || null);
    return () => setNetworkTraceScreen(null);
  }, [pathname]);

  return null;
}

function AndroidSystemBarsRouteSync({
  scheme,
  bootReady,
}: {
  scheme: ReturnType<typeof useTheme>['scheme'];
  bootReady: boolean;
}) {
  const pathname = usePathname();
  useAndroidSystemBars(scheme, bootReady ? `route:${pathname}` : 'bootstrap');
  return null;
}

function RootBootstrap({
  fontsReady,
}: {
  fontsReady: boolean;
}) {
  useCommitCost('P:RootBootstrap');
  const { ready: themeReady, scheme, theme } = useTheme();
  const { localSessionReady, status } = useAuth();

  const routedApp = useMemo(() => <RootStack />, []);
  const bootReady = fontsReady && themeReady && localSessionReady;
  const hasLoggedReadyRef = useRef(false);
  useAndroidDoubleBackExit();

  useEffect(() => {
    rootBootstrapMountCount += 1;
    devBootLog('root-bootstrap-mounted', {
      rootBootstrapMountCount,
      developmentRuntime: __DEV__,
      executionEnvironment: Constants.executionEnvironment,
      appOwnership: Constants.appOwnership,
    });
  }, []);

  useEffect(() => {
    if (!bootReady || hasLoggedReadyRef.current) return;
    hasLoggedReadyRef.current = true;
    devBootLog('root-bootstrap-ready', {
      fontsReady,
      themeReady,
      localSessionReady,
      authStatus: status,
    });
  }, [bootReady, fontsReady, localSessionReady, status, themeReady]);

  if (!bootReady) {
    return (
      <>
        <AndroidSystemBarsRouteSync scheme={scheme} bootReady={false} />
        <StartupFallback />
      </>
    );
  }

  return (
    <View
      style={[styles.appRoot, { backgroundColor: theme.colors.bg }]}
      onLayout={() => {
        devBootLog('first-shell-layout', {
          authStatus: status,
          fallbackVisibleMs: Date.now() - bootStartedAt,
        });
        hideNativeSplashOnce('root-bootstrap-layout');
      }}
    >
      <AndroidSystemBarsRouteSync scheme={scheme} bootReady />
      <NotificationSetup />
      <NetworkTraceRouteSync />
      <PushTokenRegistrationGate />
      <ForegroundMessagingSetup />
      {routedApp}
      <RouteRestorationGate />
    </View>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    Roboto_400Regular,
    Roboto_500Medium,
    Roboto_600SemiBold,
    Roboto_700Bold,
    Roboto_800ExtraBold,
    Roboto_400Regular_Italic,
    Roboto_600SemiBold_Italic,
    // (No icon-library font is preloaded: every marker in the app is an emoji
    //  per Rule 5, so there are no glyphs left for it to serve.)
  });
  const [themeBootstrapReady, setThemeBootstrapReady] = useState(false);
  const [initialThemeMode, setInitialThemeMode] = useState<ThemeMode>('system');
  const [fontsTimeout, setFontsTimeout] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const timer = setTimeout(() => {
      if (isMounted) {
        setFontsTimeout(true);
      }
    }, __DEV__ ? 10000 : 3000);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    rootLayoutMountCount += 1;
    devBootLog('root-layout-mounted', { rootLayoutMountCount });
    void applyAndroidSystemBarsPolicy(getInitialAndroidSystemScheme(), 'root-layout-first-render');
  }, []);

  useEffect(() => installPrefetchAppStateBridge(), []);

  useEffect(() => {
    void primePersistentScreenCache();
  }, []);

  useEffect(() => startJsThreadMonitor(), []);

  useEffect(() => {
    let isMounted = true;
    let resolvedMode: ThemeMode = 'system';

    SecureStore.getItemAsync(THEME_MODE_KEY)
      .then((value) => {
        if (!isMounted) return;
        resolvedMode = normalizeThemePreference(value);
        setInitialThemeMode(resolvedMode);
      })
      .catch(() => undefined)
      .finally(() => {
        if (isMounted) {
          setThemeBootstrapReady(true);
          devBootLog('theme-bootstrap-complete', {
            mode: resolvedMode,
          });
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const fontsReady = loaded || fontsTimeout || !!error;
  const usingFontFallback = fontsReady && !loaded;

  useLayoutEffect(() => {
    setFontFallbackMode(usingFontFallback);
  }, [usingFontFallback]);

  useEffect(() => {
    if (!fontsReady) return;
    devBootLog('font-ready', {
      loaded,
      fallback: usingFontFallback,
      timeout: fontsTimeout,
      error: error ? String(error) : null,
    });
    if (usingFontFallback && __DEV__) {
      console.warn('[boot] Font loading failed or timed out. Locked to system font fallback.');
    }
  }, [error, fontsReady, fontsTimeout, loaded, usingFontFallback]);

  if (!fontsReady || !themeBootstrapReady) {
    return <StartupFallback />;
  }

  return <RootLayoutNav fontsReady={fontsReady} initialThemeMode={initialThemeMode} />;
}

function RootLayoutNav({
  fontsReady,
  initialThemeMode,
}: {
  fontsReady: boolean;
  initialThemeMode: ThemeMode;
}) {
  return (
    <GestureHandlerRootView style={styles.appRoot}>
      <ThemeProvider initialMode={initialThemeMode} bootstrapped>
        <QueryProvider>
          <ToastProvider>
            <AuthProvider>
              <ThemeBackendSync />
              <GoogleAuthRedirectRecoveryGate />
              <AuthLinkGate />
              <GenderPromptSheet />
              <AnalyticsConsentSheet />
              <SubscriptionNotice />
              <MfaVerificationHost />
              <BagCountProvider>
                <BagFlowProvider>
                  <ScreenChromeProvider>
                    <RootBootstrap fontsReady={fontsReady} />
                  </ScreenChromeProvider>
                </BagFlowProvider>
              </BagCountProvider>
            </AuthProvider>
          </ToastProvider>
        </QueryProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  useCommitCost('P:RootStack');
  const { theme } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.bg },
        animation: 'fade',
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      {/* Catalogue and Studio both live in the (tabs) group for persistent
          top-level lifetime and to inherit the single floating island; the
          /catalog and /studio URLs are unchanged (route groups are omitted
          from the path). */}
      <Stack.Screen name="notifications" options={{ headerShown: false }} />
      <Stack.Screen name="reviews/index" options={{ headerShown: false }} />
      <Stack.Screen name="messages/[threadId]" options={{ headerShown: false }} />
      <Stack.Screen name="market-viewer" options={{ headerShown: false }} />
      <Stack.Screen name="collection-viewer" options={{ headerShown: false }} />
      <Stack.Screen name="collection-gallery" options={{ headerShown: false }} />
      <Stack.Screen name="search" options={{ headerShown: false }} />
      <Stack.Screen name="products/[productId]" options={{ headerShown: false }} />
    </Stack>
  );
}

const styles = StyleSheet.create({
  appRoot: {
    flex: 1,
  },
});
import { MfaVerificationHost } from '@/components/settings/MfaSettingsPanel';
