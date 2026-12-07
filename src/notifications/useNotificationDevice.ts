import { useCallback, useEffect, useRef, useState } from 'react';
import type * as ExpoNotificationsType from 'expo-notifications';
import { AppState, Linking, Platform } from 'react-native';

import { useAuth } from '@/src/auth/AuthContext';
import { getApiSecurityIdentity, getApiSessionScope } from '@/src/api/httpClient';
import {
  describePushDeviceStatus,
  describePushSkipReason,
  registerAuthenticatedPushToken,
  usePushRegistrationState,
  type PushDeviceStatus,
} from '@/src/notifications/pushTokenRegistration';

export type DevicePermissionStatus = 'granted' | 'denied' | 'undetermined' | 'unavailable';

async function readDevicePermissionStatus(): Promise<DevicePermissionStatus> {
  if (Platform.OS === 'web') return 'unavailable';
  try {
    const ExpoNotifications = await Promise.resolve().then(
      () => require('expo-notifications') as typeof ExpoNotificationsType,
    );
    const permissions = await ExpoNotifications.getPermissionsAsync();
    if (permissions.status === ExpoNotifications.PermissionStatus.GRANTED) return 'granted';
    if (permissions.status === ExpoNotifications.PermissionStatus.DENIED) return 'denied';
    return 'undetermined';
  } catch {
    return 'unavailable';
  }
}

let attemptInFlight: { key: string; promise: Promise<unknown> } | null = null;
let firstSightCheckedFor: string | null = null;

export type NotificationDeviceController = {
  permission: DevicePermissionStatus;
  status: PushDeviceStatus;
  detail: string | null;
  retrying: boolean;
  retry: () => void;
  openPhoneSettings: () => Promise<boolean>;
};

export function useNotificationDevice(pushEnabled: boolean): NotificationDeviceController {
  const { status: authStatus, token, user } = useAuth();
  const userId = authStatus === 'authenticated' ? user?.id ?? null : null;
  const registration = usePushRegistrationState();
  const sessionIdentity = getApiSecurityIdentity();
  const sessionScope = getApiSessionScope();
  const attemptKey = `${userId}:${sessionScope}`;
  const [permission, setPermissionState] = useState<DevicePermissionStatus>('unavailable');
  const permissionRef = useRef<DevicePermissionStatus>('unavailable');
  const setPermission = useCallback((next: DevicePermissionStatus) => {
    permissionRef.current = next;
    setPermissionState(next);
  }, []);
  const [retrying, setRetrying] = useState(false);

  const register = useCallback(
    (force: boolean) => {
      if (!userId || !pushEnabled || sessionIdentity?.split(':')[0] !== userId ||
        getApiSessionScope() !== sessionScope) return Promise.resolve();
      if (attemptInFlight?.key === attemptKey) return attemptInFlight.promise;
      setRetrying(true);
      const attempt = registerAuthenticatedPushToken({ userId, authToken: token, force })
        .then(async (result) => {
          if (result.status === 'skipped' && result.reason === 'permission-denied') {
            setPermission('denied');
            return;
          }
          setPermission(await readDevicePermissionStatus());
        })
        .catch(() => undefined)
        .finally(() => {
          if (attemptInFlight?.promise === attempt) attemptInFlight = null;
          setRetrying(false);
        });
      attemptInFlight = { key: attemptKey, promise: attempt };
      return attempt;
    },
    [attemptKey, pushEnabled, sessionIdentity, sessionScope, setPermission, token, userId],
  );

  useEffect(() => {
    let active = true;
    void readDevicePermissionStatus().then((next) => {
      if (active) setPermission(next);
    });
    return () => {
      active = false;
    };
  }, [setPermission]);

  useEffect(() => {
    if (!userId) return;
    if (!pushEnabled) {
      if (firstSightCheckedFor === attemptKey) firstSightCheckedFor = null;
      return;
    }
    if (registration.result?.status === 'registered' ||
      (registration.result?.status === 'skipped' && registration.result.reason === 'already-registered')) return;
    if (firstSightCheckedFor === attemptKey) return;
    firstSightCheckedFor = attemptKey;
    void register(false);
  }, [attemptKey, pushEnabled, register, registration.result, userId]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void readDevicePermissionStatus().then((latest) => {
        const previous = permissionRef.current;
        setPermission(latest);
        if (latest === 'granted' && previous !== 'granted' && pushEnabled) {
          void register(true);
        }
      });
    });
    return () => subscription.remove();
  }, [pushEnabled, register, setPermission]);

  const result = registration.result;
  const detail =
    result &&
    (result.status === 'failed' ||
      (result.status === 'skipped' &&
        result.reason !== 'already-registered' &&
        result.reason !== 'permission-denied'))
      ? describePushSkipReason(result.reason)
      : null;

  const openPhoneSettings = useCallback(async () => {
    try {
      await Linking.openSettings();
      return true;
    } catch {
      return false;
    }
  }, []);

  return {
    permission,
    status: describePushDeviceStatus(result),
    detail,
    retrying,
    retry: () => {
      void register(true);
    },
    openPhoneSettings,
  };
}

export function resetNotificationDeviceAttempts() {
  attemptInFlight = null;
  firstSightCheckedFor = null;
}
