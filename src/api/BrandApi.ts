import { getMediaUrlIdentity, isRenewableMediaUrl, isUsableMediaUrl, mediaUrlCacheExpiresAt } from '@/src/utils/mediaUrlPolicy';
import { getMediaSessionEpoch, advanceMediaSessionEpoch } from '@/src/utils/mediaUrlSession';
/**
 * Brand API - Mobile
 * Handles all brand-related API calls for catalog, collections, profile management
 */

import { apiClient, getApiEnvironmentKey, type SessionRequestConfig } from './httpClient';
import { readVisitorShopCollections } from '@/src/features/market/visitorShopCollections';
import { invalidateCoalesced } from '@/src/api/coalesceRequest';
import { resolveBrandLocationTuple } from '@/src/utils/brandLocationPatch';
import type { CatalogEntityType } from '@/src/features/catalog/catalogDomain';
import { resolveCatalogEntityType } from '@/src/features/catalog/catalogEntity';
import {
  MOBILE_UPLOAD_POLICIES,
  assertValidPickedUploadAsset,
} from '@/src/utils/uploadValidation';
import type { ProfilePhotoViewState } from '@/src/types/profilePhoto';

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface BrandProfileDto {
  id: string;
  brandFullName: string | null;
  brandDescription: string | null;
  description?: string | null;
  isStoreOpen?: boolean | null;
  storeStatus?: 'OPEN' | 'CLOSED' | 'LIMITED' | 'PENDING_VERIFICATION' | 'UNAVAILABLE' | null;
  storeAvailability?: 'OPEN' | 'CLOSED' | 'LIMITED' | null;
  emailVerified?: boolean | null;
  verified?: boolean | null;
  verificationStatus?: string | null;
  verificationBadgeVisible?: boolean | null;
  verifiedExplanationUrl?: string | null;
  averageRating?: number | null;
  totalReviews?: number | null;
  collectionsCount?: number | null;
  designsCount?: number | null;
  productsCount?: number | null;
  patchesCount?: number | null;
  followersCount?: number | null;
  totalThreads?: number | null;
  totalLikes?: number | null;
  totalShares?: number | null;
  publicProfileUrl?: string | null;
  qrTargetUrl?: string | null;
  shareUrl?: string | null;
  brandCountry: string | null;
  brandState: string | null;
  brandCity: string | null;
  /**
   * Exact street address. Owner-only and additionally gated on the brand's
   * show/hide-location setting, both enforced server-side — the API returns
   * null for anyone else, so this is safe to render whenever it is present.
   */
  streetAddress?: string | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  location?: string | null;
  brandTags: string[];
  socialInstagram: string | null;
  socialFacebook: string | null;
  socialTwitter: string | null;
  socialWebsite: string | null;
  phoneNumber: string | null;
  businessType: string | null;
  logoImage: string | null;
  logoImageId: string | null;
  logoImageMeta?: {
    fileId?: string | null;
    id?: string | null;
    url?: string | null;
    s3Url?: string | null;
  } | null;
  bannerImage: string | null;
  bannerImageId: string | null;
  bannerImageMeta?: {
    fileId?: string | null;
    id?: string | null;
    url?: string | null;
    s3Url?: string | null;
  } | null;
  profileImage?: string | null;
  profileImageId?: string | null;
  profileImageFile?: {
    id?: string | null;
    s3Url?: string | null;
    url?: string | null;
  } | null;
  profilePhotoUpdatedAt?: string | null;
  profilePhotoViewState?: ProfilePhotoViewState | null;
  username: string | null;
  email: string | null;
  publicContactEmail?: string | null;
  contactEmailPublic?: boolean | null;
  firstName?: string | null;
  lastName?: string | null;
}

type CollectionDraftInput = { title: string; description?: string; visibility?: 'PUBLIC' | 'PRIVATE'; categoryId?: string };

export interface CollectionDto {
  id: string;
  entityType?: CatalogEntityType;
  title: string;
  description: string | null;
  visibility: 'PUBLIC' | 'PRIVATE';
  status: CollectionPublicationStatus;
  publicationStatus?: CollectionPublicationStatus | null;
  reviewMode?: string | null;
  submissionId?: string | null;
  coverImage: string | null;
  coverFileId: string | null;
  coverWidth?: number | null;
  coverHeight?: number | null;
  likesCount: number;
  commentsCount: number;
  itemCount: number;
  postsCount: number;
  minPrice: number;
  maxPrice: number;
  saleMinPrice: number | null;
  saleMaxPrice: number | null;
  saleStartAt: string | null;
  saleEndAt: string | null;
  brandName: string | null;
  username: string | null;
  brandLogo: string | null;
  brandLogoFileId: string | null;
  isAvailableInStore: boolean;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  // Client-side status for publishing state
  clientStatus?: 'publishing' | 'publish-failed';
  clientStatusMessage?: string;
  clientProgress?: number;
  clientTaskId?: string;
  clientFailureReason?: string | null;
}

export type CollectionScope = 'design' | 'store' | 'all';
export type CollectionPublicationStatus =
  | 'DRAFT'
  | 'PROCESSING'
  | 'IN_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'REJECTED'
  | 'FAILED'
  | 'PUBLISHED'
  | 'ARCHIVED'
  | 'REMOVED'
  | 'UNKNOWN';

/** Owner list paging: 100 per request, at most 1,000 items per scope. */
const OWNER_CATALOGUE_PAGE_SIZE = 100;
const OWNER_CATALOGUE_MAX_PAGES = 10;

const getCollectionBasePath = (scope?: CollectionScope) =>
  scope === 'store' ? '/store-collections' : scope === 'all' ? '/collections' : '/designs';

export interface CollectionDetailFileDto {
  id: string;
  fileId?: string | null;
  s3Url?: string | null;
  secureUrl?: string | null;
  url?: string | null;
  fileName?: string | null;
  originalName?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CollectionDetailMediaDto {
  id: string;
  fileId?: string | null;
  fileUploadId?: string | null;
  uploadFileId?: string | null;
  url?: string | null;
  s3Url?: string | null;
  secureUrl?: string | null;
  previewUrl?: string | null;
  mediaType?: string | null;
  caption?: string | null;
  orderIndex?: number;
  threadsCount?: number;
  file?: CollectionDetailFileDto | null;
}

export interface CollectionDetailOwnerDto {
  id: string;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  brandFullName?: string | null;
  brand?: { id?: string | null; name?: string | null; logo?: string | null } | null;
  profileImage?: string | null;
  profileImageId?: string | null;
  profileImageFile?: CollectionDetailFileDto | null;
}

export interface CollectionDetailDto {
  id: string;
  designId?: string;
  brandId?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  saleMinPrice?: number | null;
  saleMaxPrice?: number | null;
  saleStartAt?: string | null;
  saleEndAt?: string | null;
  title: string;
  description?: string | null;
  visibility?: string;
  status?: string;
  isAvailableInStore?: boolean;
  coverImageUrl?: string | null;
  coverMediaId?: string | null;
  medias?: CollectionDetailMediaDto[];
  owner?: CollectionDetailOwnerDto | null;
  products?: Array<Record<string, unknown>>;
  tags?: string[];
  filterValueIds?: string[];
  itemCount?: number;
  threadsCount?: number;
  collectionCollabCount?: number;
}

export interface ReviewDto {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  user: {
    id: string;
    username: string | null;
    firstName: string | null;
    lastName: string | null;
    profileImage: string | null;
  };
  isVerifiedPurchase: boolean;
}
export interface CategoryDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
}

export interface UpdateBrandProfilePayload {
  brandFullName?: string;
  brandDescription?: string;
  brandCountry?: string | null;
  brandState?: string | null;
  brandCity?: string | null;
  /**
   * WRITE key is `brandStreetAddress`; the READ key on the profile is
   * `streetAddress`. They genuinely differ on the backend (see
   * `UpdateBrandProfileDto` vs the brand profile response), so do not
   * "tidy" these into one name — sending `streetAddress` is silently dropped.
   */
  brandStreetAddress?: string;
  brandTags?: string[];
  socialInstagram?: string | null;
  socialFacebook?: string;
  socialTwitter?: string | null;
  socialWebsite?: string | null;
  phoneNumber?: string;
  businessType?: string;
}

export interface UploadAssetDto {
  id: string;
  url: string;
  key: string;
  fileName: string;
  originalName: string;
  size: number;
  mimeType: string;
  fileType: string;
  createdAt: string;
  updatedAt: string;
}

// ─────────────────────────────────────────────────────────────
// Caching
// ─────────────────────────────────────────────────────────────

const SIGNED_URL_TTL_MS = 4 * 60 * 1000;
const SIGNED_URL_REFRESH_SKEW_MS = 30 * 1000;
const MISSING_SIGNED_URL_TTL_MS = 2 * 60 * 1000;
const BRAND_PROFILE_TTL_MS = 30 * 1000;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();
const signedUrlPending = new Map<string, Promise<string | null>>();
const signedUrlMissingCache = new Map<string, number>();
function cacheSignedUrl(key: string, value: { url: string; expiresAt: number }) {
  signedUrlCache.set(key, value);
  while (signedUrlCache.size > 512) signedUrlCache.delete(signedUrlCache.keys().next().value!);
}


const SOURCE_BATCH_UNAVAILABLE = Symbol('source-batch-unavailable');
const sourceBatchQueues = new Map<string, Array<{ path:string; environment:string; source: string; epoch: number; resolve: (value: string | null | typeof SOURCE_BATCH_UNAVAILABLE) => void }>>();
const sourceBatchActive = new Map<string, number>();
const sourceBatchDisabled = new Set<string>();
let sourceBatchTimer: ReturnType<typeof setTimeout> | null = null;

function flushSourceBatches() {
  sourceBatchTimer = null;
  for (const [scope, queue] of sourceBatchQueues) {
    if ((sourceBatchActive.get(scope) ?? 0) >= 2 || !queue.length) continue;
    const batch = queue.splice(0, 50).filter((entry) => {
      if (entry.epoch === getMediaSessionEpoch() && entry.environment === getApiEnvironmentKey()) return true;
      entry.resolve(null); return false;
    });
    if (!batch.length) continue;
    sourceBatchActive.set(scope, (sourceBatchActive.get(scope) ?? 0) + 1);
    void apiClient.post(batch[0].path, { urls: [...new Set(batch.map((entry) => entry.source))] })
      .then((response) => {
        const payload = response.data?.data ?? response.data;
        const bySource = new Map<string, string | null>((payload?.items ?? []).map((item: { source: string; url?: string | null }) => [item.source, item.url ?? null]));
        batch.forEach((entry) => entry.resolve(entry.epoch === getMediaSessionEpoch() && entry.environment === getApiEnvironmentKey() ? (bySource.get(entry.source) ?? null) : null));
      })
      .catch((error) => {
        if (error?.response?.status === 404 || error?.response?.status === 405) sourceBatchDisabled.add(scope);
        const compatible = !error?.response || error.response.status === 404 || error.response.status === 405;
        batch.forEach((entry) => entry.resolve(entry.epoch === getMediaSessionEpoch() && entry.environment === getApiEnvironmentKey() && compatible ? SOURCE_BATCH_UNAVAILABLE : null));
      })
      .finally(() => {
        sourceBatchActive.set(scope, Math.max(0, (sourceBatchActive.get(scope) ?? 1) - 1));
        if ([...sourceBatchQueues.values()].some((pending) => pending.length) && sourceBatchTimer === null) sourceBatchTimer = setTimeout(flushSourceBatches, 0);
      });
  }
}

function requestSourceBatch(path: string, source: string): Promise<string | null | typeof SOURCE_BATCH_UNAVAILABLE> {
  const environment=getApiEnvironmentKey();
  const scope=JSON.stringify([environment,path]);
  if (sourceBatchDisabled.has(scope)) return Promise.resolve(SOURCE_BATCH_UNAVAILABLE);
  const queue = sourceBatchQueues.get(scope) ?? [];
  sourceBatchQueues.set(scope, queue);
  if ([...sourceBatchQueues.values()].reduce((sum, items) => sum + items.length, 0) >= 2048) return Promise.resolve(null);
  return new Promise((resolve) => {
    queue.push({ path,environment,source, epoch: getMediaSessionEpoch(), resolve });
    if (sourceBatchTimer === null) sourceBatchTimer = setTimeout(flushSourceBatches, 25);
  });
}

const brandProfileCache = new Map<string, { profile: BrandProfileDto | null; expiresAt: number }>();
const brandProfilePending = new Map<string, Promise<BrandProfileDto | null>>();

export type SignedFileUrlDebugContext = {
  forceRefresh?: boolean;
  designId?: string | null;
  productId?: string | null;
  collectionId?: string | null;
  mediaIndex?: number | null;
  fileId?: string | null;
  sourceField?: string | null;
};

const categoriesCache: {
  items: CategoryDto[];
  lastFetched: number;
} = { items: [], lastFetched: 0 };
const CATEGORIES_TTL_MS = 5 * 60 * 1000;

export function clearBrandApiSessionCaches() {
  advanceMediaSessionEpoch();
  signedUrlCache.clear();
  signedUrlPending.clear();
  signedUrlMissingCache.clear();
  brandProfileCache.clear();
  brandProfilePending.clear();
}

// ─────────────────────────────────────────────────────────────
// Helper Functions
// ─────────────────────────────────────────────────────────────

function unwrapData<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as any)) {
    return (payload as any).data as T;
  }
  return payload as T;
}

function asRecord(value: unknown): Record<string, any> {
  if (value && typeof value === 'object') {
    return value as Record<string, any>;
  }
  return {};
}

function asString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getPublicUrlCacheKey(fileId: string): string {
  return JSON.stringify(['public',getApiEnvironmentKey(),getMediaSessionEpoch(),fileId]);
}

function getPrivateSignedUrlCacheKey(fileId: string): string {
  return JSON.stringify(['private',getApiEnvironmentKey(),getMediaSessionEpoch(),fileId]);
}

const getSignedUrlCacheExpiresAt = (url: string): number => mediaUrlCacheExpiresAt(url, SIGNED_URL_TTL_MS);

function isFileLikeRecord(value: Record<string, any>): boolean {
  return Boolean(
    asString(value.key) ||
      asString(value.fileName) ||
      asString(value.originalName) ||
      asString(value.mimeType) ||
      asString(value.fileType),
  );
}

function logSignedFileUrlFailure(
  fileId: string,
  status: number | string,
  context?: SignedFileUrlDebugContext,
) {
  if (process.env.NODE_ENV === 'production') return;
  console.warn('[media-resolution] signed URL failed', {
    designId: context?.designId ?? null,
    productId: context?.productId ?? null,
    collectionId: context?.collectionId ?? null,
    mediaIndex: context?.mediaIndex ?? null,
    fileId: context?.fileId ?? fileId,
    sourceField: context?.sourceField ?? null,
    status,
  });
}

function logSignedFileUrlNetworkError(
  label: string,
  error: any,
  context?: SignedFileUrlDebugContext,
) {
  if (process.env.NODE_ENV === 'production') return;
  console.warn('[media-resolution]', {
    event: label,
    designId: context?.designId ?? null,
    productId: context?.productId ?? null,
    collectionId: context?.collectionId ?? null,
    mediaIndex: context?.mediaIndex ?? null,
    fileId: context?.fileId ?? null,
    status: error?.response?.status ?? null,
    message: typeof error?.message === 'string' ? error.message : 'request failed',
  });
}

function asNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeVisibility(value: unknown): 'PUBLIC' | 'PRIVATE' {
  return String(value ?? '').toUpperCase() === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
}

// Exhaustively map every backend CollectionStatus to a client publication
// status. HARD RULE: only an explicit backend "PUBLISHED" may resolve to
// PUBLISHED. Review-state, processing, missing, or unknown statuses must NEVER
// default to PUBLISHED, otherwise unapproved content leaks onto public surfaces.
function normalizeStatus(value: unknown): CollectionPublicationStatus {
  const raw = String(value ?? '').toUpperCase();
  switch (raw) {
    case 'PUBLISHED':
      return 'PUBLISHED';
    case 'DRAFT':
      return 'DRAFT';
    case 'PROCESSING':
      // Upload/media processing in progress — treated as non-public, never PUBLISHED.
      return 'PROCESSING';
    case 'IN_REVIEW':
      return 'IN_REVIEW';
    case 'CHANGES_REQUESTED':
      return 'CHANGES_REQUESTED';
    case 'REJECTED':
      return 'REJECTED';
    case 'FAILED':
      return 'FAILED';
    case 'ARCHIVED':
      return 'ARCHIVED';
    case 'REMOVED':
      return 'REMOVED';
    default:
      // Unknown/missing status — fail closed (hidden), never PUBLISHED.
      return 'UNKNOWN';
  }
}

function normalizeBrandProfile(payload: unknown): BrandProfileDto | null {
  const source = asRecord(unwrapData<unknown>(payload));
  const id = asString(source.id);
  if (!id) return null;

  const socialLinks = asRecord(source.socialLinks);
  const contactInfo = asRecord(source.contactInfo);
  const logoMeta = asRecord(source.logoImageMeta ?? source.profileImageFile);
  const bannerMeta = asRecord(source.bannerImageMeta ?? source.bannerImageFile);

  const { brandCountry, brandState, brandCity } = resolveBrandLocationTuple(source);
  const streetAddress = asString(source.streetAddress);

  const logoImage =
    asString(source.logoImage) ??
    asString(source.profileImage) ??
    asString(logoMeta.url) ??
    asString(logoMeta.s3Url);
  const logoImageId =
    asString(source.logoImageId) ??
    asString(source.profileImageId) ??
    asString(logoMeta.fileId) ??
    asString(logoMeta.id);

  const bannerImage =
    asString(source.bannerImage) ??
    asString(bannerMeta.url) ??
    asString(bannerMeta.s3Url);
  const bannerImageId =
    asString(source.bannerImageId) ??
    asString(bannerMeta.fileId) ??
    asString(bannerMeta.id);
  const storeStatusRaw = asString(source.storeStatus);
  const verificationStatus = asString(source.verificationStatus);
  const decodedStoreStatus: BrandProfileDto['storeStatus'] =
    storeStatusRaw === 'OPEN' || storeStatusRaw === 'CLOSED' ||
    storeStatusRaw === 'LIMITED' || storeStatusRaw === 'PENDING_VERIFICATION'
      ? storeStatusRaw
      : typeof source.isStoreOpen === 'boolean'
        ? source.isStoreOpen
          ? 'OPEN'
          : 'CLOSED'
        : null;
  const canonicalRaw = asString(source.storeAvailability)?.trim().toUpperCase();
  const explicitAvailability =
    canonicalRaw === 'OPEN' || canonicalRaw === 'CLOSED' || canonicalRaw === 'LIMITED'
      ? canonicalRaw
      : null;
  const knownUnapproved = Boolean(verificationStatus?.trim()) &&
    verificationStatus?.trim().toUpperCase() !== 'APPROVED';
  // The additive canonical field is authoritative. A contradictory explicit
  // closed setup or known non-approved verification must never become OPEN.
  const storeAvailability: BrandProfileDto['storeAvailability'] =
    explicitAvailability === null
      ? null
      : source.isStoreOpen === false
        ? 'CLOSED'
        : explicitAvailability === 'OPEN' && knownUnapproved
          ? 'LIMITED'
          : explicitAvailability;
  // Older servers omit the canonical field; retain the same safe display cap.
  const storeStatus: BrandProfileDto['storeStatus'] =
    storeAvailability ?? (source.isStoreOpen === false
      ? 'CLOSED'
      : decodedStoreStatus === 'OPEN' && knownUnapproved
        ? 'LIMITED'
        : decodedStoreStatus);

  const tagSource = Array.isArray(source.brandTags)
    ? source.brandTags
    : Array.isArray(source.tags)
      ? source.tags
      : Array.isArray(source.hashtags)
        ? source.hashtags
        : [];

  const derivedName = [asString(source.firstName), asString(source.lastName)]
    .filter(Boolean)
    .join(' ');
  const derivedLocation = [brandCity, brandState, brandCountry]
    .filter(Boolean)
    .join(', ');
  const collectionsCount = asNullableNumber(source.collectionsCount);
  const designsCount = asNullableNumber(source.designsCount) ?? collectionsCount;
  const totalLikes = asNullableNumber(source.totalLikes);
  const totalThreads = asNullableNumber(source.totalThreads) ?? totalLikes;

  return {
    id,
    brandFullName:
      asString(source.brandFullName) ??
      (derivedName || null) ??
      asString(source.username),
    brandDescription:
      asString(source.brandDescription) ??
      asString(source.description),
    description:
      asString(source.description) ??
      asString(source.brandDescription),
    isStoreOpen:
      typeof source.isStoreOpen === 'boolean'
        ? source.isStoreOpen
        : decodedStoreStatus === 'OPEN' || decodedStoreStatus === 'LIMITED'
          ? true
          : decodedStoreStatus === 'CLOSED'
            ? false
            : null,
    storeStatus,
    storeAvailability,
    emailVerified:
      typeof source.emailVerified === 'boolean'
        ? source.emailVerified
        : typeof source.isEmailVerified === 'boolean'
          ? source.isEmailVerified
          : null,
    verified:
      typeof source.verified === 'boolean'
        ? source.verified
        : typeof source.isVerifiedBrand === 'boolean'
          ? source.isVerifiedBrand
          : null,
    verificationStatus,
    verificationBadgeVisible:
      typeof source.verificationBadgeVisible === 'boolean'
        ? source.verificationBadgeVisible
        : null,
    verifiedExplanationUrl: asString(source.verifiedExplanationUrl),
    averageRating: asNullableNumber(source.averageRating ?? source.avgRating),
    totalReviews: asNullableNumber(source.totalReviews),
    collectionsCount,
    designsCount,
    productsCount: asNullableNumber(source.productsCount),
    patchesCount: asNullableNumber(source.patchesCount),
    followersCount: asNullableNumber(source.followersCount ?? source.patchesCount),
    totalThreads,
    totalLikes,
    totalShares:
      source.totalShares === null || source.totalShares === undefined
        ? null
        : asNullableNumber(source.totalShares),
    publicProfileUrl: asString(source.publicProfileUrl),
    qrTargetUrl: asString(source.qrTargetUrl),
    shareUrl: asString(source.shareUrl),
    brandCountry,
    brandState,
    brandCity,
    streetAddress,
    country: brandCountry,
    state: brandState,
    city: brandCity,
    location:
      asString(source.location) ??
      (derivedLocation || null) ??
      null,
    brandTags: tagSource
      .map((tag) => {
        // Tags may arrive as plain strings or as objects ({ name|label|tag|value }).
        // Resolve both shapes so brand tags reliably populate in the UI.
        if (typeof tag === 'string') return asString(tag);
        const tagRecord = asRecord(tag);
        return (
          asString(tagRecord.name) ??
          asString(tagRecord.label) ??
          asString(tagRecord.tag) ??
          asString(tagRecord.value) ??
          asString(tagRecord.normalizedName)
        );
      })
      .filter((tag): tag is string => Boolean(tag)),
    socialInstagram:
      asString(source.socialInstagram) ??
      asString(socialLinks.instagram),
    socialFacebook:
      asString(source.socialFacebook) ??
      asString(socialLinks.facebook),
    socialTwitter:
      asString(source.socialTwitter) ??
      asString(socialLinks.twitter),
    socialWebsite:
      asString(source.socialWebsite) ??
      asString(socialLinks.website),
    /**
     * The brand's PUBLISHED contact address, separate from `email` above.
     *
     * `email` is the account credential and the API returns it only to the
     * owner. `publicContactEmail` is an address the brand chose to publish, and
     * the API returns it to everyone once they switch it on — so a shopper
     * finally has a way to reach a brand from their catalog.
     */
    publicContactEmail: asString(contactInfo.publicEmail),
    /** Owner-only: whether the address above is currently published. */
    contactEmailPublic:
      typeof contactInfo.contactEmailPublic === 'boolean'
        ? contactInfo.contactEmailPublic
        : null,
    phoneNumber:
      asString(source.phoneNumber) ??
      asString(contactInfo.phone),
    businessType:
      asString(source.businessType) ??
      asString(source.brandBusinessType) ??
      asString(contactInfo.businessType),
    logoImage,
    logoImageId,
    logoImageMeta: {
      fileId: asString(logoMeta.fileId),
      id: asString(logoMeta.id),
      url: asString(logoMeta.url),
      s3Url: asString(logoMeta.s3Url),
    },
    bannerImage,
    bannerImageId,
    bannerImageMeta: {
      fileId: asString(bannerMeta.fileId),
      id: asString(bannerMeta.id),
      url: asString(bannerMeta.url),
      s3Url: asString(bannerMeta.s3Url),
    },
    profileImage: logoImage,
    profileImageId: logoImageId,
    profileImageFile: {
      id: asString(logoMeta.fileId) ?? asString(logoMeta.id),
      s3Url: asString(logoMeta.s3Url) ?? asString(logoMeta.url),
      url: asString(logoMeta.url) ?? asString(logoMeta.s3Url),
    },
    profilePhotoUpdatedAt: asString(source.profilePhotoUpdatedAt) ?? null,
    profilePhotoViewState: (source.profilePhotoViewState as ProfilePhotoViewState | undefined) ?? null,
    username: asString(source.username),
    email:
      asString(source.email) ??
      asString(contactInfo.email),
    firstName: asString(source.firstName),
    lastName: asString(source.lastName),
  };
}

function resolveCollectionCover(item: Record<string, any>): {
  coverImage: string | null;
  coverFileId: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
} {
  const medias = Array.isArray(item.medias) ? item.medias : [];
  const preferredMedia = item.coverMediaId
    ? medias.find((media) => String(media?.id) === String(item.coverMediaId))
    : medias[0];
  const mediaFile = asRecord(preferredMedia?.file);

  const previewImages = Array.isArray(item.previewImages)
    ? item.previewImages
    : [];
  const previewCandidate = previewImages.find((entry) => {
    const candidate = asRecord(entry);
    return Boolean(asString(candidate.url) || asString(candidate.fileId));
  });
  const previewFile = asRecord(previewCandidate);

  const coverImage =
    asString(item.coverImage) ??
    asString(item.coverImageUrl) ??
    asString(mediaFile.secureUrl) ??
    asString(mediaFile.s3Url) ??
    asString(mediaFile.url) ??
    asString(previewFile.secureUrl) ??
    asString(previewFile.s3Url) ??
    asString(previewFile.url);

  const coverFileId =
    asString(item.coverFileId) ??
    asString(item.coverImageId) ??
    asString(mediaFile.fileId) ??
    asString(mediaFile.id) ??
    asString(previewFile.fileId) ??
    asString(previewFile.fileUploadId) ??
    (isFileLikeRecord(previewFile) ? asString(previewFile.id) : null);


  const sameCover = (source: Record<string, any>) => Boolean(coverFileId && [source.fileId,source.fileUploadId,source.id].some(id => asString(id) === coverFileId));
  const dimensionsOf = (value: Record<string, any>, widthKey:string, heightKey:string) => {
    const width=asNumber(value[widthKey],NaN),height=asNumber(value[heightKey],NaN);
    return Number.isFinite(width)&&width>0&&Number.isFinite(height)&&height>0 ? {width,height}:null;
  };
  const dimensions=dimensionsOf(item,'coverWidth','coverHeight')
    ?? (sameCover(mediaFile) ? dimensionsOf(mediaFile,'width','height') : null)
    ?? (sameCover(previewFile) ? dimensionsOf(previewFile,'width','height') : null);
  return {coverImage,coverFileId,coverWidth:dimensions?.width??null,coverHeight:dimensions?.height??null};
}

function normalizeCollectionItem(payload: unknown): CollectionDto | null {
  const item = asRecord(payload);
  const id = asString(item.id);
  if (!id) return null;

  const owner = asRecord(item.owner);
  const ownerImage = asRecord(owner.profileImageFile);
  const { coverImage, coverFileId, coverWidth, coverHeight } = resolveCollectionCover(item);

  const ownerId =
    asString(item.ownerId) ??
    asString(owner.id) ??
    '';

  return {
    id,
    entityType:
      resolveCatalogEntityType(
        item,
        Boolean(item.isAvailableInStore) || String(item.domain ?? '').toUpperCase() === 'STORE'
          ? 'COLLECTION'
          : 'DESIGN',
      ) ??
      (Boolean(item.isAvailableInStore) || String(item.domain ?? '').toUpperCase() === 'STORE'
        ? 'COLLECTION'
        : 'DESIGN'),
    title: asString(item.title) ?? 'Untitled',
    description: asString(item.description),
    visibility: normalizeVisibility(item.visibility),
    status: normalizeStatus(item.status),
    publicationStatus: normalizeStatus(item.publicationStatus ?? item.status),
    reviewMode: asString(item.reviewMode),
    submissionId: asString(item.submissionId),
    coverImage,
    coverFileId,
    ...(coverWidth && coverHeight ? {coverWidth,coverHeight} : {}),
    likesCount: asNumber(item.threadsCount, asNumber(item.likesCount, 0)),
    commentsCount: asNumber(item.commentsCount, asNumber(asRecord(item._count).comments, 0)),
    itemCount: asNumber(item.itemCount, asNumber(asRecord(item._count).medias, asNumber(Array.isArray(item.products) ? item.products.length : 0, 0))),
    postsCount: asNumber(item.itemCount, asNumber(asRecord(item._count).medias, 0)),
    minPrice: asNumber(item.minPrice, 0),
    maxPrice: asNumber(item.maxPrice, 0),
    saleMinPrice: item.saleMinPrice == null ? null : asNumber(item.saleMinPrice, 0),
    saleMaxPrice: item.saleMaxPrice == null ? null : asNumber(item.saleMaxPrice, 0),
    saleStartAt: asString(item.saleStartAt),
    saleEndAt: asString(item.saleEndAt),
    brandName: asString(item.brandName) ?? asString(owner.brandFullName),
    username: asString(item.username) ?? asString(owner.username),
    brandLogo:
      asString(item.brandLogo) ??
      asString(owner.profileImage) ??
      asString(ownerImage.s3Url) ??
      asString(ownerImage.url),
    brandLogoFileId:
      asString(item.brandLogoFileId) ??
      asString(owner.profileImageId) ??
      asString(ownerImage.id),
    isAvailableInStore:
      Boolean(item.isAvailableInStore) ||
      String(item.domain ?? '').toUpperCase() === 'STORE',
    ownerId,
    createdAt: asString(item.createdAt) ?? new Date().toISOString(),
    updatedAt: asString(item.updatedAt) ?? asString(item.createdAt) ?? new Date().toISOString(),
  };
}

function normalizeCollectionListPayload(payload: unknown): {
  items: CollectionDto[];
  total: number;
  hasMore: boolean;
} {
  const source = asRecord(unwrapData<unknown>(payload));
  const rawItems = Array.isArray(source.items)
    ? source.items
    : Array.isArray(source.data)
      ? source.data
      : Array.isArray(source)
        ? (source as unknown[])
        : [];

  const items = rawItems
    .map((entry) => normalizeCollectionItem(entry))
    .filter((entry): entry is CollectionDto => Boolean(entry));

  return {
    items,
    total: asNumber(source.total, items.length),
    hasMore: Boolean(source.hasMore ?? source.hasNextPage),
  };
}

function extractUploadAsset(payload: unknown): UploadAssetDto | null {
  const source = asRecord(unwrapData<unknown>(payload));
  const id = asString(source.id);
  const url = asString(source.url) ?? asString(source.s3Url);
  if (!id || !url) {
    return null;
  }

  return {
    id,
    url,
    key: asString(source.key) ?? '',
    fileName: asString(source.fileName) ?? '',
    originalName: asString(source.originalName) ?? asString(source.fileName) ?? '',
    size: asNumber(source.size, 0),
    mimeType: asString(source.mimeType) ?? '',
    fileType: asString(source.fileType) ?? '',
    createdAt: asString(source.createdAt) ?? new Date().toISOString(),
    updatedAt: asString(source.updatedAt) ?? asString(source.createdAt) ?? new Date().toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────
// Brand API
// ─────────────────────────────────────────────────────────────

export const brandApi = {
  /**
   * Get current brand's profile
   */
  async getProfile(): Promise<BrandProfileDto | null> {
    try {
      const meResponse = await apiClient.get('/users/me/profile');
      const me = asRecord(unwrapData<unknown>(meResponse.data));
      const brandId = asString(me.id);
      if (!brandId) {
        return null;
      }
      return this.getProfileById(brandId);
    } catch (error) {
      console.error('Error fetching brand profile:', error);
      return null;
    }
  },

  /**
   * Get brand profile by ID (for viewing other brands)
   */
  async getProfileById(
    brandId: string,
    /**
     * `throwOnError` hands the real failure back instead of `null`. Returning
     * null for EVERY failure made an offline phone, an expired session and a
     * missing brand all read as "Could not load brand profile." — with the
     * actual reason only in a console line a release build never shows.
     */
    opts?: { forceRefresh?: boolean; throwOnError?: boolean },
  ): Promise<BrandProfileDto | null> {
    try {
      const cacheKey = asString(brandId);
      const forceRefresh = opts?.forceRefresh === true;
      if (!cacheKey) return null;

      if (forceRefresh) {
        brandProfileCache.delete(cacheKey);
        brandProfilePending.delete(cacheKey);
      }

      const cached = brandProfileCache.get(cacheKey);
      if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
        return cached.profile;
      }

      const pending = brandProfilePending.get(cacheKey);
      if (!forceRefresh && pending) {
        return pending;
      }

      const request = (async () => {
        const response = await apiClient.get(
          `/brands/${cacheKey}`,
          forceRefresh
            ? {
                headers: {
                  'Cache-Control': 'no-store',
                  Pragma: 'no-cache',
                },
              }
            : undefined,
        );
        const profile = normalizeBrandProfile(response.data);
        brandProfileCache.set(cacheKey, {
          profile,
          expiresAt: Date.now() + BRAND_PROFILE_TTL_MS,
        });
        return profile;
      })();

      brandProfilePending.set(cacheKey, request);
      return await request.finally(() => {
        brandProfilePending.delete(cacheKey);
      });
    } catch (error) {
      console.error('Error fetching brand profile by ID:', error);
      if (opts?.throwOnError) throw error;
      return null;
    }
  },

  invalidateBrandProfileCache(brandId?: string | null) {
    const cacheKey = asString(brandId);
    if (cacheKey) {
      brandProfileCache.delete(cacheKey);
      brandProfilePending.delete(cacheKey);
      return;
    }
    brandProfileCache.clear();
    brandProfilePending.clear();
  },

  /**
   * Update brand profile
   */
  async updateProfile(brandId: string, payload: UpdateBrandProfilePayload): Promise<BrandProfileDto | null> {
    try {
      await apiClient.patch(`/brands/${brandId}`, payload);
      this.invalidateBrandProfileCache(brandId);
      return this.getProfileById(brandId, { forceRefresh: true });
    } catch (error) {
      console.error('Error updating brand profile:', error);
      throw error;
    }
  },

  /**
   * Patch a brand profile.
   */
  /**
   * Patching changes the user's patch list, so the coalesced read of
   * `/users/:id/patches` must not be allowed to serve its short-TTL copy
   * afterwards — the profile would show the old set for a few seconds.
   */
  async patchBrand(brandId: string): Promise<boolean> {
    try {
      const response = await apiClient.post(`/brands/${brandId}/patches`);
      const data = unwrapData<any>(response.data);
      invalidateCoalesced('patches');
      return Boolean(data?.isPatched ?? true);
    } catch (error) {
      console.error('Error patching brand:', error);
      throw error;
    }
  },

  /**
   * Unpatch a brand profile.
   */
  async unpatchBrand(brandId: string): Promise<boolean> {
    try {
      const response = await apiClient.delete(`/brands/${brandId}/patches`);
      const data = unwrapData<any>(response.data);
      invalidateCoalesced('patches');
      return Boolean(data?.isPatched ?? false);
    } catch (error) {
      console.error('Error unpatching brand:', error);
      throw error;
    }
  },

  /**
   * Check whether the current user has patched a brand.
   */
  async checkPatchStatus(brandId: string): Promise<boolean> {
    try {
      const response = await apiClient.get(`/brands/${brandId}/patches/check`);
      const data = unwrapData<any>(response.data);
      return Boolean(data?.isPatched);
    } catch (error) {
      console.error('Error checking patch status:', error);
      return false;
    }
  },

  /**
   * Get brand's collections
   */
  /** Exact public store catalogue for the visitor Shop, never editorial designs or owner drafts. */
  async getVisitorShopCollections(ownerId:string,signal?:AbortSignal):Promise<CollectionDto[]> {
    const epoch=getMediaSessionEpoch(),environment=getApiEnvironmentKey();
    return readVisitorShopCollections({
      ownerId,signal,normalize:normalizeCollectionItem,
      current:()=>epoch===getMediaSessionEpoch()&&environment===getApiEnvironmentKey(),
      read:async(cursor)=>{
        const params=new URLSearchParams({visibility:'public',view:'public',limit:String(OWNER_CATALOGUE_PAGE_SIZE)});
        if(cursor)params.set('cursor',cursor);
        const response=await apiClient.get('/store-collections/user/'+encodeURIComponent(ownerId)+'?'+params.toString(),{signal});
        return response.data;
      },
    });
  },

  async getCollections(args?: {
    brandId?: string;
    visibility?: 'PUBLIC' | 'PRIVATE';
    status?: CollectionPublicationStatus | CollectionPublicationStatus[];
    search?: string;
    page?: number;
    limit?: number;
    scope?: CollectionScope;
    publicView?: boolean;
    forceRefresh?: boolean;
  }): Promise<{ items: CollectionDto[]; total: number; hasMore: boolean }> {
    try {
      const visibilityQuery = args?.visibility
        ? args.visibility.toLowerCase()
        : undefined;

      if (args?.brandId && args?.scope === 'all') {
        const [designResult, storeResult] = await Promise.all([
          this.getCollections({ ...args, scope: 'design' }),
          this.getCollections({ ...args, scope: 'store' }),
        ]);
        let merged = [...storeResult.items, ...designResult.items];
        if (args?.status) {
          const statuses = Array.isArray(args.status) ? args.status : [args.status];
          merged = merged.filter((item) => statuses.includes(item.publicationStatus ?? item.status as any));
        }
        if (args?.search) {
          const normalizedSearch = args.search.trim().toLowerCase();
          merged = merged.filter((item) => item.title.toLowerCase().includes(normalizedSearch));
        }
        return {
          items: merged,
          total: merged.length,
          hasMore: designResult.hasMore || storeResult.hasMore,
        };
      }

      const params = new URLSearchParams();
      if (visibilityQuery) params.set('visibility', visibilityQuery);
      if (args?.brandId && args.scope === 'store' && args.publicView) params.set('view', 'public');
      if (args?.limit) params.set('limit', String(args.limit));

      const basePath = getCollectionBasePath(args?.scope);
      const url = args?.brandId
        ? `${basePath}/user/${args.brandId}${params.toString() ? `?${params.toString()}` : ''}`
        : `${basePath}${params.toString() ? `?${params.toString()}` : ''}`;

      const response = await apiClient.get(
        url,
        args?.forceRefresh
          ? {
              headers: {
                'Cache-Control': 'no-store',
                Pragma: 'no-cache',
              },
            }
          : undefined,
      );
      const normalized = normalizeCollectionListPayload(response.data);

      let filtered = normalized.items;
      if (args?.status) {
        const statuses = Array.isArray(args.status) ? args.status : [args.status];
        filtered = filtered.filter((item) => statuses.includes(item.publicationStatus ?? item.status as any));
      }
      if (args?.search) {
        const normalizedSearch = args.search.trim().toLowerCase();
        filtered = filtered.filter((item) => item.title.toLowerCase().includes(normalizedSearch));
      }

      return {
        items: filtered,
        total: filtered.length,
        hasMore: normalized.hasMore,
      };
    } catch (error) {
      console.error('Error fetching collections:', error);
      throw error;
    }
  },

  /**
   * Every catalogue item the owner can see, in both scopes and across every
   * page, fetched once. The owner buckets (Published, In Review, Needs
   * Attention) are derived from this one list, so a status filter never runs
   * after a server page limit has already cut the list short.
   */
  async getOwnerCatalogue(
    ownerId: string,
    opts?: { forceRefresh?: boolean },
  ): Promise<CollectionDto[]> {
    const readScope = async (scope: CollectionScope) => {
      const items: CollectionDto[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < OWNER_CATALOGUE_MAX_PAGES; page++) {
        const params = new URLSearchParams({ limit: String(OWNER_CATALOGUE_PAGE_SIZE) });
        if (cursor) params.set('cursor', cursor);
        const response = await apiClient.get(
          `${getCollectionBasePath(scope)}/user/${ownerId}?${params.toString()}`,
          opts?.forceRefresh
            ? { headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' } }
            : undefined,
        );
        const normalized = normalizeCollectionListPayload(response.data);
        items.push(...normalized.items);
        const source = asRecord(unwrapData<unknown>(response.data));
        const next = asString(source.endCursor) ?? asString(source.nextCursor) ?? null;
        if (!normalized.hasMore || !next || next === cursor) break;
        cursor = next;
      }
      return items;
    };
    const [store, design] = await Promise.all([readScope('store'), readScope('design')]);
    return [...store, ...design];
  },

  /**
   * Get draft collections (owner only)
   */
  async getDrafts(opts?: {
    forceRefresh?: boolean;
    ownerId?: string | null;
  }): Promise<CollectionDto[]> {
    try {
      const designDraftsRequest = apiClient.get(
        '/designs/my/drafts',
        opts?.forceRefresh
          ? {
              headers: {
                'Cache-Control': 'no-store',
                Pragma: 'no-cache',
              },
            }
          : undefined,
      );

      const storeDraftsRequest = opts?.ownerId
        ? this.getCollections({
            brandId: opts.ownerId,
            scope: 'store',
            status: 'DRAFT',
            limit: 80,
            forceRefresh: opts.forceRefresh,
          }).then((result) => result.items)
        : Promise.resolve<CollectionDto[]>([]);

      const [designDraftsResult, storeDraftsResult] = await Promise.allSettled([
        designDraftsRequest,
        storeDraftsRequest,
      ]);

      // A failed read is not an empty catalogue. Let Query retain its last
      // successful list and retry instead of caching a partial/empty success.
      if (designDraftsResult.status === 'rejected') throw designDraftsResult.reason;
      if (storeDraftsResult.status === 'rejected') throw storeDraftsResult.reason;

      /**
       * Pin BOTH status fields.
       *
       * This used to set only `status`, leaving `publicationStatus` at whatever
       * normalization produced — 'UNKNOWN' whenever the draft payload carries no
       * explicit publication status. Every consumer that reads
       * `publicationStatus ?? status` therefore saw 'UNKNOWN' for a draft, and
       * `??` does not fall through for a present-but-wrong value. That is why
       * tapping a draft opened the read-only viewer instead of the editor: the
       * routing rule was correct, the status it read was not.
       *
       * These come from draft-only endpoints, so DRAFT is not an assumption.
       */
      const designDrafts =
        designDraftsResult.status === 'fulfilled'
          ? normalizeCollectionListPayload(designDraftsResult.value.data).items.map(
              (item) => ({
                ...item,
                status: 'DRAFT' as const,
                publicationStatus: 'DRAFT' as const,
              }),
            )
          : [];
      const storeDrafts =
        storeDraftsResult.status === 'fulfilled'
          ? storeDraftsResult.value.map((item) => ({
              ...item,
              status: 'DRAFT' as const,
              publicationStatus: 'DRAFT' as const,
              isAvailableInStore: true,
            }))
          : [];

      const byId = new Map<string, CollectionDto>();
      [...storeDrafts, ...designDrafts].forEach((item) => {
        if (item.id) byId.set(item.id, item);
      });

      return Array.from(byId.values()).sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
    } catch (error) {
      console.error('Error fetching drafts:', error);
      throw error;
    }
  },

  /**
   * Get categories
   */
  async getCategories(force = false): Promise<CategoryDto[]> {
    if (!force && categoriesCache.items.length && Date.now() - categoriesCache.lastFetched < CATEGORIES_TTL_MS) {
      return categoriesCache.items;
    }

    try {
      const response = await apiClient.get('/collections/categories');
      const payload = response?.data;
      const items = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.data)
          ? payload.data
          : [];

      const mapped: CategoryDto[] = items.map((c: any) => ({
        id: String(c?.id ?? ''),
        slug: String(c?.slug ?? ''),
        name: String(c?.name ?? ''),
        description: c?.description ?? null,
      }));

      categoriesCache.items = mapped;
      categoriesCache.lastFetched = Date.now();
      return mapped;
    } catch (error) {
      console.error('Error fetching categories:', error);
      if (categoriesCache.items.length) {
        return categoriesCache.items;
      }
      return [];
    }
  },

  /**
   * Get reviews for brand
   */
  async getReviews(brandId?: string): Promise<{ items: ReviewDto[]; averageRating: number; totalCount: number }> {
    try {
      const url = brandId ? `/brands/${brandId}/reviews` : '/brands/reviews';
      const response = await apiClient.get(url);
      const data = unwrapData<any>(response.data);

      return {
        items: data?.items ?? data?.reviews ?? [],
        averageRating: data?.averageRating ?? 0,
        totalCount: data?.totalCount ?? data?.items?.length ?? 0,
      };
    } catch (error: any) {
      if (
        error?.response?.status === 403 &&
        error?.response?.data?.message === 'REVIEW_FEATURE_DISABLED'
      ) {
        return { items: [], averageRating: 0, totalCount: 0 };
      }
      console.error('Error fetching reviews:', error);
      return { items: [], averageRating: 0, totalCount: 0 };
    }
  },

  /**
   * Resolve public media first, then fall back to private signed media.
   * Existing callers keep this behavior; query-owned paths use the explicit
   * public/private methods so public URLs can be persisted separately.
   */
  async getSignedFileUrl(fileId: string, context?: SignedFileUrlDebugContext): Promise<string | null> {
    const publicUrl = await this.getPublicFileUrl(fileId, context);
    if (publicUrl) return publicUrl;
    return this.getPrivateSignedFileUrl(fileId, context);
  },

  /** Renew the exact source through trusted-origin parsing and file authorization. */
  async getSignedMediaSourceUrl(source: string, options?: SignedFileUrlDebugContext & { allowSignedFallback?: boolean }): Promise<string | null> {
    if (!source || !isRenewableMediaUrl(source)) return null;
    const epoch = getMediaSessionEpoch();
    const environment=getApiEnvironmentKey();
    const identity = getMediaUrlIdentity(source);
    const cacheKey = JSON.stringify(['source',environment,epoch,options?.allowSignedFallback === false ? 'public' : 'authorized',identity]);
    if (options?.forceRefresh) { signedUrlCache.delete(cacheKey); signedUrlMissingCache.delete(cacheKey); }
    const cached = signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() && isUsableMediaUrl(cached.url)) return cached.url;
    const pending = signedUrlPending.get(cacheKey);
    if (pending) return pending;
    const request = (async (): Promise<string | null> => {
      const paths = options?.allowSignedFallback === false
        ? ['/uploads/public-url-by-key']
        : ['/uploads/public-url-by-key', '/uploads/signed-url-by-key'];
      for (const path of paths) {
        try {
          const batchPath = path === '/uploads/public-url-by-key' ? '/uploads/public-urls-by-source' : '/uploads/signed-urls-by-source';
          const batched = await requestSourceBatch(batchPath, identity);
          if (epoch !== getMediaSessionEpoch() || environment !== getApiEnvironmentKey()) return null;
          if (batched !== SOURCE_BATCH_UNAVAILABLE) {
            if (batched && isUsableMediaUrl(batched, Date.now(), 0)) {
              cacheSignedUrl(cacheKey, { url: batched, expiresAt: getSignedUrlCacheExpiresAt(batched) });
              return batched;
            }
            continue;
          }
          // Compatibility fallback when the deployed API lacks source batching.
          // Do not put expiring bearer credentials in API query strings/logs.
          const response = await apiClient.get(path, {
            params: { url: identity, ...(options?.forceRefresh ? { _cb: Date.now() } : {}) },
            ...(options?.forceRefresh ? { headers: { 'Cache-Control': 'no-cache' } } : {}),
          });
          if (epoch !== getMediaSessionEpoch() || environment !== getApiEnvironmentKey()) return null;
          const url = unwrapData<any>(response.data)?.url ?? null;
          if (typeof url === 'string' && isUsableMediaUrl(url, Date.now(), 0)) {
            cacheSignedUrl(cacheKey, { url, expiresAt: getSignedUrlCacheExpiresAt(url) });
            return url;
          }
        } catch { if (epoch !== getMediaSessionEpoch() || environment !== getApiEnvironmentKey()) return null; }
      }
      return null;
    })();
    signedUrlPending.set(cacheKey, request);
    try { return await request; }
    finally { if (signedUrlPending.get(cacheKey) === request) signedUrlPending.delete(cacheKey); }
  },

  async getPublicFileUrl(fileId: string, context?: SignedFileUrlDebugContext): Promise<string | null> {
    const epoch = getMediaSessionEpoch();
    const environment=getApiEnvironmentKey();
    const normalizedFileId = asString(fileId);
    if (!normalizedFileId) {
      return null;
    }

    if (/[/?#\\]/.test(normalizedFileId) || /^https?:\/\//i.test(normalizedFileId)) {
      signedUrlMissingCache.set(normalizedFileId, Date.now() + MISSING_SIGNED_URL_TTL_MS);
      logSignedFileUrlFailure(normalizedFileId, 'invalid-file-id', context);
      return null;
    }

    fileId = normalizedFileId;
    const cacheKey = getPublicUrlCacheKey(fileId);
    if (context?.forceRefresh) { signedUrlCache.delete(cacheKey); signedUrlMissingCache.delete(cacheKey); }
    const missingCachedUntil = signedUrlMissingCache.get(cacheKey);
    if (missingCachedUntil && missingCachedUntil > Date.now()) {
      return null;
    }
    if (missingCachedUntil) {
      signedUrlMissingCache.delete(cacheKey);
    }

    const cached = signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.url;
    }

    const pending = signedUrlPending.get(cacheKey);
    if (pending) {
      return pending;
    }

    const promise = Promise.resolve().then(async () => {
      try {
        const response = await apiClient.get(`/uploads/public-url/${fileId}`, context?.forceRefresh ? { params: { _cb: Date.now() }, headers: { 'Cache-Control': 'no-cache' } } : undefined);
        const url = unwrapData<any>(response.data)?.url ?? null;
        if (epoch !== getMediaSessionEpoch() || environment !== getApiEnvironmentKey()) return null;
        if (url && isUsableMediaUrl(url, Date.now(), 0)) {
          signedUrlMissingCache.delete(cacheKey);
          cacheSignedUrl(cacheKey, { url, expiresAt: getSignedUrlCacheExpiresAt(url) });
        }
        return isUsableMediaUrl(url, Date.now(), 0) ? url : null;
      } catch (error: any) {
        if (epoch !== getMediaSessionEpoch() || environment !== getApiEnvironmentKey()) return null;
        const publicStatus = error?.response?.status;
        if (publicStatus === 400 || publicStatus === 404) {
          signedUrlMissingCache.set(cacheKey, Date.now() + MISSING_SIGNED_URL_TTL_MS);
          logSignedFileUrlFailure(fileId, `public-${publicStatus}`, context);
          return null;
        }
        if (publicStatus === 401 || publicStatus === 403) {
          return null;
        }
        logSignedFileUrlNetworkError('public-url-error', error, context);
        throw error;
      } finally {
        if (signedUrlPending.get(cacheKey) === promise) signedUrlPending.delete(cacheKey);
      }
    });

    signedUrlPending.set(cacheKey, promise);
    return promise;
  },

  async getPrivateSignedFileUrl(fileId: string, context?: SignedFileUrlDebugContext): Promise<string | null> {
    const epoch = getMediaSessionEpoch();
    const environment=getApiEnvironmentKey();
    const normalizedFileId = asString(fileId);
    if (!normalizedFileId) {
      return null;
    }

    if (/[/?#\\]/.test(normalizedFileId) || /^https?:\/\//i.test(normalizedFileId)) {
      signedUrlMissingCache.set(normalizedFileId, Date.now() + MISSING_SIGNED_URL_TTL_MS);
      logSignedFileUrlFailure(normalizedFileId, 'invalid-file-id', context);
      return null;
    }

    fileId = normalizedFileId;
    const cacheKey = getPrivateSignedUrlCacheKey(fileId);
    if (context?.forceRefresh) { signedUrlCache.delete(cacheKey); signedUrlMissingCache.delete(cacheKey); }
    const missingCachedUntil = signedUrlMissingCache.get(cacheKey);
    if (missingCachedUntil && missingCachedUntil > Date.now()) {
      return null;
    }
    if (missingCachedUntil) {
      signedUrlMissingCache.delete(cacheKey);
    }

    const cached = signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.url;
    }

    const pending = signedUrlPending.get(cacheKey);
    if (pending) {
      return pending;
    }

    const promise = Promise.resolve().then(async () => {
      try {
        const response = await apiClient.get(`/uploads/signed-url/${fileId}`, context?.forceRefresh ? { params: { _cb: Date.now() }, headers: { 'Cache-Control': 'no-cache' } } : undefined);
        const url = unwrapData<any>(response.data)?.url ?? null;
        if (epoch !== getMediaSessionEpoch() || environment !== getApiEnvironmentKey()) return null;
        if (url && isUsableMediaUrl(url, Date.now(), 0)) {
          signedUrlMissingCache.delete(cacheKey);
          cacheSignedUrl(cacheKey, { url, expiresAt: getSignedUrlCacheExpiresAt(url) });
        }
        return isUsableMediaUrl(url, Date.now(), 0) ? url : null;
      } catch (error: any) {
        if (epoch !== getMediaSessionEpoch() || environment !== getApiEnvironmentKey()) return null;
        const status = error?.response?.status;
        if (status === 400 || status === 401 || status === 403 || status === 404) {
          signedUrlMissingCache.set(cacheKey, Date.now() + MISSING_SIGNED_URL_TTL_MS);
          logSignedFileUrlFailure(fileId, status, context);
          return null;
        }
        logSignedFileUrlNetworkError('signed-url-fallback-error', error, context);
        throw error;
      } finally {
        if (signedUrlPending.get(cacheKey) === promise) signedUrlPending.delete(cacheKey);
      }
    });

    signedUrlPending.set(cacheKey, promise);
    return promise;
  },

  /**
   * Get one collection with medias
   */
  async getCollectionDetail(
    collectionId: string,
    opts?: { scope?: CollectionScope; forceRefresh?: boolean; publicView?: boolean },
  ): Promise<CollectionDetailDto | null> {
    try {
      const basePath = getCollectionBasePath(opts?.scope);
      const publicView = opts?.scope === 'store' && opts.publicView === true;
      const response = await apiClient.get(
        `${basePath}/${collectionId}`,
        publicView || opts?.forceRefresh
          ? {
              params: { ...(publicView ? { view: 'public' } : {}), ...(opts?.forceRefresh ? { _cb: Date.now() } : {}) },
              ...(opts?.forceRefresh ? { headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' } } : {}),
            }
          : undefined,
      );
      return unwrapData<CollectionDetailDto>(response.data);
    } catch (error: any) {
      console.error('Error fetching collection detail:', error);
      // Propagate the error so components can handle permission/not-found cases
      // Don't return null - throw the error to allow proper error handling
      if (error?.response?.status === 404 || error?.response?.status === 403) {
        throw error;
      }
      // For other errors, return null for backward compatibility
      return null;
    }
  },

  async requestPrivateAccess(collectionId: string): Promise<{
    state: 'PENDING' | 'APPROVED';
    cooldownActive?: boolean;
    nextAllowedAt?: string;
  } | null> {
    try {
      const response = await apiClient.post(`/collections/${collectionId}/access-requests`);
      return unwrapData<{
        state: 'PENDING' | 'APPROVED';
        cooldownActive?: boolean;
        nextAllowedAt?: string;
      }>(response.data);
    } catch (error) {
      console.error('Error requesting private access:', error);
      throw error;
    }
  },

  /**
   * Upload avatar image
   */
  async uploadAvatar(uri: string, mimeType: string): Promise<UploadAssetDto | null> {
    try {
      const formData = new FormData();
      const fileName = uri.split('/').pop() ?? 'avatar.jpg';
      assertValidPickedUploadAsset(
        { uri, fileName, mimeType },
        MOBILE_UPLOAD_POLICIES.profileImage,
      );
      
      const filePart = {
        uri: String(uri),
        type: String(mimeType),
        name: String(fileName),
      };
      formData.append('file', JSON.parse(JSON.stringify(filePart)));

      const response = await apiClient.post('/uploads/profile-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      return extractUploadAsset(response.data);
    } catch (error) {
      console.error('Error uploading avatar:', error);
      throw error;
    }
  },

  /**
   * Upload banner image
   */
  async uploadBanner(uri: string, mimeType: string): Promise<UploadAssetDto | null> {
    try {
      const formData = new FormData();
      const fileName = uri.split('/').pop() ?? 'banner.jpg';
      assertValidPickedUploadAsset(
        { uri, fileName, mimeType },
        MOBILE_UPLOAD_POLICIES.bannerImage,
      );
      
      const filePart = {
        uri: String(uri),
        type: String(mimeType),
        name: String(fileName),
      };
      formData.append('file', JSON.parse(JSON.stringify(filePart)));

      const response = await apiClient.post('/uploads/banner-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      return extractUploadAsset(response.data);
    } catch (error) {
      console.error('Error uploading banner:', error);
      throw error;
    }
  },

  /**
   * Create a new collection
   */
  async initializeCollectionDraft(payload: CollectionDraftInput): Promise<string> {
    const response = await apiClient.post('/store-collections/initialize', {
      mode: 'existing',
      ...payload,
      isAvailableInStore: true,
    });
    const initialized = unwrapData<Record<string, unknown>>(response.data);
    const id = asString(initialized.sessionId) ?? asString(initialized.collectionId) ?? asString(initialized.id);
    if (!id) throw new Error('Collection draft could not be initialized.');
    return id;
  },

  async finalizeCollectionDraft(collectionId: string, payload: CollectionDraftInput): Promise<CollectionDto> {
    const finalized = await apiClient.post(`/store-collections/${collectionId}/finalize`, {
      action: 'draft',
      collectionMetadata: { ...payload, isAvailableInStore: true },
    });
    return unwrapData<CollectionDto>(finalized.data);
  },

  async createCollection(payload: CollectionDraftInput): Promise<CollectionDto> {
    return this.finalizeCollectionDraft(await this.initializeCollectionDraft(payload), payload);
  },

  /**
   * Delete a design (domain rule: design actions call design endpoints —
   * the only caller deletes catalog design drafts).
   */
  async deleteDesign(designId: string): Promise<boolean> {
    try {
      await apiClient.delete(`/designs/${designId}`);
      return true;
    } catch (error) {
      console.error('Error deleting design:', error);
      throw error;
    }
  },

  /**
   * Get store status.
   *
   * Rethrows rather than answering `isSetupComplete: false` on failure. This
   * result gates the Studio entry point, and a swallowed network error that
   * reads as "not set up" would lock a live brand out of its own store. The
   * caller decides what an unknown status means; it must not be told a lie.
   */
  async getStoreStatus(config?:SessionRequestConfig): Promise<{ hasStore: boolean; storeId: string | null; brandId: string | null; isSetupComplete: boolean }> {
    const response = await apiClient.get('/store/status',config);
    const data = unwrapData<any>(response.data);
    if (typeof data?.isSetupComplete !== 'boolean') throw new Error('Store setup status is incomplete. Please retry.');
    return {
      brandId: typeof data?.brandId === 'string' ? data.brandId : null,
      hasStore: data?.hasStore ?? false,
      storeId: data?.storeId ?? null,
      isSetupComplete: data.isSetupComplete,
    };
  },
};
