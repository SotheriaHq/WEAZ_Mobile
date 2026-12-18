import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

import {
  apiClient,
  type AccountBoundRequestConfig,
  beginAuthTransition,
  refreshAccessToken,
  getApiRefreshToken,
  setSessionRotationHandler,
  markApiAuthHydrated,
  setApiAuthToken,
  setApiRefreshToken,
  setUnauthorizedHandler,
} from '@/src/api/httpClient';
import {
  getAccessToken,
  getCachedAuthUser,
  getRefreshToken,
  setAccessToken,
  setSessionTokens,
  setCachedAuthUser,
  setRefreshToken,
} from '@/src/storage/secureStorage';
import { googleAuth, type GoogleAuthParams } from '@/src/api/AuthApi';
import type { LegalAcceptancePayload } from '@/src/api/LegalApi';
import { queryClient, WIEZ_QUERY_STALE_TIME_MS } from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';
import { normalizeThemePreference, type ThemePreference } from '@/src/types/theme';
import { resolveProfileImageSource } from '@/src/utils/profileImage';
import { isWiezDebugEnabled } from '@/src/features/feed/utils/feedDiagnostics';
import {
  ACTIVE_BRAND_STORAGE_KEY,
  clearMobilePrivateSessionState,
} from '@/src/auth/sessionCleanup';
import { useCommitCost, useRenderCause } from '@/src/perf/commitCost';
import { perfRecordUserMutation } from '@/src/perf/wiezPerf';
import { isEquivalentAuthUser } from '@/src/auth/authUserEquality';
import {
  AuthRequestError,
  extractAuthErrorCode,
  extractAuthFieldErrors,
  GENERIC_AUTH_ERROR_MESSAGE,
} from '@/src/auth/authErrors';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export type BrandMemberRole =
  | 'OWNER'
  | 'MANAGER'
  | 'CATALOG_MANAGER'
  | 'ORDER_MANAGER'
  | 'SUPPORT_AGENT'
  | 'VIEWER';
export type BrandMemberStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';
export type AuthBrandMembership = {
  brandId: string;
  brandName: string;
  role: BrandMemberRole;
  status: BrandMemberStatus;
  isOwner: boolean;
};

export type AuthUser = {
  id: string;
  email?: string | null;
  isEmailVerified?: boolean | null;
  themePreference: ThemePreference;
  type?: 'BRAND' | 'REGULAR' | string;
  /**
   * `Role` from the backend — SuperAdmin | Admin | User. Distinct from `type`,
   * which is the account KIND (brand or shopper). Surfaces here so shopper-only
   * prompts can skip console operators.
   */
  role?: 'SuperAdmin' | 'Admin' | 'User' | string | null;
  firstName?: string | null;
  lastName?: string | null;
  gender?: 'MALE' | 'FEMALE' | 'NON_BINARY' | 'UNSPECIFIED' | null;
  username?: string | null;
  brandFullName?: string | null;
  brandDescription?: string | null;
  brandCountry?: string | null;
  brandState?: string | null;
  brandCity?: string | null;
  brandTags?: string[];
  brandBusinessType?: string | null;
  socialInstagram?: string | null;
  socialFacebook?: string | null;
  socialTwitter?: string | null;
  socialWebsite?: string | null;
  phoneNumber?: string | null;
  profileImage?: string | null;
  profileImageId?: string | null;
  profileImageFile?: {
    id?: string | null;
    s3Url?: string | null;
    url?: string | null;
  } | null;
  profilePhotoUpdatedAt?: string | null;
  bannerImage?: string | null;
  bannerImageId?: string | null;
  bannerImageFile?: {
    id?: string | null;
    s3Url?: string | null;
    url?: string | null;
  } | null;
  verificationStatus?: string | null;
  isVerifiedBrand?: boolean | null;
  storeId?: string | null;
  activeBrandId?: string | null;
  brandMemberships: AuthBrandMembership[];
  updatedAt?: string | null;
};

type SignInParams = {
  email: string;
  password?: string;
  tokenPayload?: any;
};

type SignUpParams = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  type?: 'BRAND' | 'REGULAR';
  brandFullName?: string;
  legalAcceptances?: LegalAcceptancePayload[];
};

type SignupOutcome = {
  signInRequired: boolean;
  deliveryStatus?: string;
};

function readSignupOutcome(data: unknown): SignupOutcome {
  const payload = data as { sessionStatus?: string; verificationEmail?: { status?: string } } | null;
  return {
    signInRequired: payload?.sessionStatus === 'SIGN_IN_REQUIRED',
    deliveryStatus: payload?.verificationEmail?.status,
  };
}

type AuthContextValue = {
  status: AuthStatus;
  localSessionReady: boolean;
  sessionSettled: boolean;
  isAuthenticated: boolean;
  token: string | null;
  user: AuthUser | null;
  updateUser: (patch: Partial<AuthUser>, source?: string) => void;
  setActiveBrandId: (brandId: string | null) => Promise<void>;
  validateToken: (options?: { forceRefresh?: boolean }) => Promise<boolean>;
  signIn: (params: SignInParams) => Promise<void>;
  signUp: (params: SignUpParams) => Promise<SignupOutcome>;
  signInWithGoogle: (params: GoogleAuthParams) => Promise<SignupOutcome>;
  signOut: () => Promise<void>;
};

type AuthSessionContextValue = {
  status: AuthStatus;
  localSessionReady: boolean;
  sessionSettled: boolean;
  isAuthenticated: boolean;
  token: string | null;
  userId: string | null;
  userType: AuthUser['type'] | null;
  userEmailVerified: boolean | null;
  activeBrandId: string | null;
  hasActiveBrandMembership: boolean;
  setActiveBrandId: (brandId: string | null) => Promise<void>;
  updateUser: (patch: Partial<AuthUser>, source?: string) => void;
  validateToken: (options?: { forceRefresh?: boolean }) => Promise<boolean>;
  signIn: (params: SignInParams) => Promise<void>;
  signUp: (params: SignUpParams) => Promise<SignupOutcome>;
  signInWithGoogle: (params: GoogleAuthParams) => Promise<SignupOutcome>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

const INVISIBLE_AUTH_SPACING_REGEX =
  /[\u00A0\u1680\u180E\u2000-\u200D\u202F\u205F\u2060\u3000\uFEFF]/g;

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

let authBootstrapCompletionCount = 0;

function devAuthLog(event: string, details?: Record<string, unknown>) {
  if (!isWiezDebugEnabled('auth')) return;
  console.log('[auth-bootstrap]', details ? { event, ...details } : { event });
}

function containsInvisibleSpacing(value: string): boolean {
  INVISIBLE_AUTH_SPACING_REGEX.lastIndex = 0;
  return INVISIBLE_AUTH_SPACING_REGEX.test(value);
}

function summarizeSecret(value: string) {
  return {
    length: value.length,
    leadingWhitespace: /^\s/.test(value),
    trailingWhitespace: /\s$/.test(value),
    hasInvisibleSpacing: containsInvisibleSpacing(value),
    hasControlChars: CONTROL_CHAR_REGEX.test(value),
  };
}

function maskSecret(value: string): string {
  if (!value) return '(empty)';
  return '*'.repeat(value.length);
}

function summarizeIdentifier(value: string) {
  return {
    length: value.length,
    hasAtSign: value.includes('@'),
    leadingWhitespace: /^\s/.test(value),
    trailingWhitespace: /\s$/.test(value),
    hasInvisibleSpacing: containsInvisibleSpacing(value),
    hasControlChars: CONTROL_CHAR_REGEX.test(value),
  };
}

function sanitizeLoginIdentifier(value: string): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(INVISIBLE_AUTH_SPACING_REGEX, '')
    .trim();
}

function sanitizeLoginPassword(value: string): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(INVISIBLE_AUTH_SPACING_REGEX, '');
}

function unwrapData<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as any)) {
    return (payload as any).data as T;
  }
  return payload as T;
}

const normalizeAuthFile = (candidates: unknown[]) => {
  const candidate = candidates.find((value) => value && typeof value === 'object') as any;

  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  return {
    id: candidate.id ?? candidate.fileId ?? null,
    s3Url: candidate.s3Url ?? candidate.url ?? null,
    url: candidate.url ?? candidate.s3Url ?? null,
  };
};

const normalizeAuthImageFile = (raw: any) =>
  normalizeAuthFile([
    raw?.profileImageFile,
    raw?.user?.profileImageFile,
    raw?.logoImageMeta,
    raw?.user?.logoImageMeta,
    raw?.brandLogoFile,
    raw?.user?.brandLogoFile,
  ]);

const normalizeAuthBannerFile = (raw: any) =>
  normalizeAuthFile([
    raw?.bannerImageFile,
    raw?.user?.bannerImageFile,
    raw?.bannerImageMeta,
    raw?.user?.bannerImageMeta,
  ]);

const normalizeBrandMemberships = (raw: any): AuthBrandMembership[] => {
  const source = Array.isArray(raw?.brandMemberships)
    ? raw.brandMemberships
    : Array.isArray(raw?.user?.brandMemberships)
      ? raw.user.brandMemberships
      : [];

  return source
    .map((membership: any) => ({
      brandId: String(membership?.brandId ?? ''),
      brandName: String(membership?.brandName ?? ''),
      role: String(membership?.role ?? 'VIEWER') as BrandMemberRole,
      status: String(membership?.status ?? 'REMOVED') as BrandMemberStatus,
      isOwner: Boolean(membership?.isOwner),
    }))
    .filter((membership: AuthBrandMembership) => membership.brandId.length > 0);
};

function normalizeAuthUser(raw: unknown): AuthUser | null {
  if (!raw || typeof raw !== 'object') return null;

  const source = raw as any;
  const nestedUser = source.user && typeof source.user === 'object' ? source.user : null;
  const id = String(source.id ?? nestedUser?.id ?? '');
  if (!id) return null;

  const resolvedImage = resolveProfileImageSource({
    profileImage: source.profileImage ?? nestedUser?.profileImage ?? null,
    profileImageId: source.profileImageId ?? nestedUser?.profileImageId ?? null,
    profileImageFile: source.profileImageFile ?? nestedUser?.profileImageFile ?? null,
    logoImage: source.logoImage ?? nestedUser?.logoImage ?? null,
    logoImageId: source.logoImageId ?? nestedUser?.logoImageId ?? null,
    logoImageMeta: source.logoImageMeta ?? nestedUser?.logoImageMeta ?? null,
    brandLogo: source.brandLogo ?? nestedUser?.brandLogo ?? null,
    brandLogoId: source.brandLogoId ?? nestedUser?.brandLogoId ?? null,
    brandLogoFile: source.brandLogoFile ?? nestedUser?.brandLogoFile ?? null,
    avatarUrl: source.avatarUrl ?? nestedUser?.avatarUrl ?? null,
  });

  const brandMemberships = normalizeBrandMemberships(source);
  const activeBrandId =
    source.activeBrandId ??
    nestedUser?.activeBrandId ??
    source.storeId ??
    nestedUser?.storeId ??
    brandMemberships.find((membership) => membership.status === 'ACTIVE')?.brandId ??
    null;

  return {
    id,
    email: source.email ?? nestedUser?.email ?? null,
    isEmailVerified:
      typeof (source.isEmailVerified ?? nestedUser?.isEmailVerified) === 'boolean'
        ? Boolean(source.isEmailVerified ?? nestedUser?.isEmailVerified)
        : null,
    themePreference: normalizeThemePreference(source.themePreference ?? nestedUser?.themePreference),
    type: source.type ?? nestedUser?.type ?? null,
    role: source.role ?? nestedUser?.role ?? null,
    firstName: source.firstName ?? nestedUser?.firstName ?? null,
    lastName: source.lastName ?? nestedUser?.lastName ?? null,
    gender: source.gender ?? nestedUser?.gender ?? null,
    username: source.username ?? nestedUser?.username ?? null,
    brandFullName: source.brandFullName ?? nestedUser?.brandFullName ?? null,
    brandDescription:
      source.brandDescription ??
      source.description ??
      nestedUser?.brandDescription ??
      nestedUser?.description ??
      null,
    brandCountry: source.brandCountry ?? source.country ?? nestedUser?.brandCountry ?? nestedUser?.country ?? null,
    brandState: source.brandState ?? source.state ?? nestedUser?.brandState ?? nestedUser?.state ?? null,
    brandCity: source.brandCity ?? source.city ?? nestedUser?.brandCity ?? nestedUser?.city ?? null,
    brandTags:
      (Array.isArray(source.brandTags) ? source.brandTags : Array.isArray(source.tags) ? source.tags : Array.isArray(source.hashtags) ? source.hashtags : null) ??
      (Array.isArray(nestedUser?.brandTags)
        ? nestedUser.brandTags
        : Array.isArray(nestedUser?.tags)
          ? nestedUser.tags
          : Array.isArray(nestedUser?.hashtags)
            ? nestedUser.hashtags
            : null) ??
      [],
    brandBusinessType:
      source.brandBusinessType ??
      source.businessType ??
      nestedUser?.brandBusinessType ??
      nestedUser?.businessType ??
      null,
    socialInstagram: source.socialInstagram ?? nestedUser?.socialInstagram ?? source.socialLinks?.instagram ?? nestedUser?.socialLinks?.instagram ?? null,
    socialFacebook: source.socialFacebook ?? nestedUser?.socialFacebook ?? source.socialLinks?.facebook ?? nestedUser?.socialLinks?.facebook ?? null,
    socialTwitter: source.socialTwitter ?? nestedUser?.socialTwitter ?? source.socialLinks?.twitter ?? nestedUser?.socialLinks?.twitter ?? null,
    socialWebsite: source.socialWebsite ?? nestedUser?.socialWebsite ?? source.socialLinks?.website ?? nestedUser?.socialLinks?.website ?? null,
    phoneNumber: source.phoneNumber ?? nestedUser?.phoneNumber ?? null,
    profileImage: resolvedImage.src,
    profileImageId: resolvedImage.fileId,
    profileImageFile: normalizeAuthImageFile(source),
    profilePhotoUpdatedAt: source.profilePhotoUpdatedAt ?? nestedUser?.profilePhotoUpdatedAt ?? null,
    bannerImage: source.bannerImage ?? nestedUser?.bannerImage ?? null,
    bannerImageId: source.bannerImageId ?? nestedUser?.bannerImageId ?? null,
    bannerImageFile: normalizeAuthBannerFile(source),
    verificationStatus: source.verificationStatus ?? nestedUser?.verificationStatus ?? null,
    isVerifiedBrand: source.isVerifiedBrand ?? nestedUser?.isVerifiedBrand ?? null,
    storeId: source.storeId ?? nestedUser?.storeId ?? null,
    activeBrandId,
    brandMemberships,
    updatedAt: source.updatedAt ?? nestedUser?.updatedAt ?? null,
  };
}

function resolveSelectableActiveBrandId(user: AuthUser, preferredBrandId?: string | null): string | null {
  const activeMemberships = Array.isArray(user.brandMemberships)
    ? user.brandMemberships.filter((membership) => membership.status === 'ACTIVE')
    : [];
  if (preferredBrandId && activeMemberships.some((membership) => membership.brandId === preferredBrandId)) {
    return preferredBrandId;
  }
  if (user.activeBrandId && activeMemberships.some((membership) => membership.brandId === user.activeBrandId)) {
    return user.activeBrandId;
  }
  if (user.type === 'BRAND' && user.storeId && activeMemberships.length === 0) {
    return user.storeId;
  }
  return activeMemberships[0]?.brandId ?? user.activeBrandId ?? null;
}

function extractAuthErrorMessage(error: unknown): string | null {
  const candidates = [
    (error as any)?.response?.data?.message,
    (error as any)?.response?.data?.error,
    (error as any)?.response?.data?.errors,
    (error as any)?.response?.data,
    (error as any)?.message,
  ];

  const flatten = (value: unknown): string | null => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }

    if (Array.isArray(value)) {
      const joined = value.map((item) => flatten(item)).filter(Boolean).join(' ');
      return joined.length > 0 ? joined : null;
    }

    if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      for (const key of ['message', 'error', 'detail', 'details']) {
        const nested = flatten(record[key]);
        if (nested) return nested;
      }
    }

    return null;
  };

  for (const candidate of candidates) {
    const message = flatten(candidate);
    if (message) return message;
  }

  return null;
}

function normalizeAuthErrorMessage(error: unknown, fallbackMessage: string): string {
  const rawMessage = extractAuthErrorMessage(error);
  const lowerMessage = rawMessage?.toLowerCase() ?? '';
  const status = Number((error as any)?.response?.status ?? 0) || null;

  if (!status && /network|failed to fetch|network request failed|timeout|econn/i.test(lowerMessage)) {
    return 'Network error. Check your connection and try again.';
  }

  if (status === 401) {
    return 'Invalid email or password. Check your details and try again.';
  }

  if (status === 409 || /already exist|already exists|already in use|duplicate/i.test(lowerMessage)) {
    return 'That email is already in use. Sign in instead.';
  }

  if (/invalid email|please provide a valid email address|email is required/i.test(lowerMessage)) {
    return 'Enter a valid email address.';
  }

  if (
    /password must be at least|password is required|password cannot be empty|too common|too easy to guess|repeated patterns|password must be at most/i.test(
      lowerMessage,
    )
  ) {
    return 'Use a stronger password with at least 12 characters.';
  }

  if (/missing required fields|first name is required|last name is required|brand full name/i.test(lowerMessage)) {
    return 'Complete all required signup fields.';
  }

  return fallbackMessage;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  useCommitCost('P:Auth');
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [localSessionReady, setLocalSessionReady] = useState(false);
  /**
   * Has the session been through a server round-trip yet?
   *
   * Cold start restores a CACHED user and reports `authenticated` immediately,
   * on purpose: the Runway must paint at once rather than block on the network.
   * But that means `status === 'authenticated'` can be a guess, and for 3-5s
   * (a request timing out against a dead or unreachable API) a screen full of
   * private data renders off a session that is about to be rejected — then
   * swaps to the guest state under the reader.
   *
   * `localSessionReady` cannot answer this: it means "local storage was read",
   * which is true precisely when the guess is made.
   *
   * SETTLED, not "verified", is deliberate. A non-401 failure keeps the cached
   * session on purpose (see `validateTokenImpl`'s catch) so the app works
   * offline — so a flag meaning "the server confirmed this" would never turn
   * true offline, and anything waiting on it would hang forever. This turns
   * true when the validation attempt FINISHES, whatever the outcome, so a
   * screen holding private data can wait for the answer without risking a
   * permanent spinner.
   */
  const [sessionSettled, setSessionSettled] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [refreshTokenState, setRefreshTokenState] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [selectedActiveBrandId, setSelectedActiveBrandId] = useState<string | null>(null);

  const bootstrappedRef = useRef(false);
  const selectedActiveBrandIdRef = useRef<string | null>(null);

  const cacheAuthenticatedUser = useCallback((accessToken: string | null, nextUser: AuthUser) => {
    if (!accessToken) return;
    void setCachedAuthUser(accessToken, nextUser).catch(() => undefined);
  }, []);

  const applyActiveBrandSelection = useCallback((nextUser: AuthUser): AuthUser => {
    return {
      ...nextUser,
      activeBrandId: resolveSelectableActiveBrandId(
        nextUser,
        selectedActiveBrandIdRef.current,
      ),
    };
  }, []);

  const signOutImpl = useCallback(async (options?: { notifyServer?: boolean }) => {
    beginAuthTransition();
    const notifyServer = options?.notifyServer ?? true;
    const revokeOnServer = (refreshToken: string | null) => {
      // Local sign-out must never be held hostage by a slow or offline API.
      // The request is created while this account's credentials are still
      // present; local tokens and private data are cleared immediately after.
      if (!token) return;
      void apiClient
        .post('/auth/logout', { refreshToken: refreshToken ?? undefined }, { _accountToken: token } as AccountBoundRequestConfig)
        .catch(() => undefined);
    };

    if (notifyServer) {
      if (refreshTokenState) {
        revokeOnServer(refreshTokenState);
      } else {
        // A missing in-memory refresh token is unusual but recoverable. Do not
        // await SecureStore before clearing the account from the visible app.
        void getRefreshToken().then(revokeOnServer).catch(() => undefined);
      }
    }

    setApiAuthToken(null);
    setApiRefreshToken(null);
    setToken(null);
    setRefreshTokenState(null);
    perfRecordUserMutation('signOut');
    setUser(null);
    setSelectedActiveBrandId(null);
    selectedActiveBrandIdRef.current = null;
    setStatus('unauthenticated');
    // Signed out is a settled answer — nothing private left to wait on.
    setSessionSettled(true);
    // This performs all in-memory isolation before its first await. Durable
    // storage and push cleanup continue safely after the guest UI is visible.
    // The outgoing account's token: push deactivation runs after the session
    // above is cleared and must still be sent as that account.
    void clearMobilePrivateSessionState({ client: queryClient, pushAccountToken: token });
  }, [refreshTokenState, token]);

  /**
   * Stable `signOut`, for the same reason as `validateToken` below.
   *
   * The implementation depends on `refreshTokenState`, and the session-restore
   * effect both DEPENDS on `signOut` and CALLS `setRefreshTokenState`. So
   * restoring a session gave `signOut` a new identity, which re-ran the whole
   * restore — re-reading SecureStore, re-setting the API token and firing
   * `validateToken` again. Combined with the unstable `validateToken` it
   * compounded into the repeated bootstrap visible in the device logs, and is
   * a large part of why authenticated requests were going out before the token
   * had settled and coming back 401.
   */
  const signOutImplRef = useRef(signOutImpl);
  signOutImplRef.current = signOutImpl;
  const signOut = useCallback(
    (options?: { notifyServer?: boolean }): Promise<void> => signOutImplRef.current(options),
    [],
  );

  /*
    `source` names the CALLER, and it is not decoration.

    Four captures narrowed this down one step at a time: `causes=` said the auth
    user changed, `userSet=` said `updateUser` changed it, and neither could say
    WHO called `updateUser`. That cost a build and a device capture each time.
    Sixteen call sites now identify themselves, so one capture answers the
    question instead of one capture per hypothesis.
  */
  const updateUser = useCallback((patch: Partial<AuthUser>, source = 'untagged') => {
    setUser((current) => {
      if (!current) return current;

      /*
        A patch that changes nothing must not replace the user.

        MEASURED, 2026-10-12 capture on `93cfac7`:
        `causes=P:Auth:user+value+sessionValue×6` — the auth user's identity
        changed six times inside one ten second flow window, rebuilding both
        context values each time and re-rendering every `useAuth()` consumer
        in the app.

        This setter was the mechanism. It built `{ ...current }` and returned a
        fresh object unconditionally, so React could never bail out — a patch
        asking for values the user already had still produced a brand new
        reference, and a new context value reaches every consumer directly
        without consulting element identity.

        That turned one caller into a loop. `loadProfile` in
        `app/(tabs)/catalog/index.tsx` lists `user` in its dependencies and
        calls this inside, so: new user, new `loadProfile`, the effect re-fires,
        this is called again. Nothing terminated it except how long a whole-app
        re-render took — about 450ms, which is the six.

        The patch in that caller is a no-op after its first application: the
        values come off a stable `profileQuery.data`, so each one is already
        `Object.is`-equal to what the user holds. Bailing out ends the loop at
        one iteration.

        Deliberately conservative: it bails ONLY when every defined patch value
        is already identical by reference. An object or array rebuilt with equal
        contents still counts as a change, so this can do redundant work but
        cannot skip a real one.
      */
      let changesSomething = false;
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) continue;
        if (Object.is((current as Record<string, unknown>)[key], value)) continue;
        changesSomething = true;
        break;
      }
      if (!changesSomething) {
        perfRecordUserMutation('updateUser:nochange:' + source);
        return current;
      }

      const nextUser: AuthUser = { ...current };
      for (const [key, value] of Object.entries(patch)) {
        if (value !== undefined) {
          (nextUser as any)[key] = value;
        }
      }

      const normalized = normalizeAuthUser(nextUser) ?? nextUser;
      const selectedUser = applyActiveBrandSelection(normalized);

      /*
        Compared against the RESULT, not against the patch.

        The reference check above cannot work on its own, and the 2026-10-14
        capture proved it: `userSet=updateUser:patched×24` on every affected
        flow with `updateUser:nochange` never appearing once. Twenty-four calls,
        and the patch "differed" every single time.

        It differed because normalisation guarantees it. `normalizeAuthFile`
        returns a fresh `{ id, s3Url, url }` literal and
        `normalizeBrandMemberships` a fresh array of fresh objects, so
        `current.profileImageFile` is always the NORMALISED object while the
        patch carries the RAW one off the query. Those two are never
        `Object.is`-equal no matter how many times they are compared, so
        `changesSomething` was permanently true — and each call produced a new
        user, which republished the context, which rebuilt the caller, which
        called again. The bailout was comparing the wrong pair.

        Comparing the output is immune to that: a patch that changes nothing
        normalises to something equivalent to `current`, whatever identities
        the normalisers mint along the way.

        `setQueryData` and `cacheAuthenticatedUser` are deliberately BELOW this
        return. They are writes, and a cache write with observers is its own
        feedback path — there is no reason to perform either for a user that
        did not change.
      */
      if (isEquivalentAuthUser(current, selectedUser)) {
        perfRecordUserMutation('updateUser:equivalent:' + source);
        return current;
      }

      queryClient.setQueryData(queryKeys.auth.profile(), selectedUser);
      cacheAuthenticatedUser(token, selectedUser);
      perfRecordUserMutation('updateUser:patched:' + source);
      return selectedUser;
    });
  }, [applyActiveBrandSelection, cacheAuthenticatedUser, token]);

  const setActiveBrandId = useCallback(async (brandId: string | null) => {
    const normalizedBrandId = String(brandId ?? '').trim() || null;
    selectedActiveBrandIdRef.current = normalizedBrandId;
    setSelectedActiveBrandId(normalizedBrandId);
    if (normalizedBrandId) {
      await SecureStore.setItemAsync(ACTIVE_BRAND_STORAGE_KEY, normalizedBrandId);
    } else {
      await SecureStore.deleteItemAsync(ACTIVE_BRAND_STORAGE_KEY).catch(() => {});
    }

    setUser((current) => {
      if (!current) return current;
      const nextActiveBrandId = resolveSelectableActiveBrandId(current, normalizedBrandId);
      const nextUser = { ...current, activeBrandId: nextActiveBrandId };
      queryClient.setQueryData(queryKeys.auth.profile(), nextUser);
      cacheAuthenticatedUser(token, nextUser);
      perfRecordUserMutation('setActiveBrandId');
      return nextUser;
    });
  }, [cacheAuthenticatedUser, token]);

  const validateTokenImpl = useCallback(async (options?: { forceRefresh?: boolean }): Promise<boolean> => {
    const currentToken = token ?? (await getAccessToken());
    const forceRefresh = options?.forceRefresh ?? false;
    const startedAt = Date.now();

    devAuthLog('validation-start', {
      forceRefresh,
      hasToken: Boolean(currentToken),
    });

    if (!currentToken) {
      // No token at all → already logged out. Clear local state only; do NOT
      // POST /auth/logout (there is no session to revoke and it just 401s).
      await signOut({ notifyServer: false });
      devAuthLog('validation-end', { outcome: 'missing-token', durationMs: Date.now() - startedAt });
      return false;
    }

    try {
      setApiAuthToken(currentToken);
      const profile = await queryClient.fetchQuery({
        queryKey: queryKeys.auth.profile(),
        queryFn: async () => {
          const response = await apiClient.get('/auth/profile');
          return unwrapData<any>(response.data);
        },
        staleTime: forceRefresh ? 0 : WIEZ_QUERY_STALE_TIME_MS,
      });

      const mappedUser = normalizeAuthUser(profile);

      if (!mappedUser?.id) throw new Error('Invalid profile response');

      const selectedUser = applyActiveBrandSelection(mappedUser);
      queryClient.setQueryData(queryKeys.auth.profile(), selectedUser);
      perfRecordUserMutation('validate');
      setUser(selectedUser);
      setToken(currentToken);
      setStatus('authenticated');
      setSessionSettled(true);
      cacheAuthenticatedUser(currentToken, selectedUser);
      devAuthLog('validation-end', { outcome: 'authenticated', durationMs: Date.now() - startedAt });
      return true;
    } catch (error) {
      const statusCode = Number((error as any)?.response?.status ?? 0);
      if (statusCode === 403) {
        await signOut({ notifyServer: false });
        devAuthLog('validation-end', { outcome: 'forbidden', durationMs: Date.now() - startedAt });
        return false;
      }
      if (statusCode !== 401) {
        // A transient profile refresh failure must preserve the last authenticated
        // snapshot. Only an explicit 401/403 proves that the local session is invalid.
        devAuthLog('validation-end', { outcome: 'offline-or-transient', durationMs: Date.now() - startedAt });
        return false;
      }
      await signOut({ notifyServer: false });
      devAuthLog('validation-end', { outcome: 'unauthorized', durationMs: Date.now() - startedAt });
      return false;
    }
  }, [applyActiveBrandSelection, cacheAuthenticatedUser, signOut, token]);

  /**
   * A STABLE `validateToken`. This closed an infinite request loop.
   *
   * The implementation above legitimately depends on `token` and on callbacks
   * derived from `user` — and it CALLS `setToken`/`setUser`. So every
   * successful run gave itself a new identity. Any `useEffect` listing
   * `validateToken` in its dependencies therefore re-ran, called it again, got
   * another new identity, and re-ran again: `EmailVerificationNotice` and
   * `verify-email.tsx` both do exactly that, which is the wall of back-to-back
   * `GET /auth/profile` calls in the device logs — dozens per second, each one
   * `forceRefresh` so nothing could be served from cache.
   *
   * Consumers get this wrapper, whose identity never changes, while the ref
   * always points at the current implementation. Nothing else about the
   * behaviour moves; the callback simply stops being a dependency that
   * mutates itself.
   */
  const validateTokenImplRef = useRef(validateTokenImpl);
  validateTokenImplRef.current = validateTokenImpl;

  /**
   * Concurrent validations share ONE round trip.
   *
   * The stable identity above stopped the self-retriggering loop, but not
   * genuine pile-ups: `EmailVerificationNotice` mounts on both the catalog and
   * me tabs and both stay attached, `me.tsx` validates on its own refresh, and
   * `verify-email.tsx` validates on open — so several callers routinely ask at
   * the same moment. Each passes `forceRefresh: true`, which sets `staleTime:
   * 0` and so deliberately defeats the React Query cache, and the axios
   * dedupe window is far shorter than the poll interval. Every caller became
   * its own `GET /auth/profile`.
   *
   * Sharing is safe when the caller did not ask to bypass the cache. A
   * `forceRefresh` arriving while a NON-forced validation is in flight is
   * deliberately NOT shared — it asked to bypass the cache and would otherwise
   * be answered by the very read it was trying to skip. A `forceRefresh` that
   * arrives while another forced read is already on the wire waits for that
   * read and then fetches again: the in-flight one may have started before
   * the inbox link confirmed the email, and returning it is why a pull to
   * refresh still showed the banner.
   */
  const inFlightValidationRef = useRef<{
    promise: Promise<boolean>;
    forceRefresh: boolean;
  } | null>(null);

  const validateToken = useCallback(
    (options?: { forceRefresh?: boolean }): Promise<boolean> => {
      const forceRefresh = Boolean(options?.forceRefresh);
      const inFlight = inFlightValidationRef.current;
      if (inFlight && forceRefresh && inFlight.forceRefresh) {
        return inFlight.promise.then(() => validateToken({ forceRefresh: true }));
      }
      if (inFlight && !forceRefresh) {
        return inFlight.promise;
      }

      const promise = validateTokenImplRef.current(options).finally(() => {
        if (inFlightValidationRef.current?.promise === promise) {
          inFlightValidationRef.current = null;
        }
      });

      inFlightValidationRef.current = { promise, forceRefresh };
      return promise;
    },
    [],
  );

  const applyAuthResponse = useCallback(async (rawData: unknown) => {
    beginAuthTransition();
    const data = unwrapData<any>(rawData);
    const accessToken: string | null = (data as any)?.accessToken ?? (data as any)?.token ?? null;
    const refreshToken: string | null = (data as any)?.refreshToken ?? null;

    if (!accessToken) {
      throw new Error('Authentication failed: missing access token');
    }

    await setSessionTokens(accessToken, refreshToken);
    setApiAuthToken(accessToken);
    setToken(accessToken);

    setApiRefreshToken(refreshToken);
    setRefreshTokenState(refreshToken);

    const rawUser = (data as any)?.user;
    const mappedUser = normalizeAuthUser(rawUser);
    if (mappedUser?.id) {
      const selectedUser = applyActiveBrandSelection(mappedUser);
      queryClient.setQueryData(queryKeys.auth.profile(), selectedUser);
      perfRecordUserMutation('authResponse');
      setUser(selectedUser);
      setStatus('authenticated');
      // This user came back IN the sign-in response — already server-proven.
      setSessionSettled(true);
      cacheAuthenticatedUser(accessToken, selectedUser);
    } else {
      setStatus('loading');
      await validateToken();
    }
  }, [applyActiveBrandSelection, cacheAuthenticatedUser, validateToken]);

  const signIn = useCallback(async ({ email, password, tokenPayload }: SignInParams) => {
    try {
      setApiAuthToken(null);
      setApiRefreshToken(null);
      setToken(null);
      setRefreshTokenState(null);
      perfRecordUserMutation('authResponse:cleared');
      setUser(null);
      setSelectedActiveBrandId(null);
      selectedActiveBrandIdRef.current = null;
      await clearMobilePrivateSessionState({
        client: queryClient,
        deactivatePushToken: false,
      });

      if (tokenPayload) {
        await applyAuthResponse(tokenPayload);
        return;
      }

      const rawIdentifier = String(email ?? '');
      const rawPassword = String(password ?? '');
      const normalizedIdentifier = sanitizeLoginIdentifier(email);
      const sanitizedPassword = sanitizeLoginPassword(password ?? '');
      const looksLikeEmail = normalizedIdentifier.includes('@');

      if (isWiezDebugEnabled('auth')) {
        console.log('[auth] login submit diagnostics', {
          rawIdentifierMeta: summarizeIdentifier(rawIdentifier),
          normalizedIdentifierMeta: summarizeIdentifier(normalizedIdentifier),
          identifierChanged: rawIdentifier !== normalizedIdentifier,
          looksLikeEmail,
          rawPasswordMeta: summarizeSecret(rawPassword),
          sanitizedPasswordMeta: summarizeSecret(sanitizedPassword),
        });
      }

      if (!normalizedIdentifier || !sanitizedPassword) {
        throw new Error('Login failed: missing identifier or password');
      }

      const loginWithPayload = (
        candidatePayload: { email: string; password: string } | { identifier: string; password: string },
        label: string,
      ) => {
        if (isWiezDebugEnabled('auth')) {
          console.log('[auth] /auth/login payload', {
            attempt: label,
            payload: {
              field: 'email' in candidatePayload ? 'email' : 'identifier',
              identifierMeta: summarizeIdentifier(
                'email' in candidatePayload ? candidatePayload.email : candidatePayload.identifier,
              ),
              password: maskSecret(candidatePayload.password),
            },
            passwordMeta: summarizeSecret(candidatePayload.password),
          });
        }

        return apiClient.post('/auth/login', candidatePayload).catch((error) => {
          if (isWiezDebugEnabled('auth')) {
            console.log('[auth] login attempt failed', {
              attempt: label,
              status: (error as any)?.response?.status,
              data: (error as any)?.response?.data,
            });
          }
          throw error;
        });
      };

      const loginWithPassword = (candidatePassword: string, label: string) =>
        apiClient.post(
          '/auth/login',
          looksLikeEmail
            ? {
                email: normalizedIdentifier,
                password: candidatePassword,
              }
            : {
                identifier: normalizedIdentifier,
                password: candidatePassword,
              },
        ).catch((error) => {
          if (isWiezDebugEnabled('auth')) {
            console.log('[auth] login attempt failed', {
              attempt: label,
              status: (error as any)?.response?.status,
              data: (error as any)?.response?.data,
            });
          }
          throw error;
        });

      let response;
      try {
        try {
          response = await loginWithPassword(sanitizedPassword, 'primary');
        } catch (error: any) {
          const trimmedPassword = sanitizedPassword.trim();
          const canRetryWithTrimmedPassword =
            error?.response?.status === 401 && trimmedPassword !== sanitizedPassword;

          if (canRetryWithTrimmedPassword) {
            response = await loginWithPassword(trimmedPassword, 'trimmed-password-retry');
          } else if (error?.response?.status === 401 && looksLikeEmail) {
            response = await loginWithPayload(
              {
                identifier: normalizedIdentifier,
                password: sanitizedPassword,
              },
              'identifier-fallback',
            );
          } else {
            throw error;
          }
        }
      } catch (error: any) {
        throw new Error(
          normalizeAuthErrorMessage(
            error,
            'Unable to sign in right now. Check your connection and try again.',
          ),
        );
      }

      await applyAuthResponse(response.data);
    } catch (error: any) {
      throw new Error(
        normalizeAuthErrorMessage(
          error,
          'Unable to sign in right now. Check your connection and try again.',
        ),
      );
    }
  }, [applyAuthResponse]);

  const signUp = useCallback(async (params: SignUpParams) => {
    try {
      const payload = {
        firstName: params.firstName.trim(),
        lastName: params.lastName.trim(),
        email: params.email.trim(),
        password: params.password,
        type: params.type ?? 'REGULAR',
        brandFullName: params.brandFullName?.trim() || undefined,
        legalAcceptances: params.legalAcceptances,
      };

      const response = await apiClient.post('/auth/signup', payload, {
        headers: { Accept: 'application/json, application/vnd.aru.signup-outcome-v1+json;q=0.9' },
      });
      const data = unwrapData<any>(response.data);
      const accessToken: string | null = (data as any)?.accessToken ?? (data as any)?.token ?? null;

      const outcome = readSignupOutcome(data);
      if (outcome.signInRequired) return outcome;
      if (accessToken) {
        await applyAuthResponse(data);
        return outcome;
      }

      await signIn({ email: payload.email, password: payload.password });
      return outcome;
    } catch (error: any) {
      const fieldErrors = extractAuthFieldErrors(error);
      throw new AuthRequestError(
        Object.values(fieldErrors)[0] ??
          normalizeAuthErrorMessage(
            error,
            'Unable to create your account right now. Please try again.',
          ),
        {
          code: extractAuthErrorCode(error),
          status: Number(error?.response?.status) || undefined,
          fieldErrors,
        },
      );
    }
  }, [applyAuthResponse, signIn]);

  const signInWithGoogle = useCallback(async (params: GoogleAuthParams) => {
    try {
      const data = await googleAuth(params);
      const outcome = readSignupOutcome(data);
      if (params.intent === 'SIGNUP' && outcome.signInRequired) return outcome;
      await applyAuthResponse(data);
      return outcome;
    } catch (error: any) {
      // Keep the `code`. `GOOGLE_NO_ACCOUNT` and `EMAIL_ALREADY_EXISTS` are how
      // the API tells the screen to send the user to the *other* auth screen;
      // flattening this to `new Error(message)` threw that away and left login
      // with a dead end where a redirect to signup belongs.
      throw new AuthRequestError(
        extractAuthErrorMessage(error) ?? GENERIC_AUTH_ERROR_MESSAGE,
        {
          code: extractAuthErrorCode(error),
          status: Number(error?.response?.status) || undefined,
        },
      );
    }
  }, [applyAuthResponse]);

  useEffect(() => {
    if (bootstrappedRef.current) return;
    bootstrappedRef.current = true;

    let mounted = true;

    const run = async () => {
      try {
        const [storedActiveBrandId, stored, storedRefresh] = await Promise.all([
          SecureStore.getItemAsync(ACTIVE_BRAND_STORAGE_KEY).catch(() => null),
          getAccessToken(),
          getRefreshToken(),
        ]);
        selectedActiveBrandIdRef.current = storedActiveBrandId;
        setSelectedActiveBrandId(storedActiveBrandId);
        if (!mounted) return;

        if (!stored && !storedRefresh) {
          setApiAuthToken(null);
          setApiRefreshToken(null);
          setStatus('unauthenticated');
          setToken(null);
          setRefreshTokenState(null);
          perfRecordUserMutation('bootstrap:unauth');
          setUser(null);
          setLocalSessionReady(true);
          devAuthLog('local-session-ready', { outcome: 'unauthenticated' });
          await clearMobilePrivateSessionState({
            client: queryClient,
            deactivatePushToken: false,
          });
          return;
        }

        if (storedRefresh) {
          setApiRefreshToken(storedRefresh);
          setRefreshTokenState(storedRefresh);
        }

        if (stored) {
          setApiAuthToken(stored);
          setToken(stored);

          const cachedUser = normalizeAuthUser(await getCachedAuthUser(stored));
          if (cachedUser?.id) {
            const selectedUser = applyActiveBrandSelection(cachedUser);
            queryClient.setQueryData(queryKeys.auth.profile(), selectedUser);
            perfRecordUserMutation('bootstrap:cached');
            setUser(selectedUser);
            setStatus('authenticated');
          }

          setLocalSessionReady(true);
          devAuthLog('local-session-ready', {
            outcome: 'access-token-restored',
            cachedUser: Boolean(cachedUser?.id),
          });
        } else {
          setLocalSessionReady(true);
          devAuthLog('local-session-ready', { outcome: 'refresh-token-only' });
        }

        // If access token is missing but refresh token exists, bootstrap a new access token.
        if (!stored && storedRefresh) {
          try {
            const nextAccess = await refreshAccessToken();
            const nextRefresh = getApiRefreshToken();

            if (nextAccess) {
              await setAccessToken(nextAccess);
              setApiAuthToken(nextAccess);
              setToken(nextAccess);
            }
            if (nextRefresh) {
              await setRefreshToken(nextRefresh);
              setApiRefreshToken(nextRefresh);
              setRefreshTokenState(nextRefresh);
            }
          } catch {
            await signOut({ notifyServer: false });
            return;
          }
        }

        // Validate against protected endpoint; on failure, sign out.
        await validateToken();
      } finally {
        // Backstop for the API auth gate: `setApiAuthToken` opens it on every
        // normal path, but a restore that threw before reaching one would
        // otherwise leave every request waiting out the timeout.
        markApiAuthHydrated();
        if (mounted) {
          setLocalSessionReady(true);
          // validateToken sets status; ensure loading doesn't persist.
          setStatus((prev) => (prev === 'loading' ? 'unauthenticated' : prev));
          /*
            The bootstrap has now had its one chance at the server. Whatever it
            concluded — authenticated, signed out, or offline-so-keep-the-cache —
            the question is answered, and screens waiting on it must be released
            here. This is the only place that guarantees it, which is why it
            lives in the `finally` and not on any success path.
          */
          setSessionSettled(true);
          authBootstrapCompletionCount += 1;
          devAuthLog('complete', {
            authBootstrapCompletionCount,
            hadMountedProvider: mounted,
          });
        }
      }
    };

    void run();

    return () => {
      mounted = false;
    };
  }, [applyActiveBrandSelection, signOut, validateToken]);

  useEffect(() => {
    setSessionRotationHandler((access, refresh) => {
      setToken(access);
      setRefreshTokenState(refresh);
    });
    return () => setSessionRotationHandler(null);
  }, []);

  useEffect(() => {
    // Global 401 handler: clear token on unauthorized.
    setUnauthorizedHandler(() => {
      void signOut({ notifyServer: false });
    });

    return () => {
      setUnauthorizedHandler(null);
    };
  }, [signOut]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      localSessionReady,
      sessionSettled,
      isAuthenticated: status === 'authenticated',
      token,
      user,
      updateUser,
      setActiveBrandId,
      validateToken,
      signIn,
      signUp,
      signInWithGoogle,
      signOut,
    }),
    [status, localSessionReady, sessionSettled, token, user, updateUser, setActiveBrandId, validateToken, signIn, signUp, signInWithGoogle, signOut],
  );

  const sessionValue = useMemo<AuthSessionContextValue>(
    () => ({
      status,
      localSessionReady,
      sessionSettled,
      isAuthenticated: status === 'authenticated',
      token,
      userId: user?.id ?? null,
      userType: user?.type ?? null,
      userEmailVerified:
        typeof user?.isEmailVerified === 'boolean' ? user.isEmailVerified : null,
      activeBrandId: user?.activeBrandId ?? null,
      hasActiveBrandMembership: Boolean(
        user?.brandMemberships?.some((membership) => membership.status === 'ACTIVE') ||
          (user?.type === 'BRAND' && user?.activeBrandId),
      ),
      setActiveBrandId,
      updateUser,
      validateToken,
      signIn,
      signUp,
      signInWithGoogle,
      signOut,
    }),
    [status, localSessionReady, sessionSettled, token, user?.id, user?.type, user?.isEmailVerified, user?.activeBrandId, user?.brandMemberships, selectedActiveBrandId, setActiveBrandId, updateUser, validateToken, signIn, signUp, signInWithGoogle, signOut],
  );

  /*
    The 2026-10-12 capture put `P:Auth` at the same count as every screen —
    7, 16, 20 on separate flows — with nothing above it (`P:Theme`, `P:Toast`)
    recording anything. That makes this provider the top of the churn, and the
    mechanism is not in doubt: `{children}` is one element reference, so a bare
    re-render here would bail out, but a new CONTEXT VALUE reaches every
    consumer directly and no element identity is consulted.
    `useAuth()` is read by the tab shell, Runway, Market, Catalogue and Me —
    the exact set that re-renders.

    Which leaves two separate questions, and the ledger could answer neither:
    what re-renders this provider, and whether the value identity then moves.
    So both are reported. `value` and `sessionValue` are passed alongside the
    state they are built from — if they appear as changed on renders where no
    state did, the memo is being defeated and the propagation is the bug; if
    `user` appears, the cause is upstream in whatever called `setUser`, which
    hands every validation a FRESH object that no bailout can stop.

    `P:Auth:parent` would mean this provider is itself being re-rendered from
    above, and the search moves to `RootLayoutNav`.
  */
  useRenderCause('P:Auth', {
    status,
    localSessionReady,
    sessionSettled,
    token,
    user,
    selectedActiveBrandId,
    refreshTokenState,
    value,
    sessionValue,
  });

  return (
    <AuthSessionContext.Provider value={sessionValue}>
      <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
    </AuthSessionContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function useAuthSession(): AuthSessionContextValue {
  const ctx = useContext(AuthSessionContext);
  if (!ctx) throw new Error('useAuthSession must be used within AuthProvider');
  return ctx;
}
