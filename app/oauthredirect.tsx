import { useEffect } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { useTheme } from '@/src/theme/ThemeProvider';

export default function OAuthRedirectScreen() {
  const { theme } = useTheme();

  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();

    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(auth)/login');
  }, []);

  return <View style={{ flex: 1, backgroundColor: theme.colors.bg }} />;
}
