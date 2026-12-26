import { apiClient } from '@/src/api/httpClient';

export type ReviewTargetType = 'PRODUCT' | 'COLLECTION' | 'DESIGN' | 'CUSTOM_ORDER' | 'BRAND';
export type ReviewSatisfaction = 'NONE' | 'ANGRY' | 'SAD' | 'OKAY' | 'HAPPY' | 'EXCITED';
export type ReviewStatus = 'APPROVED' | 'PENDING_MODERATION' | 'HIDDEN' | 'FLAGGED' | 'DELETED';
export type ReviewPromptStatus = 'PENDING' | 'SHOWN' | 'SKIPPED' | 'SUBMITTED' | 'EXPIRED';
export type ReviewReportReason = 'SPAM' | 'HARASSMENT' | 'HATE' | 'OFF_TOPIC' | 'COUNTERFEIT' | 'MEDIA_POLICY' | 'OTHER';

export type RatingBreakdown = { 1: number; 2: number; 3: number; 4: number; 5: number };
export type SatisfactionDistribution = Record<ReviewSatisfaction, number>;

export type ReviewSummaryDto = {
  averageRating: number;
  reviewCount: number;
  ratingBreakdown: RatingBreakdown;
  satisfactionDistribution: SatisfactionDistribution;
};

export type ReviewDto = {
  id: string;
  reviewerId: string;
  brandId: string | null;
  productId: string | null;
  collectionId: string | null;
  legacyCollectionId: string | null;
  designId: string | null;
  orderId: string | null;
  orderItemId: string | null;
  customOrderId: string | null;
  targetType: ReviewTargetType;
  rating: number;
  satisfaction: ReviewSatisfaction;
  reviewText: string | null;
  verifiedPurchase: boolean;
  status?: ReviewStatus;
  editWindowExpiresAt: string | null;
  editedAt: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
  hiddenReason?: string | null;
  target?: {
    type: ReviewTargetType;
    id?: string | null;
    name?: string | null;
    mediaUrl?: string | null;
    product?: Record<string, unknown> | null;
    collection?: Record<string, unknown> | null;
    legacyCollection?: Record<string, unknown> | null;
    design?: Record<string, unknown> | null;
    orderItem?: Record<string, unknown> | null;
    customOrder?: Record<string, unknown> | null;
  } | null;
  reviewer?: {
    id: string;
    username?: string | null;
    displayName?: string | null;
    profileImage?: string | null;
    email?: string | null;
  } | null;
};

export type ReviewPromptDto = {
  id: string;
  buyerId: string;
  orderId: string | null;
  orderItemId: string | null;
  customOrderId: string | null;
  productId: string | null;
  collectionId: string | null;
  legacyCollectionId: string | null;
  designId: string | null;
  brandId: string | null;
  targetType: ReviewTargetType;
  status: ReviewPromptStatus;
  shownAt: string | null;
  skippedAt: string | null;
  submittedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string | null;
};

export type ReviewEligibilityTargetDto = {
  promptId?: string | null;
  buyerId: string;
  brandId?: string | null;
  productId?: string | null;
  collectionId?: string | null;
  legacyCollectionId?: string | null;
  designId?: string | null;
  orderId?: string | null;
  orderItemId?: string | null;
  customOrderId?: string | null;
  targetType: ReviewTargetType;
  eligible: boolean;
  reason?: string;
};

export type ReviewEligibilityDto = {
  orderId?: string;
  customOrderId?: string;
  targets: ReviewEligibilityTargetDto[];
  captureEnabled?: boolean;
};

export type ReviewListDto = {
  items: ReviewDto[];
  summary: ReviewSummaryDto;
  nextCursor: string | null;
};

export type MyReviewsListDto = {
  items: ReviewDto[];
  nextCursor: string | null;
};

export type BrandLifecycleReviewSummaryDto = ReviewSummaryDto & {
  statusCounts: Record<ReviewStatus, number>;
  targetTypeCounts: Record<ReviewTargetType, number>;
  flaggedCount: number;
  hiddenCount: number;
  deletedCount: number;
  pendingModerationCount: number;
};

export type BrandLifecycleBreakdownTargetDto = {
  targetType: ReviewTargetType;
  targetId: string | null;
  name: string | null;
  reviewCount: number;
  averageRating: number;
};

export type BrandLifecycleDashboardDto = {
  items: ReviewDto[];
  summary: BrandLifecycleReviewSummaryDto;
  breakdown: {
    targets: BrandLifecycleBreakdownTargetDto[];
  };
  nextCursor: string | null;
};

export type SubmitReviewPayload = {
  promptId?: string;
  targetType: ReviewTargetType;
  orderId?: string | null;
  orderItemId?: string | null;
  customOrderId?: string | null;
  productId?: string | null;
  collectionId?: string | null;
  legacyCollectionId?: string | null;
  designId?: string | null;
  brandId?: string | null;
  rating: number;
  satisfaction: ReviewSatisfaction;
  reviewText?: string;
};

export type UpdateReviewPayload = {
  rating?: number;
  satisfaction?: ReviewSatisfaction;
  reviewText?: string;
};

export type ReviewQueryParams = {
  cursor?: string;
  limit?: number;
  sort?: 'newest' | 'highest_rating' | 'lowest_rating' | 'most_helpful';
  filter?: 'all' | '1' | '2' | '3' | '4' | '5' | 'with_media';
};

export type MyReviewQueryParams = {
  cursor?: string;
  limit?: number;
  status?: ReviewStatus;
  targetType?: ReviewTargetType;
  includeDeleted?: boolean;
};

export type BrandLifecycleReviewQueryParams = {
  cursor?: string;
  limit?: number;
  status?: ReviewStatus;
  targetType?: ReviewTargetType;
  productId?: string;
  collectionId?: string;
  legacyCollectionId?: string;
  designId?: string;
  rating?: number;
  dateFrom?: string;
  dateTo?: string;
};

export class ReviewApiError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, options?: { status?: number; code?: string }) {
    super(message);
    this.name = 'ReviewApiError';
    this.status = options?.status;
    this.code = options?.code;
  }
}

const emptyRatingBreakdown: RatingBreakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
const emptySatisfactionDistribution: SatisfactionDistribution = {
  NONE: 0,
  ANGRY: 0,
  SAD: 0,
  OKAY: 0,
  HAPPY: 0,
  EXCITED: 0,
};

const createIdempotencyKey = () => `mob_review_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

const unwrap = <T,>(payload: unknown): T => {
  if (payload && typeof payload === 'object' && 'data' in (payload as any)) {
    return (payload as any).data as T;
  }
  return payload as T;
};

const dateString = (value: unknown): string | null => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return null;
};

const normalizeError = (error: unknown, fallback: string) => {
  if (error instanceof ReviewApiError) return error;
  const response = (error as { response?: { status?: number; data?: { message?: string | string[]; code?: string } } })?.response;
  const rawMessage = response?.data?.message;
  const message = Array.isArray(rawMessage) ? rawMessage[0] : rawMessage;
  return new ReviewApiError(message || fallback, {
    status: response?.status,
    code: response?.data?.code || message,
  });
};

export const normalizeReview = (raw: any, viewerId?: string | null): ReviewDto => {
  const editWindowExpiresAt = dateString(raw?.editWindowExpiresAt);
  const status = raw?.status as ReviewStatus | undefined;
  const isOwner = Boolean(viewerId && raw?.reviewerId === viewerId);
  const editWindowOpen = editWindowExpiresAt ? Date.now() < new Date(editWindowExpiresAt).getTime() : false;
  const hiddenOrDeleted = status === 'DELETED' || status === 'HIDDEN';

  return {
    id: String(raw?.id ?? ''),
    reviewerId: String(raw?.reviewerId ?? ''),
    brandId: raw?.brandId ?? null,
    productId: raw?.productId ?? null,
    collectionId: raw?.collectionId ?? null,
    legacyCollectionId: raw?.legacyCollectionId ?? null,
    designId: raw?.designId ?? null,
    orderId: raw?.orderId ?? null,
    orderItemId: raw?.orderItemId ?? null,
    customOrderId: raw?.customOrderId ?? null,
    targetType: (raw?.targetType ?? 'PRODUCT') as ReviewTargetType,
    rating: Number(raw?.rating ?? 0),
    satisfaction: (raw?.satisfaction ?? 'NONE') as ReviewSatisfaction,
    reviewText: raw?.reviewText ?? null,
    verifiedPurchase: raw?.verifiedPurchase === true,
    status,
    editWindowExpiresAt,
    editedAt: dateString(raw?.editedAt),
    deletedAt: dateString(raw?.deletedAt),
    createdAt: dateString(raw?.createdAt) ?? new Date(0).toISOString(),
    updatedAt: dateString(raw?.updatedAt),
    canEdit: typeof raw?.canEdit === 'boolean' ? raw.canEdit : Boolean(isOwner && editWindowOpen && !hiddenOrDeleted),
    canDelete: typeof raw?.canDelete === 'boolean' ? raw.canDelete : Boolean(isOwner && status !== 'DELETED'),
    hiddenReason: raw?.hiddenReason ?? null,
    target: raw?.target ?? null,
    reviewer: raw?.reviewer ?? null,
  };
};

const normalizePrompt = (raw: any): ReviewPromptDto => ({
  id: String(raw?.id ?? ''),
  buyerId: String(raw?.buyerId ?? ''),
  orderId: raw?.orderId ?? null,
  orderItemId: raw?.orderItemId ?? null,
  customOrderId: raw?.customOrderId ?? null,
  productId: raw?.productId ?? null,
  collectionId: raw?.collectionId ?? null,
  legacyCollectionId: raw?.legacyCollectionId ?? null,
  designId: raw?.designId ?? null,
  brandId: raw?.brandId ?? null,
  targetType: (raw?.targetType ?? 'PRODUCT') as ReviewTargetType,
  status: (raw?.status ?? 'PENDING') as ReviewPromptStatus,
  shownAt: dateString(raw?.shownAt),
  skippedAt: dateString(raw?.skippedAt),
  submittedAt: dateString(raw?.submittedAt),
  expiresAt: dateString(raw?.expiresAt),
  createdAt: dateString(raw?.createdAt) ?? new Date(0).toISOString(),
  updatedAt: dateString(raw?.updatedAt),
});

const normalizeSummary = (raw: any): ReviewSummaryDto => ({
  averageRating: Number(raw?.averageRating ?? 0),
  reviewCount: Number(raw?.reviewCount ?? raw?.totalReviews ?? 0),
  ratingBreakdown: { ...emptyRatingBreakdown, ...(raw?.ratingBreakdown ?? {}) },
  satisfactionDistribution: { ...emptySatisfactionDistribution, ...(raw?.satisfactionDistribution ?? {}) },
});

// Public lifecycle endpoints already return approved rows only and intentionally
// omit status. Never treat a malformed response as zero reviews, or accept an
// explicitly hidden/unapproved row from a public API regression.
const PUBLIC_REVIEW_DATA_UNCONFIRMED='PUBLIC_REVIEW_DATA_UNCONFIRMED';
const publicReviewDataError = () => new ReviewApiError('Review data could not be confirmed. Try again.', {code:PUBLIC_REVIEW_DATA_UNCONFIRMED});
/** Public target visibility may intentionally return 404 rather than disclose
 * existence. Treat it, explicit denial and invalid/cross-target data as an
 * authorization fence even when a previously approved list is in memory. */
export function isPublicReviewReadDenied(error:unknown):boolean {
  if(!error||typeof error!=='object')return false;
  const value=error as {status?:number;code?:string;response?:{status?:number}};
  const status=value.response?.status??value.status;
  return status===401||status===403||status===404||status===410||value.code===PUBLIC_REVIEW_DATA_UNCONFIRMED;
}
const nonnegativeCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
type PublicReviewScope = { field: 'productId' | 'collectionId' | 'designId' | 'brandId'; id: string };
export const normalizePublicReviewList = (raw: any, viewerId?: string | null, scope?: PublicReviewScope): ReviewListDto => {
  const summary = raw?.summary;
  const count = summary?.reviewCount;
  if (!Array.isArray(raw?.items) || !nonnegativeCount(count) || typeof summary?.averageRating !== 'number' ||
      !Number.isFinite(summary.averageRating) || summary.averageRating < 0 || summary.averageRating > 5 ||
      (count === 0 && summary.averageRating !== 0) || (count > 0 && summary.averageRating < 1) ||
      raw.items.length > count || (count > 0 && raw.items.length === 0)) throw publicReviewDataError();
  const ratings = [1, 2, 3, 4, 5].map(rating => summary.ratingBreakdown?.[rating]);
  const satisfaction = Object.keys(emptySatisfactionDistribution).map(level => summary.satisfactionDistribution?.[level]);
  if (!ratings.every(nonnegativeCount) || !satisfaction.every(nonnegativeCount) ||
      ratings.reduce((total, value) => total + value, 0) !== count || satisfaction.reduce((total, value) => total + value, 0) !== count)
    throw publicReviewDataError();
  const ids = new Set<string>();
  for (const item of raw.items) {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) || !Number.isInteger(item.rating) || item.rating < 1 || item.rating > 5 ||
        (item.status !== undefined && item.status !== 'APPROVED') || (scope && item[scope.field] !== scope.id) ||
        typeof item.createdAt !== 'string' || !Number.isFinite(Date.parse(item.createdAt)) ||
        !Object.prototype.hasOwnProperty.call(emptySatisfactionDistribution,item.satisfaction) ||
        (item.reviewText != null && typeof item.reviewText !== 'string')) throw publicReviewDataError();
    ids.add(item.id);
  }
  return { items: raw.items.map((item: unknown) => normalizeReview(item, viewerId)), summary: normalizeSummary(summary), nextCursor: raw.nextCursor ?? null };
};

const normalizeMyReviewsList = (raw: any, viewerId?: string | null): MyReviewsListDto => ({
  items: Array.isArray(raw?.items) ? raw.items.map((item: unknown) => normalizeReview(item, viewerId)) : [],
  nextCursor: raw?.nextCursor ?? null,
});

const normalizeDashboardSummary = (raw: any): BrandLifecycleReviewSummaryDto => ({
  ...normalizeSummary(raw),
  statusCounts: {
    APPROVED: 0,
    PENDING_MODERATION: 0,
    HIDDEN: 0,
    FLAGGED: 0,
    DELETED: 0,
    ...(raw?.statusCounts ?? {}),
  },
  targetTypeCounts: {
    PRODUCT: 0,
    COLLECTION: 0,
    DESIGN: 0,
    CUSTOM_ORDER: 0,
    BRAND: 0,
    ...(raw?.targetTypeCounts ?? {}),
  },
  flaggedCount: Number(raw?.flaggedCount ?? raw?.statusCounts?.FLAGGED ?? 0),
  hiddenCount: Number(raw?.hiddenCount ?? raw?.statusCounts?.HIDDEN ?? 0),
  deletedCount: Number(raw?.deletedCount ?? raw?.statusCounts?.DELETED ?? 0),
  pendingModerationCount: Number(raw?.pendingModerationCount ?? raw?.statusCounts?.PENDING_MODERATION ?? 0),
});

const normalizeBrandDashboard = (raw: any, viewerId?: string | null): BrandLifecycleDashboardDto => ({
  items: Array.isArray(raw?.items) ? raw.items.map((item: unknown) => normalizeReview(item, viewerId)) : [],
  summary: normalizeDashboardSummary(raw?.summary),
  breakdown: {
    targets: Array.isArray(raw?.breakdown?.targets)
      ? raw.breakdown.targets.map((item: any) => ({
          targetType: (item?.targetType ?? 'PRODUCT') as ReviewTargetType,
          targetId: item?.targetId ?? null,
          name: item?.name ?? null,
          reviewCount: Number(item?.reviewCount ?? 0),
          averageRating: Number(item?.averageRating ?? 0),
        }))
      : [],
  },
  nextCursor: raw?.nextCursor ?? null,
});

const mutationHeaders = () => ({ 'Idempotency-Key': createIdempotencyKey() });

export const reviewApi = {
  async listReviewPrompts(): Promise<ReviewPromptDto[]> {
    try {
      const response = await apiClient.get('/reviews/prompts');
      const data = unwrap<unknown[]>(response.data);
      return Array.isArray(data) ? data.map(normalizePrompt) : [];
    } catch (error) {
      throw normalizeError(error, 'Unable to load review prompts');
    }
  },

  async getReviewEligibility(params: { orderId?: string; customOrderId?: string }): Promise<ReviewEligibilityDto> {
    try {
      const response = await apiClient.get('/reviews/eligibility', { params });
      return unwrap<ReviewEligibilityDto>(response.data);
    } catch (error) {
      throw normalizeError(error, 'Unable to load review eligibility');
    }
  },

  async getMyReviews(params?: MyReviewQueryParams, viewerId?: string | null): Promise<MyReviewsListDto> {
    try {
      const response = await apiClient.get('/reviews/me', { params });
      return normalizeMyReviewsList(unwrap(response.data), viewerId);
    } catch (error) {
      throw normalizeError(error, 'Unable to load your reviews');
    }
  },

  async submitReview(payload: SubmitReviewPayload): Promise<ReviewDto> {
    try {
      const response = await apiClient.post('/reviews', payload, { headers: mutationHeaders() });
      return normalizeReview(unwrap(response.data));
    } catch (error) {
      throw normalizeError(error, 'Unable to submit review');
    }
  },

  async updateReview(reviewId: string, payload: UpdateReviewPayload): Promise<ReviewDto> {
    try {
      const response = await apiClient.patch(`/reviews/${reviewId}`, payload, { headers: mutationHeaders() });
      return normalizeReview(unwrap(response.data));
    } catch (error) {
      throw normalizeError(error, 'Unable to update review');
    }
  },

  async deleteReview(reviewId: string): Promise<void> {
    try {
      await apiClient.delete(`/reviews/${reviewId}`, { headers: mutationHeaders() });
    } catch (error) {
      throw normalizeError(error, 'Unable to delete review');
    }
  },

  async skipReviewPrompt(promptId: string): Promise<void> {
    try {
      await apiClient.post(`/reviews/prompts/${promptId}/skip`, {}, { headers: mutationHeaders() });
    } catch (error) {
      throw normalizeError(error, 'Unable to skip review prompt');
    }
  },

  async getProductReviews(productId: string, params?: ReviewQueryParams, viewerId?: string | null): Promise<ReviewListDto> {
    try {
      const response = await apiClient.get(`/reviews/product/${productId}`, { params });
      return normalizePublicReviewList(unwrap(response.data), viewerId, { field: 'productId', id: productId });
    } catch (error) {
      throw normalizeError(error, 'Unable to load product reviews');
    }
  },

  async getCollectionReviews(collectionId: string, params?: ReviewQueryParams, viewerId?: string | null): Promise<ReviewListDto> {
    try {
      const response = await apiClient.get(`/reviews/collection/${collectionId}`, { params });
      return normalizePublicReviewList(unwrap(response.data), viewerId, { field: 'collectionId', id: collectionId });
    } catch (error) {
      throw normalizeError(error, 'Unable to load collection reviews');
    }
  },

  async getDesignReviews(designId: string, params?: ReviewQueryParams, viewerId?: string | null): Promise<ReviewListDto> {
    try {
      const response = await apiClient.get(`/reviews/design/${designId}`, { params });
      return normalizePublicReviewList(unwrap(response.data), viewerId, { field: 'designId', id: designId });
    } catch (error) {
      throw normalizeError(error, 'Unable to load design reviews');
    }
  },

  async getBrandReviews(brandId: string, params?: ReviewQueryParams, viewerId?: string | null): Promise<ReviewListDto> {
    try {
      const response = await apiClient.get(`/reviews/brand/${brandId}`, { params });
      return normalizePublicReviewList(unwrap(response.data), viewerId, { field: 'brandId', id: brandId });
    } catch (error) {
      throw normalizeError(error, 'Unable to load brand reviews');
    }
  },

  async getBrandReviewSummary(brandId: string): Promise<ReviewSummaryDto> {
    try {
      const response = await apiClient.get(`/reviews/brand/${brandId}/summary`);
      return normalizeSummary(unwrap(response.data));
    } catch (error) {
      throw normalizeError(error, 'Unable to load brand review summary');
    }
  },

  async getBrandLifecycleDashboard(params?: BrandLifecycleReviewQueryParams, viewerId?: string | null): Promise<BrandLifecycleDashboardDto> {
    try {
      const response = await apiClient.get('/brands/reviews/lifecycle', { params });
      return normalizeBrandDashboard(unwrap(response.data), viewerId);
    } catch (error) {
      throw normalizeError(error, 'Unable to load brand review dashboard');
    }
  },

  async reportBrandLifecycleReview(
    reviewId: string,
    payload: { reason: ReviewReportReason; details?: string },
    viewerId?: string | null,
  ): Promise<ReviewDto> {
    try {
      const response = await apiClient.post(`/brands/reviews/lifecycle/${reviewId}/report`, payload, { headers: mutationHeaders() });
      return normalizeReview(unwrap(response.data), viewerId);
    } catch (error) {
      throw normalizeError(error, 'Unable to report review');
    }
  },
};

export default reviewApi;
