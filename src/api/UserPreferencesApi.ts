import { apiClient, getApiSessionScope, type SessionRequestConfig } from '@/src/api/httpClient';
import { isThemePreference, normalizeThemePreference, type ThemePreference } from '@/src/types/theme';

type ThemePreferenceResponse =
  | { themePreference?: unknown }
  | { user?: { themePreference?: unknown } | null };

function unwrapData<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as any)) {
    return (payload as any).data as T;
  }
  return payload as T;
}

function readThemePreference(
  payload: ThemePreferenceResponse,
  fallback: ThemePreference,
): ThemePreference {
  if ('themePreference' in payload) {
    return normalizeThemePreference(payload.themePreference, fallback);
  }

  if ('user' in payload && payload.user && typeof payload.user === 'object') {
    return normalizeThemePreference(payload.user.themePreference, fallback);
  }

  return fallback;
}

export const UserPreferencesApi = {
  async getThemePreference(session: number, expectedUserId: string): Promise<ThemePreference> {
    const config: SessionRequestConfig = {
      _authScope: session,
      params: { _authProfileTs: Date.now() },
      headers: { 'Cache-Control': 'no-cache' },
    };
    const response = await apiClient.get('/auth/profile', config);
    type Profile = { id?: string; themePreference?: unknown };
    const profile = unwrapData<Profile & { user?: Profile }>(response.data);
    const user = profile?.user ?? profile;
    if (user?.id !== expectedUserId) throw new Error('Theme profile changed');
    if (!isThemePreference(user.themePreference)) throw new Error('Theme preference unavailable');
    return user.themePreference;
  },

  async updateThemePreference(
    themePreference: ThemePreference,
    session = getApiSessionScope(),
  ): Promise<{ themePreference: ThemePreference }> {
    const config: SessionRequestConfig = { _authScope: session };
    const response = await apiClient.patch('/users/me/preferences', { themePreference }, config);
    const payload = unwrapData<ThemePreferenceResponse>(response.data);

    return {
      themePreference: readThemePreference(payload, themePreference),
    };
  },
};
