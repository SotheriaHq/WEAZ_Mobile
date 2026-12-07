import { useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';
import { router } from 'expo-router';

import { useToast } from '@/src/toast/ToastContext';

const DOUBLE_BACK_WINDOW_MS = 2000;

export function useAndroidDoubleBackExit() {
  const toast = useToast();
  const lastBackPressAtRef = useRef(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) return false;

      const now = Date.now();
      if (now - lastBackPressAtRef.current < DOUBLE_BACK_WINDOW_MS) {
        return false;
      }
      lastBackPressAtRef.current = now;
      toast.info('Press back again to exit');
      return true; // swallow the first press
    });

    return () => subscription.remove();
  }, [toast]);
}
