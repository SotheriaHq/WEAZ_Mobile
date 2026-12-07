import * as NavigationBar from 'expo-navigation-bar';
import { requireNativeModule } from 'expo';
import { AppState, Appearance, Platform, processColor } from 'react-native';
import { useEffect } from 'react';

import type { ResolvedTheme } from '@/src/types/theme';

const TRANSPARENT = '#00000000';

type NavigationBarOperation = {
  name: string;
  run: () => Promise<void> | void;
};

type NativeNavigationBarModule = {
  setBackgroundColorAsync?: (color: ReturnType<typeof processColor>) => Promise<void>;
  setBorderColorAsync?: (color: ReturnType<typeof processColor>) => Promise<void>;
  setButtonStyleAsync?: (style: 'light' | 'dark') => Promise<void>;
  setPositionAsync?: (position: 'absolute' | 'relative') => Promise<void>;
  setVisibilityAsync?: (visibility: 'visible' | 'hidden') => Promise<void>;
};

let nativeNavigationBarModule: NativeNavigationBarModule | null | undefined;

function getNativeNavigationBarModule() {
  if (Platform.OS !== 'android') return null;
  if (nativeNavigationBarModule !== undefined) return nativeNavigationBarModule;

  try {
    nativeNavigationBarModule =
      requireNativeModule<NativeNavigationBarModule>('ExpoNavigationBar');
  } catch {
    nativeNavigationBarModule = null;
  }

  return nativeNavigationBarModule;
}

export function getAndroidNavigationButtonStyle(scheme: ResolvedTheme) {
  return scheme === 'dark' ? 'light' : 'dark';
}

function getAndroidNavigationBarStyle(scheme: ResolvedTheme) {
  return scheme === 'dark' ? 'dark' : 'light';
}

function getUnsupportedReason(result: PromiseSettledResult<void>) {
  if (result.status === 'fulfilled') return null;
  const error = result.reason;
  return error instanceof Error ? error.message : String(error);
}

let pendingPolicy: { scheme: ResolvedTheme; reason: string } | null = null;
let pendingSubscription: { remove: () => void } | null = null;

let activityReady = false;

export function markAndroidActivityReady() {
  if (activityReady) return;
  activityReady = true;
  const next = pendingPolicy;
  pendingPolicy = null;
  pendingSubscription?.remove();
  pendingSubscription = null;
  if (next) {
    void applyAndroidSystemBarsPolicy(next.scheme, `${next.reason}:activity-ready`);
  }
}

function replayWhenActive(scheme: ResolvedTheme, reason: string) {
  pendingPolicy = { scheme, reason };
  if (pendingSubscription) return;

  pendingSubscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    const next = pendingPolicy;
    pendingPolicy = null;
    pendingSubscription?.remove();
    pendingSubscription = null;
    if (next) {
      void applyAndroidSystemBarsPolicy(next.scheme, `${next.reason}:deferred`);
    }
  });
}

export async function applyAndroidSystemBarsPolicy(scheme: ResolvedTheme, reason: string) {
  if (Platform.OS !== 'android') return;

  if (AppState.currentState !== 'active') {
    replayWhenActive(scheme, reason);
    return;
  }

  const buttonStyle = getAndroidNavigationButtonStyle(scheme);
  const nativeNavigationBar = getNativeNavigationBarModule();
  const transparentColor = processColor(TRANSPARENT);
  const operations: NavigationBarOperation[] = [];

  if (activityReady) {
    operations.push({
      name: 'visibility',
      run: () => {
        try {
          return NavigationBar.NavigationBar.setHidden(false);
        } catch {
          return NavigationBar.setVisibilityAsync('visible');
        }
      },
    });

    if (typeof NavigationBar.setStyle === 'function') {
      operations.push({
        name: 'edge-to-edge-style',
        run: () => NavigationBar.setStyle(getAndroidNavigationBarStyle(scheme)),
      });
    }
  } else {
    replayWhenActive(scheme, reason);
  }

  if (nativeNavigationBar) {
    operations.push(
      ...(nativeNavigationBar.setVisibilityAsync
        ? [
            {
              name: 'native-visibility',
              run: () => nativeNavigationBar.setVisibilityAsync?.('visible'),
            },
          ]
        : []),
      ...(nativeNavigationBar.setPositionAsync
        ? [
            {
              name: 'native-position',
              run: () => nativeNavigationBar.setPositionAsync?.('absolute'),
            },
          ]
        : []),
      ...(nativeNavigationBar.setBackgroundColorAsync && transparentColor != null
        ? [
            {
              name: 'native-background',
              run: () => nativeNavigationBar.setBackgroundColorAsync?.(transparentColor),
            },
          ]
        : []),
      ...(nativeNavigationBar.setBorderColorAsync && transparentColor != null
        ? [
            {
              name: 'native-border',
              run: () => nativeNavigationBar.setBorderColorAsync?.(transparentColor),
            },
          ]
        : []),
      ...(nativeNavigationBar.setButtonStyleAsync
        ? [
            {
              name: 'native-button-style',
              run: () => nativeNavigationBar.setButtonStyleAsync?.(buttonStyle),
            },
          ]
        : []),
    );
  }

  const results = await Promise.allSettled(operations.map((operation) => operation.run()));

  if (__DEV__) {
    const failed = results
      .map((result, index) => ({
        operation: operations[index]?.name,
        error: getUnsupportedReason(result),
      }))
      .filter((entry) => entry.error);

    if (failed.length > 0) {
      console.warn('[system-ui]', {
        event: 'android-navigation-bar-policy-fallback',
        reason,
        scheme,
        failed,
      });
    }
  }
}

export function getInitialAndroidSystemScheme(): ResolvedTheme {
  return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
}

export function useAndroidSystemBars(scheme: ResolvedTheme, reasonKey: string) {
  useEffect(() => {
    markAndroidActivityReady();
    void applyAndroidSystemBarsPolicy(scheme, `effect:${reasonKey}`);
  }, [reasonKey, scheme]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void applyAndroidSystemBarsPolicy(scheme, `app-state-active:${reasonKey}`);
      }
    });

    return () => subscription.remove();
  }, [reasonKey, scheme]);
}

export function useAndroidOverlaySystemBars(
  visible: boolean,
  scheme: ResolvedTheme,
  reasonKey: string,
) {
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;

    const reason = visible ? `overlay-open:${reasonKey}` : `overlay-closed:${reasonKey}`;
    void applyAndroidSystemBarsPolicy(scheme, reason);

    if (!visible) return undefined;

    const refreshTimers = [
      setTimeout(() => {
        void applyAndroidSystemBarsPolicy(scheme, `overlay-open-settled:${reasonKey}`);
      }, 80),
      setTimeout(() => {
        void applyAndroidSystemBarsPolicy(scheme, `overlay-open-after-animation:${reasonKey}`);
      }, 280),
    ];

    return () => {
      refreshTimers.forEach(clearTimeout);
      void applyAndroidSystemBarsPolicy(scheme, `overlay-cleanup:${reasonKey}`);
    };
  }, [reasonKey, scheme, visible]);
}
