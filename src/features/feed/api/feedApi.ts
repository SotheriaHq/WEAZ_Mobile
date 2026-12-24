import AsyncStorage from '@react-native-async-storage/async-storage';

import { getMarketFeed, type GetMarketFeedParams } from '@/src/api/MarketApi';
import type { FeedCacheIdentity, FeedPageResult, PersistedFeedSnapshot } from '@/src/features/feed/api/feed.dto';
import { createBoundedStartupCache, isStartupCacheFresh } from '@/src/state/boundedStartupCache';
import { hasMediaUrlSignature, isUsableMediaUrl } from '@/src/utils/mediaUrlPolicy';
import { sanitizeFeedItems } from '@/src/features/feed/api/feed.schema';
import {
  getFeedCacheMemoryKey,
  getPersistedFeedCacheKey,
  PERSISTED_FEED_CACHE_PREFIX,
} from '@/src/features/feed/utils/feedKeys';
import { feedDevLog, feedDevWarn } from '@/src/features/feed/utils/feedDiagnostics';

const FEED_CACHE_TTL_MS = 5 * 60_000;
const PERSISTED_CACHE_VERSION = 2;

const memoryCache = new Map<string, PersistedFeedSnapshot>();
const feedDisk = createBoundedStartupCache(AsyncStorage, 'wiez.public.feed.v3', {maxEntries: 8, maxBytes: 1024 * 1024, maxEntryBytes: 256 * 1024});
let feedGeneration = 0;
let migration: Promise<void> | null = null;
const migrateLegacyFeed = () => migration ??= AsyncStorage.getAllKeys().then(keys => {
  const feedKeys = keys.filter(key => key.startsWith(PERSISTED_FEED_CACHE_PREFIX));
  return feedKeys.length ? AsyncStorage.multiRemove(feedKeys) : undefined;
}).catch(() => undefined);
function remember(key: string, snapshot: PersistedFeedSnapshot) {
  memoryCache.delete(key); memoryCache.set(key, snapshot);
  for (const [entryKey, entry] of memoryCache) if (!isStartupCacheFresh(entry.cachedAt)) memoryCache.delete(entryKey);
  while(memoryCache.size > 8) memoryCache.delete(memoryCache.keys().next().value!);
}
function stripPrivateAndSigned(value: unknown): unknown {
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) return hasMediaUrlSignature(value) || !isUsableMediaUrl(value) ? null : value;
  if (Array.isArray(value)) return value.map(stripPrivateAndSigned);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !['viewerState','isLiked','isThreaded','isPatched','isBagged','canBag'].includes(key)).map(([key, entry])=>[key, stripPrivateAndSigned(entry)]));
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
    const sanitizedItems = sanitizeFeedItems(Array.isArray(parsed.items) ? parsed.items : []);
    const snapshot = { ...parsed, items: sanitizedItems };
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
  };

  const key = getFeedCacheMemoryKey(identity);
  remember(key, snapshot);

  try {
    feedDevLog('cache-write', {
      cacheKey: getPersistedFeedCacheKey(identity),
      version: snapshot.version,
      itemCount: items.length,
    });
    const publicItems = sanitizeFeedItems((stripPrivateAndSigned(items.slice(0, 30)) as typeof items).map(item => {
      const media = item.primaryMedia;
      if (!media || media.displayUrl) return item;
      const displayUrl = media.previewUrl ?? media.thumbnailUrl;
      return displayUrl ? { ...item, primaryMedia: { ...media, displayUrl } } : item;
    }));
    if (items.length && !publicItems.length) await feedDisk.remove(key);
    else await feedDisk.save(key, { ...snapshot, items: publicItems, nextCursor: null, hasNextPage: false });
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
    const feedKeys = keys.filter((key) => key.startsWith(PERSISTED_FEED_CACHE_PREFIX));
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
