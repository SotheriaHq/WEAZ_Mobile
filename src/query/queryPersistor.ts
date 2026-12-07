import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { defaultShouldDehydrateQuery, type QueryClient } from '@tanstack/react-query';
import { persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { AppState } from 'react-native';

import { isPersistableWiezQueryKey } from '@/src/query/queryKeys';

export const WIEZ_QUERY_CACHE_BUSTER = 'WIEZ-mobile-phase2-v1';
export const WIEZ_QUERY_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const WIEZ_QUERY_CACHE_STORAGE_KEY = 'WIEZ_QUERY_CACHE_V1';

export const wiezQueryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: WIEZ_QUERY_CACHE_STORAGE_KEY,
  throttleTime: 1000,
});

const PERSIST_QUIET_MS = 20_000;

let persistDirty = false;
let lastPersistableChangeAt = 0;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPendingQueryPersist() {
  persistDirty = false;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
}

export function subscribeWiezQueryPersistence(client: QueryClient): () => void {
  const flush = () => {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    if (!persistDirty) return;
    persistDirty = false;
    void persistQueryClientSave({
      queryClient: client,
      persister: wiezQueryPersister,
      buster: WIEZ_QUERY_CACHE_BUSTER,
      dehydrateOptions: { shouldDehydrateQuery: shouldDehydrateWiezQuery },
    }).catch(() => undefined);
  };

  const flushWhenQuiet = () => {
    persistTimer = null;
    if (!persistDirty) return;
    const quietFor = Date.now() - lastPersistableChangeAt;
    if (quietFor < PERSIST_QUIET_MS) {
      persistTimer = setTimeout(flushWhenQuiet, PERSIST_QUIET_MS - quietFor);
      return;
    }
    flush();
  };

  const unsubscribeCache = client.getQueryCache().subscribe((event) => {
    if (event.type !== 'added' && event.type !== 'removed' && event.type !== 'updated') return;
    if (!isPersistableWiezQueryKey(event.query.queryKey)) return;
    persistDirty = true;
    lastPersistableChangeAt = Date.now();
    if (!persistTimer) persistTimer = setTimeout(flushWhenQuiet, PERSIST_QUIET_MS);
  });

  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'background' || state === 'inactive') flush();
  });

  return () => {
    unsubscribeCache();
    appState.remove();
    cancelPendingQueryPersist();
  };
}

export async function purgeMobilePersistedQueryCache(): Promise<void> {
  cancelPendingQueryPersist();
  try {
    await wiezQueryPersister.removeClient?.();
  } catch {
    // Query cache cleanup must not block logout.
  }

  try {
    await AsyncStorage.removeItem(WIEZ_QUERY_CACHE_STORAGE_KEY);
  } catch {
    // Storage can be unavailable or full on mobile devices.
  }
}

export const shouldDehydrateWiezQuery = (query: { queryKey: readonly unknown[] }) =>
  defaultShouldDehydrateQuery(query as Parameters<typeof defaultShouldDehydrateQuery>[0]) &&
  isPersistableWiezQueryKey(query.queryKey);
