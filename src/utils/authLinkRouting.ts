export type MobileAuthRoute =
  | { pathname: '/(auth)/login'; params?: never }
  | {
      pathname: '/(auth)/reset-password';
      params?: {
        token?: string;
      };
    }
  | {
      pathname: '/(auth)/verify-email';
      params?: {
        token?: string;
        explicitConfirm?: '1';
      };
    };

const GROUPED_RESET_PASSWORD_ROUTE = '/(auth)/reset-password';
const GROUPED_VERIFY_EMAIL_ROUTE = '/(auth)/verify-email';

/**
 * `/verify-email`, `/verify-email/<token>`, and the grouped route forms.
 * The token lives in the path because an Android intent URL drops `?token=`
 * on the way into the app. The query form is still accepted.
 */
const AUTH_ROUTE_PATTERN =
  /^\/(?:\(auth\)\/)?(verify-email|reset-password)(?:\/([^/?#]+))?$/;

const normalizePath = (value: string): string => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return '/';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
};

const getQueryValue = (searchParams: URLSearchParams, key: string): string => {
  return searchParams.get(key)?.trim() ?? '';
};

const getRoutePath = (parsed: URL): string => {
  const isWebLink = parsed.protocol === 'http:' || parsed.protocol === 'https:';
  if (!isWebLink && parsed.hostname) {
    return normalizePath(
      `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`,
    );
  }

  return normalizePath(parsed.pathname);
};

export function resolveMobileAuthRoute(url: string | null | undefined): MobileAuthRoute | null {
  if (!url) return null;

  try {
    const parsed = new URL(url);
    const path = getRoutePath(parsed);
    const isNativeLoginLink = parsed.protocol === 'arumobile:' && path === '/login';
    const isVerifiedLoginLink = parsed.origin === 'https://weaz.me' && path === '/email/sign-in';
    if ((isNativeLoginLink || isVerifiedLoginLink) && !parsed.search && !parsed.hash &&
      !parsed.username && !parsed.password && !parsed.port) {
      return { pathname: '/(auth)/login' };
    }
    if (parsed.protocol === 'https:' && parsed.origin === 'https://weaz.me' &&
      path === '/email/verify' && !parsed.username && !parsed.password) {
      const fragment = new URLSearchParams(parsed.hash.slice(1));
      return {
        pathname: GROUPED_VERIFY_EMAIL_ROUTE,
        params: { token: getQueryValue(fragment, 'token'), explicitConfirm: '1' },
      };
    }
    // The new browser fallback route was never claimed by older installed apps.
    // New versions may safely claim it, and read only the trusted HTTPS fragment.
    if (path === '/email/reset') {
      if (parsed.origin !== 'https://weaz.me' || parsed.username || parsed.password) return null;
      const fragment = new URLSearchParams(parsed.hash.slice(1));
      const values = fragment.getAll('token').map(value=>value.trim());
      const token = !parsed.searchParams.has('token') && values.length && values.every(value=>value===values[0]) ? values[0] : '';
      return { pathname: GROUPED_RESET_PASSWORD_ROUTE, ...(token ? {params:{token}} : null) };
    }

    const match = path.match(AUTH_ROUTE_PATTERN);
    if (!match) return null;

    const pathToken = match[2] ? decodeURIComponent(match[2]) : '';
    let token = getQueryValue(parsed.searchParams, 'token') || pathToken;
    if (match[1] === 'reset-password' && parsed.origin === 'https://weaz.me' && !parsed.username && !parsed.password) {
      const fragment = new URLSearchParams(parsed.hash.slice(1));
      if (fragment.has('token')) {
        const values = [...fragment.getAll('token'), ...parsed.searchParams.getAll('token'), ...(pathToken ? [pathToken] : [])].map(value=>value.trim());
        token = values.every(value=>value===values[0]) ? values[0] : '';
      }
    }
    const pathname =
      match[1] === 'reset-password'
        ? GROUPED_RESET_PASSWORD_ROUTE
        : GROUPED_VERIFY_EMAIL_ROUTE;

    return {
      pathname,
      ...(token ? { params: { token } } : null),
    };
  } catch {
    return null;
  }
}
