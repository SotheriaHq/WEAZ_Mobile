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
  signUp: (params: SignUpParams) => Promise<void>;
  signInWithGoogle: (params: GoogleAuthParams) => Promise<void>;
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
  signUp: (params: SignUpParams) => Promise<void>;
  signInWithGoogle: (params: GoogleAuthParams) => Promise<void>;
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
      if (!token) return;
      void apiClient
        .post('/auth/logout', { refreshToken: refreshToken ?? undefined }, { _accountToken: token } as AccountBoundRequestConfig)
        .catch(() => undefined);
    };

    if (notifyServer) {
      if (refreshTokenState) {
        revokeOnServer(refreshTokenState);
      } else {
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
    setSessionSettled(true);
    void clearMobilePrivateSessionState({ client: queryClient, pushAccountToken: token });
  }, [refreshTokenState, token]);

  const signOutImplRef = useRef(signOutImpl);
  signOutImplRef.current = signOutImpl;
  const signOut = useCallback(
    (options?: { notifyServer?: boolean }): Promise<void> => signOutImplRef.current(options),
    [],
  );

  const updateUser = useCallback((patch: Partial<AuthUser>, source = 'untagged') => {
    setUser((current) => {
      if (!current) return current;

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
        devAuthLog('validation-end', { outcome: 'offline-or-transient', durationMs: Date.now() - startedAt });
        return false;
      }
      await signOut({ notifyServer: false });
      devAuthLog('validation-end', { outcome: 'unauthorized', durationMs: Date.now() - startedAt });
      return false;
    }
  }, [applyActiveBrandSelection, cacheAuthenticatedUser, signOut, token]);

  const validateTokenImplRef = useRef(validateTokenImpl);
  validateTokenImplRef.current = validateTokenImpl;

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

      const response = await apiClient.post('/auth/signup', payload);
      const data = unwrapData<any>(response.data);
      const accessToken: string | null = (data as any)?.accessToken ?? (data as any)?.token ?? null;

      if (accessToken) {
        await applyAuthResponse(data);
        return;
      }

      await signIn({ email: payload.email, password: payload.password });
    } catch (error: any) {
      throw new Error(
        normalizeAuthErrorMessage(
          error,
          'Unable to create your account right now. Please try again.',
        ),
      );
    }
  }, [applyAuthResponse, signIn]);

  const signInWithGoogle = useCallback(async (params: GoogleAuthParams) => {
    try {
      const data = await googleAuth(params);
      await applyAuthResponse(data);
    } catch (error: any) {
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

        await validateToken();
      } finally {
        markApiAuthHydrated();
        if (mounted) {
          setLocalSessionReady(true);
          setStatus((prev) => (prev === 'loading' ? 'unauthenticated' : prev));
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
