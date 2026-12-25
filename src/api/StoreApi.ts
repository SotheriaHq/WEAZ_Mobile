import { isStorageProviderUrl, hasMediaUrlSignature } from '@/src/utils/mediaUrlPolicy';
import type { BrandQueueSummary } from './CustomOrderQueueApi';
import { apiClient, type SessionRequestConfig } from '@/src/api/httpClient';
import { normalizeCartQuantityLimit } from '@/src/features/bagging/cartQuantity';
import type {
  SizeRecommendationResponse as ProfileSizeRecommendationResponse,
  SizeRecommendationSnapshot as ProfileSizeRecommendationSnapshot,
  SizingRegion as ProfileSizingRegion,
} from '@/src/api/ProfileApi';
import type { CatalogEntityType } from '@/src/features/catalog/catalogDomain';
import { resolveCatalogEntityType } from '@/src/features/catalog/catalogEntity';
import { assertMobileCheckoutEnabled } from '@/src/features/checkout/mobileCheckoutGate';
import { withDiscoveryAttribution } from '@/src/services/discoveryAttribution';

export type SizingRegion = ProfileSizingRegion | string;
export type SizeRecommendationSnapshot = ProfileSizeRecommendationSnapshot;
export type SizeRecommendationResponse = ProfileSizeRecommendationResponse;

export interface StoreProductVariant {
  id?: string;
  size?: string | null;
  color?: string | null;
  stock: number;
}

export interface StoreProduct {
  id: string;
  entityType?: CatalogEntityType;
  publicationStatus?: string | null;
  brandId?: string | null;
  brandName?: string | null;
  brandLogo?: string | null;
  brandLogoFileId?: string | null;
  name: string;
  description?: string | null;
  price: number;
  salePrice?: number | null;
  effectivePrice?: number | null;
  compareAtPrice?: number | null;
  currency: string;
  coverImage?: string | null;
  coverImageId?: string | null;
  images: Array<{ url: string | null; fileId: string | null }>;
  stock: number;
  sizes: string[];
  colors: string[];
  variants: StoreProductVariant[];
  customOrderEnabled: boolean;
  acceptsOrders?: boolean;
  categoryName?: string | null;
  categorySlug?: string | null;
  tags?: string[];
  isWishlisted?: boolean;
  createdAt?: string | null;
}

export interface CartState {
  items: Array<{
    id: string;
    productId: string;
    quantity: number;
    maxQuantity?: number | null;
    name: string | null;
    brandName: string | null;
    thumbnail: string | null;
    unitPrice: number | null;
    itemTotal: number | null;
    selectedSize?: string | null;
    selectedColor?: string | null;
    sizeRecommendationSnapshot?: SizeRecommendationSnapshot | Record<string, unknown> | null;
  }>;
  itemCount: number;
  totalQuantity: number;
  subtotal: number | null;
  currency: string;
}

export interface WishlistState {
  items: Array<{
    id: string;
    productId: string;
  }>;
  total: number;
}

export interface ActiveCustomConfiguration {
  id: string;
  requiredMeasurementKeys: string[];
  isActive: boolean;
}

export interface CustomPriceSummary {
  vatAmount?: number | null;
  queueJumpFee?: number | null;
  grandTotal: number;
  subtotal: number | null;
  shippingFee: number | null;
  rushFee: number | null;
  fabricCharge: number | null;
}

/**
 * The locked quote for a custom request.
 *
 * This used to be three ids — the server's price breakdown, lock expiry and
 * size-match guidance were all discarded here, so the native sheet could not
 * show a shopper what they were about to add to their bag. Web shows every one
 * of these before its "Add to bag" button; the fields match its
 * `PricePreviewResponse`.
 */
export interface CustomPricePreview {
  brandId?: string;
  queueSummary?: BrandQueueSummary | null;
  checkoutIntentId: string | null;
  configurationVersionId?: string;
  quoteStatus?: string;
  currency: string;
  priceSummary: CustomPriceSummary | null;
  priceLockExpiresAt: string | null;
  noDirectMatch: boolean;
  conversionGuidance: string | null;
}

const asFiniteNumber = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

function toCustomPriceSummary(raw: unknown): CustomPriceSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const grandTotal = asFiniteNumber(source.grandTotal);
  if (grandTotal == null) return null;
  return {
    grandTotal,
    subtotal: asFiniteNumber(source.subtotal),
    shippingFee: asFiniteNumber(source.shippingFee),
    rushFee: asFiniteNumber(source.rushFee),
    fabricCharge: asFiniteNumber(source.fabricCharge),
    vatAmount: source.vatAmount == null ? null : asFiniteNumber(source.vatAmount),
    queueJumpFee: source.queueJumpFee == null ? null : asFiniteNumber(source.queueJumpFee),
  };
}

export interface CustomBagState {
  items: Array<{
    sessionId: string;
    sourceType: string;
    sourceId: string;
    sourceTitle: string | null;
    sourceBrandName: string | null;
    sourcePrimaryMediaUrl: string | null;
    rushSelected: boolean;
    measurementCount: number;
    grandTotal: number | null;
    priceSummary?: CustomPriceSummary | null;
    currency: string;
    isPriceLockExpired: boolean;
    canRelockPrice: boolean;
    priceLockExpiresAt: string | null;
  }>;
  total: number;
}

export type BagSourceType = 'PRODUCT' | 'DESIGN' | 'COLLECTION';

export interface BagCount {
  standardQuantity: number;
  customLineCount: number;
  combinedCount: number;
}

export interface ProductBagStatus {
  productId: string;
  sourceType?: BagSourceType;
  sourceId?: string;
  canBag: boolean;
  bagMode: 'STANDARD' | 'CUSTOM' | 'STANDARD_OR_CUSTOM' | 'UNAVAILABLE';
  baggable: boolean;
  reason: string | null;
  modes: {
    standard: boolean;
    customOrder: boolean;
  };
  standard: {
    enabled: boolean;
    inBag: boolean;
    cartItemId: string | null;
    selectedSize: string | null;
    selectedColor: string | null;
    quantity: number;
    requiresSize: boolean;
    requiresColor: boolean;
    sizes: string[];
    colors: string[];
    stock: number;
  };
  customOrder: {
    enabled: boolean;
    inBag: boolean;
    sessionId: string | null;
    checkoutIntentId: string | null;
    configurationId: string | null;
    requiredMeasurementKeys: string[];
    requiredFreeformPointIds: string[];
    fittingsComplete: boolean;
    missingMeasurementKeys: string[];
    staleMeasurementKeys: string[];
    veryStaleMeasurementKeys: string[];
  };
  custom: {
    available: boolean;
    alreadyBagged: boolean;
    checkoutSessionId: string | null;
    checkoutIntentId: string | null;
    configurationId: string | null;
    requiredMeasurementKeys: string[];
    requiredFreeformPointIds: string[];
    fittingState: 'COMPLETE' | 'PARTIAL' | 'MISSING' | 'NOT_REQUIRED';
    freshnessState: 'FRESH' | 'STALE' | 'VERY_STALE' | 'MISSING' | 'PARTIAL' | 'NOT_REQUIRED';
    missingMeasurementKeys: string[];
    staleMeasurementKeys: string[];
    veryStaleMeasurementKeys: string[];
    measurementUpdatedAt: string | null;
    staleAfterDays: number;
    staleAt: string | null;
    veryStaleAfterDays: number;
    veryStaleAt: string | null;
    requiresStaleConfirmation: boolean;
  };
  duplicateState: {
    inBag: boolean;
    submittedUnpaid: boolean;
    paidActive: boolean;
    completedPolicy: 'ALLOW_REPEAT' | 'BLOCK_REPEAT' | 'UNKNOWN';
    reason: string | null;
  };
  stockState: 'IN_STOCK' | 'OUT_OF_STOCK' | 'CUSTOM_ONLY' | 'UNAVAILABLE';
  userState: {
    authenticated: boolean;
    isOwner: boolean;
    hasPreviouslyBaggedOrOrdered: boolean;
  };
  ui: {
    heartbeatState: 'not_bagged' | 'previously_bagged' | 'currently_bagged' | 'bagging' | 'disabled';
    defaultAction: 'ADD_STANDARD' | 'OPEN_SELECTOR' | 'OPEN_CUSTOM_FLOW' | 'OPEN_FITTINGS' | 'CONFIRM_STALE_FITTINGS' | 'ALREADY_IN_BAG' | 'DISABLED';
    disabledReason: string | null;
  };
}

export interface StoreCollectionSummary {
  id: string;
  title: string;
  description: string | null;
  brandId: string | null;
  brandName: string | null;
  coverImage: string | null;
  coverImageId: string | null;
  productCount: number;
  priceRange: { min: number | null; max: number | null; currency: string };
  /**
   * Cover photos of the first few products in the collection, lead piece
   * first. Read from the `products` the list endpoint already returns, so the
   * Market collage costs no extra request.
   */
  previewImages?: Array<{ src: string | null; fileId: string | null }>;
}

export interface StoreCollectionsResponse {
  items: StoreCollectionSummary[];
  hasNextPage: boolean;
  nextCursor: string | null;
}

export interface CollectionBagProductStatus {
  productId: string;
  name: string;
  coverImage: string | null;
  coverImageId: string | null;
  media: Array<{ url: string | null; fileId: string | null }>;
  price: number;
  currency: string;
  canBag: boolean;
  inBag: boolean;
  reason: string | null;
  stockState: ProductBagStatus['stockState'];
  defaultAction: ProductBagStatus['ui']['defaultAction'];
  requiresSize: boolean;
  requiresColor: boolean;
  availableSizes: string[];
  availableColors: string[];
  requiredMeasurementKeys: string[];
  missingMeasurementKeys: string[];
  freshnessState: ProductBagStatus['custom']['freshnessState'];
  sourceStatus: ProductBagStatus;
}

export interface CollectionBagStatus {
  sourceType: 'COLLECTION';
  sourceId: string;
  collection: StoreCollectionSummary;
  summary: {
    canBagAll: boolean;
    canBagSelected: boolean;
    eligibleCount: number;
    blockedCount: number;
    alreadyInBagCount: number;
    requiresSelectionCount: number;
    requiresFittingsCount: number;
    staleFittingsCount: number;
    outOfStockCount: number;
    totalPrice: number;
    currency: string;
  };
  products: CollectionBagProductStatus[];
  ui: {
    defaultAction: 'BAG_ALL' | 'BAG_SELECTED' | 'RESOLVE_BLOCKERS' | 'AUTH_REQUIRED' | 'DISABLED';
    disabledReason: string | null;
  };
  featureFlags: {
    collectionReviewsEnabled: boolean;
  };
}

export interface CollectionBagMutationResult {
  collectionId: string;
  added: Array<{ productId: string; bagItemId: string; quantity: number }>;
  skipped: Array<{ productId: string; reason: string }>;
  blocked: Array<{
    productId: string;
    reason: string;
    missingMeasurementKeys?: string[];
    requiredMeasurementKeys?: string[];
  }>;
  summary: {
    addedCount: number;
    skippedCount: number;
    blockedCount: number;
    combinedBagCount: number;
  };
}

export interface CollectionBagSelection {
  selectedSize?: string;
  selectedColor?: string;
  quantity?: number;
}

const unwrapData = <T>(payload: unknown): T => {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

const asString = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const asNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const asStringList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => asString(entry))
    .filter((entry): entry is string => Boolean(entry));
};

const isFileLikeRecord = (value: Record<string, unknown>) =>
  Boolean(
    asString(value.key) ||
      asString(value.fileName) ||
      asString(value.originalName) ||
      asString(value.mimeType) ||
      asString(value.fileType),
  );

const isLoopbackHttpUrl = (value: string) => {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0' || hostname === '::1';
  } catch {
    return false;
  }
};

const toIdempotencyKey = () => `mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

const shouldLogBagTiming = () =>
  process.env.EXPO_PUBLIC_DEBUG_NETWORK === 'true' ||
  process.env.EXPO_PUBLIC_BAGGING_OBSERVABILITY === 'true';

const logBagTiming = (label: string, startedAt: number, context: Record<string, unknown>) => {
  if (!shouldLogBagTiming()) return;
  console.debug('[bagging:timing]', {
    event: `mobile.${label}.duration`,
    durationMs: Date.now() - startedAt,
    ...context,
  });
};

type MediaEntry = { url: string | null; fileId: string | null };

/**
 * A media entry mid-merge, carrying the identity fields the payload supplied.
 *
 * `sourceUrl` is the raw storage URL a resolved display URL was built from —
 * see `mergeMediaAliases`. It is an identity, never something to render, so it
 * is dropped before the entry leaves this module.
 */
type MergeableMediaEntry = MediaEntry & { sourceUrl: string | null };

/**
 * The part of a URL that identifies the image, with the signature stripped.
 *
 * Display URLs are S3 pre-signed, so the same object comes back with a fresh
 * `X-Amz-Signature` and `X-Amz-Date` on every read. Compare whole URLs and two
 * reads of one photo look like two photos.
 */
const mediaUrlPath = (url: string | null): string | null => {
  if (!url) return null;
  const queryStart = url.indexOf('?');
  return queryStart >= 0 ? url.slice(0, queryStart) : url;
};

/**
 * Folds the API's several names for the product's images into one list.
 *
 * `images`, `media`, `mediaItems` and `productMedia` are names the API has used
 * for THE SAME PHOTOS across shapes and versions, and a single payload can
 * carry more than one of them — the product detail sends `images` as plain URL
 * strings and `media` as objects. They were being concatenated, so every photo
 * appeared twice: that is the "over 9" pager dots on a product with five
 * images.
 *
 * Picking one array and ignoring the rest is not the fix either, because the
 * aliases carry DIFFERENT FIELDS for the same photo — the URL strings have no
 * file id, and the file id is what lets the app re-sign an expired URL.
 *
 * ## Why matching on identity alone was not enough
 *
 * Identity here means "same file id, or same URL once the signature is off",
 * and against the real payload it matches NEITHER field. `store.service.ts`
 * builds the product response like this:
 *
 *     images: base.images                                  // raw S3 URLs, strings
 *     media:  images.map(url => ({ fileUploadId, url: displayUrlByRawUrl.get(url) ?? url, … }))
 *
 * So for one photograph, `images[i]` is the RAW url with no file id, and
 * `media[i].url` is the RESOLVED display url — a different host and a different
 * path, not merely a different signature. Nothing links them: the string alias
 * has no id to match on and its path does not equal the resolved one. Five
 * photos therefore survived as ten entries, which is the ten pager dots on a
 * product whose server-side cap is six images.
 *
 * ## The rule
 *
 * Fold ALIAS BY ALIAS rather than over one flat concatenation, and give each
 * alias three chances to land on an existing entry:
 *
 *   1. file id — the strongest link when both aliases carry one.
 *   2. URL identity, comparing each side's `url` AND its `sourceUrl` (the raw
 *      storage URL a display URL was built from, which `store.service.ts` now
 *      emits beside it). `sourceUrl` is what actually joins the raw-string alias
 *      to the resolved-object alias, and it works regardless of order or length.
 *   3. POSITION, when an alias is exactly as long as the list built so far. This
 *      is the fallback for an API that predates `sourceUrl`: `media` is
 *      `images.map(...)`, so an equal length is not a coincidence, it is the
 *      relationship. Installed app builds keep working against either server.
 *
 * Anything that matches none of the three is appended — an alias that genuinely
 * carries extra photos still contributes them.
 *
 * Merging fills gaps and never overwrites, except that a resolved URL beats a
 * raw one: the raw R2 URL is not fetchable by the client, so where both exist
 * the one that renders wins.
 */
const isRawStorageUrl = (url: string | null): boolean => {
  if (!url) return false;
  return isStorageProviderUrl(url) && !hasMediaUrlSignature(url);
};

/** Every path this entry is known by, for identity comparison. */
const mediaIdentityPaths = (entry: MergeableMediaEntry): string[] =>
  [mediaUrlPath(entry.url), mediaUrlPath(entry.sourceUrl)].filter(
    (value): value is string => Boolean(value),
  );

const mergeIntoEntry = (existing: MergeableMediaEntry, incoming: MergeableMediaEntry) => {
  if (!existing.fileId && incoming.fileId) existing.fileId = incoming.fileId;
  if (!existing.sourceUrl && incoming.sourceUrl) existing.sourceUrl = incoming.sourceUrl;
  if (!existing.url && incoming.url) existing.url = incoming.url;
  else if (incoming.url && isRawStorageUrl(existing.url) && !isRawStorageUrl(incoming.url)) {
    existing.url = incoming.url;
  }
};

const mergeMediaAliases = (aliases: MergeableMediaEntry[][]): MediaEntry[] => {
  const merged: MergeableMediaEntry[] = [];

  for (const alias of aliases) {
    if (alias.length === 0) continue;
    const alignsByPosition = merged.length > 0 && alias.length === merged.length;

    alias.forEach((entry, index) => {
      const paths = mediaIdentityPaths(entry);
      const byIdentity = merged.find(
        (candidate) =>
          (entry.fileId !== null && candidate.fileId === entry.fileId) ||
          mediaIdentityPaths(candidate).some((candidatePath) => paths.includes(candidatePath)),
      );

      const target = byIdentity ?? (alignsByPosition ? merged[index] : undefined);
      if (target) {
        mergeIntoEntry(target, entry);
        return;
      }
      merged.push({ ...entry });
    });
  }

  // `sourceUrl` is an identity, not an address — nothing downstream should be
  // able to render it by mistake.
  return merged.map(({ url, fileId }) => ({ url, fileId }));
};

const unwrapProductListPayload = (payload: unknown): {
  items: unknown[];
  hasNextPage: boolean;
  nextCursor: string | null;
  total: number;
} => {
  let current = payload;

  for (let depth = 0; depth < 3; depth += 1) {
    if (!current || typeof current !== 'object' || !('data' in (current as Record<string, unknown>))) {
      break;
    }
    current = (current as Record<string, unknown>).data;
  }

  if (Array.isArray(current)) {
    return {
      items: current,
      hasNextPage: false,
      nextCursor: null,
      total: current.length,
    };
  }

  const record = asRecord(current);
  const nestedProducts = asRecord(record.products);
  const candidateItems = [
    record.items,
    record.results,
    record.products,
    record.data,
    nestedProducts.items,
  ].find((candidate) => Array.isArray(candidate));
  const items = Array.isArray(candidateItems) ? candidateItems : [];

  return {
    items,
    hasNextPage: Boolean(record.hasNextPage ?? record.hasMore ?? nestedProducts.hasNextPage),
    nextCursor: asString(record.nextCursor ?? record.endCursor ?? record.cursor ?? nestedProducts.nextCursor),
    total: asNumber(record.total ?? record.count ?? nestedProducts.total, items.length),
  };
};

const normalizeProduct = (raw: unknown): StoreProduct | null => {
  const item = asRecord(raw);
  const id = asString(item.id);
  if (!id) return null;

  const rawImage = asRecord(item.image);
  const rawCategory = asRecord(item.category);
  const rawCategoryType = asRecord(item.categoryType);
  const rawBrand = asRecord(item.brand);
  const rawBrandLogoFile = asRecord(item.brandLogoFile ?? rawBrand.logoFile ?? rawBrand.logoImageFile);

  /*
    Each alias stays its OWN list. Concatenating them first destroys the one
    piece of evidence that lets raw-vs-display duplicates be collapsed: which
    entry came from which alias, and at what index. See `mergeMediaAliases`.

    `media` is listed before `images` deliberately — it is the richest alias
    (URL plus file id), so it becomes the base list the others align against.
  */
  const toMediaEntries = (value: unknown): MergeableMediaEntry[] =>
    (Array.isArray(value) ? value : [])
    .map((entry) => {
      if (typeof entry === 'string') {
        // A plain string is a raw storage URL under the `images` alias, so it is
        // both the address and the identity.
        const url = asString(entry);
        if (!url) return null;
        return { url, fileId: null, sourceUrl: url };
      }

      const media = asRecord(entry);
      const file = asRecord(media.file);
      const url =
        asString(media.url) ??
        asString(media.secureUrl) ??
        asString(media.s3Url) ??
        asString(media.previewUrl) ??
        asString(media.thumbnailUrl) ??
        asString(file.secureUrl) ??
        asString(file.s3Url) ??
        asString(file.url) ??
        null;
      const fileId =
        asString(media.fileId) ??
        asString(media.fileUploadId) ??
        asString(media.uploadFileId) ??
        asString(media.coverImageId) ??
        asString(media.thumbnailFileId) ??
        asString(file.fileId) ??
        asString(file.fileUploadId) ??
        asString(file.id) ??
        (isFileLikeRecord(media) ? asString(media.id) : null) ??
        null;
      const sourceUrl =
        asString(media.sourceUrl) ?? asString(media.rawUrl) ?? asString(file.s3Url) ?? null;
      if (!url && !fileId) return null;
      return { url, fileId, sourceUrl };
    })
    .filter((entry): entry is MergeableMediaEntry => Boolean(entry));

  const images = mergeMediaAliases([
    toMediaEntries(item.media),
    toMediaEntries(item.images),
    toMediaEntries(item.mediaItems),
    toMediaEntries(item.productMedia),
  ]);

  const imageUrls = images.map((entry) => entry.url).filter((url): url is string => Boolean(url));
  const preferredCoverUrl =
    [
      asString(item.coverImage),
      asString(item.thumbnail),
      asString(item.thumbnailUrl),
      asString(item.imageUrl),
      asString(rawImage.url),
      asString(rawImage.s3Url),
      asString(rawImage.secureUrl),
      imageUrls.find((url) => !isLoopbackHttpUrl(url)),
      imageUrls[0],
    ].find((candidate): candidate is string => typeof candidate === 'string' && !isLoopbackHttpUrl(candidate)) ??
    [
      asString(item.coverImage),
      asString(item.thumbnail),
      asString(item.thumbnailUrl),
      asString(item.imageUrl),
      asString(rawImage.url),
      asString(rawImage.s3Url),
      asString(rawImage.secureUrl),
      imageUrls[0],
    ].find((candidate): candidate is string => Boolean(candidate)) ??
    null;

  const variants = Array.isArray(item.variants)
    ? item.variants
        .map((entry) => {
          const variant = asRecord(entry);
          return {
            id: asString(variant.id) ?? undefined,
            size: asString(variant.size),
            color: asString(variant.color),
            stock: asNumber(variant.stock),
          };
        })
        .filter((entry) => entry.stock > 0 || entry.size || entry.color)
    : [];

  const stock = asNumber(item.stock ?? item.stockCount ?? item.totalStock);

  return {
    id,
    entityType: resolveCatalogEntityType(raw, 'PRODUCT') ?? 'PRODUCT',
    publicationStatus: asString(item.publicationStatus),
    brandId: asString(item.brandId) ?? asString(rawBrand.id),
    brandName: asString(item.brandName) ?? asString(rawBrand.name),
    brandLogo:
      asString(item.brandLogo) ??
      asString(item.logoUrl) ??
      asString(rawBrand.logo) ??
      asString(rawBrand.logoUrl) ??
      asString(rawBrand.profileImage) ??
      asString(rawBrandLogoFile.url) ??
      asString(rawBrandLogoFile.s3Url) ??
      null,
    brandLogoFileId:
      asString(item.brandLogoFileId) ??
      asString(item.brandLogoId) ??
      asString(rawBrand.logoFileId) ??
      asString(rawBrand.logoImageId) ??
      asString(rawBrandLogoFile.id) ??
      asString(rawBrandLogoFile.fileId) ??
      null,
    name: asString(item.name ?? item.title) ?? 'Untitled product',
    description: asString(item.description),
    price: asNumber(item.price),
    salePrice: item.salePrice !== null && item.salePrice !== undefined ? asNumber(item.salePrice) : null,
    effectivePrice: item.effectivePrice !== null && item.effectivePrice !== undefined ? asNumber(item.effectivePrice) : null,
    compareAtPrice:
      item.compareAtPrice !== null && item.compareAtPrice !== undefined
        ? asNumber(item.compareAtPrice)
        : null,
    currency: asString(item.currency) ?? 'NGN',
    coverImage: preferredCoverUrl,
    coverImageId:
      asString(item.coverImageId) ??
      asString(item.coverImageFileId) ??
      asString(item.thumbnailId) ??
      asString(item.thumbnailFileId) ??
      asString(rawImage.fileId) ??
      asString(rawImage.fileUploadId) ??
      asString(rawImage.uploadFileId) ??
      (isFileLikeRecord(rawImage) ? asString(rawImage.id) : null) ??
      images.find((entry) => entry.fileId && entry.url === preferredCoverUrl)?.fileId ??
      images.find((entry) => entry.fileId && !isLoopbackHttpUrl(entry.url ?? ''))?.fileId ??
      images[0]?.fileId ??
      null,
    images,
    stock,
    sizes: asStringList(item.sizes),
    colors: asStringList(item.colors),
    variants,
    customOrderEnabled: Boolean(item.customOrderEnabled),
    acceptsOrders: typeof rawBrand.acceptsOrders === 'boolean' ? rawBrand.acceptsOrders : undefined,
    categoryName:
      asString(item.categoryName) ??
      asString(rawCategory.name) ??
      asString(rawCategoryType.name) ??
      null,
    categorySlug:
      asString(item.categorySlug) ??
      asString(rawCategory.slug) ??
      asString(rawCategoryType.slug) ??
      null,
    tags: asStringList(item.tags),
    isWishlisted: Boolean(item.isWishlisted),
    createdAt: asString(item.createdAt),
  };
};

const normalizeBagStatus = (
  payload: unknown,
  fallbackProductId: string,
  fallbackSourceType: BagSourceType = 'PRODUCT',
  fallbackSourceId = fallbackProductId,
): ProductBagStatus => {
  const data = unwrapData<Record<string, unknown>>(payload);
  const modes = asRecord(data?.modes);
  const standard = asRecord(data?.standard);
  const custom = asRecord(data?.custom);
  const customOrder = asRecord(data?.customOrder);
  const duplicateState = asRecord(data?.duplicateState);
  const standardAvailable = Boolean(standard.available ?? standard.enabled);
  const standardBagged = Boolean(standard.alreadyBagged ?? standard.inBag);
  const customAvailable = Boolean(custom.available ?? customOrder.enabled);
  const customBagged = Boolean(custom.alreadyBagged ?? customOrder.inBag);
  const customSessionId = asString(custom.checkoutSessionId) ?? asString(customOrder.sessionId);
  const customIntentId = asString(custom.checkoutIntentId) ?? asString(customOrder.checkoutIntentId);
  const customConfigurationId = asString(custom.configurationId) ?? asString(customOrder.configurationId);
  const customRequiredKeys = asStringList(
    Array.isArray(custom.requiredMeasurementKeys)
      ? custom.requiredMeasurementKeys
      : customOrder.requiredMeasurementKeys,
  );
  const customFreeformIds = asStringList(
    Array.isArray(custom.requiredFreeformPointIds)
      ? custom.requiredFreeformPointIds
      : customOrder.requiredFreeformPointIds,
  );
  const customMissingKeys = asStringList(
    Array.isArray(custom.missingMeasurementKeys)
      ? custom.missingMeasurementKeys
      : customOrder.missingMeasurementKeys,
  );
  const customStaleKeys = asStringList(
    Array.isArray(custom.staleMeasurementKeys)
      ? custom.staleMeasurementKeys
      : customOrder.staleMeasurementKeys,
  );
  const customVeryStaleKeys = asStringList(
    Array.isArray(custom.veryStaleMeasurementKeys)
      ? custom.veryStaleMeasurementKeys
      : customOrder.veryStaleMeasurementKeys,
  );
  const fittingState =
    asString(custom.fittingState) ??
    (customRequiredKeys.length === 0
      ? 'NOT_REQUIRED'
      : customMissingKeys.length === 0 || customOrder.fittingsComplete !== false
        ? 'COMPLETE'
        : customMissingKeys.length === customRequiredKeys.length
          ? 'MISSING'
          : 'PARTIAL');
  const freshnessState =
    asString(custom.freshnessState) ??
    (fittingState === 'NOT_REQUIRED'
      ? 'NOT_REQUIRED'
      : fittingState === 'COMPLETE'
        ? 'FRESH'
        : fittingState);
  const canBag = Boolean(data?.canBag ?? data?.baggable);
  const disabledReason = asString(asRecord(data?.ui).disabledReason) ?? asString(data?.reason);

  return {
    productId: asString(data?.productId) ?? fallbackProductId,
    sourceType: (asString(data?.sourceType) as BagSourceType | null) ?? fallbackSourceType,
    sourceId: asString(data?.sourceId) ?? fallbackSourceId,
    canBag,
    bagMode: (asString(data?.bagMode) as ProductBagStatus['bagMode']) ?? (
      standardAvailable && customAvailable
        ? 'STANDARD_OR_CUSTOM'
        : standardAvailable
          ? 'STANDARD'
          : customAvailable
            ? 'CUSTOM'
            : 'UNAVAILABLE'
    ),
    baggable: canBag,
    reason: disabledReason,
    modes: {
      standard: Boolean(modes.standard ?? standardAvailable),
      customOrder: Boolean(modes.customOrder ?? customAvailable),
    },
    standard: {
      enabled: standardAvailable,
      inBag: standardBagged,
      cartItemId: asString(standard.cartItemId),
      selectedSize: asString(standard.selectedSize),
      selectedColor: asString(standard.selectedColor),
      quantity: asNumber(standard.quantity),
      requiresSize: Boolean(standard.requiresSize),
      requiresColor: Boolean(standard.requiresColor),
      sizes: asStringList(standard.sizes),
      colors: asStringList(standard.colors),
      stock: asNumber(standard.stock),
    },
    customOrder: {
      enabled: customAvailable,
      inBag: customBagged,
      sessionId: customSessionId,
      checkoutIntentId: customIntentId,
      configurationId: customConfigurationId,
      requiredMeasurementKeys: customRequiredKeys,
      requiredFreeformPointIds: customFreeformIds,
      fittingsComplete: fittingState === 'COMPLETE' || fittingState === 'NOT_REQUIRED',
      missingMeasurementKeys: customMissingKeys,
      staleMeasurementKeys: customStaleKeys,
      veryStaleMeasurementKeys: customVeryStaleKeys,
    },
    custom: {
      available: customAvailable,
      alreadyBagged: customBagged,
      checkoutSessionId: customSessionId,
      checkoutIntentId: customIntentId,
      configurationId: customConfigurationId,
      requiredMeasurementKeys: customRequiredKeys,
      requiredFreeformPointIds: customFreeformIds,
      fittingState: fittingState as ProductBagStatus['custom']['fittingState'],
      freshnessState: freshnessState as ProductBagStatus['custom']['freshnessState'],
      missingMeasurementKeys: customMissingKeys,
      staleMeasurementKeys: customStaleKeys,
      veryStaleMeasurementKeys: customVeryStaleKeys,
      measurementUpdatedAt: asString(custom.measurementUpdatedAt),
      staleAfterDays: asNumber(custom.staleAfterDays, 14),
      staleAt: asString(custom.staleAt),
      veryStaleAfterDays: asNumber(custom.veryStaleAfterDays, 30),
      veryStaleAt: asString(custom.veryStaleAt),
      requiresStaleConfirmation: Boolean(custom.requiresStaleConfirmation),
    },
    duplicateState: {
      inBag: Boolean(duplicateState.inBag ?? customBagged),
      submittedUnpaid: Boolean(duplicateState.submittedUnpaid),
      paidActive: Boolean(duplicateState.paidActive),
      completedPolicy: (asString(duplicateState.completedPolicy) as ProductBagStatus['duplicateState']['completedPolicy']) ?? 'UNKNOWN',
      reason: asString(duplicateState.reason),
    },
    stockState: (asString(data?.stockState) as ProductBagStatus['stockState']) ?? (
      standardAvailable
        ? 'IN_STOCK'
        : customAvailable
          ? 'CUSTOM_ONLY'
          : 'UNAVAILABLE'
    ),
    userState: {
      authenticated: Boolean(asRecord(data?.userState).authenticated),
      isOwner: Boolean(asRecord(data?.userState).isOwner),
      hasPreviouslyBaggedOrOrdered: Boolean(asRecord(data?.userState).hasPreviouslyBaggedOrOrdered),
    },
    ui: {
      heartbeatState: (asString(asRecord(data?.ui).heartbeatState) as ProductBagStatus['ui']['heartbeatState']) ?? (
        !canBag
          ? 'disabled'
          : standardBagged || customBagged
            ? 'currently_bagged'
            : 'not_bagged'
      ),
      defaultAction: (asString(asRecord(data?.ui).defaultAction) as ProductBagStatus['ui']['defaultAction']) ?? (
        !canBag
          ? 'DISABLED'
          : standardAvailable && (Boolean(standard.requiresSize) || Boolean(standard.requiresColor))
            ? 'OPEN_SELECTOR'
            : standardAvailable
              ? 'ADD_STANDARD'
              : freshnessState === 'STALE' || freshnessState === 'VERY_STALE'
                ? 'CONFIRM_STALE_FITTINGS'
                : fittingState === 'MISSING' || fittingState === 'PARTIAL'
                ? 'OPEN_FITTINGS'
                : 'OPEN_CUSTOM_FLOW'
      ),
      disabledReason,
    },
  };
};

const normalizeCollectionSummary = (raw: unknown): StoreCollectionSummary | null => {
  const item = asRecord(raw);
  const id = asString(item.id);
  if (!id) return null;
  const priceRange = asRecord(item.priceRange);
  return {
    id,
    title: asString(item.title) ?? 'Untitled collection',
    description: asString(item.description),
    brandId: asString(item.brandId),
    brandName: asString(item.brandName) ?? asString(asRecord(item.owner).brandFullName),
    coverImage: asString(item.coverImage) ?? asString(item.coverImageUrl),
    coverImageId: asString(item.coverImageId) ?? asString(item.coverFileId),
    productCount: asNumber(item.productCount ?? item.itemCount ?? asRecord(item._count).products),
    priceRange: {
      min: item.minPrice !== undefined ? asNumber(item.minPrice) : priceRange.min !== undefined ? asNumber(priceRange.min) : null,
      max: item.maxPrice !== undefined ? asNumber(item.maxPrice) : priceRange.max !== undefined ? asNumber(priceRange.max) : null,
      currency: asString(priceRange.currency) ?? asString(item.currency) ?? 'NGN',
    },
    previewImages: collectionPreviewImages(item.products),
  };
};

const COLLECTION_PREVIEW_LIMIT = 3;

/**
 * Up to three product cover photos from a collection payload.
 *
 * The public list returns each membership link as `{ product: {...} }`; older
 * shapes return the product directly. Either way the cover is the product's
 * thumbnail, falling back to its first image.
 */
const collectionPreviewImages = (rawProducts: unknown): Array<{ src: string | null; fileId: string | null }> => {
  if (!Array.isArray(rawProducts)) return [];
  const seen = new Set<string>();
  const covers: Array<{ src: string | null; fileId: string | null }> = [];
  for (const entry of rawProducts) {
    if (covers.length >= COLLECTION_PREVIEW_LIMIT) break;
    const link = asRecord(entry);
    const product = asRecord(link.product ?? link);
    const images = Array.isArray(product.images) ? product.images : [];
    const src =
      asString(product.thumbnail) ??
      (images.map((image) => asString(image)).find((image): image is string => Boolean(image)) ?? null);
    const fileId = asString(product.coverImageId) ?? asString(product.thumbnailFileId);
    const key = fileId ?? src;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    covers.push({ src, fileId });
  }
  return covers;
};

const normalizeCollectionBagStatus = (payload: unknown, collectionId: string): CollectionBagStatus => {
  const data = unwrapData<Record<string, unknown>>(payload);
  const collection = normalizeCollectionSummary(data.collection) ?? {
    id: collectionId,
    title: 'Collection',
    description: null,
    brandId: null,
    brandName: null,
    coverImage: null,
    coverImageId: null,
    productCount: 0,
    priceRange: { min: null, max: null, currency: 'NGN' },
  };
  const summary = asRecord(data.summary);
  const ui = asRecord(data.ui);
  const featureFlags = asRecord(data.featureFlags);
  const products = Array.isArray(data.products) ? data.products : [];

  return {
    sourceType: 'COLLECTION',
    sourceId: asString(data.sourceId) ?? collectionId,
    collection,
    summary: {
      canBagAll: Boolean(summary.canBagAll),
      canBagSelected: Boolean(summary.canBagSelected),
      eligibleCount: asNumber(summary.eligibleCount),
      blockedCount: asNumber(summary.blockedCount),
      alreadyInBagCount: asNumber(summary.alreadyInBagCount),
      requiresSelectionCount: asNumber(summary.requiresSelectionCount),
      requiresFittingsCount: asNumber(summary.requiresFittingsCount),
      staleFittingsCount: asNumber(summary.staleFittingsCount),
      outOfStockCount: asNumber(summary.outOfStockCount),
      totalPrice: asNumber(summary.totalPrice),
      currency: asString(summary.currency) ?? collection.priceRange.currency,
    },
    products: products
      .map((entry) => {
        const product = asRecord(entry);
        const productId = asString(product.productId);
        if (!productId) return null;
        const media = Array.isArray(product.media)
          ? product.media
              .map((mediaEntry) => {
                const mediaRecord = asRecord(mediaEntry);
                return {
                  url: asString(mediaRecord.url),
                  fileId: asString(mediaRecord.fileId),
                };
              })
              .filter((mediaEntry) => mediaEntry.url || mediaEntry.fileId)
          : [];
        const sourceStatus = normalizeBagStatus(product.sourceStatus ?? {}, productId);
        return {
          productId,
          name: asString(product.name) ?? 'Untitled product',
          coverImage: asString(product.coverImage),
          coverImageId: asString(product.coverImageId),
          media,
          price: asNumber(product.price),
          currency: asString(product.currency) ?? collection.priceRange.currency,
          canBag: Boolean(product.canBag),
          inBag: Boolean(product.inBag),
          reason: asString(product.reason),
          stockState: (asString(product.stockState) as ProductBagStatus['stockState']) ?? sourceStatus.stockState,
          defaultAction: (asString(product.defaultAction) as ProductBagStatus['ui']['defaultAction']) ?? sourceStatus.ui.defaultAction,
          requiresSize: Boolean(product.requiresSize),
          requiresColor: Boolean(product.requiresColor),
          availableSizes: asStringList(product.availableSizes),
          availableColors: asStringList(product.availableColors),
          requiredMeasurementKeys: asStringList(product.requiredMeasurementKeys),
          missingMeasurementKeys: asStringList(product.missingMeasurementKeys),
          freshnessState: (asString(product.freshnessState) as ProductBagStatus['custom']['freshnessState']) ?? sourceStatus.custom.freshnessState,
          sourceStatus,
        };
      })
      .filter((entry): entry is CollectionBagProductStatus => Boolean(entry)),
    ui: {
      defaultAction: (asString(ui.defaultAction) as CollectionBagStatus['ui']['defaultAction']) ?? 'DISABLED',
      disabledReason: asString(ui.disabledReason),
    },
    featureFlags: {
      collectionReviewsEnabled: Boolean(featureFlags.collectionReviewsEnabled),
    },
  };
};

const normalizeCollectionMutationResult = (payload: unknown, collectionId: string): CollectionBagMutationResult => {
  const data = unwrapData<Record<string, unknown>>(payload);
  const summary = asRecord(data.summary);
  const mapSkippedReason = (entry: unknown): CollectionBagMutationResult['skipped'][number] | null => {
    const item = asRecord(entry);
    const productId = asString(item.productId);
    if (!productId) return null;
    return { productId, reason: asString(item.reason) ?? 'UNKNOWN' };
  };
  const mapBlockedReason = (entry: unknown): CollectionBagMutationResult['blocked'][number] | null => {
    const item = asRecord(entry);
    const productId = asString(item.productId);
    if (!productId) return null;
    return {
      productId,
      reason: asString(item.reason) ?? 'UNKNOWN',
      missingMeasurementKeys: asStringList(item.missingMeasurementKeys),
      requiredMeasurementKeys: asStringList(item.requiredMeasurementKeys),
    };
  };
  return {
    collectionId: asString(data.collectionId) ?? collectionId,
    added: (Array.isArray(data.added) ? data.added : [])
      .map((entry) => {
        const item = asRecord(entry);
        const productId = asString(item.productId);
        const bagItemId = asString(item.bagItemId);
        if (!productId || !bagItemId) return null;
        return { productId, bagItemId, quantity: asNumber(item.quantity, 1) };
      })
      .filter((entry): entry is CollectionBagMutationResult['added'][number] => Boolean(entry)),
    skipped: (Array.isArray(data.skipped) ? data.skipped : [])
      .map(mapSkippedReason)
      .filter((entry): entry is CollectionBagMutationResult['skipped'][number] => Boolean(entry)),
    blocked: (Array.isArray(data.blocked) ? data.blocked : [])
      .map(mapBlockedReason)
      .filter((entry): entry is CollectionBagMutationResult['blocked'][number] => Boolean(entry)),
    summary: {
      addedCount: asNumber(summary.addedCount),
      skippedCount: asNumber(summary.skippedCount),
      blockedCount: asNumber(summary.blockedCount),
      combinedBagCount: asNumber(summary.combinedBagCount),
    },
  };
};

export const MobileStoreApi = {
  async getStoreCollections(params: { cursor?: string | null; limit?: number } = {}): Promise<StoreCollectionsResponse> {
    const response = await apiClient.get('/store-collections', {
      params: {
        cursor: params.cursor ?? undefined,
        limit: params.limit ?? 12,
      },
    });
    const payload = unwrapProductListPayload(response.data);
    return {
      items: payload.items
        .map((entry) => normalizeCollectionSummary(entry))
        .filter((entry): entry is StoreCollectionSummary => Boolean(entry)),
      hasNextPage: payload.hasNextPage,
      nextCursor: payload.nextCursor,
    };
  },

  async getBrandProducts(brandId: string, limit = 60, publicationStatus?: 'PUBLISHED'): Promise<StoreProduct[]> {
    const normalizedBrandId = asString(brandId);
    if (!normalizedBrandId) {
      return [];
    }

    const response = await apiClient.get(`/store/brands/${encodeURIComponent(normalizedBrandId)}/products`, {
      params: {
        limit,
        ...(publicationStatus ? { publicationStatus } : {}),
      },
    });

    const payload = unwrapProductListPayload(response.data);

    return payload.items
      .map((entry) => normalizeProduct(entry))
      .filter((entry): entry is StoreProduct => Boolean(entry));
  },

  async getProductById(productId: string, config?: SessionRequestConfig): Promise<StoreProduct> {
    const response = await apiClient.get(`/store/products/${productId}`, config);
    const payload = unwrapData<unknown>(response.data);
    const product = normalizeProduct(payload);
    if (!product) {
      throw new Error('Product unavailable');
    }
    return product;
  },

  async getProductSizeRecommendation(
    productId: string,
    params?: { variantId?: string | null; region?: SizingRegion; selectedSize?: string | null },
    config?: SessionRequestConfig,
  ): Promise<SizeRecommendationResponse | null> {
    const response = await apiClient.get(`/store/products/${productId}/size-recommendation`, {
      ...config,
      params: {
        ...(params?.variantId ? { variantId: params.variantId } : {}),
        ...(params?.region ? { region: params.region } : {}),
        ...(params?.selectedSize ? { selectedSize: params.selectedSize } : {}),
      },
    });
    return unwrapData<SizeRecommendationResponse | null>(response.data);
  },

  async getProductBagStatus(productId: string, config?: SessionRequestConfig): Promise<ProductBagStatus> {
    const startedAt = Date.now();
    try {
      const response = await apiClient.get(`/store/products/${productId}/bag-status`, config);
      return normalizeBagStatus(response.data, productId);
    } catch (error: any) {
      if (Number(error?.response?.status) !== 404) {
        throw error;
      }

      const [productRes, cartRes, customConfigRes, customBagRes] = await Promise.allSettled([
        MobileStoreApi.getProductById(productId, config),
        MobileStoreApi.getCart(config),
        MobileStoreApi.getActiveCustomConfiguration(productId, config),
        MobileStoreApi.listCustomBag(config),
      ]);
      if (productRes.status !== 'fulfilled') {
        throw error;
      }

      const product = productRes.value;
      const cartItem =
        cartRes.status === 'fulfilled'
          ? cartRes.value.items.find((item) => item.productId === productId) ?? null
          : null;
      const customConfig = customConfigRes.status === 'fulfilled' ? customConfigRes.value : null;
      const customBagLine =
        customBagRes.status === 'fulfilled'
          ? customBagRes.value.items.find((item) => item.sourceType === 'PRODUCT' && item.sourceId === productId) ?? null
          : null;
      const inStock = product.stock > 0 || product.variants.some((variant) => variant.stock > 0);
      const requiresSize = product.variants.some((variant) => Boolean(variant.size)) || product.sizes.length > 0;
      const requiresColor = product.variants.some((variant) => Boolean(variant.color)) || product.colors.length > 0;
      const customAvailable = Boolean(product.customOrderEnabled && customConfig?.isActive);
      const canBag = inStock || customAvailable;
      const missingKeys = customConfig?.requiredMeasurementKeys ?? [];
      const fittingState = missingKeys.length > 0 ? 'MISSING' : 'NOT_REQUIRED';

      return {
        productId,
        sourceType: 'PRODUCT',
        sourceId: productId,
        canBag,
        bagMode: inStock && customAvailable ? 'STANDARD_OR_CUSTOM' : inStock ? 'STANDARD' : customAvailable ? 'CUSTOM' : 'UNAVAILABLE',
        baggable: canBag,
        reason: null,
        modes: {
          standard: inStock,
          customOrder: customAvailable,
        },
        standard: {
          enabled: inStock,
          inBag: Boolean(cartItem),
          cartItemId: cartItem?.id ?? null,
          selectedSize: null,
          selectedColor: null,
          quantity: cartItem ? 1 : 0,
          requiresSize,
          requiresColor,
          sizes: product.sizes,
          colors: product.colors,
          stock: product.stock,
        },
        customOrder: {
          enabled: customAvailable,
          inBag: Boolean(customBagLine),
          sessionId: customBagLine?.sessionId ?? null,
          checkoutIntentId: null,
          configurationId: customConfig?.id ?? null,
          requiredMeasurementKeys: missingKeys,
          requiredFreeformPointIds: [],
          fittingsComplete: false,
          missingMeasurementKeys: missingKeys,
          staleMeasurementKeys: [],
          veryStaleMeasurementKeys: [],
        },
        custom: {
          available: customAvailable,
          alreadyBagged: Boolean(customBagLine),
          checkoutSessionId: customBagLine?.sessionId ?? null,
          checkoutIntentId: null,
          configurationId: customConfig?.id ?? null,
          requiredMeasurementKeys: missingKeys,
          requiredFreeformPointIds: [],
          fittingState,
          freshnessState: fittingState === 'MISSING' ? 'MISSING' : 'NOT_REQUIRED',
          missingMeasurementKeys: missingKeys,
          staleMeasurementKeys: [],
          veryStaleMeasurementKeys: [],
          measurementUpdatedAt: null,
          staleAfterDays: 14,
          staleAt: null,
          veryStaleAfterDays: 30,
          veryStaleAt: null,
          requiresStaleConfirmation: false,
        },
        duplicateState: {
          inBag: Boolean(customBagLine),
          submittedUnpaid: false,
          paidActive: false,
          completedPolicy: 'UNKNOWN',
          reason: null,
        },
        stockState: inStock ? 'IN_STOCK' : customAvailable ? 'CUSTOM_ONLY' : 'OUT_OF_STOCK',
        userState: {
          authenticated: true,
          isOwner: false,
          hasPreviouslyBaggedOrOrdered: Boolean(cartItem || customBagLine),
        },
        ui: {
          heartbeatState: !canBag
            ? 'disabled'
            : cartItem || customBagLine
              ? 'currently_bagged'
              : 'not_bagged',
          defaultAction: !canBag
            ? 'DISABLED'
            : inStock && (requiresSize || requiresColor)
              ? 'OPEN_SELECTOR'
              : inStock
                ? 'ADD_STANDARD'
                : fittingState === 'MISSING'
                  ? 'OPEN_FITTINGS'
                  : 'OPEN_CUSTOM_FLOW',
          disabledReason: null,
        },
      };
    } finally {
      logBagTiming('product_status_request', startedAt, {
        sourceType: 'PRODUCT',
        sourceId: productId,
      });
    }
  },

  async getSourceBagStatus(sourceType: BagSourceType, sourceId: string, config?: SessionRequestConfig): Promise<ProductBagStatus> {
    const normalizedSourceType = sourceType.toUpperCase() as BagSourceType;
    const startedAt = Date.now();
    try {
      const response = await apiClient.get(`/bag/sources/${normalizedSourceType}/${sourceId}/status`, config);
      return normalizeBagStatus(response.data, sourceId, normalizedSourceType, sourceId);
    } finally {
      logBagTiming('source_status_request', startedAt, {
        sourceType: normalizedSourceType,
        sourceId,
      });
    }
  },

  async getCollectionBagStatus(collectionId: string): Promise<CollectionBagStatus> {
    const startedAt = Date.now();
    try {
      const response = await apiClient.get(`/bag/sources/COLLECTION/${collectionId}/status`);
      return normalizeCollectionBagStatus(response.data, collectionId);
    } finally {
      logBagTiming('collection_status_request', startedAt, { collectionId });
    }
  },

  async bagCollectionAll(
    collectionId: string,
    payload?: {
      selections?: Record<string, CollectionBagSelection>;
      acknowledgements?: { staleFittingsAccepted?: boolean };
    },
  ): Promise<CollectionBagMutationResult> {
    const startedAt = Date.now();
    try {
      const response = await apiClient.post(
        `/bag/collections/${collectionId}/bag-all`,
        withDiscoveryAttribution(payload ?? {}, 'COLLECTION', collectionId),
      );
      return normalizeCollectionMutationResult(response.data, collectionId);
    } finally {
      logBagTiming('collection_bag_all_request', startedAt, { collectionId });
    }
  },

  async bagCollectionSelected(
    collectionId: string,
    payload: {
      productIds: string[];
      selections?: Record<string, CollectionBagSelection>;
      acknowledgements?: { staleFittingsAccepted?: boolean };
    },
  ): Promise<CollectionBagMutationResult> {
    const startedAt = Date.now();
    try {
      const response = await apiClient.post(`/bag/collections/${collectionId}/bag-selected`, payload);
      return normalizeCollectionMutationResult(response.data, collectionId);
    } finally {
      logBagTiming('collection_bag_selected_request', startedAt, {
        collectionId,
        productCount: payload.productIds.length,
      });
    }
  },

  async getBagCount(config?: SessionRequestConfig): Promise<BagCount> {
    const startedAt = Date.now();
    try {
      const response = await apiClient.get('/bag/count', config);
      const payload = unwrapData<Record<string, unknown>>(response.data);
      const standardQuantity = asNumber(payload?.standardQuantity);
      const customLineCount = asNumber(payload?.customLineCount);
      return {
        standardQuantity,
        customLineCount,
        combinedCount: asNumber(payload?.combinedCount, standardQuantity + customLineCount),
      };
    } finally {
      logBagTiming('count_request', startedAt, {});
    }
  },

  async getCart(config?: SessionRequestConfig): Promise<CartState> {
    const response = await apiClient.get('/store/cart', config);
    const payload = unwrapData<Record<string, unknown>>(response.data);
    const items = Array.isArray(payload?.items) ? payload.items : [];

    const mapped = items
      .map((entry) => {
        const item = asRecord(entry);
        const product = asRecord(item.product);
        const brand = asRecord(item.brand);
        const id = asString(item.id);
        const productId = asString(item.productId) ?? asString(product.id);
        if (!id || !productId) return null;
        const unitPrice = asNumber(product.effectivePrice, Number.NaN);
        const itemTotal = asNumber(item.itemTotal, Number.NaN);
        return {
          id,
          productId,
          quantity: Math.max(1, asNumber(item.quantity, 1)),
          maxQuantity: normalizeCartQuantityLimit(item.maxQuantity),
          name: asString(product.name),
          brandName: asString(brand.name),
          thumbnail: asString(product.thumbnail),
          unitPrice: Number.isFinite(unitPrice) ? unitPrice : null,
          itemTotal: Number.isFinite(itemTotal) ? itemTotal : null,
          selectedSize: asString(item.selectedSize),
          selectedColor: asString(item.selectedColor),
          sizeRecommendationSnapshot: item.sizeRecommendationSnapshot as Record<string, unknown> | null,
        };
      })
      .filter(Boolean) as CartState['items'];

    const subtotal = asNumber(payload?.subtotal, Number.NaN);
    return {
      items: mapped,
      itemCount: asNumber(payload?.itemCount, mapped.length),
      totalQuantity: asNumber(payload?.totalQuantity, mapped.length),
      subtotal: Number.isFinite(subtotal) ? subtotal : null,
      currency: asString(payload?.currency) ?? 'NGN',
    };
  },

  async addToCart(payload: {
    productId: string;
    quantity?: number;
    selectedSize?: string;
    selectedColor?: string;
    sizeRecommendationSnapshot?: SizeRecommendationSnapshot | Record<string, unknown>;
    manualOverrideReason?: string;
    measurementOverrideAccepted?: boolean;
  }, config?: SessionRequestConfig): Promise<CartState> {
    const response = await apiClient.post('/store/cart', withDiscoveryAttribution({
      productId: payload.productId,
      quantity: payload.quantity ?? 1,
      selectedSize: payload.selectedSize,
      selectedColor: payload.selectedColor,
      sizeRecommendationSnapshot: payload.sizeRecommendationSnapshot,
      manualOverrideReason: payload.manualOverrideReason,
      measurementOverrideAccepted: payload.measurementOverrideAccepted,
    }, 'PRODUCT', payload.productId), config);
    return unwrapData<CartState>(response.data);
  },

  async updateCartQuantity(cartItemId: string, quantity: number, config: SessionRequestConfig): Promise<void> {
    await apiClient.patch(`/store/cart/${encodeURIComponent(cartItemId)}`, { quantity }, config);
  },

  async removeCartItem(cartItemId: string, config?: SessionRequestConfig): Promise<void> {
    await apiClient.delete(`/store/cart/${encodeURIComponent(cartItemId)}`, config);
  },

  async getWishlist(limit = 200): Promise<WishlistState> {
    const response = await apiClient.get('/store/wishlist', {
      params: {
        page: 1,
        limit,
      },
    });

    const payload = unwrapData<Record<string, unknown>>(response.data);
    const items = Array.isArray(payload?.items) ? payload.items : [];

    const mapped = items
      .map((entry) => {
        const item = asRecord(entry);
        const product = asRecord(item.product);
        const id = asString(item.id);
        const productId = asString(item.productId) ?? asString(product.id);
        if (!id || !productId) return null;
        return { id, productId };
      })
      .filter((entry): entry is { id: string; productId: string } => Boolean(entry));

    return {
      items: mapped,
      total: asNumber(payload?.total, mapped.length),
    };
  },

  async addToWishlist(productId: string): Promise<void> {
    await apiClient.post('/store/wishlist', { productId });
  },

  async removeFromWishlist(productId: string): Promise<void> {
    await apiClient.delete(`/store/wishlist/${productId}`);
  },

  async getActiveCustomConfiguration(productId: string, config?: SessionRequestConfig): Promise<ActiveCustomConfiguration | null> {
    try {
      const response = await apiClient.get(`/products/${productId}/custom-order-configuration`, config);
      const payload = unwrapData<Record<string, unknown>>(response.data);
      const id = asString(payload?.id);
      if (!id) return null;
      return {
        id,
        requiredMeasurementKeys: asStringList(payload?.requiredMeasurementKeys),
        isActive: payload?.isActive !== false,
      };
    } catch (error: any) {
      if (Number(error?.response?.status) === 404) {
        return null;
      }
      throw error;
    }
  },

  async previewCustomPrice(payload: {
    configurationId: string;
    measurementValues: Record<string, number>;
    rushSelected?: boolean;
    queueJumpSelected?: boolean;
    previousOrderId?: string;
    shippingAddress?: Record<string, unknown>;
  }): Promise<CustomPricePreview> {
    assertMobileCheckoutEnabled();
    const response = await apiClient.post('/custom-orders/price-preview', {
      configurationId: payload.configurationId,
      measurementValues: payload.measurementValues,
      rushSelected: Boolean(payload.rushSelected),
      queueJumpSelected: Boolean(payload.queueJumpSelected),
        previousOrderId: payload.previousOrderId,
      shippingAddress: payload.shippingAddress,
      idempotencyKey: toIdempotencyKey(),
    });

    const data = unwrapData<Record<string, unknown>>(response.data);
    const summary = data?.buyerPriceSummary as Record<string, unknown> | null | undefined;
    return {
      brandId: asString(data?.brandId) ?? undefined,
      queueSummary: data?.queueSummary as BrandQueueSummary | null | undefined,
      checkoutIntentId: asString(data?.checkoutIntentId),
      configurationVersionId: asString(data?.configurationVersionId) ?? undefined,
      quoteStatus: asString(data?.quoteStatus) ?? undefined,
      currency: asString(data?.currency) ?? asString(summary?.currency) ?? 'NGN',
      priceSummary: toCustomPriceSummary(summary),
      priceLockExpiresAt: asString(data?.priceLockExpiresAt),
      noDirectMatch: data?.noDirectMatch === true,
      conversionGuidance: asString(data?.conversionGuidance),
    };
  },

  async addCustomOrderToBag(payload: {
    checkoutIntentId: string;
    configurationId: string;
    configurationVersionId?: string;
    measurementValues: Record<string, number>;
    shippingAddress: Record<string, unknown>;
    contactInfo: Record<string, unknown>;
    customerName: string;
    noDirectMatchAcknowledged?: boolean;
    queueJumpSelected?: boolean;
    previousOrderId?: string;
  }, config?: SessionRequestConfig): Promise<void> {
    assertMobileCheckoutEnabled();
    const idempotencyKey = toIdempotencyKey();

    await apiClient.post(
      '/custom-orders',
      {
        checkoutIntentId: payload.checkoutIntentId,
        configurationId: payload.configurationId,
        configurationVersionId: payload.configurationVersionId,
        measurementValues: payload.measurementValues,
        rushSelected: false,
        queueJumpSelected: Boolean(payload.queueJumpSelected),
        previousOrderId: payload.previousOrderId,
        shippingAddress: payload.shippingAddress,
        contactInfo: payload.contactInfo,
        customerName: payload.customerName,
        idempotencyKey,
        noDirectMatchAcknowledged: payload.noDirectMatchAcknowledged,
      },
      {
        ...config,
        headers: {
          ...config?.headers,
          'Idempotency-Key': idempotencyKey,
        },
      },
    );
  },

  async listCustomBag(config?: SessionRequestConfig): Promise<CustomBagState> {
    const response = await apiClient.get('/custom-orders/checkout-bag', config);
    const payload = unwrapData<Record<string, unknown>>(response.data);
    const items = Array.isArray(payload?.items) ? payload.items : [];

    const mapped = items
      .map((entry) => normalizeCustomBagLine(entry))
      .filter(Boolean) as CustomBagState['items'];

    return {
      items: mapped,
      total: asNumber(payload?.total, mapped.length),
    };
  },

  async relockCustomBagLine(sessionId: string, config?: SessionRequestConfig): Promise<CustomBagState['items'][number] | null> {
    const response = await apiClient.post(`/custom-orders/checkout-sessions/${encodeURIComponent(sessionId)}/relock`, undefined, config);
    const payload = unwrapData<Record<string, unknown>>(response.data);
    return normalizeCustomBagLine(payload);
  },

  async removeCustomBagLine(sessionId: string): Promise<void> {
    await apiClient.delete(`/custom-orders/checkout-sessions/${sessionId}`);
  },
};

function normalizeCustomBagLine(entry: unknown): CustomBagState['items'][number] | null {
  const item = asRecord(entry);
  const priceSummary = asRecord(item.buyerPriceSummary);
  const sessionId = asString(item.sessionId);
  const sourceType = asString(item.sourceType);
  const sourceId = asString(item.sourceId);
  if (!sessionId || !sourceType || !sourceId) return null;
  const grandTotal = asNumber(priceSummary.grandTotal, Number.NaN);
  return {
    sessionId,
    sourceType,
    sourceId,
    sourceTitle: asString(item.sourceTitle),
    sourceBrandName: asString(item.sourceBrandName),
    sourcePrimaryMediaUrl: asString(item.sourcePrimaryMediaUrl),
    rushSelected: item.rushSelected === true,
    measurementCount: asNumber(item.measurementCount, 0),
    grandTotal: Number.isFinite(grandTotal) ? grandTotal : null,
    priceSummary: toCustomPriceSummary(priceSummary),
    currency: asString(priceSummary.currency) ?? 'NGN',
    isPriceLockExpired: item.isPriceLockExpired === true,
    canRelockPrice: item.canRelockPrice === true,
    priceLockExpiresAt: asString(item.priceLockExpiresAt),
  };
}

export default MobileStoreApi;
