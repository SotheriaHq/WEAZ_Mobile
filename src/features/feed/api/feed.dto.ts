import type { MarketFeedResponse, MarketItem } from '@/src/types/market';

import type { RunwayResume } from '@/src/features/feed/utils/runwayResume';

export type FeedFilterKey = string | null;

export type FeedCacheIdentity = {
  tag: FeedFilterKey;
  userId: string | null;
  securityIdentity: string | null;
  feedType: 'market';
  apiEnvironmentKey: string;
};

export type PersistedFeedSnapshot = {
  version: 3;
  resume: RunwayResume | null;
  identity: FeedCacheIdentity;
  items: MarketItem[];
  nextCursor: string | null;
  hasNextPage: boolean;
  cachedAt: number;
};

export type FeedPageResult = MarketFeedResponse;
