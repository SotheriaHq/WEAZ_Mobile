import { RUNWAY_CATEGORIES } from '@/src/constants/runwayCategories';
import type { AxiosRequestConfig } from 'axios';
import { Platform } from 'react-native';

import { apiClient, getApiSecurityIdentity } from '@/src/api/httpClient';
import { feedContractDevLog } from '@/src/features/feed/utils/feedDiagnostics';
import { resolveCatalogEntityType } from '@/src/features/catalog/catalogEntity';
import type { MarketFeedResponse, RunwayPinnedFeedResponse } from '@/src/types/market';
import type { FeedMediaAsset, MarketFeedBrand, MarketItem, MarketMediaType } from '@/src/types/market';

export type GetMarketFeedParams = {
  cursor?: string | null;
  limit?: number;
  tag?: string | null;
  counts?: 'combined' | undefined;
  /** Client-only explicit first-page pull, never an API ranking parameter. */
  fresh?: boolean;
  resumeAnchorId?: string;
  resumeViewer?: 'authenticated' | 'guest';
  resumeSecurityIdentity?: string | null;
};

export type MarketSectionSourceType =
  | 'PRODUCT'
  | 'COLLECTION'
  | 'DESIGN'
  | 'BRAND'
  | 'MIXED';

export type MarketSectionLayout =
  | 'HORIZONTAL_RAIL'
  | 'PRODUCT_GRID'
  | 'COLLECTION_RAIL'
  | 'CATEGORY_GRID'
  | 'BRAND_RAIL';

export type MarketSectionRanking = 'deterministic-v1' | 'aggregate-v1';
export type MarketSectionPersonalization = 'disabled' | 'aggregate-contextual';
export type MarketSectionRankingVersion = 'aggregate-v1';

export type MarketSectionMetadata = {
  ranking: MarketSectionRanking;
  personalization: MarketSectionPersonalization;
  fallbackUsed: boolean;
  fallbackReason: string | null;
  rankingVersion: MarketSectionRankingVersion | null;
  shadowMode: boolean;
  rankingEnabled: boolean;
  minimumItems: number;
  previewItemLimit: number;
};

export type MarketSectionItem = {
  id: string;
  sourceId: string;
  sourceType: MarketSectionSourceType;
  entityType: 'PRODUCT' | 'COLLECTION' | 'DESIGN' | 'BRAND' | 'CATEGORY';
  title: string;
  subtitle?: string | null;
  description?: string | null;
  brand?: {
    id?: string | null;
    name?: string | null;
    logoUrl?: string | null;
  } | null;
  media?: {
    url?: string | null;
    thumbnailUrl?: string | null;
    /** Upload file id for client-side signed URL resolution (raw S3 URLs may be unsigned). */
    fileId?: string | null;
    type?: 'IMAGE' | 'VIDEO' | 'UNKNOWN';
    alt?: string | null;
  } | null;
  price?: {
    amount?: number | null;
    saleAmount?: number | null;
    effectiveAmount?: number | null;
    currency?: string;
  } | null;
  priceRange?: {
    min?: number | null;
    max?: number | null;
    currency?: string;
  } | null;
  availability?: {
    totalStock?: number | null;
    customOrderEnabled?: boolean;
    standardCheckoutEnabled?: boolean;
    isOnSale?: boolean;
  } | null;
  category?: {
    id?: string | null;
    slug?: string | null;
    name?: string | null;
  } | null;
  tags?: string[];
  stats?: {
    views?: number | null;
    threads?: number | null;
    products?: number | null;
  };
  target?: {
    type?: 'PRODUCT' | 'COLLECTION' | 'DESIGN' | 'BRAND' | 'CATEGORY';
    id?: string | null;
    key?: string | null;
    route?: string | null;
  };
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type MarketSection = {
  key: string;
  title: string;
  subtitle?: string | null;
  emotionalLabel?: string | null;
  layout: MarketSectionLayout;
  sourceType: MarketSectionSourceType;
  items: MarketSectionItem[];
  supportsViewAll?: boolean;
  viewAllLabel?: string | null;
  viewAll?: {
    enabled: boolean;
    key: string;
    route: string;
    label: string;
  };
  pagination?: {
    limit: number;
    hasNextPage: boolean;
    nextCursor: string | null;
  };
  metadata?: MarketSectionMetadata;
};

export type FeedCategory = {
  id: string;
  key: string;
  label: string;
  description?: string | null;
  surface?: 'DESIGN_FEED' | 'MARKET_HOME';
  rankingProfileKey?: string | null;
  displayOrder: number;
  fallbackCategoryKey?: string | null;
  requiresAuth?: boolean;
  requiresPersonalization?: boolean;
  isDefaultForGuest?: boolean;
  isDefaultForNewUser?: boolean;
  isDefaultForReturningUser?: boolean;
  status?: 'ACTIVE';
};

export type FeedCategoriesResponse = {
  generatedAt: string;
  categories: FeedCategory[];
  defaults?: {
    guest?: string;
    authenticatedNewUser?: string;
    authenticatedReturningUser?: string;
    selected?: string;
  };
  metadata?: {
    version: string;
    personalization: string;
    cachePolicy: string;
  };
};

export type MarketSuggestionContext =
  | 'PRODUCT_DETAIL'
  | 'COLLECTION_DETAIL'
  | 'BRAND_DETAIL'
  | 'BRAND_STORE'
  | 'SEARCH_EMPTY'
  | 'MARKET_SECTION_DETAIL'
  | 'WISHLIST';

export type MarketSuggestionTargetType =
  | 'PRODUCT'
  | 'COLLECTION'
  | 'BRAND'
  | 'CATEGORY'
  | 'SECTION'
  | 'QUERY';

export type MarketSuggestionLayout = MarketSectionLayout | 'COMPACT_RAIL' | 'MIXED_GRID';
export type MarketSuggestionSourceType = MarketSectionSourceType;

export type MarketSuggestionPagination = {
  limit: number;
  hasNextPage: boolean;
  nextCursor: string | null;
};

export type MarketSuggestionBlockMetadata = {
  strategy?: string;
  fallbackUsed: boolean;
  fallbackReason: string | null;
  personalization: 'disabled';
  ranking: 'deterministic-v1';
};

export type MarketSuggestionResponseMetadata = {
  version?: string;
  personalization: 'disabled';
  cachePolicy: 'private-no-store';
  fallbackUsed: boolean;
  fallbackReason: string | null;
  contextsDeferred?: MarketSuggestionContext[];
};

export type MarketSuggestionBlock = {
  blockKey: string;
  title: string;
  subtitle?: string | null;
  reason?: string | null;
  layout: MarketSuggestionLayout;
  sourceType: MarketSuggestionSourceType;
  items: MarketSectionItem[];
  pagination?: MarketSuggestionPagination;
  metadata?: MarketSuggestionBlockMetadata;
};

export type MarketSuggestionResponse = {
  generatedAt: string;
  context: MarketSuggestionContext;
  targetType: MarketSuggestionTargetType | null;
  targetId: string | null;
  sectionKey?: string | null;
  query?: string | null;
  blocks: MarketSuggestionBlock[];
  metadata?: MarketSuggestionResponseMetadata;
};

export type GetMarketSuggestionsParams = {
  context: MarketSuggestionContext;
  targetType?: MarketSuggestionTargetType;
  targetId?: string;
  sectionKey?: string;
  query?: string;
  limit?: number;
  cursor?: string | null;
  anonymousSessionId?: string;
  excludeIds?: string[];
};

const isObjectRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const normalizeFiniteNumber = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;


const normalizeSuggestionBlockMetadata = (
  metadata: unknown,
): MarketSuggestionBlockMetadata | undefined => {
  if (!isObjectRecord(metadata)) return undefined;
  return {
    strategy: typeof metadata.strategy === 'string' ? metadata.strategy : undefined,
    fallbackUsed: metadata.fallbackUsed === true,
    fallbackReason: typeof metadata.fallbackReason === 'string' ? metadata.fallbackReason : null,
    personalization: 'disabled',
    ranking: 'deterministic-v1',
  };
};

const normalizeMarketSuggestionResponse = (
  data: MarketSuggestionResponse,
): MarketSuggestionResponse => ({
  ...data,
  blocks: Array.isArray(data.blocks)
    ? data.blocks.map((block) => ({
        ...block,
        items: Array.isArray(block.items) ? block.items : [],
        metadata: normalizeSuggestionBlockMetadata(block.metadata),
        pagination: block.pagination
          ? {
              limit: normalizeFiniteNumber(block.pagination.limit, 0),
              hasNextPage: block.pagination.hasNextPage === true,
              nextCursor:
                typeof block.pagination.nextCursor === 'string'
                  ? block.pagination.nextCursor
                  : null,
            }
          : undefined,
      }))
    : [],
  metadata: isObjectRecord(data.metadata)
    ? {
        version: typeof data.metadata.version === 'string' ? data.metadata.version : undefined,
        personalization: 'disabled',
        cachePolicy: 'private-no-store',
        fallbackUsed: data.metadata.fallbackUsed === true,
        fallbackReason:
          typeof data.metadata.fallbackReason === 'string'
            ? data.metadata.fallbackReason
            : null,
        contextsDeferred: Array.isArray(data.metadata.contextsDeferred)
          ? data.metadata.contextsDeferred.filter(
              (context): context is MarketSuggestionContext => typeof context === 'string',
            )
          : undefined,
      }
    : undefined,
});

export type MarketSignalTargetType =
  | 'PRODUCT'
  | 'COLLECTION'
  | 'DESIGN'
  | 'BRAND'
  | 'CATEGORY'
  | 'SECTION'
  | 'SUGGESTION_BLOCK';

export type MarketSignalType =
  | 'SECTION_VIEW'
  | 'SECTION_VIEW_ALL_CLICK'
  | 'ITEM_IMPRESSION'
  | 'ITEM_VIEW'
  | 'ITEM_CLICK'
  | 'IMPRESSION'
  | 'VIEW'
  | 'CLICK'
  | 'OPEN'
  | 'VIEW_ALL_CLICK'
  | 'HIDE'
  | 'NOT_INTERESTED'
  | 'DWELL_SHORT'
  | 'DWELL_MEDIUM'
  | 'DWELL_LONG'
  | 'SCROLL_SKIP'
  | 'LIKE'
  | 'SAVE'
  | 'COMMENT'
  | 'THREAD'
  | 'SHARE'
  | 'PROFILE_TAP'
  | 'PRODUCT_VIEW'
  | 'ADD_TO_CART'
  | 'WISHLIST'
  | 'PURCHASE'
  | 'MARKET_SECTION_VIEW'
  | 'MARKET_SECTION_SCROLL'
  | 'MARKET_SECTION_VIEW_ALL_CLICK'
  | 'MARKET_SECTION_DETAIL_VIEW'
  | 'MARKET_SECTION_DETAIL_SCROLL'
  | 'MARKET_SECTION_DISMISS'
  | 'MARKET_SECTION_BACK_TO_HOME'
  | 'SUGGESTION_BLOCK_VIEW'
  | 'SUGGESTION_ITEM_VIEW'
  | 'SUGGESTION_ITEM_CLICK'
  | 'SUGGESTION_ITEM_WISHLIST'
  | 'SUGGESTION_ITEM_CART_ADD'
  | 'SUGGESTION_ITEM_HIDE'
  | 'SUGGESTION_BLOCK_HIDE'
  | 'SUGGESTION_VIEW_ALL_CLICK';

export type MarketSignalSurface =
  | 'MARKET_HOME'
  | 'MARKET_SECTION_DETAIL'
  | 'DESIGN_FEED'
  | 'PRODUCT_DETAIL'
  | 'COLLECTION_DETAIL'
  | 'BRAND_DETAIL'
  | 'SEARCH'
  | 'SUGGESTION_BLOCK';

export type MarketSuppressionType =
  | 'HIDE_ITEM'
  | 'NOT_INTERESTED'
  | 'HIDE_BRAND'
  | 'HIDE_CATEGORY'
  | 'HIDE_SECTION'
  | 'HIDE_SUGGESTION_BLOCK'
  | 'SHOW_LESS';

export type MarketSignalEvent = {
  clientEventId?: string | null;
  targetType: MarketSignalTargetType;
  targetId: string;
  signalType: MarketSignalType;
  surface: MarketSignalSurface;
  value?: number | null;
  sectionKey?: string | null;
  suggestionBlockKey?: string | null;
  screenContext?: string | null;
  sessionId?: string | null;
  position?: number | null;
  metadata?: Record<string, unknown>;
  /**
   * Optional telemetry (server-composed Market only). Each is sent only when
   * it is known; servers that predate these fields reject them, and the
   * signal queue then resends the events without them.
   */
  occurredAt?: string;
  visibleMs?: number;
  epoch?: string;
  policyVersion?: string;
  explore?: boolean;
};

export const MARKET_SIGNAL_TELEMETRY_FIELDS = [
  'occurredAt',
  'visibleMs',
  'epoch',
  'policyVersion',
  'explore',
] as const;

export type MarketSignalBatchRequest = {
  batchId?: string;
  anonymousSessionId?: string;
  sessionId?: string;
  /** Device send time; present only when an event carries telemetry. */
  sentAt?: string;
  events: MarketSignalEvent[];
};

export type MarketSignalBatchResponse = {
  accepted: boolean;
  duplicate?: boolean;
  batchId?: string | null;
  received: number;
  deduplicated?: number;
  persisted: {
    userFeedSignals: number;
    seenItems: number;
    marketSectionSignals: number;
    suggestionSignals: number;
  };
  aggregation?: {
    mode?: string;
    status?: string;
    eventsAggregated?: number;
    bucketsUpdated?: number;
  };
};

export type CreateMarketSuppressionRequest = {
  anonymousSessionId?: string;
  targetType: MarketSignalTargetType;
  targetId?: string | null;
  brandId?: string | null;
  categoryId?: string | null;
  sectionKey?: string | null;
  suggestionBlockKey?: string | null;
  suppressionType: MarketSuppressionType;
  reason?: string | null;
  expiresAt?: string | null;
};

export type MarketSuppression = {
  id: string;
  userId?: string | null;
  anonymousSessionId?: string | null;
  targetType: MarketSignalTargetType;
  targetId?: string | null;
  brandId?: string | null;
  categoryId?: string | null;
  sectionKey?: string | null;
  suggestionBlockKey?: string | null;
  suppressionType: MarketSuppressionType;
  reason?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GetMarketSuppressionsParams = {
  anonymousSessionId?: string;
};

export type ResetFeedPreferencesRequest = {
  resetType: 'FEED' | 'MARKET' | 'SUGGESTIONS' | 'ALL';
  reason?: string | null;
};

export type MarketFilterChip = {
  id: string;
  label: string;
  tag: string | null;
};

type MarketFilterPreference = {
  dimensionSlug: string;
  valueSlug: string;
  label: string;
  tag: string;
};

type RawMarketItem = Record<string, unknown>;
type DropReason =
  | 'missing id'
  | 'missing primaryMedia'
  | 'missing displayUrl'
  | 'invalid media status'
  | 'unsupported media type'
  | 'missing collectionId'
  | 'invalid displayUrl';

const asString = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

const asNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) return Number(value);
  return null;
};

const asBoolean = (value: unknown, fallback = false): boolean =>
  typeof value === 'boolean' ? value : fallback;

let currentDropReasons: Partial<Record<DropReason, number>> | null = null;
let suppressResumeIdentityDiagnostics = false;

const isStrictDtoShape = (raw: RawMarketItem) =>
  raw.primaryMedia !== undefined || raw.mediaItems !== undefined || raw.sourceType === 'DESIGN';

const summarizeUrl = (value: string) => {
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLowerCase();
    const isLoopback =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '::1';
    const isPrivateLan =
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname);
    return {
      protocol: parsed.protocol,
      hostname,
      isLoopback,
      isPrivateLan,
      isR2: /(?:^|\.)r2\.cloudflarestorage\.com$/.test(hostname),
      isSigned:
        parsed.searchParams.has('X-Amz-Signature') ||
        parsed.searchParams.has('Signature') ||
        parsed.searchParams.has('Expires') ||
        parsed.searchParams.has('token'),
    };
  } catch {
    return null;
  }
};

const isUsableFeedDisplayUrl = (value: string, item: RawMarketItem, mediaId: string) => {
  const summary = summarizeUrl(value);
  if (!summary || (summary.protocol !== 'http:' && summary.protocol !== 'https:')) {
    return false;
  }

  if (summary.isLoopback) {
    if(!suppressResumeIdentityDiagnostics)feedContractDevLog('loopback-display-url-rejected', {
      id: asString(item.id),
      collectionId: asString(item.collectionId),
      mediaId,
      hostname: summary.hostname,
      platform: Platform.OS,
    });
    return false;
  }

  if (summary.isPrivateLan) {
    if(!suppressResumeIdentityDiagnostics)feedContractDevLog('private-lan-display-url', {
      id: asString(item.id),
      collectionId: asString(item.collectionId),
      mediaId,
      hostname: summary.hostname,
      platform: Platform.OS,
    });
  }

  return true;
};

const warnDroppedFeedItem = (reason: DropReason, item: RawMarketItem) => {
  if (currentDropReasons) {
    currentDropReasons[reason] = (currentDropReasons[reason] ?? 0) + 1;
  }
  if(!suppressResumeIdentityDiagnostics)feedContractDevLog('dropped-item', {
    reason,
    id: asString(item.id),
    collectionId: asString(item.collectionId),
  });
};

const parseFeedMediaAsset = (value: unknown, item: RawMarketItem): { asset: FeedMediaAsset | null; reason?: DropReason } => {
  const media = asRecord(value);
  if (!Object.keys(media).length) return { asset: null, reason: 'missing primaryMedia' };

  const id = asString(media.id);
  if (!id) return { asset: null, reason: 'missing id' };

  const displayUrl = asString(media.displayUrl);
  if (!displayUrl) return { asset: null, reason: 'missing displayUrl' };
  if (!isUsableFeedDisplayUrl(displayUrl, item, id)) return { asset: null, reason: 'invalid displayUrl' };

  const status = asString(media.status);
  if (status !== 'READY') return { asset: null, reason: 'invalid media status' };

  const type = asString(media.type);
  if (type !== 'IMAGE' && type !== 'VIDEO') return { asset: null, reason: 'unsupported media type' };

  const parsedWidth = asNumber(media.width);
  const parsedHeight = asNumber(media.height);
  const width = parsedWidth && parsedWidth > 0 ? parsedWidth : null;
  const height = parsedHeight && parsedHeight > 0 ? parsedHeight : null;
  const parsedAspectRatio = asNumber(media.aspectRatio);
  const aspectRatio = parsedAspectRatio && parsedAspectRatio > 0
    ? parsedAspectRatio
    : width && height
      ? width / height
      : null;

  return {
    asset: {
      id,
      fileId: asString(media.fileId),
      type,
      displayUrl,
      thumbnailUrl: asString(media.thumbnailUrl),
      previewUrl: asString(media.previewUrl),
      blurHash: asString(media.blurHash),
      dominantColor: asString(media.dominantColor),
      width,
      height,
      aspectRatio,
      status: 'READY',
      orderIndex: asNumber(media.orderIndex) ?? 0,
    },
  };
};

const mapStrictAssetToLegacyMedia = (asset: FeedMediaAsset) => ({
  fileId: asset.fileId ?? '',
  url: asset.displayUrl,
  previewUrl: asset.previewUrl ?? asset.thumbnailUrl ?? asset.displayUrl,
  type: asset.type === 'VIDEO' ? 'POST_VIDEO' : 'POST_IMAGE',
  aspectRatio: asset.aspectRatio,
  createdAt: null,
});

export const parseStrictMarketFeedItem = (raw: RawMarketItem): MarketItem | null => {
  const id = asString(raw.id);
  if (!id) {
    warnDroppedFeedItem('missing id', raw);
    return null;
  }

  const collectionId = asString(raw.collectionId);
  if (!collectionId) {
    warnDroppedFeedItem('missing collectionId', raw);
    return null;
  }

  const primaryResult = parseFeedMediaAsset(raw.primaryMedia, raw);
  if (!primaryResult.asset) {
    warnDroppedFeedItem(primaryResult.reason ?? 'missing primaryMedia', raw);
    return null;
  }

  const rawMediaItems = Array.isArray(raw.mediaItems) ? raw.mediaItems : [];
  const mediaItems = rawMediaItems
    .map((entry) => parseFeedMediaAsset(entry, raw).asset)
    .filter((asset): asset is FeedMediaAsset => Boolean(asset));

  if (mediaItems.length === 0) {
    mediaItems.push(primaryResult.asset);
  }

  const brandRecord = asRecord(raw.brand);
  const brandId = asString(brandRecord.id);
  const brand: MarketFeedBrand = {
    id: brandId ?? '',
    name: asString(brandRecord.name) ?? asString(raw.brandName) ?? 'Brand',
    username: asString(brandRecord.username),
    avatar: parseFeedMediaAsset(brandRecord.avatar, raw).asset,
  };

  const stats = asRecord(raw.stats);
  const viewerState = asRecord(raw.viewerState);
  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((tag) => asString(tag)).filter((tag): tag is string => Boolean(tag))
    : [];

  return {
    id,
    entityType: resolveCatalogEntityType(raw, 'DESIGN') ?? 'DESIGN',
    collectionId,
    sourceType: asString(raw.sourceType) as MarketItem['sourceType'],
    title: asString(raw.title) ?? '',
    description: asString(raw.description),
    brand,
    primaryMedia: primaryResult.asset,
    mediaItems,
    stats: {
      likes: asNumber(stats.likes) ?? 0,
      comments: asNumber(stats.comments) ?? 0,
      threads: asNumber(stats.threads) ?? 0,
      patches: asNumber(stats.patches) ?? undefined,
    },
    viewerState: {
      isLiked: asBoolean(viewerState.isLiked),
      isThreaded: asBoolean(viewerState.isThreaded),
      isPatched: asBoolean(viewerState.isPatched),
      canBag: asBoolean(viewerState.canBag),
      isBagged: asBoolean(viewerState.isBagged),
    },
    createdAt: asString(raw.createdAt) ?? undefined,
    updatedAt: asString(raw.updatedAt) ?? undefined,
    acceptsOrders: typeof raw.acceptsOrders === 'boolean' ? raw.acceptsOrders : undefined,
    collectionTitle: asString(raw.title) ?? '',
    collectionDescription: asString(raw.description),
    brandId: brand.id,
    brandName: brand.name,
    username: brand.username,
    brandLogo: brand.avatar?.displayUrl ?? null,
    brandLogoFileId: brand.avatar?.fileId ?? null,
    threadsCount: asNumber(stats.threads),
    likesCount: asNumber(stats.likes),
    commentsCount: asNumber(stats.comments),
    combinedCommentsCount: asNumber(stats.comments),
    patchesCount: asNumber(stats.patches),
    tags,
    isLiked: asBoolean(viewerState.isLiked),
    isThreaded: asBoolean(viewerState.isThreaded),
    isPatched: asBoolean(viewerState.isPatched),
    media: mapStrictAssetToLegacyMedia(primaryResult.asset),
  };
};

const isFileLikeRecord = (value: Record<string, unknown>) =>
  Boolean(
    asString(value.key) ||
      asString(value.fileName) ||
      asString(value.originalName) ||
      asString(value.mimeType) ||
      asString(value.fileType),
  );

const unwrapPayload = <T,>(payload: unknown): T | unknown => {
  if (!payload || typeof payload !== 'object') return payload;
  const obj = payload as Record<string, unknown>;
  if ('data' in obj) return obj.data as unknown;
  return payload;
};

const unwrapData = <T,>(payload: unknown): T | null => {
  const unwrapped = unwrapPayload<T>(payload);
  return (unwrapped ?? null) as T | null;
};

/**
 * The first paint of the chip row, and it MUST mirror the server taxonomy.
 *
 * These are what the Runway shows before `/feed/categories` resolves. They had
 * drifted from the real `FeedCategory` rows, so the row visibly rewrote itself
 * a moment after launch: "Discover for you" → "Discover", "African culture" →
 * "African Casual", "Casual" → "Casual Style".
 *
 * "Discover for you" was also wrong on its own terms — it welded together two
 * categories the server has always kept apart. Discover is the ranked feed;
 * For You is personalised. Collapsing them into one chip hid For You from the
 * row entirely until the fetch landed.
 *
 * Keep in sync with the FeedCategory seed. Every lane carries its stable key so ranking and cached pages stay separate.
 */
export const DEFAULT_MARKET_FILTER_CHIPS: MarketFilterChip[] = RUNWAY_CATEGORIES.map(category => ({ id: category.key, label: category.label, tag: category.key }));

const MARKET_FILTER_PREFERENCES: MarketFilterPreference[] = [
  { dimensionSlug: 'heritage', valueSlug: 'african-cultural', label: 'African culture', tag: 'african-fashion' },
  { dimensionSlug: 'style', valueSlug: 'casual-streetwear', label: 'Casual', tag: 'casual-style' },
  { dimensionSlug: 'fabric', valueSlug: 'ankara', label: 'Ankara', tag: 'ankara-fashion' },
  { dimensionSlug: 'heritage', valueSlug: 'afro-modern', label: 'Afro-modern', tag: 'afro-modern' },
  { dimensionSlug: 'occasion', valueSlug: 'owambe-party', label: 'Owambe', tag: 'owambe' },
  { dimensionSlug: 'style', valueSlug: 'contemporary', label: 'Contemporary', tag: 'contemporary-style' },
];

type RawCategoryFilterValue = {
  slug?: string | null;
  label?: string | null;
  name?: string | null;
};

type RawCategoryFilterDimension = {
  slug?: string | null;
  label?: string | null;
  values?: RawCategoryFilterValue[];
};

type RawCategoryFiltersResponse = {
  dimensions?: RawCategoryFilterDimension[];
  items?: RawCategoryFilterDimension[];
};

type RawCategoryFiltersPayload = RawCategoryFilterDimension[] | RawCategoryFiltersResponse | null;

const normalizeSlug = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim().toLowerCase() : null;

const mapSeededFiltersToChips = (payload: RawCategoryFiltersPayload): MarketFilterChip[] => {
  const dimensions = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.dimensions)
      ? payload.dimensions
      : Array.isArray(payload?.items)
        ? payload.items
        : [];
  const chips = MARKET_FILTER_PREFERENCES.flatMap((preference) => {
    const dimension = dimensions.find((candidate) => normalizeSlug(candidate.slug) === preference.dimensionSlug);
    const values = Array.isArray(dimension?.values) ? dimension.values : [];
    const value = values.find((candidate) => normalizeSlug(candidate.slug) === preference.valueSlug);
    if (!value) return [];
    return {
      id: normalizeSlug(value.slug) ?? preference.valueSlug,
      label: preference.label,
      tag: preference.tag,
    };
  });
  const uniqueChips = Array.from(new Map(chips.map((chip) => [chip.id, chip])).values());
  // Lead with every BROAD chip, selected by its null tag rather than by index.
  // The indexes were [0] and [1] back when exactly two broad chips existed;
  // adding For You as its own category would silently have dropped it here.
  const broadChips = DEFAULT_MARKET_FILTER_CHIPS.filter((chip) => ['discover', 'explore', 'for-you'].includes(chip.id));
  return uniqueChips.length > 0 ? [...broadChips, ...uniqueChips] : DEFAULT_MARKET_FILTER_CHIPS;
};


const mapFeedCategoriesToChips = (payload: FeedCategoriesResponse | null | undefined): MarketFilterChip[] => {
  const categories = Array.isArray(payload?.categories) ? payload.categories : [];
  const chips = categories
    .filter((category) => category.status === undefined || category.status === 'ACTIVE')
    .sort((left, right) => {
      if (left.displayOrder !== right.displayOrder) return left.displayOrder - right.displayOrder;
      return left.key.localeCompare(right.key);
    })
    .map((category) => ({
      id: category.key,
      label: category.label,
      tag: category.key === 'african-style' ? 'african-casual' : category.key,
    }));

  return chips.length > 0 ? chips : DEFAULT_MARKET_FILTER_CHIPS;
};

export const normalizeLegacyMarketFeedItem = (raw: RawMarketItem): MarketItem | null => {
  const collection = asRecord(raw.collection);
  const owner = asRecord(collection.owner);
  const media = asRecord(raw.media ?? raw.file ?? raw);
  const mediaFile = asRecord(media.file);

  const rawTags = Array.isArray(raw.tags)
    ? (raw.tags as unknown[]).map((tag) => (typeof tag === 'string' ? tag : '')).filter(Boolean)
    : [];

  const collectionTags = Array.isArray(collection.tags)
    ? (collection.tags as unknown[]).map((tag) => (typeof tag === 'string' ? tag : '')).filter(Boolean)
    : [];

  const tags = collectionTags.length ? collectionTags : rawTags;

  const mediaFileId =
    asString(media.fileId) ??
    asString(media.fileUploadId) ??
    asString(media.uploadFileId) ??
    asString(mediaFile.fileId) ??
    asString(mediaFile.id) ??
    asString(raw.mediaFileId) ??
    asString(raw.fileUploadId) ??
    asString(raw.uploadFileId) ??
    (isFileLikeRecord(media) ? asString(media.id) : null) ??
    '';

  const mediaUrl =
    asString(media.url) ??
    asString((media as any).secureUrl) ??
    asString((media as any).s3Url) ??
    asString(media.previewUrl) ??
    asString(mediaFile.url) ??
    asString(mediaFile.secureUrl) ??
    asString(mediaFile.s3Url) ??
    asString(raw.mediaUrl) ??
    undefined;

  if (!asString(raw.id) && !mediaFileId) {
    warnDroppedFeedItem('missing id', raw);
    return null;
  }
  if (!asString(raw.collectionId) && !asString(collection.id)) {
    warnDroppedFeedItem('missing collectionId', raw);
    return null;
  }
  if (!asString(mediaUrl)) {
    warnDroppedFeedItem('missing displayUrl', raw);
    return null;
  }

  const mediaType =
    (raw.mediaType as MarketMediaType) ??
    (((media as any).mediaType || (media as any).type) as MarketMediaType) ??
    'POST_IMAGE';

  return {
    id: String(raw.id ?? mediaFileId ?? ''),
    entityType: resolveCatalogEntityType(raw, 'DESIGN') ?? 'DESIGN',
    collectionId: String(raw.collectionId ?? collection.id ?? ''),
    collectionTitle: String((collection as any).title ?? raw.collectionTitle ?? ''),
    collectionDescription:
      typeof (collection as any).description === 'string'
        ? ((collection as any).description as string)
        : typeof raw.collectionDescription === 'string'
          ? (raw.collectionDescription as string)
          : null,
    brandId: String((raw as any).brandId ?? owner.id ?? ''),
    brandName:
      ((owner as any).brandFullName as string) ??
      ((owner as any).brandName as string) ??
      ((raw as any).brandName as string) ??
      ((owner as any).username as string) ??
      null,
    username: ((owner as any).username as string) ?? ((raw as any).username as string) ?? null,
    brandLogo: ((owner as any).profileImage as string) ?? ((raw as any).brandLogo as string) ?? null,
    brandLogoFileId:
      ((owner as any).profileImageId as string | null | undefined) ??
      (((owner as any).profileImageFile as Record<string, unknown> | undefined)?.id as
        | string
        | undefined) ??
      ((raw as any).brandLogoFileId as string | null | undefined) ??
      null,
    minPrice: asNumber((collection as any).minPrice) ?? asNumber((raw as any).minPrice),
    maxPrice: asNumber((collection as any).maxPrice) ?? asNumber((raw as any).maxPrice),
    saleMinPrice: asNumber((collection as any).saleMinPrice ?? (raw as any).saleMinPrice),
    saleMaxPrice: asNumber((collection as any).saleMaxPrice ?? (raw as any).saleMaxPrice),
    saleStartAt:
      typeof (collection as any).saleStartAt === 'string'
        ? ((collection as any).saleStartAt as string)
        : typeof (raw as any).saleStartAt === 'string'
          ? ((raw as any).saleStartAt as string)
          : null,
    saleEndAt:
      typeof (collection as any).saleEndAt === 'string'
        ? ((collection as any).saleEndAt as string)
        : typeof (raw as any).saleEndAt === 'string'
          ? ((raw as any).saleEndAt as string)
          : null,
    threadsCount:
      typeof (raw as any).threadsCount === 'number'
        ? ((raw as any).threadsCount as number)
        : typeof (collection as any).threadsCount === 'number'
          ? ((collection as any).threadsCount as number)
          : null,
    likesCount:
      typeof (raw as any).likesCount === 'number'
        ? ((raw as any).likesCount as number)
        : typeof (collection as any).likesCount === 'number'
          ? ((collection as any).likesCount as number)
          : null,
    commentsCount:
      typeof (raw as any).commentsCount === 'number'
        ? ((raw as any).commentsCount as number)
        : typeof (collection as any).commentsCount === 'number'
          ? ((collection as any).commentsCount as number)
          : null,
    combinedCommentsCount:
      typeof (raw as any).combinedCommentsCount === 'number' ? ((raw as any).combinedCommentsCount as number) : null,
    patchesCount:
      typeof (collection as any).patchesCount === 'number'
        ? ((collection as any).patchesCount as number)
        : typeof (raw as any).patchesCount === 'number'
          ? ((raw as any).patchesCount as number)
          : null,
    tags,
    isLiked: typeof (raw as any).isLiked === 'boolean' ? ((raw as any).isLiked as boolean) : false,
    isThreaded: typeof (raw as any).isThreaded === 'boolean' ? ((raw as any).isThreaded as boolean) : false,
    media: {
      fileId: mediaFileId || '',
      url: mediaUrl,
      previewUrl:
        asString((media as any).previewUrl) ??
        asString((raw as any).previewUrl) ??
        mediaUrl,
      type: mediaType,
      aspectRatio:
        typeof (media as any).aspectRatio === 'number'
          ? ((media as any).aspectRatio as number)
          : typeof (raw as any).aspectRatio === 'number'
            ? ((raw as any).aspectRatio as number)
            : null,
      createdAt:
        typeof (media as any).createdAt === 'string'
          ? ((media as any).createdAt as string)
          : typeof (raw as any).createdAt === 'string'
            ? ((raw as any).createdAt as string)
            : null,
    },
  };
};

/**
 * Design feed for the Runway UI (backend Design domain).
 * Prefer `getRunwayFeed` at call sites; transport path may still be /collections/market.
 */
export async function getRunwayFeed(params?: GetMarketFeedParams, config?: AxiosRequestConfig): Promise<MarketFeedResponse> {
  return getMarketFeed(params, config);
}

/** @deprecated Prefer getRunwayFeed — this is the design/Runway feed, not commerce Market. */
export async function getMarketFeed(params?: GetMarketFeedParams, config?: AxiosRequestConfig): Promise<MarketFeedResponse> {
  const expectedHeader='x-runway-resume-proof';
  const resumeRequested=params?.resumeAnchorId!==undefined || params?.resumeViewer!==undefined || params?.resumeSecurityIdentity!==undefined;
  const badResume=()=>new Error('Runway resume request is unavailable');
  if (Object.keys(config?.headers ?? {}).some(key=>key.toLowerCase()===expectedHeader) ||
      Object.keys(config?.params ?? {}).some(key=>['resumeanchorid','resumeviewer','resumesecurityidentity'].includes(key.toLowerCase()))) throw badResume();
  let expectedActor: string | null = null;
  const expectedIdentity=params?.resumeSecurityIdentity;
  if(resumeRequested){
    if(typeof params?.resumeAnchorId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(params.resumeAnchorId)||
      (params.resumeViewer!=='authenticated'&&params.resumeViewer!=='guest')||params.cursor||
      config?.params!=null||expectedIdentity!==getApiSecurityIdentity())throw badResume();
    if(params.resumeViewer==='guest'){
      if(expectedIdentity!==null)throw badResume();
      expectedActor='guest';
    }else{
      if(typeof expectedIdentity!=='string')throw badResume();
      const [actor,sid,version,role,extra]=expectedIdentity.split(':');
      const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
      if(!uuid.test(actor??'')||!uuid.test(sid??'')||!/^\d{1,15}$/.test(version??'')||!/^[A-Za-z]{1,32}$/.test(role??'')||extra!==undefined)throw badResume();
      expectedActor=actor;
    }
  }
  feedContractDevLog('fetch-started', {
    hasCursor: Boolean(params?.cursor),
    tag: params?.tag ?? null,
    limit: params?.limit ?? 20,
  });
  const explicitPull = params?.fresh === true && !params.cursor && !resumeRequested;
  const response = await apiClient.get('/collections/market', {
    ...config,
    ...(expectedActor!==null || explicitPull ? {headers:{...config?.headers,
      ...(expectedActor!==null ? {[expectedHeader]:expectedActor} : {}),
      ...(explicitPull ? {'x-no-dedupe':'1'} : {}),
    }} : {}),
    params: {
      cursor: params?.cursor ?? undefined,
      limit: params?.limit ?? 20,
      tag: params?.tag && !['discover', 'explore', 'for-you', 'african-casual', 'casual-style'].includes(params.tag) ? params.tag : undefined,
      feedKey: params?.tag && ['discover', 'explore', 'for-you', 'african-casual', 'casual-style'].includes(params.tag) ? params.tag : undefined,
      counts: params?.counts ?? 'combined',
      ...(config?.params ?? {}),
      ...(params?.resumeAnchorId ? {resumeAnchorId:params.resumeAnchorId,resumeViewer:params.resumeViewer} : {}),
    },
  });

  if(resumeRequested && expectedIdentity!==getApiSecurityIdentity())throw badResume();
  const unwrapped = unwrapPayload<unknown>(response.data);
  const data = (unwrapped ?? response.data) as MarketFeedResponse & { items?: RawMarketItem[] };
  if(resumeRequested && (!data || typeof data!=='object'||!Array.isArray(data.items)||data.items.length>40||typeof data.hasNextPage!=='boolean'||
      (data.resumeStatus!=='RESTORED'&&data.resumeStatus!=='UNAVAILABLE')||
      (data.hasNextPage ? typeof data.nextCursor!=='string'||!/^rw_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}_\d{1,12}$/i.test(data.nextCursor) : data.nextCursor!==null))) throw badResume();
  const rawItems = data && Array.isArray((data as any).items) ? ((data as any).items as RawMarketItem[]) : [];
  const previousDropReasons = currentDropReasons;
  const previousIdentityDiagnostics = suppressResumeIdentityDiagnostics;
  currentDropReasons = {};
  suppressResumeIdentityDiagnostics = resumeRequested;
  let items:MarketItem[];
  let dropReasons:typeof currentDropReasons;
  try {items = rawItems
    .map((item) => {
      const strictItem = parseStrictMarketFeedItem(item);
      const mapped = strictItem ?? (resumeRequested || isStrictDtoShape(item) ? null : normalizeLegacyMarketFeedItem(item));
      if (!mapped) return null;
      if (typeof (item as any).combinedCommentsCount === 'number') {
        mapped.commentsCount = (item as any).combinedCommentsCount as number;
      }
      return mapped;
    })
    .filter((item): item is MarketItem => Boolean(item));
  dropReasons = currentDropReasons;
  }finally{currentDropReasons=previousDropReasons;suppressResumeIdentityDiagnostics=previousIdentityDiagnostics;}

  feedContractDevLog('fetch-completed', {
    pageCount: rawItems.length,
    validItemCount: items.length,
    droppedItemCount: rawItems.length - items.length,
    dropReasons,
    hasNextPage: Boolean((data as any).hasNextPage ?? items.length > 0),
  });

  if(resumeRequested){
    if(items.length!==rawItems.length||items.some(item=>!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(item.collectionId))||new Set(items.map(item=>item.collectionId)).size!==items.length||
      (data.resumeStatus==='RESTORED' ? items[0]?.collectionId!==params?.resumeAnchorId : items.some(item=>item.collectionId===params?.resumeAnchorId))) throw badResume();
    return {items,hasNextPage:data.hasNextPage,nextCursor:data.nextCursor??null,resumeStatus:data.resumeStatus};
  }
  return {
    items,
    hasNextPage: Boolean((data as any).hasNextPage ?? items.length > 0),
    nextCursor: ((data as any).nextCursor as string | null | undefined) ?? null,
  };
}

/**
 * SEARCH-CORE-4/5: Runway search-pinned feed (mobile parity). Reuses the exact
 * same item parsing as the default feed; the backend emits identical item DTOs
 * plus additive pinned metadata (anchor/exhaustion/route hints).
 */
export async function getRunwayPinnedFeed(
  params: {
    query: string;
    anchorDesignId?: string;
    cursor?: string;
    limit?: number;
  },
  config?: AxiosRequestConfig,
): Promise<RunwayPinnedFeedResponse> {
  const response = await apiClient.get('/collections/market', {
    ...config,
    params: {
      feedMode: 'searchPinned',
      query: params.query,
      anchorDesignId: params.anchorDesignId || undefined,
      cursor: params.cursor || undefined,
      limit: params.limit ?? 20,
      ...(config?.params ?? {}),
    },
  });

  const unwrapped = unwrapPayload<unknown>(response.data);
  const data = (unwrapped ?? response.data) as RunwayPinnedFeedResponse & {
    items?: RawMarketItem[];
  };
  const rawItems =
    data && Array.isArray((data as any).items) ? ((data as any).items as RawMarketItem[]) : [];
  const previousDropReasons = currentDropReasons;
  currentDropReasons = {};
  const items = rawItems
    .map((item) => {
      const strictItem = parseStrictMarketFeedItem(item);
      const mapped = strictItem ?? (isStrictDtoShape(item) ? null : normalizeLegacyMarketFeedItem(item));
      if (!mapped) return null;
      if (typeof (item as any).combinedCommentsCount === 'number') {
        mapped.commentsCount = (item as any).combinedCommentsCount as number;
      }
      return mapped;
    })
    .filter((item): item is MarketItem => Boolean(item));
  currentDropReasons = previousDropReasons;

  return {
    feedMode: 'searchPinned',
    query: (data as any)?.query ?? params.query,
    items,
    nextCursor: ((data as any)?.nextCursor as string | null | undefined) ?? null,
    hasMore: Boolean((data as any)?.hasMore),
    anchorIncluded: Boolean((data as any)?.anchorIncluded),
    exhaustedReason: ((data as any)?.exhaustedReason as RunwayPinnedFeedResponse['exhaustedReason']) ?? 'NONE',
    searchContext: (data as any)?.searchContext,
    routeHints: (data as any)?.routeHints,
  };
}

export async function getFeedCategories(
  config?: AxiosRequestConfig,
): Promise<FeedCategoriesResponse> {
  const response = await apiClient.get('/feed/categories', config);
  const data = unwrapData<FeedCategoriesResponse>(response.data) ?? (response.data as FeedCategoriesResponse);
  return {
    ...data,
    categories: Array.isArray(data.categories) ? data.categories : [],
  };
}

export async function getMarketSuggestions(
  params: GetMarketSuggestionsParams,
  config?: AxiosRequestConfig,
): Promise<MarketSuggestionResponse> {
  const response = await apiClient.get('/market/suggestions', {
    ...config,
    params: {
      context: params.context,
      targetType: params.targetType,
      targetId: params.targetId,
      sectionKey: params.sectionKey,
      query: params.query,
      limit: params.limit,
      cursor: params.cursor ?? undefined,
      anonymousSessionId: params.anonymousSessionId,
      excludeIds: params.excludeIds?.filter(Boolean).join(',') || undefined,
      ...(config?.params ?? {}),
    },
  });
  const data = unwrapData<MarketSuggestionResponse>(response.data) ?? (response.data as MarketSuggestionResponse);
  return normalizeMarketSuggestionResponse(data);
}

export async function sendMarketSignalBatch(
  payload: MarketSignalBatchRequest,
  config?: AxiosRequestConfig,
): Promise<MarketSignalBatchResponse> {
  const response = await apiClient.post('/market/signals/batch', payload, config);
  return (
    unwrapData<MarketSignalBatchResponse>(response.data) ??
    (response.data as MarketSignalBatchResponse)
  );
}

export async function createMarketSuppression(
  payload: CreateMarketSuppressionRequest,
  config?: AxiosRequestConfig,
): Promise<MarketSuppression> {
  const response = await apiClient.post('/market/suppressions', payload, config);
  return unwrapData<MarketSuppression>(response.data) ?? (response.data as MarketSuppression);
}

export async function deleteMarketSuppression(
  id: string,
  params?: { anonymousSessionId?: string },
  config?: AxiosRequestConfig,
): Promise<{ deleted: boolean; id: string }> {
  const response = await apiClient.delete(`/market/suppressions/${encodeURIComponent(id)}`, {
    ...config,
    params: {
      anonymousSessionId: params?.anonymousSessionId,
      ...(config?.params ?? {}),
    },
  });
  return (
    unwrapData<{ deleted: boolean; id: string }>(response.data) ??
    (response.data as { deleted: boolean; id: string })
  );
}

export async function getMarketSuppressions(
  params?: GetMarketSuppressionsParams,
  config?: AxiosRequestConfig,
): Promise<MarketSuppression[]> {
  const response = await apiClient.get('/market/suppressions', {
    ...config,
    params: {
      anonymousSessionId: params?.anonymousSessionId,
      ...(config?.params ?? {}),
    },
  });
  const data = unwrapData<MarketSuppression[]>(response.data);
  return Array.isArray(data)
    ? data
    : Array.isArray(response.data)
      ? (response.data as MarketSuppression[])
      : [];
}

export async function resetFeedPreferences(
  payload: ResetFeedPreferencesRequest,
  config?: AxiosRequestConfig,
): Promise<unknown> {
  const response = await apiClient.post('/user/preferences/feed/reset', payload, config);
  return unwrapData<unknown>(response.data);
}

/** The shopper's Market personalisation choices (GET/PATCH /user/preferences/market). */
export type MarketPreferences = {
  personalization: boolean;
  regionalOptIn: boolean;
  declaredState: string | null;
  adultConfirmed: boolean;
  personalizationAvailable: boolean;
  regionalAvailable: boolean;
};

/** `confirmAdult` is one-way: it can only be sent as true. */
export type UpdateMarketPreferencesRequest = {
  personalization?: boolean;
  regionalOptIn?: boolean;
  confirmAdult?: true;
};

export async function getMarketPreferences(
  config?: AxiosRequestConfig,
): Promise<MarketPreferences | null> {
  const response = await apiClient.get('/user/preferences/market', config);
  return unwrapData<MarketPreferences>(response.data);
}

export async function updateMarketPreferences(
  payload: UpdateMarketPreferencesRequest,
  config?: AxiosRequestConfig,
): Promise<MarketPreferences | null> {
  const response = await apiClient.patch('/user/preferences/market', payload, config);
  return unwrapData<MarketPreferences>(response.data);
}

export async function getMarketFilterChips(): Promise<MarketFilterChip[]> {
  try {
    const feedCategories = await getFeedCategories();
    const chips = mapFeedCategoriesToChips(feedCategories);
    if (chips.length > 0) return chips;
  } catch {
    // Fallback to seeded taxonomy chips below.
  }
  try {
    const response = await apiClient.get('/categories/filters');
    const data = unwrapData<RawCategoryFiltersPayload>(response.data);
    return mapSeededFiltersToChips(data);
  } catch {
    return DEFAULT_MARKET_FILTER_CHIPS;
  }
}

/**
 * SET the viewer's thread on one media item, rather than flip it: a flip from
 * a wrong local belief (an image whose state the app never loaded) removed a
 * thread the shopper had made. Asking for the state that already holds writes
 * nothing server-side and returns the truth.
 */
export async function setCollectionMediaThread(
  mediaId: string,
  threaded: boolean,
): Promise<{ threaded: boolean; threads: number }> {
  const response = await apiClient.post(`/collections/media/${mediaId}/reaction/thread`, { threaded });
  const data = unwrapData<{ threaded?: boolean; threads?: number }>(response.data) ?? {};
  return {
    threaded: Boolean(data.threaded),
    threads: typeof data.threads === 'number' ? data.threads : 0,
  };
}
