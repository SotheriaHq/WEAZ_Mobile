import { useEffect, useLayoutEffect } from 'react';
import { AppState } from 'react-native';
import { getApiSessionScope } from '@/src/api/httpClient';
import { UserPreferencesApi } from '@/src/api/UserPreferencesApi';
import { useAuth } from '@/src/auth/AuthContext';
import { useTheme } from '@/src/theme/ThemeProvider';
import { normalizeThemePreference } from '@/src/types/theme';

export function ThemeBackendSync() {
  const { status, user, sessionSettled } = useAuth();
  const { syncThemePreferenceFromBackend, themeSession } = useTheme();
  const userId = status === 'authenticated' ? user?.id : undefined;
  const session = getApiSessionScope();
  const scope = userId ? `${userId}:${session}` : null;
  const theme = userId ? normalizeThemePreference(user?.themePreference) : 'light';

  useLayoutEffect(() => {
    themeSession.adopt(scope, theme, syncThemePreferenceFromBackend, sessionSettled);
  }, [scope, sessionSettled, syncThemePreferenceFromBackend, theme, themeSession]);

  useEffect(() => {
    if (!scope || !userId) return;
    let previous = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      const becameActive = previous !== 'active' && next === 'active';
      previous = next;
      if (!becameActive) return;
      void themeSession.refresh(
        scope,
        () => getApiSessionScope() === session,
        () => UserPreferencesApi.getThemePreference(session, userId),
        syncThemePreferenceFromBackend,
      );
    });
    return () => sub.remove();
  }, [scope, session, syncThemePreferenceFromBackend, themeSession, userId]);

  return null;
}
