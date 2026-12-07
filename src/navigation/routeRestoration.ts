import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const SNAPSHOT_KEY = 'wiez.route-snapshot.v1';

export const ROUTE_RESTORE_MAX_AGE_MS = 30 * 60 * 1000;

export type RouteSnapshot = { href: string; userId: string | null; savedAt: number; build?: string | null };

export function currentBuildId(): string {
  const version =
    (Constants as { nativeApplicationVersion?: string | null }).nativeApplicationVersion ??
    Constants.expoConfig?.version ??
    'unknown';
  const sha = process.env.EXPO_PUBLIC_BUILD_SHA || 'local';
  return `${version}+${sha}`;
}

const NEVER_RESTORE: RegExp[] = [
  /^\/$/, // where a cold start lands anyway
  /^\/index$/, // the same Runway root, as the island's tab jump reports it
  /^\/oauthredirect/, // a spent Google callback
  /^\/(verify-email|reset-password)(\/|$)/, // single-use tokens
  /^\/(checkout|payment)(\/|$)/, // never drop someone back into a charge in flight
  /^\/modal(\/|$)/,
  /^\/\+not-found/,
  /^\/_sitemap/,
];

const SENSITIVE_PARAM = /token|code|secret|password|reference|otp/i;

export function buildRestorableHref(
  pathname: string | null | undefined,
  params: Record<string, string | string[] | undefined>,
): string | null {
  if (!pathname || NEVER_RESTORE.some((pattern) => pattern.test(pathname))) {
    return null;
  }

  const segments = new Set(
    pathname
      .split('/')
      .filter(Boolean)
      .map((segment) => {
        try {
          return decodeURIComponent(segment);
        } catch {
          return segment;
        }
      }),
  );

  const query = Object.entries(params)
    .flatMap(([key, raw]) => {
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (value == null || value === '' || segments.has(String(value)) || SENSITIVE_PARAM.test(key)) {
        return [];
      }
      return [`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`];
    })
    .join('&');

  return query ? `${pathname}?${query}` : pathname;
}

export async function saveRouteSnapshot(snapshot: RouteSnapshot): Promise<void> {
  try {
    await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Best effort: the worst case is today's behaviour, starting at home.
  }
}

export async function clearRouteSnapshot(): Promise<void> {
  try {
    await AsyncStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}

export async function takeRouteSnapshot(build: string = currentBuildId()): Promise<RouteSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(SNAPSHOT_KEY);
    const parsed = JSON.parse(raw) as Partial<RouteSnapshot>;
    if (typeof parsed.href !== 'string' || typeof parsed.savedAt !== 'number') return null;
    if (parsed.build !== build) return null;
    return {
      href: parsed.href,
      savedAt: parsed.savedAt,
      userId: typeof parsed.userId === 'string' ? parsed.userId : null,
      build: parsed.build,
    };
  } catch {
    return null;
  }
}
