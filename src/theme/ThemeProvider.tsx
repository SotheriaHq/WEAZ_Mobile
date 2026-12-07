import React, { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { Appearance, ColorSchemeName } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import {
  normalizeThemePreference,
  type ResolvedTheme,
  type ThemePreference,
} from '@/src/types/theme';
import { tokens, type ThemeScheme } from '@/src/styles/tokens';
import { useCommitCost } from '@/src/perf/commitCost';

export type ThemeMode = ThemePreference;

export type ThemeContextValue = {
  ready: boolean;
  mode: ThemeMode;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setThemePreference: (mode: ThemePreference) => void;
  syncThemePreferenceFromBackend: (mode: unknown) => void;
  setMode: (mode: ThemeMode) => void;
  scheme: ThemeScheme;
  systemScheme: ResolvedTheme;
  theme: (typeof tokens)['themes'][ThemeScheme];
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ARU_THEME_MODE_KEY = 'aru.theme.mode';
export const WIEZ_THEME_MODE_KEY = 'wiez.theme.mode';
const THEME_MODE_KEY = ARU_THEME_MODE_KEY;

function computeScheme(mode: ThemeMode, systemScheme: ColorSchemeName): ResolvedTheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';

  return systemScheme === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({
  children,
  initialMode = 'system',
  bootstrapped = false,
}: {
  children: React.ReactNode;
  initialMode?: ThemeMode;
  bootstrapped?: boolean;
}) {
  useCommitCost('P:Theme');
  const [mode, setModeState] = useState<ThemeMode>(initialMode);
  const [ready, setReady] = useState(bootstrapped);
  const [systemScheme, setSystemScheme] = useState<ColorSchemeName>(
    Appearance.getColorScheme() ?? 'light',
  );

  const setThemePreference = useCallback((next: ThemePreference) => {
    const normalized = normalizeThemePreference(next);
    setModeState(normalized);
    SecureStore.setItemAsync(ARU_THEME_MODE_KEY, normalized).catch(() => undefined);
    SecureStore.deleteItemAsync(WIEZ_THEME_MODE_KEY).catch(() => undefined);
  }, []);

  const syncThemePreferenceFromBackend = useCallback((next: unknown) => {
    setThemePreference(normalizeThemePreference(next));
  }, [setThemePreference]);

  useEffect(() => {
    setModeState(initialMode);
    setReady(bootstrapped);
  }, [bootstrapped, initialMode]);

  useEffect(() => {
    if (bootstrapped) {
      return;
    }

    let isMounted = true;

    SecureStore.getItemAsync(ARU_THEME_MODE_KEY)
      .then(async (value) => {
        if (value) return value;
        const legacy = await SecureStore.getItemAsync(WIEZ_THEME_MODE_KEY).catch(() => null);
        if (legacy) {
          SecureStore.setItemAsync(ARU_THEME_MODE_KEY, legacy).catch(() => undefined);
          SecureStore.deleteItemAsync(WIEZ_THEME_MODE_KEY).catch(() => undefined);
          return legacy;
        }
        return null;
      })
      .then((value) => {
        if (!isMounted) return;
        setModeState(normalizeThemePreference(value));
      })
      .catch(() => undefined)
      .finally(() => {
        if (isMounted) setReady(true);
      });

    return () => {
      isMounted = false;
    };
  }, [bootstrapped]);

  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      setSystemScheme(colorScheme);
    });
    return () => sub.remove();
  }, []);

  const scheme = useMemo(() => computeScheme(mode, systemScheme), [mode, systemScheme]);

  const theme = useMemo(() => tokens.themes[scheme], [scheme]);

  const resolvedSystemScheme: ResolvedTheme = systemScheme === 'dark' ? 'dark' : 'light';

  const value = useMemo<ThemeContextValue>(
    () => ({
      ready,
      mode,
      themePreference: mode,
      resolvedTheme: scheme,
      setThemePreference,
      syncThemePreferenceFromBackend,
      setMode: setThemePreference,
      scheme,
      systemScheme: resolvedSystemScheme,
      theme,
    }),
    [ready, mode, setThemePreference, syncThemePreferenceFromBackend, scheme, resolvedSystemScheme, theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function DarkStageThemeScope({ children }: { children: React.ReactNode }) {
  const parent = useTheme();

  const value = useMemo<ThemeContextValue>(
    () => ({ ...parent, resolvedTheme: 'dark', scheme: 'dark', theme: tokens.themes.dark }),
    [parent],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function DeferredThemeScope({
  deferred,
  children,
}: {
  deferred: boolean;
  children: React.ReactNode;
}) {
  const parent = useTheme();
  const lagging = React.useDeferredValue(parent);

  return (
    <ThemeContext.Provider value={deferred ? lagging : parent}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
