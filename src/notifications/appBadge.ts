import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type * as ExpoNotifications from 'expo-notifications';

type ExpoNotificationsModule = typeof ExpoNotifications;

function isExpoGoAndroid() {
  return Constants.executionEnvironment === 'storeClient' && Platform.OS === 'android';
}

async function getNotificationsModule(): Promise<ExpoNotificationsModule | null> {
  if (Platform.OS === 'web' || isExpoGoAndroid()) return null;
  try {
    return await Promise.resolve().then(() => require('expo-notifications') as ExpoNotificationsModule);
  } catch {
    return null;
  }
}

export async function syncAppBadgeCount(unreadCount: number): Promise<void> {
  const NotificationsModule = await getNotificationsModule();
  if (!NotificationsModule) return;
  try {
    const normalized = Number.isFinite(unreadCount) ? Math.max(0, Math.floor(unreadCount)) : 0;
    await NotificationsModule.setBadgeCountAsync(normalized);
  } catch {
    // Ignore — badge support varies by OS/launcher.
  }
}

export async function clearAppBadge(): Promise<void> {
  await syncAppBadgeCount(0);
}
