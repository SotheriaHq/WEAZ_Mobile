import AsyncStorage from '@react-native-async-storage/async-storage';

import { getMarketFeed, type GetMarketFeedParams } from '@/src/api/MarketApi';
import type { FeedCacheIdentity, FeedPageResult, PersistedFeedSnapshot } from '@/src/features/feed/api/feed.dto';
import { createBoundedStartupCache, isStartupCacheFresh, startupCacheBytes } from '@/src/state/boundedStartupCache';
import { parseRunwayResume, projectRunwayResume } from '@/src/features/feed/utils/runwayResume';
import { sanitizeFeedItems } from '@/src/features/feed/api/feed.schema';
import {
  getFeedCacheMemoryKey,
  getPersistedFeedCacheKey,
  PERSISTED_FEED_CACHE_PREFIX,
} from '@/src/features/feed/utils/feedKeys';
import { feedDevLog, feedDevWarn } from '@/src/features/feed/utils/feedDiagnostics';

const FEED_CACHE_TTL_MS = 5 * 60_000;
const PERSISTED_CACHE_VERSION = 3;

const memoryCache = new Map<string, PersistedFeedSnapshot>();
const feedDisk = createBoundedStartupCache(AsyncStorage, 'wiez.public.feed.v4', {maxEntries: 8, maxBytes: 1024 * 1024, maxEntryBytes: 256 * 1024});
let feedGeneration = 0;
let migration: Promise<void> | null = null;
const migrateLegacyFeed = () => migration ??= AsyncStorage.getAllKeys().then(keys => {
  const feedKeys = keys.filter(key => key.startsWith(PERSISTED_FEED_CACHE_PREFIX) || key === 'wiez.public.feed.v3');
  return feedKeys.length ? AsyncStorage.multiRemove(feedKeys) : undefined;
}).catch(() => undefined);
function remember(key: string, snapshot: PersistedFeedSnapshot) {
  memoryCache.delete(key); memoryCache.set(key, snapshot);
  for (const [entryKey, entry] of memoryCache) if (!isStartupCacheFresh(entry.cachedAt)) memoryCache.delete(entryKey);
  while(memoryCache.size > 8) memoryCache.delete(memoryCache.keys().next().value!);
}
/**
 * Cross-screen signal that the runway feed should revalidate on next focus.
 * Set when a realtime event (e.g. a design review approval/publish) changes what
 * the feed should contain, so returning to the runway shows fresh content without
 * a manual pull-to-refresh.
 */
let marketFeedDirty = false;

export const markMarketFeedDirty = () => {
  marketFeedDirty = true;
};

export const consumeMarketFeedDirty = () => {
  if (!marketFeedDirty) return false;
  marketFeedDirty = false;
  return true;
};

const getStorageErrorReason = (error: unknown) =>
  error instanceof Error ? error.message : typeof error === 'string' ? error : 'unknown-storage-error';

const isMatchingSnapshot = (
  snapshot: PersistedFeedSnapshot | null,
  identity: FeedCacheIdentity,
) =>
  snapshot?.version === PERSISTED_CACHE_VERSION &&
  snapshot.identity?.feedType === identity.feedType &&
  snapshot.identity?.apiEnvironmentKey === identity.apiEnvironmentKey &&
  snapshot.identity?.userId === identity.userId &&
  snapshot.identity?.tag === identity.tag &&
  Array.isArray(snapshot.items) &&
  typeof snapshot.cachedAt === 'number' && isStartupCacheFresh(snapshot.cachedAt);

export const readMemoryCachedMarketFeed = (identity: FeedCacheIdentity) => {
  const memoryKey = getFeedCacheMemoryKey(identity);
  const memory = memoryCache.get(memoryKey);
  if (!isMatchingSnapshot(memory ?? null, identity)) return null;

  return {
    snapshot: memory!,
    isFresh: Date.now() - memory!.cachedAt < FEED_CACHE_TTL_MS,
    source: 'memory' as const,
  };
};

export const readCachedMarketFeed = async (identity: FeedCacheIdentity) => {
  const memoryKey = getFeedCacheMemoryKey(identity);
  const memory = readMemoryCachedMarketFeed(identity);
  if (memory) {
    feedDevLog('stale-cache-used', {
      source: 'memory',
      itemCount: memory.snapshot.items.length,
      isFresh: memory.isFresh,
    });
    return memory;
  }

  try {
    const started = feedGeneration;
    void migrateLegacyFeed();
    const parsed = await feedDisk.read<PersistedFeedSnapshot>(memoryKey);
    if (!parsed || started !== feedGeneration) return null;
    if (!isMatchingSnapshot(parsed, identity)) {
      feedDevLog('cache-discarded', {
        reason: 'version-or-identity-mismatch',
        cacheKey: getPersistedFeedCacheKey(identity),
        expectedVersion: PERSISTED_CACHE_VERSION,
        actualVersion: parsed?.version ?? null,
      });
      return null;
    }
    const resume = parseRunwayResume(parsed.resume);
    if (!resume) return null;
    // Disk is metadata-only; never turn persisted input into authenticated/live items.
    const snapshot: PersistedFeedSnapshot = { version: PERSISTED_CACHE_VERSION, identity, items: [], nextCursor: null, hasNextPage: false, cachedAt: parsed.cachedAt, resume };
    remember(memoryKey, snapshot);
    feedDevLog('stale-cache-used', {
      source: 'persisted',
      cacheKey: getPersistedFeedCacheKey(identity),
      version: snapshot.version,
      itemCount: snapshot.items.length,
      isFresh: Date.now() - snapshot.cachedAt < FEED_CACHE_TTL_MS,
    });
    return {
      snapshot,
      isFresh: Date.now() - snapshot.cachedAt < FEED_CACHE_TTL_MS,
      source: 'persisted' as const,
    };
  } catch (error) {
    if (__DEV__) {
      console.warn('[feed-cache]', {
        event: 'persisted-cache-read-failed',
        reason: getStorageErrorReason(error),
      });
    }
    return null;
  }
};

export const writeCachedMarketFeed = async (
  identity: FeedCacheIdentity,
  page: FeedPageResult,
  anchorCollectionId?: string | null,
) => {
  const items = sanitizeFeedItems(page.items);
  if (!items.length && page.items.length > 0) {
    feedDevWarn('cache-write-empty-after-sanitize', { rawItemCount: page.items.length });
  }

  const snapshot: PersistedFeedSnapshot = {
    version: PERSISTED_CACHE_VERSION,
    identity,
    items,
    nextCursor: page.nextCursor ?? null,
    hasNextPage: page.hasNextPage,
    cachedAt: Date.now(),
    resume: projectRunwayResume(items, anchorCollectionId),
  };

  const key = getFeedCacheMemoryKey(identity);
  remember(key, snapshot);

  try {
    feedDevLog('cache-write', {
      cacheKey: getPersistedFeedCacheKey(identity),
      version: snapshot.version,
      itemCount: items.length,
    });
    await saveRunwayResume(key, snapshot);
  } catch (error) {
    if (__DEV__) {
      console.warn('[feed-cache]', {
        event: 'persisted-cache-write-failed',
        itemCount: items.length,
        reason: getStorageErrorReason(error),
      });
    }
  }

  return snapshot;
};


// Only an exact, bounded public metadata envelope is durable. Authenticated
// gateway links are signed even for public Runway media; keep those bytes
// memory-only under the existing native media policy.
async function saveRunwayResume(key: string, snapshot: PersistedFeedSnapshot): Promise<void> {
  const resume = parseRunwayResume(snapshot.resume);
  if (!resume) { await feedDisk.remove(key); return; }
  const disk: PersistedFeedSnapshot = { version: PERSISTED_CACHE_VERSION, identity: snapshot.identity,
    items: [], nextCursor: null, hasNextPage: false, cachedAt: snapshot.cachedAt, resume };
  if (startupCacheBytes(JSON.stringify({ key, value: disk, savedAt: disk.cachedAt })) > 32 * 1024) return;
  await feedDisk.save(key, disk, snapshot.cachedAt);
}

export async function persistRunwayPosition(identity: FeedCacheIdentity, page: FeedPageResult, anchorCollectionId: string): Promise<void> {
  const key = getFeedCacheMemoryKey(identity);
  const current = memoryCache.get(key);
  if (!isMatchingSnapshot(current ?? null, identity) || !current?.items.length) return;
  const resume = projectRunwayResume(page.items, anchorCollectionId);
  if (!resume || resume.anchorCollectionId !== anchorCollectionId) return;
  // Keep the feed's original freshness/authority time; movement is not a fetch.
  const center = page.items.findIndex(item => item.collectionId === anchorCollectionId);
  const from = Math.max(0, center - 10);
  const snapshot = { ...current, items: page.items.slice(from, from + 30), nextCursor: page.nextCursor ?? null,
    hasNextPage: page.hasNextPage, resume };
  remember(key, snapshot);
  await saveRunwayResume(key, snapshot);
}

export const clearMarketFeedSnapshot = async (identity: FeedCacheIdentity) => {
  memoryCache.delete(getFeedCacheMemoryKey(identity));
  try {
    await feedDisk.remove(getFeedCacheMemoryKey(identity));
  } catch {
    // An unavailable persisted cache must not block the error screen.
  }
};

export const clearCachedMarketFeed = async () => {
  feedGeneration += 1;
  memoryCache.clear();
  marketFeedDirty = false;
  await feedDisk.clear();

  try {
    const keys = await AsyncStorage.getAllKeys();
    const feedKeys = keys.filter((key) => key.startsWith(PERSISTED_FEED_CACHE_PREFIX) || key === 'wiez.public.feed.v3');
    if (feedKeys.length > 0) {
      await AsyncStorage.multiRemove(feedKeys);
    }
  } catch {
    // Feed cache cleanup must not block logout.
  }
};

export const fetchMarketFeedPage = async (
  params: GetMarketFeedParams,
): Promise<FeedPageResult> => {
  feedDevLog('fetch-page', {
    cursor: params.cursor ?? null,
    tag: params.tag ?? null,
  });
  const page = await getMarketFeed(params);
  return {
    ...page,
    items: sanitizeFeedItems(page.items),
  };
};
