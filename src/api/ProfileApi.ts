import { apiClient, type SessionRequestConfig } from '@/src/api/httpClient';
import { coalesceRequest, invalidateCoalesced } from '@/src/api/coalesceRequest';
import { normalizeThemePreference, type ThemePreference } from '@/src/types/theme';
import type { ProfilePhotoViewState } from '@/src/types/profilePhoto';
import { resolveProfileImageSource } from '@/src/utils/profileImage';

// ─── Types ────────────────────────────────────────────────────────────────────

export type FittingAccessRow = {
  id: string;
  status: string;
  viewerId: string;
  viewer?: { username?: string; firstName?: string; lastName?: string };
  canReshare?: boolean;
};
export type FittingAccess = { sharesGiven: FittingAccessRow[]; incoming: FittingAccessRow[] };

export interface UserProfile {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  gender?: 'MALE' | 'FEMALE' | 'NON_BINARY' | 'UNSPECIFIED' | null;
  email?: string | null;
  themePreference: ThemePreference;
  profileImage?: string | null;
  profileImageId?: string | null;
  profileImageFile?: {
    id?: string | null;
    s3Url?: string | null;
    url?: string | null;
  } | null;
  bannerImage?: string | null;
  /** Street address only — the administrative levels are their own fields. */
  address?: string | null;
  country?: string | null;
  state?: string | null;
  /** Same administrative level Nigeria calls a Local Government Area. */
  city?: string | null;
  /** Server-composed "City, State, Country" for display. Never editable. */
  location?: string | null;
  profileVisibility: 'UNLOCKED' | 'LOCKED';
  showUsername: boolean;
  showLocation: boolean;
  profilePhotoUpdatedAt?: string | null;
  profilePhotoViewState?: ProfilePhotoViewState | null;
  isEmailVerified?: boolean;
  createdAt?: string | null;
}

export interface SizeFitProfile {
  id?: string;
  measurements?: Record<string, unknown>;
  canonicalMeasurements?: Record<string, number>;
  unmappedMeasurements?: Record<string, unknown>;
  notes?: string | null;
  preferredLengthUnit?: LengthUnit;
  preferredWeightUnit?: 'KG' | 'LBS';
  fitPreference?: FitPreference | null;
  preferredSizingRegion?: SizingRegion;
  autoSizeRecommendation?: AutoSizeRecommendationMode;
  visibility?: 'PUBLIC' | 'PRIVATE';
  sharePolicy?: string;
  notifyOnShare?: boolean;
  isUpdateDue?: boolean;
  missingBaselineKeys?: string[];
  baselineRequiredKeys?: string[];
  measurementGender?: string | null;
  requireUpdateEveryDays?: number;
}

export type LengthUnit = 'CM' | 'IN';
export type FitPreference = 'SLIM' | 'REGULAR' | 'LOOSE' | 'OVERSIZED';
export type SizingRegion = 'NG_WEST_AFRICA' | 'UK' | 'US' | 'EU' | 'INTERNATIONAL';
export type AutoSizeRecommendationMode = 'ON' | 'OFF' | 'ASK_EVERY_TIME';
export type RecommendationConfidenceLabel = 'VERY_HIGH' | 'HIGH' | 'MODERATE' | 'LOW';
export type GarmentCategory =
  | 'TOP'
  | 'BOTTOM'
  | 'GOWN'
  | 'DRESS'
  | 'FORMAL_SHIRT'
  | 'JACKET'
  | 'SKIRT'
  | 'UNISEX_TOP'
  | 'UNISEX_BOTTOM'
  | 'OTHER';

export interface SizeRecommendationResponse {
  estimatedSize: string | null;
  recommendedSize: string | null;
  displayRange: string | null;
  alternativeSize: string | null;
  confidenceScore: number;
  confidenceLabel: RecommendationConfidenceLabel;
  reasons: string[];
  warnings: string[];
  chartSource: string | null;
  chartVersion: number | null;
  chartId?: string | null;
  chartVersionId?: string | null;
  selectedRegion: SizingRegion;
  garmentCategory: GarmentCategory;
  manualOverrideAllowed: boolean;
  missingMeasurements: string[];
  usedMeasurements: string[];
  fallbackUsed: boolean;
  staleMeasurementWarning?: boolean;
  sizeChartUnavailable?: boolean;
  measurementProblems?: MeasurementProblem[];
  primaryMeasurementUnavailable?: boolean;
  measurementsDisagree?: boolean;
  userFitPreference?: FitPreference | string | null;
  productFitType?: string | null;
  fabricStretch?: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN' | null;
}

/**
 * One saved measurement the backend audit rejected, and why.
 *
 * Mirrors `bthreadly/src/sizing/measurement-integrity.ts`. `key` is canonical,
 * so a screen can point at the field that needs correcting.
 */
export type MeasurementProblem = {
  key: string;
  code: 'IMPLAUSIBLE' | 'OUT_OF_PROPORTION' | 'LIKELY_HALF_GIRTH' | 'LIKELY_INCHES';
  value: number;
  message: string;
  /** The height-anchored band this value should have fallen in. */
  expected?: { min: number; max: number };
  suggestedValue?: number;
};

export interface SavedDeliveryAddress {
  id: string;
  firstName: string;
  lastName: string;
  customerName: string;
  contactEmail: string;
  phone: string;
  street: string;
  apartment: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  updatedAt: string;
}

export interface ComputedSizeFitProfile {
  estimatedSize: string | null;
  displayRange: string | null;
  confidenceScore: number;
  confidenceLabel: RecommendationConfidenceLabel;
  preferredRegion: SizingRegion;
  preferredUnit: LengthUnit;
  fitPreference: FitPreference | null;
  categoryBreakdown: Record<string, SizeRecommendationResponse>;
  missingBaselineMeasurements: string[];
  /**
   * Measurements the engine refused to size against, each with a shopper-facing
   * reason. Distinct from `missingBaselineMeasurements`: those were never
   * entered, these were entered wrongly. A value that cannot describe a body is
   * withheld rather than scored, because scored, it stopped ranking sizes and
   * let the remaining measurements elect one on their own.
   */
  measurementProblems?: MeasurementProblem[];
  staleMeasurementWarning?: boolean;
  measurementUpdatePrompt?: {
    requiredMeasurements: string[];
    missingMeasurements: string[];
  };
}

export interface SizeRecommendationSnapshot {
  recommendedSize: string | null;
  selectedSize: string | null;
  alternativeSize: string | null;
  displayRange: string | null;
  confidenceScore: number;
  confidenceLabel: RecommendationConfidenceLabel;
  reasonSummary: string[];
  warningsSummary: string[];
  chartSource: string | null;
  chartId?: string | null;
  chartVersionId?: string | null;
  chartVersion: number | null;
  selectedRegion: SizingRegion;
  garmentCategory: GarmentCategory;
  userFitPreference?: FitPreference | string | null;
  productFitType?: string | null;
  fabricStretch?: string | null;
  wasManuallyChanged: boolean;
  generatedAt: string;
}

export interface Order {
  id: string;
  orderCode?: string;
  status: string;
  totalAmount: number;
  currency: string;
  createdAt: string;
  items?: OrderItem[];
}

export interface OrderItem {
  id: string;
  productName: string;
  quantity: number;
  price: number;
  thumbnail?: string | null;
}

export interface SavedItem {
  id: string;
  targetType: 'DESIGN' | 'PRODUCT' | 'COLLECTION' | 'COLLECTION_MEDIA';
  targetId: string;
  isContentAvailable?: boolean;
  designId?: string;
  productId?: string;
  collectionId?: string;
  legacyCollectionId?: string;
  title: string;
  thumbnail?: string;
  price?: number;
  brand: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    profileImage?: string;
  };
  createdAt: string;
}

export interface PatchedBrand {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  brandName: string;
  brandTitle?: string | null;
  profileImage?: string;
  brandLogo?: string;
  patchedAt?: string;
  location?: string | null;
}

// ─── Normalisers ──────────────────────────────────────────────────────────────

function unwrap(payload: unknown): unknown {
  if (payload && typeof payload === 'object' && 'data' in (payload as any)) {
    return (payload as any).data;
  }
  return payload;
}

function normalizeProfile(raw: unknown): UserProfile | null {
  const payload = unwrap(raw);
  const source =
    (payload as any)?.user ??
    (payload as any)?.profile ??
    payload;
  if (!source || typeof source !== 'object' || !(source as any).id) return null;
  const s = source as any;
  const image = resolveProfileImageSource({
    profileImage: s.profileImage ?? null,
    profileImageId: s.profileImageId ?? null,
    profileImageFile: s.profileImageFile ?? null,
    logoImage: s.logoImage ?? null,
    logoImageId: s.logoImageId ?? null,
    logoImageMeta: s.logoImageMeta ?? null,
    avatarUrl: s.avatarUrl ?? null,
  });
  return {
    id: String(s.id),
    username: s.username ?? '',
    firstName: s.firstName ?? '',
    lastName: s.lastName ?? '',
    gender: s.gender ?? null,
    email: s.email ?? null,
    themePreference: normalizeThemePreference(s.themePreference),
    profileImage: image.src,
    profileImageId: image.fileId,
    profileImageFile: s.profileImageFile ?? null,
    bannerImage: s.bannerImage ?? null,
    address: s.address ?? null,
    country: s.country ?? null,
    state: s.state ?? null,
    city: s.city ?? null,
    location: s.location ?? s.address ?? null,
    profileVisibility: s.profileVisibility === 'LOCKED' ? 'LOCKED' : 'UNLOCKED',
    showUsername: s.showUsername !== false,
    showLocation: s.showLocation !== false,
    profilePhotoUpdatedAt: s.profilePhotoUpdatedAt ?? null,
    profilePhotoViewState: s.profilePhotoViewState ?? null,
    isEmailVerified:
      typeof s.isEmailVerified === 'boolean' ? s.isEmailVerified : undefined,
    createdAt: typeof s.createdAt === 'string' ? s.createdAt : null,
  };
}

function normalizeOrders(raw: unknown): Order[] {
  const payload = unwrap(raw);
  const items: unknown[] = Array.isArray((payload as any)?.items)
    ? (payload as any).items
    : Array.isArray(payload)
    ? payload as unknown[]
    : [];

  return items.map((item: any) => ({
    id: String(item.id ?? ''),
    orderCode: item.orderCode ?? item.code ?? undefined,
    status: String(item.status ?? 'UNKNOWN'),
    totalAmount: Number(item.totalAmount ?? item.total ?? 0),
    currency: String(item.currency ?? 'NGN'),
    createdAt: String(item.createdAt ?? ''),
    items: Array.isArray(item.items)
      ? item.items.map((li: any) => ({
          id: String(li.id ?? ''),
          productName: String(li.productName ?? li.name ?? 'Item'),
          quantity: Number(li.quantity ?? 1),
          price: Number(li.price ?? 0),
          thumbnail: li.thumbnail ?? li.product?.thumbnail ?? null,
        }))
      : [],
  }));
}

export function normalizeSaved(raw: unknown): SavedItem[] {
  const payload = unwrap(raw);
  const source = Array.isArray((payload as any)?.items)
    ? (payload as any).items
    : Array.isArray((payload as any)?.savedItems)
    ? (payload as any).savedItems
    : Array.isArray(payload)
    ? payload
    : [];

  return (source as any[])
    .map((entry: any) => {
      if (!entry?.id || !entry?.targetId) return null;
      const brand = entry.brand ?? {};
      const rawTargetType = String(entry.targetType ?? '').toUpperCase();
      const targetType: SavedItem['targetType'] =
        rawTargetType === 'DESIGN' ||
        rawTargetType === 'PRODUCT' ||
        rawTargetType === 'COLLECTION_MEDIA'
          ? rawTargetType
          : 'COLLECTION';
      if (entry.isContentAvailable === false) {
        if (!['DESIGN', 'PRODUCT', 'COLLECTION', 'COLLECTION_MEDIA'].includes(rawTargetType)) return null;
        return {
          id: String(entry.id), targetType, targetId: String(entry.targetId),
          isContentAvailable: false, title: 'Unavailable item',
          brand: { id: '', username: '', firstName: '', lastName: '' },
          createdAt: String(entry.createdAt ?? ''),
        } as SavedItem;
      }
      return {
        id: String(entry.id),
        targetType,
        targetId: String(entry.targetId),
        isContentAvailable: true,
        designId: entry.designId ? String(entry.designId) : undefined,
        productId: entry.productId ? String(entry.productId) : undefined,
        collectionId: entry.collectionId ? String(entry.collectionId) : undefined,
        legacyCollectionId: entry.legacyCollectionId ? String(entry.legacyCollectionId) : undefined,
        title: String(entry.title ?? 'Untitled'),
        thumbnail: typeof entry.thumbnail === 'string' ? entry.thumbnail : undefined,
        price: typeof entry.price === 'number' ? entry.price : undefined,
        brand: {
          id: String(brand.id ?? ''),
          username: String(brand.username ?? ''),
          firstName: String(brand.firstName ?? ''),
          lastName: String(brand.lastName ?? ''),
          profileImage: resolveProfileImageSource({
            profileImage: typeof brand.profileImage === 'string' ? brand.profileImage : null,
            profileImageId: typeof brand.profileImageId === 'string' ? brand.profileImageId : null,
            profileImageFile: brand.profileImageFile ?? null,
            logoImage: typeof brand.logoImage === 'string' ? brand.logoImage : null,
            logoImageId: typeof brand.logoImageId === 'string' ? brand.logoImageId : null,
            logoImageMeta: brand.logoImageMeta ?? null,
            avatarUrl: typeof brand.avatarUrl === 'string' ? brand.avatarUrl : null,
          }).src ?? undefined,
        },
        createdAt: String(entry.createdAt ?? ''),
      } as SavedItem;
    })
    .filter(Boolean) as SavedItem[];
}

function normalizePatches(raw: unknown): PatchedBrand[] {
  const payload = unwrap(raw);
  const items: unknown[] = Array.isArray((payload as any)?.items)
    ? (payload as any).items
    : Array.isArray(payload)
    ? payload as unknown[]
    : [];

  return items.map((item: any) => ({
    id: String(item.id ?? ''),
    username: String(item.username ?? ''),
    firstName: String(item.firstName ?? ''),
    lastName: String(item.lastName ?? ''),
    brandName: String(item.brandName ?? item.brandFullName ?? ''),
    brandTitle: item.brandTitle ?? null,
    profileImage: resolveProfileImageSource({
      profileImage: item.profileImage ?? null,
      profileImageId: item.profileImageId ?? null,
      profileImageFile: item.profileImageFile ?? null,
      logoImage: item.logoImage ?? null,
      logoImageId: item.logoImageId ?? null,
      logoImageMeta: item.logoImageMeta ?? null,
      brandLogo: item.brandLogo ?? null,
      brandLogoId: item.brandLogoId ?? null,
      brandLogoFile: item.brandLogoFile ?? null,
      avatarUrl: item.avatarUrl ?? null,
    }).src ?? undefined,
    brandLogo: resolveProfileImageSource({
      profileImage: item.profileImage ?? null,
      profileImageId: item.profileImageId ?? null,
      profileImageFile: item.profileImageFile ?? null,
      logoImage: item.logoImage ?? null,
      logoImageId: item.logoImageId ?? null,
      logoImageMeta: item.logoImageMeta ?? null,
      brandLogo: item.brandLogo ?? null,
      brandLogoId: item.brandLogoId ?? null,
      brandLogoFile: item.brandLogoFile ?? null,
      avatarUrl: item.avatarUrl ?? null,
    }).src ?? undefined,
    patchedAt: item.patchedAt ?? undefined,
    location: item.location ?? null,
  }));
}

// ─── API calls ────────────────────────────────────────────────────────────────

export const ProfileApi = {
  async getMe(): Promise<UserProfile | null> {
    const res = await apiClient.get('/users/me/profile');
    return normalizeProfile(res.data);
  },

  async getPublicProfileById(profileId: string): Promise<UserProfile | null> {
    const res = await apiClient.get(`/users/${encodeURIComponent(profileId)}/profile/public`);
    return normalizeProfile(res.data);
  },

  async updateProfile(payload: {
    firstName: string;
    lastName: string;
    username: string;
    address?: string;
    /*
      Sent as '' to CLEAR, never omitted for that purpose. The server treats
      undefined as "leave it alone", so an omitted country cannot erase a stored
      one — which is what a user expects when they empty the field.
    */
    country?: string;
    state?: string;
    city?: string;
    phoneNumber?: string;
    gender?: 'MALE' | 'FEMALE' | 'NON_BINARY' | 'UNSPECIFIED';
  }): Promise<UserProfile | null> {
    const res = await apiClient.patch('/users/me/profile', payload);
    return normalizeProfile(res.data);
  },

  async updateProfileVisibility(profileVisibility: UserProfile['profileVisibility']): Promise<{
    profileVisibility: UserProfile['profileVisibility'];
  }> {
    const res = await apiClient.patch('/users/me/profile-visibility', { profileVisibility });
    const d = (res.data?.data ?? res.data) as any;
    return {
      profileVisibility: d?.profileVisibility === 'LOCKED' ? 'LOCKED' : 'UNLOCKED',
    };
  },

  async updateProfilePrivacy(payload: {
    showUsername?: boolean;
    showLocation?: boolean;
  }): Promise<{ showUsername: boolean; showLocation: boolean }> {
    const res = await apiClient.patch('/users/me/profile-privacy', payload);
    const d = (res.data?.data ?? res.data) as any;
    return {
      showUsername: d?.showUsername !== false,
      showLocation: d?.showLocation !== false,
    };
  },

  async uploadProfileImage(formData: FormData): Promise<{ url: string; id: string } | null> {
    const res = await apiClient.post('/uploads/profile-image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const d = (res.data?.data ?? res.data) as any;
    if (!d?.url) return null;
    return { url: String(d.url), id: String(d.id ?? '') };
  },

  async removeProfileImage(): Promise<void> {
    await apiClient.delete('/uploads/profile-image');
  },

  async getOrders(params?: { limit?: number; page?: number }): Promise<Order[]> {
    const res = await apiClient.get('/store/orders', {
      params: { limit: params?.limit ?? 20, page: params?.page ?? 1 },
    });
    return normalizeOrders(res.data);
  },

  async getFittingAccess(signal?: AbortSignal): Promise<FittingAccess> {
    const response = await apiClient.get('/users/me/size-fit/shares', { signal });
    const value = response.data?.data ?? response.data;
    if (!Array.isArray(value?.sharesGiven) || !Array.isArray(value?.incoming)) throw new Error('Invalid fitting access list');
    return value as FittingAccess;
  },

  async respondToFittingAccess(id: string, decision: 'APPROVE' | 'REJECT' | 'REVOKE'): Promise<void> {
    const response = await apiClient.patch('/users/me/size-fit/share-requests/' + encodeURIComponent(id), { decision });
    const value = response.data?.data ?? response.data;
    const expected = { APPROVE: 'APPROVED', REJECT: 'REJECTED', REVOKE: 'REVOKED' }[decision];
    if (value?.id !== id || value?.status !== expected) throw new Error('Fitting access update was not confirmed');
  },

  async getSizeFit(config?: SessionRequestConfig): Promise<SizeFitProfile | null> {
    const res = await apiClient.get('/users/me/size-fit', config);
    const d = (res.data?.data ?? res.data) as any;
    return d ?? null;
  },

  async getDeliveryAddresses(): Promise<SavedDeliveryAddress[]> {
    const res = await apiClient.get('/users/me/delivery-addresses');
    const d = (res.data?.data ?? res.data) as any;
    const items = Array.isArray(d?.items) ? d.items : [];
    return items
      .map((entry: any) => ({
        id: String(entry?.id ?? ''),
        firstName: String(entry?.firstName ?? ''),
        lastName: String(entry?.lastName ?? ''),
        customerName: String(entry?.customerName ?? ''),
        contactEmail: String(entry?.contactEmail ?? ''),
        phone: String(entry?.phone ?? ''),
        street: String(entry?.street ?? ''),
        apartment: String(entry?.apartment ?? ''),
        city: String(entry?.city ?? ''),
        state: String(entry?.state ?? ''),
        postalCode: String(entry?.postalCode ?? ''),
        country: String(entry?.country ?? 'Nigeria'),
        updatedAt: String(entry?.updatedAt ?? ''),
      }))
      .filter((entry: SavedDeliveryAddress) => Boolean(entry.id && entry.street && entry.city));
  },

  /**
   * Save the whole address book. The server keeps one list per account (the
   * same one web reads), caps it at 10, and drops any entry without a name,
   * street, city, state and phone — so what comes back is what was kept.
   */
  async replaceDeliveryAddresses(items: SavedDeliveryAddress[]): Promise<SavedDeliveryAddress[]> {
    await apiClient.put('/users/me/delivery-addresses', { items });
    return ProfileApi.getDeliveryAddresses();
  },

  async getComputedSizeFit(params?: { region?: SizingRegion }): Promise<ComputedSizeFitProfile | null> {
    const res = await apiClient.get('/users/me/size-fit/computed', {
      params: params?.region ? { region: params.region } : undefined,
    });
    const d = (res.data?.data ?? res.data) as any;
    return d ?? null;
  },

  async updateSizeFit(payload: {
    measurements: Record<string, unknown>;
    preferredLengthUnit?: LengthUnit;
    preferredWeightUnit?: 'KG' | 'LBS';
    fitPreference?: FitPreference;
    preferredSizingRegion?: SizingRegion;
    autoSizeRecommendation?: AutoSizeRecommendationMode;
    requireUpdateEveryDays?: number;
    notes?: string;
  }): Promise<SizeFitProfile | null> {
    const res = await apiClient.put('/users/me/size-fit', payload);
    const d = (res.data?.data ?? res.data) as any;
    return d ?? null;
  },

  async updateSizeFitSettings(payload: {
    visibility?: 'PUBLIC' | 'PRIVATE';
    sharePolicy?: string;
    notifyOnShare?: boolean;
    requireUpdateEveryDays?: number;
    preferredLengthUnit?: LengthUnit;
    preferredWeightUnit?: 'KG' | 'LBS';
    fitPreference?: FitPreference;
    preferredSizingRegion?: SizingRegion;
    autoSizeRecommendation?: AutoSizeRecommendationMode;
  }): Promise<Partial<SizeFitProfile> | null> {
    const res = await apiClient.patch('/users/me/size-fit/settings', payload);
    const d = (res.data?.data ?? res.data) as any;
    return d ?? null;
  },

  async getSaved(): Promise<SavedItem[]> {
    const res = await apiClient.get('/saved/me');
    return normalizeSaved(res.data);
  },

  /**
   * Coalesced: three screens ask for this independently and simultaneously.
   *
   * `RunwayFeedScreen`, `me.tsx` and `profile/[id].tsx` each await this
   * directly, so a cold start issued the identical query four times in one
   * burst. None of them can see the others, so the dedupe belongs here.
   */
  async getPatches(userId: string): Promise<PatchedBrand[]> {
    return coalesceRequest(`patches:${userId}`, async () => {
      const res = await apiClient.get(`/users/${userId}/patches`);
      return normalizePatches(res.data);
    });
  },
};
