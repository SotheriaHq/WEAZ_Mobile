import { useCallback } from 'react';
import { getApiSessionScope } from '@/src/api/httpClient';
import { UserPreferencesApi } from '@/src/api/UserPreferencesApi';
import { useAuth } from '@/src/auth/AuthContext';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import type { ThemePreference } from '@/src/types/theme';

export function useSyncedThemePreference() {
  const themeState = useTheme();
  const { status, user } = useAuth();
  const toast = useToast();

  const setThemePreference = useCallback(
    async (themePreference: ThemePreference) => {
      themeState.setThemePreference(themePreference);
      if (status !== 'authenticated' || !user?.id) return;

      const session = getApiSessionScope();
      await themeState.themeSession.save(
        `${user.id}:${session}`,
        themePreference,
        () => getApiSessionScope() === session,
        async () => (await UserPreferencesApi.updateThemePreference(themePreference, session)).themePreference,
        themeState.syncThemePreferenceFromBackend,
        () => toast.warning('Theme changed here, but could not be saved to your account. Try again.'),
      );
    },
    [status, themeState, toast, user?.id],
  );

  return { ...themeState, setThemePreference, setMode: setThemePreference };
}
