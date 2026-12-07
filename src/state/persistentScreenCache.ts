import AsyncStorage from '@react-native-async-storage/async-storage';

import { perfEnabled, perfNote } from '@/src/perf/wiezPerf';

import { readWarmScreenState, writeWarmScreenState } from './screenWarmState';

const primeNow: () => number = (() => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  if (perf && typeof perf.now === 'function') return () => perf.now!();
  return () => Date.now();
})();

const STORAGE_PREFIX = 'warm:v1:';

const WRITE_DEBOUNCE_MS = 400;

const pendingWrites = new Map<string, unknown>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function storageKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}

async function flushPendingWrites(): Promise<void> {
  flushTimer = null;
  if (pendingWrites.size === 0) return;

  const entries = [...pendingWrites.entries()];
  pendingWrites.clear();

  try {
    await AsyncStorage.multiSet(
      entries.map(([key, value]) => [storageKey(key), JSON.stringify(value)]),
    );
  } catch {
    // A cache that cannot write is still a working app. Never surface this.
  }
}

export function persistScreenState<T>(key: string, value: T): void {
  writeWarmScreenState(key, value);
  pendingWrites.set(key, value);
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    void flushPendingWrites();
  }, WRITE_DEBOUNCE_MS);
}

let primePromise: Promise<void> | null = null;
let primeSettled = false;

export function primePersistentScreenCache(): Promise<void> {
  if (!primePromise) {
    primePromise = runPrime().finally(() => {
      primeSettled = true;
    });
  }
  return primePromise;
}

export function isPersistentScreenCachePrimed(): boolean {
  return primeSettled || primePromise === null;
}

export function persistentScreenCacheReady(): Promise<void> {
  return primePromise ?? Promise.resolve();
}

async function runPrime(): Promise<void> {
  const startedAt = perfEnabled() ? primeNow() : 0;
  try {
    perfNote('BOOT', 'warm_cache_prime_began');
    const keys = await AsyncStorage.getAllKeys();
    const warmKeys = keys.filter((key) => key.startsWith(STORAGE_PREFIX));
    if (warmKeys.length === 0) {
      perfNote('BOOT', 'warm_cache_prime_finished', 'entries=0');
      return;
    }

    const entries = await AsyncStorage.multiGet(warmKeys);
    if (perfEnabled()) {
      perfNote(
        'BOOT',
        'warm_cache_prime_finished',
        `entries=${warmKeys.length} totalKeys=${keys.length}` +
          ` ms=${(primeNow() - startedAt).toFixed(1)}`,
      );
    }
    entries.forEach(([storedKey, raw]) => {
      if (!raw) return;
      const key = storedKey.slice(STORAGE_PREFIX.length);
      if (readWarmScreenState(key) != null) return;
      try {
        writeWarmScreenState(key, JSON.parse(raw));
      } catch {
        // A snapshot written by an older build whose shape has since changed.
        // Dropping it costs one load; letting it through would render garbage.
      }
    });
  } catch {
    // Boot must not depend on this succeeding.
  }
}

export async function clearPersistentScreenCache(): Promise<void> {
  pendingWrites.clear();
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  try {
    const keys = await AsyncStorage.getAllKeys();
    const warmKeys = keys.filter((key) => key.startsWith(STORAGE_PREFIX));
    if (warmKeys.length > 0) await AsyncStorage.multiRemove(warmKeys);
  } catch {
    // Best effort.
  }
}
