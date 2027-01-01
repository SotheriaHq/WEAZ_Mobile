import { getApiEnvironmentKey, getApiSecurityIdentity } from '@/src/api/httpClient';
import type { FeedCacheIdentity } from '@/src/features/feed/api/feed.dto';

export const PERSISTED_FEED_CACHE_PREFIX = 'wiez.feed.';

export const buildFeedCacheIdentity = ({
  tag,
  userId,
}: {
  tag: string | null;
  userId: string | null;
}): FeedCacheIdentity => ({
  tag,
  userId,
  securityIdentity: userId && typeof getApiSecurityIdentity==='function' ? getApiSecurityIdentity() : null,
  feedType: 'market',
  apiEnvironmentKey: getApiEnvironmentKey(),
});

export const getFeedCacheMemoryKey = (identity: FeedCacheIdentity) =>
  JSON.stringify([identity.feedType, identity.apiEnvironmentKey, identity.userId, identity.securityIdentity ?? null, identity.tag]);

export const getPersistedFeedCacheKey = (identity: FeedCacheIdentity) =>
  `${PERSISTED_FEED_CACHE_PREFIX}${getFeedCacheMemoryKey(identity)}`;
