import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image as ExpoImage } from 'expo-image';
import { getApiEnvironmentKey } from '@/src/api/httpClient';
import { perfNote } from '@/src/perf/wiezPerf';
import { hasMediaUrlSignature, isUsableMediaUrl } from '@/src/utils/mediaUrlPolicy';
import { createBoundedStartupCache } from './boundedStartupCache';
import { readWarmScreenState, writeWarmScreenState } from './screenWarmState';

const STORAGE_PREFIX = 'warm:v1:';
const MEDIA_DISK_MIGRATION_KEY = 'aru.public-media-disk-policy:v1';
const screenDisk = createBoundedStartupCache(AsyncStorage, 'warm:public-market:v3', { maxEntries: 4, maxBytes: 1024 * 1024, maxEntryBytes: 256 * 1024 });
const WRITE_DEBOUNCE_MS = 400;
const eligible = (key: string) => key.startsWith('market-home:v2:');
const scoped = (key: string) => JSON.stringify([getApiEnvironmentKey(), key]);
let generation = 0;
let primePromise: Promise<void> | null = null;
let primeSettled = false;
const pendingWrites = new Map<string, unknown>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

// Only server-composed public Market cards. Do not store personalized sections,
// request capabilities, signed image addresses or actor-private screen objects.
function scrubPublicMarket(value: unknown): unknown {
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) return hasMediaUrlSignature(value) || !isUsableMediaUrl(value) ? null : value;
  if (Array.isArray(value)) return value.map(scrubPublicMarket);
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(Object.entries(record).map(([key, entry]) => [key,
    key === 'sections' && Array.isArray(entry) ? entry.filter(section => section && typeof section === 'object' && section.personal === false).map(scrubPublicMarket) : scrubPublicMarket(entry)]));
}
async function flushPendingWrites(): Promise<void> {
  flushTimer = null;
  const entries = [...pendingWrites.entries()];
  pendingWrites.clear();
  await Promise.all(entries.map(([key, value]) => screenDisk.save(key, value)));
}
export function persistScreenState<T>(key: string, value: T): void {
  writeWarmScreenState(key, value);
  if (!eligible(key)) return; // Private profile/measurements/orders are memory-only.
  pendingWrites.set(scoped(key), scrubPublicMarket(value));
  if (!flushTimer) flushTimer = setTimeout(() => { void flushPendingWrites(); }, WRITE_DEBOUNCE_MS);
}

/** Boot only migrates the unsafe legacy storage; never prime another viewer. */
export function primePersistentScreenCache(): Promise<void> {
  if (!primePromise) {
    perfNote('BOOT', 'warm_cache_prime_began');
    primePromise = AsyncStorage.getAllKeys().then(keys => {
      const legacy = keys.filter(key => key.startsWith(STORAGE_PREFIX));
      return legacy.length ? AsyncStorage.multiRemove(legacy) : undefined;
    }).then(async () => {
      // Earlier image policy may have placed authorized bytes on shared disk.
      // One-time upgrade purge, not every startup/account switch; public cache
      // repopulates normally afterwards. Retry on a failed purge.
      if (await AsyncStorage.getItem(MEDIA_DISK_MIGRATION_KEY)) return;
      if (await ExpoImage.clearDiskCache()) await AsyncStorage.setItem(MEDIA_DISK_MIGRATION_KEY, 'done');
    }).catch(() => undefined).finally(() => {
      primeSettled = true;
      perfNote('BOOT', 'warm_cache_prime_finished');
    });
  }
  return primePromise;
}
export function isPersistentScreenCachePrimed(): boolean { return primeSettled || primePromise === null; }
export function persistentScreenCacheReady(): Promise<void> { return primePromise ?? Promise.resolve(); }

/** An authenticated viewer may prime only their exact public Market key. */
export async function restorePersistentScreenState(key: string): Promise<void> {
  if (!eligible(key) || readWarmScreenState(key) != null) return;
  const started = generation;
  const diskScope = scoped(key);
  const value = await screenDisk.read<unknown>(diskScope);
  if (started !== generation || diskScope !== scoped(key) || value == null || readWarmScreenState(key) != null) return;
  writeWarmScreenState(key, scrubPublicMarket(value));
}
export async function removePersistentScreenState(key: string): Promise<void> {
  if (!eligible(key)) return;
  generation += 1;
  pendingWrites.delete(scoped(key));
  writeWarmScreenState(key, null);
  await screenDisk.remove(scoped(key));
}
export async function clearPersistentScreenCache(): Promise<void> {
  generation += 1;
  pendingWrites.clear();
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  await screenDisk.clear();
  await primePersistentScreenCache();
}
