import { useEffect, useSyncExternalStore } from 'react';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import type * as ExpoNotifications from 'expo-notifications';

import {
  NotificationsApi,
  type PushPlatform,
  type RegisterPushTokenPayload,
} from '@/src/api/NotificationsApi';
import { getActiveApiBaseUrl } from '@/src/api/httpClient';
import { ensureAndroidPushChannels } from '@/src/notifications/pushChannels';

type ExpoNotificationsModule = typeof ExpoNotifications;

export type PushRegistrationRecord = {
  userId: string;
  token: string;
  platform: PushPlatform;
  appVersion?: string | null;
  expoProjectId?: string | null;
  registeredAt?: number | null;
};

export type PushRegistrationResult =
  | { status: 'registered'; token: string }
  | { status: 'skipped'; reason: string }
  | { status: 'failed'; stage: 'device' | 'server'; reason: string };

export const PRIMARY_PUSH_REGISTRATION_STORAGE_KEY = 'aru.pushTokenRegistration.v1';
export const LEGACY_PUSH_REGISTRATION_STORAGE_KEY = 'wiez.pushTokenRegistration.v1';
export const PUSH_REGISTRATION_STORAGE_KEY = PRIMARY_PUSH_REGISTRATION_STORAGE_KEY;
const PUSH_REGISTRATION_REVALIDATION_MS = 24 * 60 * 60 * 1000;
const REGISTRATION_RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000];

let pushMutationTail: Promise<void> = Promise.resolve();

function enqueuePushMutation<T>(operation: () => Promise<T>): Promise<T> {
  const pending = pushMutationTail.then(operation);
  pushMutationTail = pending.then(() => undefined, () => undefined);
  return pending;
}
let lastSuccessfulRegistrationKey: string | null = null;
let lastSuccessfulRegistrationAt = 0;
let registrationEpoch = 0;
let acceptedPushRegistration: PushRegistrationRecord | null = null;

export type PushRegistrationState = {
  result: PushRegistrationResult | null;
  attemptedAt: number | null;
};
let registrationState: PushRegistrationState = { result: null, attemptedAt: null };
const registrationStateListeners = new Set<() => void>();

function publishRegistrationState(next: PushRegistrationState) {
  registrationState = next;
  registrationStateListeners.forEach((listener) => listener());
}

export function getPushRegistrationState(): PushRegistrationState {
  return registrationState;
}

export function subscribePushRegistrationState(listener: () => void): () => void {
  registrationStateListeners.add(listener);
  return () => {
    registrationStateListeners.delete(listener);
  };
}

export function usePushRegistrationState(): PushRegistrationState {
  return useSyncExternalStore(
    subscribePushRegistrationState,
    getPushRegistrationState,
    getPushRegistrationState,
  );
}

export function classifyDeviceRegistrationError(error: unknown): string {
  const message = String((error as { message?: unknown } | null)?.message ?? error ?? '');
  return /firebase|google-services|\bfcm\b|SENDER_ID|MISSING_INSTANCEID/i.test(message)
    ? 'push-service-not-configured'
    : 'device-registration-failed';
}

export type PushDeviceStatus = {
  phone: 'ready' | 'needs-app-update' | 'failed' | 'waiting-for-permission' | 'not-checked';
  server: 'saved' | 'failed' | 'waiting' | 'not-checked';
  retryable: boolean;
};

export function describePushDeviceStatus(result: PushRegistrationResult | null): PushDeviceStatus {
  if (!result) return { phone: 'not-checked', server: 'not-checked', retryable: true };
  if (
    result.status === 'registered' ||
    (result.status === 'skipped' && result.reason === 'already-registered')
  ) {
    return { phone: 'ready', server: 'saved', retryable: false };
  }
  if (result.status === 'failed') {
    if (result.stage === 'server') return { phone: 'ready', server: 'failed', retryable: true };
    return result.reason === 'push-service-not-configured'
      ? { phone: 'needs-app-update', server: 'waiting', retryable: false }
      : { phone: 'failed', server: 'waiting', retryable: true };
  }
  if (result.reason === 'permission-denied') {
    return { phone: 'waiting-for-permission', server: 'waiting', retryable: false };
  }
  return { phone: 'not-checked', server: 'not-checked', retryable: true };
}

export function nextRegistrationRetryDelay(
  result: PushRegistrationResult,
  failures: number,
): number | null {
  const retryable =
    (result.status === 'failed' && result.reason !== 'push-service-not-configured') ||
    (result.status === 'skipped' && result.reason === 'push-settings-unavailable');
  return retryable ? (REGISTRATION_RETRY_DELAYS_MS[failures] ?? null) : null;
}

export function mapPlatformToPushPlatform(os: string | null | undefined): PushPlatform {
  if (os === 'ios') return 'IOS';
  if (os === 'android') return 'ANDROID';
  if (os === 'web') return 'WEB';
  return 'UNKNOWN';
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function resolveExpoProjectId(
  constants: unknown = Constants,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const source = constants as {
    expoConfig?: { extra?: { eas?: { projectId?: unknown } } };
    easConfig?: { projectId?: unknown };
    manifest?: { extra?: { eas?: { projectId?: unknown } } };
    manifest2?: { extra?: { eas?: { projectId?: unknown } } };
  };

  return (
    readString(source.expoConfig?.extra?.eas?.projectId) ??
    readString(source.easConfig?.projectId) ??
    readString(source.manifest2?.extra?.eas?.projectId) ??
    readString(source.manifest?.extra?.eas?.projectId) ??
    readString(env.EXPO_PUBLIC_EAS_PROJECT_ID)
  );
}

function getAppVersion(constants: unknown = Constants): string | null {
  const source = constants as {
    expoConfig?: { version?: unknown };
    nativeApplicationVersion?: unknown;
  };

  return readString(source.nativeApplicationVersion) ?? readString(source.expoConfig?.version);
}

function isExpoGoAndroid() {
  return Constants.executionEnvironment === 'storeClient' && Platform.OS === 'android';
}

async function getNotificationsModule() {
  if (Platform.OS === 'web' || isExpoGoAndroid()) return null;
  try {
    return await Promise.resolve().then(() => require('expo-notifications') as ExpoNotificationsModule);
  } catch (error) {
    console.warn('[Notifications] Native module expo-notifications is unavailable.', error);
    return null;
  }
}

async function ensureNotificationPermission(NotificationsModule: ExpoNotificationsModule) {
  const existingSettings = await NotificationsModule.getPermissionsAsync();
  let finalStatus = existingSettings.status;

  if (finalStatus !== NotificationsModule.PermissionStatus.GRANTED) {
    const { status } = await NotificationsModule.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
      android: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
        allowVibrate: true,
        importance: NotificationsModule.AndroidImportance.DEFAULT,
        vibrationPattern: [200, 270, 270, 270],
      },
    });
    finalStatus = status;
  }

  return finalStatus === NotificationsModule.PermissionStatus.GRANTED;
}

async function ensureAndroidNotificationChannel(NotificationsModule: ExpoNotificationsModule) {
  if (Platform.OS !== 'android') return;
  await ensureAndroidPushChannels(NotificationsModule);
}

export function buildPushRegistrationKey(record: PushRegistrationRecord): string {
  return [
    record.userId,
    record.token,
    record.platform,
    record.appVersion ?? '',
    record.expoProjectId ?? '',
  ].join('|');
}

export function shouldRegisterPushToken(
  previous: PushRegistrationRecord | null | undefined,
  next: PushRegistrationRecord,
): boolean {
  return !previous || buildPushRegistrationKey(previous) !== buildPushRegistrationKey(next);
}

export function shouldRevalidatePushRegistration(
  record: PushRegistrationRecord | null | undefined,
  now = Date.now(),
): boolean {
  const registeredAt = Number(record?.registeredAt);
  return !Number.isFinite(registeredAt) || now - registeredAt >= PUSH_REGISTRATION_REVALIDATION_MS;
}

async function readStoredPushRegistration(): Promise<PushRegistrationRecord | null> {
  try {
    const rawPrimary = await SecureStore.getItemAsync(PRIMARY_PUSH_REGISTRATION_STORAGE_KEY);
    if (rawPrimary) {
      const parsed = JSON.parse(rawPrimary) as Partial<PushRegistrationRecord>;
      if (parsed.userId && parsed.token && parsed.platform) {
        return {
          userId: String(parsed.userId),
          token: String(parsed.token),
          platform: parsed.platform,
          appVersion: parsed.appVersion ?? null,
          expoProjectId: parsed.expoProjectId ?? null,
          registeredAt:
            typeof parsed.registeredAt === 'number' && Number.isFinite(parsed.registeredAt)
              ? parsed.registeredAt
              : null,
        };
      }
    }
  } catch {
    // Primary read failed or corrupt, fall through to legacy fallback
  }

  try {
    const rawLegacy = await SecureStore.getItemAsync(LEGACY_PUSH_REGISTRATION_STORAGE_KEY);
    if (!rawLegacy) return null;
    const parsedLegacy = JSON.parse(rawLegacy) as Partial<PushRegistrationRecord>;
    if (!parsedLegacy.userId || !parsedLegacy.token || !parsedLegacy.platform) return null;

    const legacyRecord: PushRegistrationRecord = {
      userId: String(parsedLegacy.userId),
      token: String(parsedLegacy.token),
      platform: parsedLegacy.platform,
      appVersion: parsedLegacy.appVersion ?? null,
      expoProjectId: parsedLegacy.expoProjectId ?? null,
      registeredAt:
        typeof parsedLegacy.registeredAt === 'number' && Number.isFinite(parsedLegacy.registeredAt)
          ? parsedLegacy.registeredAt
          : null,
    };

    try {
      const serialized = JSON.stringify(legacyRecord);
      await SecureStore.setItemAsync(PRIMARY_PUSH_REGISTRATION_STORAGE_KEY, serialized);
      const verified = await SecureStore.getItemAsync(PRIMARY_PUSH_REGISTRATION_STORAGE_KEY);
      if (verified === serialized) {
        await SecureStore.deleteItemAsync(LEGACY_PUSH_REGISTRATION_STORAGE_KEY).catch(() => undefined);
      }
    } catch {
      // Storage write error during migration must not block returning the valid legacy record
    }

    return legacyRecord;
  } catch {
    return null;
  }
}

async function writeStoredPushRegistration(record: PushRegistrationRecord) {
  const serialized = JSON.stringify(record);
  await SecureStore.setItemAsync(PRIMARY_PUSH_REGISTRATION_STORAGE_KEY, serialized);

  try {
    const verified = await SecureStore.getItemAsync(PRIMARY_PUSH_REGISTRATION_STORAGE_KEY);
    if (verified === serialized) {
      await SecureStore.deleteItemAsync(LEGACY_PUSH_REGISTRATION_STORAGE_KEY).catch(() => undefined);
    }
  } catch {
    // Retirement failure should not throw
  }
}

function invalidatePushRegistration() {
  registrationEpoch += 1;
  lastSuccessfulRegistrationKey = null;
  lastSuccessfulRegistrationAt = 0;
  publishRegistrationState({ result: null, attemptedAt: null });
}

export function clearStoredPushRegistration(): Promise<void> {
  invalidatePushRegistration();
  return enqueuePushMutation(async () => {
    acceptedPushRegistration = null;
    await Promise.all([
      SecureStore.deleteItemAsync(PRIMARY_PUSH_REGISTRATION_STORAGE_KEY),
      SecureStore.deleteItemAsync(LEGACY_PUSH_REGISTRATION_STORAGE_KEY),
    ]);
  });
}

export async function registerAuthenticatedPushToken(params: {
  userId: string | null | undefined;
  authToken: string | null | undefined;
  requirePushEnabled?: boolean;
  force?: boolean;
}): Promise<PushRegistrationResult> {
  const epochAtStart = registrationEpoch;
  const result = await attemptPushRegistration(params);
  if (epochAtStart === registrationEpoch) {
    publishRegistrationState({ result, attemptedAt: Date.now() });
  }
  return result;
}

async function attemptPushRegistration(params: {
  userId: string | null | undefined;
  authToken: string | null | undefined;
  requirePushEnabled?: boolean;
  force?: boolean;
}): Promise<PushRegistrationResult> {
  const userId = readString(params.userId);
  const authToken = readString(params.authToken);
  const apiBaseUrl = readString(getActiveApiBaseUrl());

  if (!userId || !authToken) return { status: 'skipped', reason: 'unauthenticated' };
  if (!apiBaseUrl) return { status: 'skipped', reason: 'api-base-url-missing' };
  if (isExpoGoAndroid()) return { status: 'skipped', reason: 'expo-go-android-unsupported' };
  const registrationEpochAtStart = registrationEpoch;

  if (params.requirePushEnabled) {
    try {
      const settings = await NotificationsApi.getSettings();
      if (settings?.push?.enabled !== true) {
        return { status: 'skipped', reason: 'push-disabled' };
      }
    } catch {
      return { status: 'skipped', reason: 'push-settings-unavailable' };
    }
  }

  const expoProjectId = resolveExpoProjectId();
  if (!expoProjectId) {
    if (__DEV__) {
      console.warn(
        'Skipping push token registration: missing Expo EAS project ID. Set extra.eas.projectId or EXPO_PUBLIC_EAS_PROJECT_ID.',
      );
    }
    return { status: 'skipped', reason: 'expo-project-id-missing' };
  }

  const NotificationsModule = await getNotificationsModule();
  if (!NotificationsModule) return { status: 'skipped', reason: 'notifications-unavailable' };

  const hasPermission = await ensureNotificationPermission(NotificationsModule);
  if (!hasPermission) return { status: 'skipped', reason: 'permission-denied' };

  let token: string | null;
  try {
    await ensureAndroidNotificationChannel(NotificationsModule);
    const { data } = await NotificationsModule.getExpoPushTokenAsync({ projectId: expoProjectId });
    token = readString(data);
  } catch (error) {
    if (__DEV__) console.warn('[Push] This phone could not produce a push token:', error);
    return { status: 'failed', stage: 'device', reason: classifyDeviceRegistrationError(error) };
  }
  if (!token) return { status: 'skipped', reason: 'expo-token-missing' };

  const platform = mapPlatformToPushPlatform(Platform.OS);
  const appVersion = getAppVersion();
  const nextRecord: PushRegistrationRecord = {
    userId,
    token,
    platform,
    appVersion,
    expoProjectId,
    registeredAt: Date.now(),
  };
  const nextKey = buildPushRegistrationKey(nextRecord);

  return enqueuePushMutation(async (): Promise<PushRegistrationResult> => {
    if (registrationEpochAtStart !== registrationEpoch) {
      return { status: 'skipped', reason: 'registration-cancelled' };
    }
    if (
      !params.force &&
      lastSuccessfulRegistrationKey === nextKey &&
      Date.now() - lastSuccessfulRegistrationAt < PUSH_REGISTRATION_REVALIDATION_MS
    ) {
      return { status: 'skipped', reason: 'already-registered' };
    }


    const payload: RegisterPushTokenPayload = {
      token,
      provider: 'EXPO',
      platform,
      appVersion: appVersion ?? undefined,
      expoProjectId,
    };

    if (registrationEpochAtStart !== registrationEpoch) {
      return { status: 'skipped', reason: 'registration-cancelled' };
    }

    return NotificationsApi.registerPushToken(payload, {
      asAccount: authToken,
    })
      .then(async (): Promise<PushRegistrationResult> => {
        acceptedPushRegistration = nextRecord;
        if (registrationEpochAtStart !== registrationEpoch) {
          await NotificationsApi.deactivateCurrentPushToken(token, { asAccount: authToken }).catch(
            () => undefined,
          );
          return { status: 'skipped', reason: 'registration-cancelled' };
        }

        await writeStoredPushRegistration(nextRecord).catch(() => undefined);
        if (registrationEpochAtStart !== registrationEpoch) {
          return { status: 'skipped', reason: 'registration-cancelled' };
        }
        lastSuccessfulRegistrationKey = nextKey;
        lastSuccessfulRegistrationAt = nextRecord.registeredAt ?? Date.now();
        return { status: 'registered', token };
      })
      .catch((error): PushRegistrationResult => {
        if (__DEV__) console.warn('[Push] ARU could not save this device:', error);
        return { status: 'failed', stage: 'server', reason: 'server-registration-failed' };
      });
  });
}

export function deactivateRegisteredPushTokenForLogout(
  options: { asAccount?: string | null } = {},
): Promise<void> {
  invalidatePushRegistration();
  const outgoingAccount = readString(options.asAccount);
  return enqueuePushMutation(async () => {
    try {
      const previousRecord = acceptedPushRegistration ?? await readStoredPushRegistration();
      if (previousRecord?.token && outgoingAccount) {
        await NotificationsApi.deactivateCurrentPushToken(previousRecord.token, {
          asAccount: outgoingAccount,
        });
      }
    } catch {
      // Logout must not be blocked by a best-effort token cleanup call or storage read error.
    } finally {
      acceptedPushRegistration = null;
      await Promise.all([
        SecureStore.deleteItemAsync(PRIMARY_PUSH_REGISTRATION_STORAGE_KEY).catch(() => undefined),
        SecureStore.deleteItemAsync(LEGACY_PUSH_REGISTRATION_STORAGE_KEY).catch(() => undefined),
      ]).catch(() => undefined);
    }
  });
}

export const PUSH_SKIP_EXPLANATIONS: Record<string, string> = {
  'expo-go-android-unsupported':
    'Expo Go on Android cannot receive push notifications (removed in SDK 53+). Test on a development build or a real release build.',
  'expo-project-id-missing':
    'No EAS project ID. Set extra.eas.projectId in app.json or EXPO_PUBLIC_EAS_PROJECT_ID, then restart Metro.',
  'notifications-unavailable':
    'expo-notifications is not available in this runtime. A development build is required.',
  'permission-denied':
    'Notification permission was denied for this device. Enable it in system settings.',
  'push-disabled': 'Push is turned off in this account’s notification settings.',
  'push-settings-unavailable':
    'Could not read notification settings from the API. Check the backend is reachable.',
  'expo-token-missing': 'Expo returned no push token for this device.',
  unauthenticated: 'Not signed in yet.',
  'api-base-url-missing': 'No API base URL configured for this build.',
  'push-service-not-configured':
    'This version of the app cannot receive notifications on this phone yet. An app update will fix it.',
  'device-registration-failed':
    'Your phone could not set up notifications just now. Check your connection and try again.',
  'server-registration-failed':
    'ARU could not save this phone for notifications just now. Check your connection and try again.',
  'registration-cancelled': 'Signed out before this phone finished registering.',
  'already-registered': 'This phone is already set up for notifications.',
};

export function describePushSkipReason(reason: string): string {
  return PUSH_SKIP_EXPLANATIONS[reason] ?? `Push registration skipped: ${reason}.`;
}

export function useAuthenticatedPushTokenRegistration(params: {
  authenticated: boolean;
  userId: string | null | undefined;
  authToken: string | null | undefined;
}) {
  const { authenticated, userId, authToken } = params;

  useEffect(() => {
    if (!authenticated || !userId || !authToken) return;

    let cancelled = false;
    let running = false;
    let rerunForced = false;
    let failures = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let tokenSubscription: { remove(): void } | null = null;

    const clearRetry = () => {
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
    };

    const attempt = (force = false) => {
      if (cancelled) return;
      if (running) {
        rerunForced = rerunForced || force;
        return;
      }
      running = true;
      clearRetry();
      void registerAuthenticatedPushToken({ userId, authToken, requirePushEnabled: true, force })
        .then((result) => {
          running = false;
          if (cancelled) return;
          if (rerunForced) {
            rerunForced = false;
            attempt(true);
            return;
          }
          if (__DEV__ && result.status !== 'registered') {
            console.warn(
              `[Push] Not registered (${result.reason}). ${describePushSkipReason(result.reason)}`,
            );
          } else if (__DEV__) {
            console.log('[Push] Device token registered with the API.');
          }
          if (result.status === 'registered') {
            failures = 0;
            return;
          }
          const delay = nextRegistrationRetryDelay(result, failures);
          if (delay === null) return;
          failures += 1;
          retryTimer = setTimeout(() => attempt(), delay);
        });
    };

    attempt();

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        clearRetry();
        return;
      }
      if (getPushRegistrationState().result?.status === 'registered') return;
      failures = 0;
      attempt();
    });

    let lastDeviceToken: string | null = null;
    void getNotificationsModule().then((NotificationsModule) => {
      if (cancelled || !NotificationsModule) return;
      tokenSubscription = NotificationsModule.addPushTokenListener((event: { data?: unknown } | null) => {
        const data = event?.data;
        const value = typeof data === 'string' ? data : data ? JSON.stringify(data) : null;
        if (value && value === lastDeviceToken) return;
        const rotated = lastDeviceToken !== null;
        lastDeviceToken = value;
        attempt(rotated);
      });
    });

    return () => {
      cancelled = true;
      clearRetry();
      appStateSubscription.remove();
      tokenSubscription?.remove();
    };
  }, [authenticated, userId, authToken]);
}
