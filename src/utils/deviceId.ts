import AsyncStorage from '@react-native-async-storage/async-storage';

import { analyticsPermitted } from '@/src/privacy/consent';

export const DEVICE_ID_STORAGE_KEY = 'wiez.device.id.v1';

export const ARU_DEVICE_ID_HEADER = 'x-aru-device-id';
export const WIEZ_DEVICE_ID_HEADER = 'x-wiez-device-id';
export const DEVICE_ID_HEADER = ARU_DEVICE_ID_HEADER;

const createId = () =>
  `anon_${Date.now().toString(36)}-${Math.random().toString(16).slice(2)}`;

let cached: string | null = null;
let loading: Promise<string | null> | null = null;
let generation = 0;

export function getCachedDeviceId(): string | null {
  return analyticsPermitted() ? cached : null;
}

export async function getDeviceId(): Promise<string | null> {
  if (!analyticsPermitted()) return null;
  if (cached) return cached;
  if (loading) return loading;

  const startedIn = generation;
  loading = (async () => {
    try {
      let id = await AsyncStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (!id) {
        id = createId();
        await AsyncStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
      }
      if (startedIn !== generation) {
        await AsyncStorage.removeItem(DEVICE_ID_STORAGE_KEY);
        return null;
      }
      cached = id;
      return cached;
    } catch {
      return null;
    } finally {
      if (startedIn === generation) loading = null;
    }
  })();

  return loading;
}

export async function clearDeviceId(): Promise<void> {
  generation += 1;
  cached = null;
  loading = null;
  await AsyncStorage.removeItem(DEVICE_ID_STORAGE_KEY).catch(() => undefined);
}
