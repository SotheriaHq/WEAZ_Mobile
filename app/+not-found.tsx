import { useEffect, useRef } from 'react';
import { Stack, router, usePathname } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Sentry } from '@/src/observability/sentry';
import { telemetryPath } from '@/src/privacy/telemetryUrl';
import { useTheme } from '@/src/theme/ThemeProvider';

export default function NotFoundScreen() {
  const { theme } = useTheme();
  const pathname = usePathname();
  const reportedRef = useRef<string | null>(null);

  useEffect(() => {
    const route = telemetryPath(pathname || '/');
    if (reportedRef.current !== route) {
      reportedRef.current = route;
      console.warn(`[WIEZ-NAV] unmatched route ${route}; recovering`);
      Sentry.addBreadcrumb({ category: 'navigation', level: 'warning', message: `unmatched route ${route}` });
      Sentry.captureMessage(`Unmatched route ${route}`, 'warning');
    }
    const frame = requestAnimationFrame(() => {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return (
    <>
      <Stack.Screen options={{ headerShown: false, animation: 'none' }} />
      <View
        style={[styles.container, { backgroundColor: theme.colors.bg }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
