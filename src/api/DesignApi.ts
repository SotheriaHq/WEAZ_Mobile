import { apiClient, getApiSessionScope,getApiEnvironmentKey,getApiSecurityIdentity, type SessionRequestConfig } from '@/src/api/httpClient';
import { normalizeCategoryProposal, type CategoryProposal } from './CategorySuggestionsApi';
import { retryUploadCompletion } from '../utils/uploadFinalizeRetry';
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import {
  getRequiredLegalAcceptances,
  LEGAL_CONTENT_PUBLISH_DOCUMENT_KEYS,
} from '@/src/api/LegalApi';
import {
  DESIGN_EDITOR_MAX_MEDIA,
  normalizeMediaViewSlot,
  toBackendMediaViewSlot,
  type BackendMediaViewSlot,
  type ContentPublicationStatus,
  type MediaViewSlot,
} from '@/src/features/design-editor/designCreationRules';
import {
  MOBILE_UPLOAD_POLICIES,
  assertValidPickedUploadAssets,
} from '@/src/utils/uploadValidation';
import { compressPickedImage } from '@/src/utils/imageCompression';
import { designMediaPreparationKey, type PreparedDesignImages } from '@/src/features/design-editor/designEditorMediaPreparation';

export type MobileDesignAsset = {
  id: string;
  uri: string;
  mimeType: string;
  fileName: string;
  fileSize: number;
  mediaKind: 'image' | 'video';
  viewSlot?: MediaViewSlot | string | null;
  width?: number;
  height?: number;
};

export type DesignEditorAsset = MobileDesignAsset & {
  existingMediaId?: string;
  remoteFileId?: string | null;
  remoteUrl?: string | null;
  aspectRatio?: number | null;
};

export type DesignCategoryOption = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  subCategories: Array<{
    id: string;
    slug: string;
    name: string;
    description?: string | null;
  }>;
};

export type FilterValueOption = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  order?: number;
};

export type FilterDimensionOption = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  isMulti: boolean;
  appliesTo: string[];
  values: FilterValueOption[];
};

export type MeasurementPointOption = {
  id: string;
  key: string;
  label: string;
  category?: string | null;
  gender?: 'MEN' | 'WOMEN' | 'UNISEX' | null;
  description?: string | null;
};

export type DesignFilterSelection = Record<string, string[]>;

const V1_EXCLUDED_CATEGORY_SLUGS = new Set([
  'accessories',
  'accessory',
  'footwear',
  'shoes',
  'shoe',
  'bags',
  'bag',
  'jewelry',
  'jewellery',
  'watches',
  'watch',
  'cosmetics',
  'beauty',
  'perfume',
  'perfumes',
]);

const normalizeTaxonomyToken = (value?: string | null) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

function filterV1GarmentCategories<T extends { slug?: string | null; name?: string | null; id?: string | null }>(
  categories: T[],
): T[] {
  return categories.filter((category) => {
    const slug = normalizeTaxonomyToken(category.slug);
    const name = normalizeTaxonomyToken(category.name);
    const id = normalizeTaxonomyToken(category.id);
    return !(
      V1_EXCLUDED_CATEGORY_SLUGS.has(slug) ||
      V1_EXCLUDED_CATEGORY_SLUGS.has(name) ||
      V1_EXCLUDED_CATEGORY_SLUGS.has(id)
    );
  });
}

export type DraftSessionResponse = {
  designId?: string;
  id?: string;
  legacyCollectionId?: string;
  collectionId?: string;
  sessionToken: string;
  hasConflict: boolean;
  conflictDetails?: {
    existingSessionToken?: string;
    deviceName?: string;
    deviceType?: 'desktop' | 'tablet' | 'mobile';
    startedAt: string;
    userId?: string;
  };
};

export type DesignDetail = {
  id: string;
  title: string;
  description: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  type: 'MALE' | 'FEMALE' | 'EVERYBODY';
  status: ContentPublicationStatus;
  receiptStatus?:ContentPublicationStatus;
  receiptId?:string;
  receiptAliasesValid?:boolean;
  receiptCoverMediaId?:string|null;
  receiptMediaArray?:boolean;
  categoryId: string;
  pendingCategoryProposal?: CategoryProposal | null;
  subCategoryId: string;
  filterSelection: DesignFilterSelection;
  filterValueIds: string[];
  tags: string[];
  minPrice?: number|null;
  maxPrice?: number|null;
  sizingMode: 'NONE' | 'RTW' | 'CUSTOM' | 'RTW_PLUS_FITTINGS';
  customOrderEnabled: boolean;
  customMeasurementKeys: string[];
  fitPreference?: 'SLIM' | 'REGULAR' | 'LOOSE' | 'OVERSIZED' | null;
  targetAgeGroup?: 'ADULT' | 'CHILD' | null;
  draftVersion?: number;
  receiptVersion?:number;
  coverMediaId?: string | null;
  metadataEditedAt?: string | null;
  medias: Array<{
    id: string;
    fileId?: string | null;
    url?: string | null;
    previewUrl?: string | null;
    aspectRatio?: number | null;
    mediaType: 'image' | 'video';
    viewSlot?: MediaViewSlot | null;
    receiptId?:string;
    receiptFileId?:string;
    receiptAliasesValid?:boolean;
    receiptViewSlot?:string;
    receiptOrderIndex?:number;
  }>;
};

export type DesignSavePayload = {
  title: string;
  description?: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  categoryId?: string;
  pendingCategorySuggestionId?: string | null;
  subCategoryId?: string;
  type: 'MALE' | 'FEMALE' | 'EVERYBODY';
  tags: string[];
  minPrice?: number|null;
  maxPrice?: number|null;
  customMeasurementKeys?: string[];
  customOrderConfigurationTemplateId?: string;
  customOrderConfiguration?: DesignCustomOrderConfigurationInput;
  productionLeadDays?: number;
  buyerInstructionText?: string;
  fitPreference?: 'SLIM' | 'REGULAR' | 'LOOSE' | 'OVERSIZED';
  targetAgeGroup?: 'ADULT' | 'CHILD';
  filterValueIds?: string[];
  assets: DesignEditorAsset[];
  coverMediaId?: string;
  action: 'draft' | 'publish';
  designId?: string;
  designStatus?:ContentPublicationStatus;
  originalPrices?:{minPrice?:number|null;maxPrice?:number|null};
  originalMediaIds?: string[];
  draftSessionToken?: string;
  draftVersion?: number;
};

export type DesignCustomOrderConfiguration = {
  id: string;
  title: string;
  sourceType: 'PRODUCT' | 'DESIGN';
  sourceId: string;
  isActive: boolean;
  buyerInstructionText?: string | null;
  requiredMeasurementKeys: string[];
  requiredFreeformPointIds: string[];
  resolvedRequiredMeasurementKeys: string[];
  requiredMeasurementPoints: Array<{
    id: string;
    key: string;
    label: string;
    description?: string | null;
  }>;
  fabricRuleBasisId?: string | null;
  baseProductionCharge: string;
  fabricCostPerYard: string;
  rushEnabled: boolean;
  rushFee?: string | null;
  rushProductionLeadDays?: number | null;
  productionLeadDays: number;
  deliveryMinDays: number;
  deliveryMaxDays: number;
  deliveryScope: string;
  revisionPolicy: string;
  returnPolicy: string;
  defectPolicy: string;
  fabricSourcingMode: string;
  notes?: string | null;
  yardProfile?: {
    averageBaseYards?: number;
    sizeExtraYards?: Array<{
      sizeLabel: string;
      extraYards: number;
    }>;
  } | null;
  rules: Array<{
    priority: number;
    conditionsJson: Record<string, unknown>;
    outputYards: string;
    isFallback?: boolean;
  }>;
};

type PresignedUpload = {
  fileId: string;
  expectedKey: string;
  orderIndex?: number;
  uploadUrl: string;
  uploadFields?: Record<string, string> | null;
  uploadHeaders?: Record<string, string> | null;
  method: 'PUT';
  viewSlot?: BackendMediaViewSlot | string | null;
};

export type InitializeDesignResponse = {
  designId?: string;
  id?: string;
  legacyCollectionId?: string;
  collectionId?: string;
  uploads: PresignedUpload[];
};

type UploadCompletion = {
  fileId: string;
  s3Key: string;
  actualSize: number;
  actualMimeType: string;
  viewSlot?: BackendMediaViewSlot;
};

export type DesignCustomOrderConfigurationInput = {
  title?: string;
  buyerInstructionText?: string;
  requiredMeasurementKeys: string[];
  requiredFreeformPointIds?: string[];
  fabricRuleBasisId?: string;
  baseProductionCharge: string;
  fabricCostPerYard: string;
  rushEnabled: boolean;
  rushFee?: string;
  rushProductionLeadDays?: number;
  productionLeadDays: number;
  deliveryMinDays: number;
  deliveryMaxDays: number;
  deliveryScope: string;
  revisionPolicy: string;
  returnPolicy: string;
  defectPolicy: string;
  fabricSourcingMode: 'BRAND_SOURCED' | 'BUYER_SUPPLIED' | 'EITHER';
  notes?: string;
  averageBaseYards?: number;
  sizeExtraYards?: Array<{
    sizeLabel: string;
    extraYards: number;
  }>;
  rules: Array<{
    priority: number;
    conditionsJson: Record<string, unknown>;
    outputYards: string;
    isFallback?: boolean;
  }>;
};

const createIdempotencyKey = () =>
  `mob_design_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

const unwrapData = <T>(payload: unknown): T => {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as Record<string, unknown>).data as T;
  }
  return payload as T;
};

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' ? (value as Record<string, any>) : {};

const asString = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const asNumber = (value: unknown): number | undefined => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const asStringList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .map((entry) => asString(entry))
        .filter((entry): entry is string => Boolean(entry))
    : [];

export function resolveDesignIdFromInitializeResponse(
  response: Partial<InitializeDesignResponse> | null | undefined,
): string | null {
  return (
    asString(response?.designId) ??
    asString(response?.id) ??
    asString(response?.legacyCollectionId) ??
    asString(response?.collectionId)
  );
}

const normalizeSizingMode = (value: unknown): DesignDetail['sizingMode'] => {
  const raw = String(value ?? '').toUpperCase();
  if (raw === 'NONE' || raw === 'RTW' || raw === 'CUSTOM') {
    return raw;
  }
  return 'RTW_PLUS_FITTINGS';
};

const normalizeFitPreference = (value: unknown): DesignDetail['fitPreference'] => {
  const raw = String(value ?? '').toUpperCase();
  if (raw === 'SLIM' || raw === 'REGULAR' || raw === 'LOOSE' || raw === 'OVERSIZED') {
    return raw;
  }
  return null;
};

const normalizeTargetAgeGroup = (value: unknown): DesignDetail['targetAgeGroup'] => {
  const raw = String(value ?? '').toUpperCase();
  if (raw === 'CHILD') {
    return 'CHILD';
  }
  if (raw === 'ADULT') {
    return 'ADULT';
  }
  return null;
};

const normalizePublicationStatus = (value: unknown): ContentPublicationStatus => {
  const raw = String(value ?? '').toUpperCase();
  if (
    raw === 'PUBLISHED' ||
    raw === 'IN_REVIEW' ||
    raw === 'CHANGES_REQUESTED' ||
    raw === 'REJECTED' ||
    raw === 'FAILED' ||
    raw === 'ARCHIVED' ||
    raw === 'REMOVED'
  ) {
    return raw;
  }
  return 'DRAFT';
};

const exactDesignPrice=(value:unknown):number|null|undefined=>value===null?null:typeof value==='number'&&Number.isFinite(value)&&value>=0?value:undefined;
const exactDesignStatus=(value:unknown):ContentPublicationStatus|undefined=>{
 const raw=value;
 return typeof raw==='string'&&['DRAFT','IN_REVIEW','CHANGES_REQUESTED','REJECTED','FAILED','PUBLISHED','ARCHIVED','REMOVED'].includes(raw)?raw as ContentPublicationStatus:undefined;
};
// Strict raw receipt aliases never repair malformed JSON or conflicting fields.
const exactReceiptAliases=(values:unknown[],allowNull=false):{valid:boolean;value?:string|null}=>{
  const supplied=values.filter(value=>value!==undefined);
  if(!supplied.length)return {valid:true};
  const value=supplied[0];
  if(!(typeof value==='string'&&value.length>0&&value===value.trim()||allowNull&&value===null)||supplied.some(alias=>alias!==value))return {valid:false};
  return {valid:true,value:value as string|null};
};
const normalizeCustomOrderConfiguration = (raw: unknown): DesignCustomOrderConfiguration | null => {
  const source = asRecord(unwrapData(raw));
  const id = asString(source.id);
  if (!id) return null;

  const fabricRuleBasis = asRecord(source.fabricRuleBasis);
  const requiredMeasurementPoints: DesignCustomOrderConfiguration['requiredMeasurementPoints'] = Array.isArray(source.requiredMeasurementPoints)
    ? source.requiredMeasurementPoints
        .reduce<DesignCustomOrderConfiguration['requiredMeasurementPoints']>((acc, entry) => {
          const point = asRecord(entry);
          const pointId = asString(point.id);
          const key = asString(point.key);
          if (!pointId || !key) return acc;
          acc.push({
            id: pointId,
            key,
            label: asString(point.label) ?? key,
            description: asString(point.description),
          });
          return acc;
        }, [])
    : [];

  const rules: DesignCustomOrderConfiguration['rules'] = Array.isArray(source.rules)
    ? source.rules
        .reduce<DesignCustomOrderConfiguration['rules']>((acc, entry) => {
          const rule = asRecord(entry);
          const priority = asNumber(rule.priority) ?? 1;
          const outputYards = asString(rule.outputYards) ?? String(rule.outputYards ?? '');
          if (!outputYards) return acc;
          acc.push({
            priority,
            conditionsJson: asRecord(rule.conditionsJson ?? rule.conditions),
            outputYards,
            isFallback: Boolean(rule.isFallback),
          });
          return acc;
        }, [])
    : [];

  const requiredMeasurementKeys = asStringList(source.requiredMeasurementKeys);
  const resolvedRequiredMeasurementKeys = asStringList(source.resolvedRequiredMeasurementKeys);

  return {
    id,
    title: asString(source.title) ?? 'Custom order',
    sourceType: String(source.sourceType ?? '').toUpperCase() === 'PRODUCT' ? 'PRODUCT' : 'DESIGN',
    sourceId: asString(source.sourceId) ?? '',
    isActive: source.isActive !== false,
    buyerInstructionText: asString(source.buyerInstructionText),
    requiredMeasurementKeys,
    requiredFreeformPointIds: asStringList(source.requiredFreeformPointIds),
    resolvedRequiredMeasurementKeys: resolvedRequiredMeasurementKeys.length
      ? resolvedRequiredMeasurementKeys
      : requiredMeasurementKeys,
    requiredMeasurementPoints,
    fabricRuleBasisId: asString(source.fabricRuleBasisId) ?? asString(fabricRuleBasis.id),
    baseProductionCharge: asString(source.baseProductionCharge) ?? String(source.baseProductionCharge ?? ''),
    fabricCostPerYard: asString(source.fabricCostPerYard) ?? String(source.fabricCostPerYard ?? ''),
    rushEnabled: Boolean(source.rushEnabled),
    rushFee: asString(source.rushFee),
    rushProductionLeadDays: asNumber(source.rushProductionLeadDays) ?? null,
    productionLeadDays: asNumber(source.productionLeadDays) ?? 7,
    deliveryMinDays: asNumber(source.deliveryMinDays) ?? 2,
    deliveryMaxDays: asNumber(source.deliveryMaxDays) ?? 7,
    deliveryScope: asString(source.deliveryScope) ?? 'Local delivery',
    revisionPolicy: asString(source.revisionPolicy) ?? 'Revision policy applies.',
    returnPolicy: asString(source.returnPolicy) ?? 'Return policy applies.',
    defectPolicy: asString(source.defectPolicy) ?? 'Defect policy applies.',
    fabricSourcingMode: asString(source.fabricSourcingMode) ?? 'BUYER_SUPPLIED',
    notes: asString(source.notes),
    yardProfile: source.yardProfile
      ? {
          averageBaseYards: asNumber(asRecord(source.yardProfile).averageBaseYards) ?? undefined,
          sizeExtraYards: Array.isArray(asRecord(source.yardProfile).sizeExtraYards)
            ? asRecord(source.yardProfile).sizeExtraYards.map((item: any) => ({
                sizeLabel: String(item?.sizeLabel || ''),
                extraYards: Number(item?.extraYards || 0),
              }))
            : undefined,
        }
      : null,
    rules,
  };
};

const unwrapItems = (payload: unknown): unknown[] => {
  const unwrapped = unwrapData<unknown>(payload);
  const record = asRecord(unwrapped);
  if (Array.isArray(unwrapped)) return unwrapped;
  if (Array.isArray(record.items)) return record.items;
  return [];
};

const mapFilterSelection = (raw: unknown): DesignFilterSelection => {
  if (!Array.isArray(raw)) return {};
  return raw.reduce<DesignFilterSelection>((acc, entry) => {
    const item = asRecord(entry);
    const dimensionId = asString(item.dimensionId);
    const valueId = asString(item.valueId);
    if (!dimensionId || !valueId) return acc;
    if (!Array.isArray(acc[dimensionId])) {
      acc[dimensionId] = [];
    }
    if (!acc[dimensionId].includes(valueId)) {
      acc[dimensionId].push(valueId);
    }
    return acc;
  }, {});
};

const normalizeDetail = (payload: unknown): DesignDetail => {
  const source = asRecord(unwrapData(payload));
  // Preserve the actual returned sequence; exact manifest receipts are not
  // repaired by sorting or coercing coordinates on the client.
  const medias = Array.isArray(source.medias) ? source.medias : [];
  const designId =
    asString(source.designId) ??
    asString(source.id) ??
    asString(source.legacyCollectionId) ??
    asString(source.collectionId) ??
    '';

  const rawIdentity=exactReceiptAliases([source.id,source.designId,source.collectionId,source.legacyCollectionId]);
  const rawStatus=exactReceiptAliases([source.publicationStatus,source.status]);
  const rawCover=exactReceiptAliases([source.coverMediaId,source.cover_media_id],true);
  const receiptStatus=exactDesignStatus(rawStatus.value);
  return {
    id: designId,
    receiptId:rawIdentity.valid&&typeof rawIdentity.value==='string'?rawIdentity.value:undefined,
    receiptStatus,
    receiptAliasesValid:rawIdentity.valid&&rawStatus.valid&&!!receiptStatus&&rawCover.valid,
    receiptCoverMediaId:rawCover.valid?rawCover.value:undefined,
    receiptMediaArray:Array.isArray(source.medias),
    title: asString(source.title) ?? 'Untitled design',
    description: asString(source.description) ?? '',
    visibility: String(source.visibility ?? '').toUpperCase() === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
    type:
      String(source.type ?? '').toUpperCase() === 'MALE'
        ? 'MALE'
        : String(source.type ?? '').toUpperCase() === 'FEMALE'
          ? 'FEMALE'
          : 'EVERYBODY',
    status: normalizePublicationStatus(source.publicationStatus ?? source.status),
    categoryId: asString(source.categoryId) ?? '',
    pendingCategoryProposal: normalizeCategoryProposal(source.pendingCategorySuggestion),
    subCategoryId: asString(source.subCategoryId) ?? asString(source.categoryTypeId) ?? '',
    filterSelection: mapFilterSelection(source.filters),
    filterValueIds: asStringList(source.filterValueIds),
    tags: asStringList(source.tags),
    minPrice: exactDesignPrice(source.minPrice),
    maxPrice: exactDesignPrice(source.maxPrice),
    sizingMode: normalizeSizingMode(source.sizingMode),
    customOrderEnabled: Boolean(source.customOrderEnabled),
    customMeasurementKeys: asStringList(source.customMeasurementKeys),
    fitPreference: normalizeFitPreference(source.fitPreference),
    targetAgeGroup: normalizeTargetAgeGroup(source.targetAgeGroup),
    draftVersion: asNumber(source.draftVersion),
    receiptVersion:typeof source.draftVersion==='number'&&Number.isSafeInteger(source.draftVersion)&&source.draftVersion>=0?source.draftVersion:undefined,
    coverMediaId: asString(source.coverMediaId),
    metadataEditedAt: asString(source.metadataEditedAt),
    medias: medias.map((entry) => {
      const item = asRecord(entry);
      const file = asRecord(item.file);
      const rawId=exactReceiptAliases([item.id,item.mediaId]);
      const rawFile=exactReceiptAliases([file.id,item.fileId,item.fileUploadId]);
      const rawSlot=exactReceiptAliases([item.viewSlot,item.view_slot],true);
      return {
        id: String(item.id ?? ''),
        receiptId:rawId.valid&&typeof rawId.value==='string'?rawId.value:undefined,
        receiptFileId:rawFile.valid&&typeof rawFile.value==='string'?rawFile.value:undefined,
        receiptAliasesValid:rawId.valid&&rawFile.valid&&rawSlot.valid,
        fileId: asString(file.id) ?? asString(item.fileId)??asString(item.fileUploadId),
        url: asString(file.s3Url) ?? asString(file.url) ?? asString(item.url),
        previewUrl:
          asString(item.previewUrl) ??
          asString(file.s3Url) ??
          asString(file.url) ??
          asString(item.url),
        aspectRatio: asNumber(item.aspectRatio),
        mediaType:
          String(item.type ?? item.mediaType ?? '').toUpperCase().includes('VIDEO') ? 'video' : 'image',
        viewSlot: normalizeMediaViewSlot(asString(item.viewSlot) ?? asString(item.view_slot)),
        receiptViewSlot:rawSlot.valid&&typeof rawSlot.value==='string'?rawSlot.value:undefined,
        receiptOrderIndex:typeof item.orderIndex==='number'&&Number.isSafeInteger(item.orderIndex)&&item.orderIndex>=0?item.orderIndex:undefined,
      };
    }),
  };
};

const buildMetadata = (payload: DesignSavePayload) => ({
  title: payload.title.trim() || 'Untitled design',
  description: payload.description?.trim() || undefined,
  visibility: payload.visibility,
  type: payload.type,
  categoryId: payload.categoryId,
  pendingCategorySuggestionId: payload.pendingCategorySuggestionId,
  subCategoryId: payload.subCategoryId,
  categoryTypeId: payload.subCategoryId,
  tags: payload.tags,
  filterValueIds: payload.filterValueIds,
  customMeasurementKeys: payload.customMeasurementKeys,
  minPrice:payload.minPrice,
  maxPrice:payload.maxPrice,
  fitPreference: payload.fitPreference,
  targetAgeGroup: payload.targetAgeGroup,
});

export function resolvePresignedUploadMethod(upload: { method?: unknown }): 'PUT' {
  if (upload.method !== 'PUT') throw new Error('Upload configuration is invalid. Please retry.');
  return 'PUT';
}

async function uploadDesignAsset(
  upload: PresignedUpload,
  asset: MobileDesignAsset,
): Promise<UploadCompletion> {
  const method = resolvePresignedUploadMethod(upload);

    // Native File bodies avoid a full JavaScript Blob copy, especially for video.
    const body = Platform.OS === 'web'
      ? await (await fetch(asset.uri)).blob()
      : new File(asset.uri);
    const response = await expoFetch(upload.uploadUrl, {
      method,
      headers: upload.uploadHeaders ?? { 'Content-Type': asset.mimeType },
      body,
    });

    if (!response.ok) {
      throw new Error(`Upload failed with status ${response.status}`);
    }

  return {
    fileId: upload.fileId,
    s3Key: upload.expectedKey,
    actualSize: asset.fileSize,
    actualMimeType: asset.mimeType,
    viewSlot: toBackendMediaViewSlot(upload.viewSlot ?? asset.viewSlot),
  };
}

type DesignOperationScope = () => SessionRequestConfig;

async function initializeNewDesignUploads(payload: DesignSavePayload, scope?: DesignOperationScope): Promise<InitializeDesignResponse> {
  const response = await apiClient.post('/designs/initialize', {
    ...buildMetadata(payload),
    minPrice: payload.minPrice,
    maxPrice: payload.maxPrice,
    files: payload.assets.map((asset) => ({
      name: asset.fileName,
      type: asset.mimeType,
      size: asset.fileSize,
      viewSlot: toBackendMediaViewSlot(asset.viewSlot),
    })),
    // NOTE: do NOT send `isAvailableInStore` — it is not part of the backend
    // InitializeDesignUploadDto/DesignMetadataDto and the global ValidationPipe
    // runs with forbidNonWhitelisted, so including it 400s with
    // "property isAvailableInStore should not exist". A design is always made
    // to order, so the server sets its sizing itself.
    draftOnly: payload.action === 'draft',
  }, scope?.());

  return unwrapData<InitializeDesignResponse>(response.data);
}

export async function getDesignCategories(): Promise<DesignCategoryOption[]> {
  const response = await apiClient.get('/categories');
  const payload = unwrapData<unknown>(response.data);
  const items = Array.isArray(payload)
    ? payload
    : Array.isArray(asRecord(payload).items)
      ? asRecord(payload).items
      : [];

  return filterV1GarmentCategories(items.map((entry: any) => ({
    id: String(entry?.id ?? ''),
    slug: String(entry?.slug ?? ''),
    name: String(entry?.name ?? ''),
    description: typeof entry?.description === 'string' ? entry.description : null,
    subCategories: Array.isArray(entry?.subCategories)
      ? entry.subCategories.map((item: any) => ({
          id: String(item?.id ?? ''),
          slug: String(item?.slug ?? ''),
          name: String(item?.name ?? ''),
          description: typeof item?.description === 'string' ? item.description : null,
        }))
      : [],
  })));
}

export async function getDesignFilterDimensions(): Promise<FilterDimensionOption[]> {
  const response = await apiClient.get('/categories/filters');
  const payload = unwrapData<unknown>(response.data);
  const items = Array.isArray(payload)
    ? payload
    : Array.isArray(asRecord(payload).items)
      ? asRecord(payload).items
      : [];

  return items
    .map((entry: any) => ({
      id: String(entry?.id ?? ''),
      slug: String(entry?.slug ?? ''),
      name: String(entry?.name ?? ''),
      description: typeof entry?.description === 'string' ? entry.description : null,
      isMulti: entry?.isMulti !== false,
      appliesTo: Array.isArray(entry?.appliesTo) ? entry.appliesTo.map(String) : [],
      values: Array.isArray(entry?.values)
        ? entry.values.map((value: any) => ({
            id: String(value?.id ?? ''),
            slug: String(value?.slug ?? ''),
            name: String(value?.name ?? ''),
            description: typeof value?.description === 'string' ? value.description : null,
            order: typeof value?.order === 'number' ? value.order : undefined,
          }))
        : [],
    }))
    .filter((dimension: FilterDimensionOption) => dimension.id.length > 0);
}

export async function getMeasurementPoints(params?: {
  gender?: 'MEN' | 'WOMEN' | 'UNISEX';
}): Promise<MeasurementPointOption[]> {
  const response = await apiClient.get('/measurement-points', { params });
  const payload = unwrapData<unknown>(response.data);
  const items = Array.isArray(payload)
    ? payload
    : Array.isArray(asRecord(payload).items)
      ? asRecord(payload).items
      : [];

  return items.map((entry: any) => ({
    id: String(entry?.id ?? ''),
    key: String(entry?.key ?? ''),
    label: String(entry?.label ?? ''),
    category: typeof entry?.category === 'string' ? entry.category : null,
    gender:
      entry?.gender === 'MEN' || entry?.gender === 'WOMEN' || entry?.gender === 'UNISEX'
        ? entry.gender
        : null,
    description: typeof entry?.description === 'string' ? entry.description : null,
  }));
}

/**
 * Lists custom-order configurations for the authenticated brand owner only.
 * Platform-wide dumps are no longer allowed (IDOR hardening). Prefer
 * getActiveDesignCustomConfiguration(designId) for a single source.
 */
export async function getVisibleCustomOrderConfigurations(
  limit = 50,
  options?: { brandId?: string; sourceType?: 'PRODUCT' | 'DESIGN'; sourceId?: string },
): Promise<DesignCustomOrderConfiguration[]> {
  const response = await apiClient.get('/custom-order-configurations', {
    params: {
      page: 1,
      limit,
      isActive: true,
      ...(options?.brandId ? { brandId: options.brandId } : {}),
      ...(options?.sourceType && options?.sourceId
        ? { sourceType: options.sourceType, sourceId: options.sourceId }
        : {}),
    },
  });
  return unwrapItems(response.data)
    .map((entry) => normalizeCustomOrderConfiguration(entry))
    .filter((entry): entry is DesignCustomOrderConfiguration => Boolean(entry));
}

export async function getCustomOrderConfigurationById(
  configurationId: string,
  scope?: DesignOperationScope,
): Promise<DesignCustomOrderConfiguration | null> {
  try {
    const response = await apiClient.get(`/custom-order-configurations/${configurationId}`, scope?.());
    return normalizeCustomOrderConfiguration(response.data);
  } catch (error: any) {
    if (Number(error?.response?.status) === 404) return null;
    throw error;
  }
}

export async function getActiveDesignCustomConfiguration(
  designId: string,
  scope?: DesignOperationScope,
): Promise<DesignCustomOrderConfiguration | null> {
  try {
    const response = await apiClient.get(`/designs/${designId}/custom-order-configuration`, scope?.());
    return normalizeCustomOrderConfiguration(response.data);
  } catch (error: any) {
    if (Number(error?.response?.status) === 404) return null;
    throw error;
  }
}

function buildConfigurationCreatePayload(
  template: DesignCustomOrderConfiguration,
  designId: string,
  requiredMeasurementKeys: string[],
  overrides?: {
    productionLeadDays?: number;
    buyerInstructionText?: string;
  },
) {
  if (!template.baseProductionCharge || !template.fabricCostPerYard || template.rules.length === 0) {
    throw new Error('Selected custom-order configuration is incomplete.');
  }

  return {
    sourceType: 'DESIGN',
    sourceId: designId,
    title: template.title,
    buyerInstructionText: overrides?.buyerInstructionText ?? template.buyerInstructionText ?? undefined,
    requiredMeasurementKeys,
    requiredFreeformPointIds: [],
    baseProductionCharge: template.baseProductionCharge,
    fabricCostPerYard: template.fabricCostPerYard,
    rushEnabled: template.rushEnabled,
    rushFee: template.rushFee ?? undefined,
    rushProductionLeadDays: template.rushProductionLeadDays ?? undefined,
    productionLeadDays: overrides?.productionLeadDays ?? template.productionLeadDays,
    deliveryMinDays: template.deliveryMinDays,
    deliveryMaxDays: template.deliveryMaxDays,
    deliveryScope: template.deliveryScope,
    revisionPolicy: template.revisionPolicy,
    returnPolicy: template.returnPolicy,
    defectPolicy: template.defectPolicy,
    fabricSourcingMode: template.fabricSourcingMode,
    notes: template.notes ?? undefined,
    rules: template.rules,
  };
}

async function createDesignCustomOrderConfigurationFromTemplate(args: {
  designId: string;
  templateId: string;
  requiredMeasurementKeys: string[];
  productionLeadDays?: number;
  buyerInstructionText?: string;
}, scope?: DesignOperationScope): Promise<DesignCustomOrderConfiguration> {
  const template = await getCustomOrderConfigurationById(args.templateId, scope);
  if (!template) {
    throw new Error('Selected custom-order configuration could not be found.');
  }

  const keys = args.requiredMeasurementKeys.length
    ? args.requiredMeasurementKeys
    : template.resolvedRequiredMeasurementKeys;
  const response = await apiClient.post(
    '/custom-order-configurations',
    buildConfigurationCreatePayload(template, args.designId, keys, {
      productionLeadDays: args.productionLeadDays,
      buyerInstructionText: args.buyerInstructionText,
    }),
    scope?.(),
  );
  const configuration = normalizeCustomOrderConfiguration(response.data);
  if (!configuration) {
    throw new Error('Custom-order configuration could not be created for this design.');
  }
  return configuration;
}

async function updateDesignCustomOrderConfiguration(
  configurationId: string,
  updates: Partial<DesignCustomOrderConfigurationInput>,
  scope?: DesignOperationScope,
): Promise<DesignCustomOrderConfiguration> {
  const response = await apiClient.patch(`/custom-order-configurations/${configurationId}`, updates, scope?.());
  const configuration = normalizeCustomOrderConfiguration(response.data);
  if (!configuration) {
    throw new Error('Custom-order configuration could not be updated.');
  }
  return configuration;
}

async function ensureDesignCustomOrderConfiguration(
  designId: string,
  payload: DesignSavePayload,
  scope: DesignOperationScope,
): Promise<DesignCustomOrderConfiguration | null> {
  const active = await getActiveDesignCustomConfiguration(designId, scope);
  const keys = payload.customMeasurementKeys ?? [];
  if (active) {
    if (payload.customOrderConfiguration) {
      return updateDesignCustomOrderConfiguration(active.id, {
        ...payload.customOrderConfiguration,
        requiredMeasurementKeys: keys,
      }, scope);
    }
    return active;
  }

  if (payload.customOrderConfiguration) {
    const response = await apiClient.post('/custom-order-configurations', {
      sourceType: 'DESIGN',
      sourceId: designId,
      ...payload.customOrderConfiguration,
      requiredMeasurementKeys: keys,
    }, scope());
    const configuration = normalizeCustomOrderConfiguration(response.data);
    if (!configuration) {
      throw new Error('Custom-order configuration could not be created for this design.');
    }
    return configuration;
  }

  if (!payload.customOrderConfigurationTemplateId) {
    throw new Error('Complete custom order settings before publishing custom orders.');
  }

  return createDesignCustomOrderConfigurationFromTemplate({
    designId,
    templateId: payload.customOrderConfigurationTemplateId,
    requiredMeasurementKeys: keys,
    productionLeadDays: payload.productionLeadDays,
    buyerInstructionText: payload.buyerInstructionText,
  }, scope);
}

export async function getDesignDetail(
  designId: string,
  options?: { forceRefresh?: boolean },
  scope?: DesignOperationScope,
): Promise<DesignDetail> {
  const response = await apiClient.get(
    `/designs/${designId}`,
    options?.forceRefresh
      ? {
          params: { _cb: Date.now() },
          headers: {
            'Cache-Control': 'no-store',
            Pragma: 'no-cache',
          },
          ...scope?.(),
        }
      : scope?.(),
  );
  return normalizeDetail(response.data);
}

export async function startDesignDraftSession(
  designId: string,
  options?: {
    deviceName?: string;
    forceNew?: boolean;
    existingToken?: string;
    manifestEdit?:boolean;
  },
  scope?: DesignOperationScope,
): Promise<DraftSessionResponse> {
  const response = await apiClient.post(`/designs/${designId}/draft-session`, {
    deviceName: options?.deviceName ?? 'ARU mobile',
    forceNew: options?.forceNew ?? false,
    existingToken: options?.existingToken,
    ...(options?.manifestEdit===true?{manifestEdit:true}:{}),
  },scope?.());
  return unwrapData<DraftSessionResponse>(response.data);
}

export async function updateDesign(
  designId: string,
  payload: Omit<DesignSavePayload, 'assets' | 'action' | 'designId'>,
  scope?: DesignOperationScope,
) {
  const response = await apiClient.patch(`/designs/${designId}`, {
    ...buildMetadata({
      ...payload,
      assets: [],
      action: 'draft',
    }),
    minPrice: payload.minPrice,
    maxPrice: payload.maxPrice,
    draftSessionToken: payload.draftSessionToken,
    draftVersion: payload.draftVersion,
  }, scope?.());
  return unwrapData<unknown>(response.data);
}

export async function initializeExistingDesignMediaUploads(
  designId: string,
  assets: MobileDesignAsset[],
  scope?: DesignOperationScope,
  manifestEdit?:NativeDesignMediaEdit,
): Promise<InitializeDesignResponse> {
  const response = await apiClient.post(`/designs/${designId}/media/initialize`, {
    ...(manifestEdit?{manifestEdit}:{}),
    files: assets.map((asset) => ({
      name: asset.fileName,
      type: asset.mimeType,
      size: asset.fileSize,
      viewSlot: toBackendMediaViewSlot(asset.viewSlot),
    })),
  }, scope?.());
  return unwrapData<InitializeDesignResponse>(response.data);
}

export async function finalizeExistingDesign(
  designId: string,
  payload: Omit<DesignSavePayload, 'designId'>,
  completions: UploadCompletion[],
  cover: { coverMediaId?: string; coverIndex?: number } = {},
  scope?: DesignOperationScope,
  mediaManifest?:NativeDesignMediaManifest,
) {
  const idempotencyKey = createIdempotencyKey();
  const response = await retryUploadCompletion(() => apiClient.post(
    `/designs/${designId}/finalize`,
    {
      completions,
      shouldPublish: payload.action === 'publish',
      action: payload.action,
      designMetadata: buildMetadata(payload),
      ...(mediaManifest?{mediaManifest}:{}),
      ...cover,
      draftSessionToken: payload.draftSessionToken,
      draftVersion: payload.draftVersion,
    },
    {
      ...scope?.(),
      headers: { 'Idempotency-Key': idempotencyKey },
    },
  ));

  return normalizeDetail(response.data);
}

export async function acknowledgeContentPolicy(scope?: DesignOperationScope) {
  const legalAcceptances = await getRequiredLegalAcceptances(
    LEGAL_CONTENT_PUBLISH_DOCUMENT_KEYS,
  );
  await apiClient.post('/store/content-policy/acknowledge', {
    legalAcceptances,
  }, scope?.());
}

export async function reorderDesignMedia(designId: string, mediaIds: string[], scope?: DesignOperationScope) {
  const response = await apiClient.patch(`/designs/${designId}/reorder-media`, {
    items: mediaIds.map((mediaId, orderIndex) => ({
      mediaId,
      orderIndex,
    })),
  }, scope?.());
  return unwrapData<unknown>(response.data);
}

export async function deleteDesignMedia(designId: string, mediaId: string, scope?: DesignOperationScope) {
  await apiClient.delete(`/designs/${designId}/media/${mediaId}`, scope?.());
}

export async function deleteDesign(designId: string) {
  await apiClient.delete(`/designs/${designId}`);
}

/**
 * Photos in flight at once. They used to upload strictly one after another —
 * a design needs at least four required views, so publishing waited out four
 * or more full round trips to the bucket back to back. Each upload is its own
 * XHR with no shared state, so three run side by side; more would mostly
 * split the same phone uplink without finishing sooner.
 */
const DESIGN_UPLOAD_CONCURRENCY = 3;

async function uploadDesignAssetsConcurrently(
  uploads: PresignedUpload[],
  assets: MobileDesignAsset[],
  onAssetDone: (doneCount: number, total: number) => void,
  scope: DesignOperationScope,
): Promise<UploadCompletion[]> {
  // A partial or extra response is not an upload plan. Preserve exact paired
  // completion order; never silently drop a file or asset.
  if(uploads.length!==assets.length)throw new Error('Incomplete upload instructions. No design media was finalized.');
  const pairs=uploads.map((upload,index)=>({upload,asset:assets[index]}));
  const completions = new Array<UploadCompletion>(pairs.length);
  let nextIndex = 0;
  let doneCount = 0;
  let stopped = false;
  const runLane = async () => {
    while (!stopped && nextIndex < pairs.length) {
      const index = nextIndex;
      nextIndex += 1;
      scope();
      completions[index] = await uploadDesignAsset(pairs[index].upload, pairs[index].asset);
      scope();
      doneCount += 1;
      onAssetDone(doneCount, pairs.length);
    }
  };
  const settled = await Promise.allSettled(
    Array.from({ length: Math.min(DESIGN_UPLOAD_CONCURRENCY, pairs.length) }, async () => {
      try { await runLane(); }
      catch (error) { stopped = true; throw error; }
    }),
  );
  const failed = settled.find((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (failed) throw failed.reason;
  return completions;
}

function selectDesignCover(assets: DesignEditorAsset[], uploads: PresignedUpload[], selectedId?: string) {
  const asset = assets.find((entry) => entry.id === selectedId);
  if (asset?.existingMediaId) return { coverMediaId: asset.existingMediaId };
  const upload = uploads[assets.filter((entry) => !entry.existingMediaId).findIndex((entry) => entry.id === selectedId)];
  return typeof upload?.orderIndex === 'number' ? { coverIndex: upload.orderIndex } : {};
}

export type NativeDesignMediaEdit={baseMediaIds:string[];retainedMediaIds:string[];draftVersion:number;draftSessionToken:string};
export type NativeDesignMediaManifest={mode?:'EMPTY_DRAFT_METADATA_ONLY';baseMediaIds:string[];items:Array<{mediaId?:string;uploadId?:string;viewSlot:BackendMediaViewSlot}>};
const manifestUuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
export const isManifestEditableDesignStatus=(value:unknown)=>['DRAFT','CHANGES_REQUESTED','REJECTED','FAILED'].includes(String(value??''));
const manifestChanged=()=>new Error('Design media changed. Reopen the editor before saving.');

export function prepareNativeDesignMediaEdit(payload:DesignSavePayload){
  if(!isManifestEditableDesignStatus(payload.designStatus))throw new Error('Withdraw this design from review before changing its media.');
  const base=payload.originalMediaIds;
  if(!Array.isArray(base)||base.length>DESIGN_EDITOR_MAX_MEDIA||base.some(id=>!manifestUuid(id))||new Set(base).size!==base.length||
    !Number.isSafeInteger(payload.draftVersion)||payload.draftVersion!<0||!manifestUuid(payload.draftSessionToken))throw manifestChanged();
  if(payload.assets.length>DESIGN_EDITOR_MAX_MEDIA||new Set(payload.assets.map(asset=>asset.id)).size!==payload.assets.length)throw manifestChanged();
  const retained:string[]=[],slots=new Set<BackendMediaViewSlot>();
  for(const asset of payload.assets){
    const slot=toBackendMediaViewSlot(asset.viewSlot);
    if(slots.has(slot))throw new Error('Each design photo needs its own view slot.');
    slots.add(slot);
    if(asset.existingMediaId!==undefined){
      if(!manifestUuid(asset.existingMediaId)||!base.includes(asset.existingMediaId)||retained.includes(asset.existingMediaId))throw manifestChanged();
      retained.push(asset.existingMediaId);
    }
  }
  // B422 permits ONLY exact existing empty DRAFT metadata saves, never removal
  // of all existing media, publication, or a legacy empty finalize fallback.
  const emptyDraftMetadataOnly=payload.assets.length===0;
  if(emptyDraftMetadataOnly&&(base.length!==0||payload.designStatus!=='DRAFT'||payload.action!=='draft'||payload.coverMediaId!==undefined))
    throw new Error('Add at least one design media item before saving this existing draft.');
  const coverIndex=payload.coverMediaId?payload.assets.findIndex(asset=>asset.id===payload.coverMediaId):0;
  if(payload.assets.length&&coverIndex<0)throw new Error('The selected cover is unavailable. Choose a cover again.');
  return {edit:{baseMediaIds:[...base],retainedMediaIds:retained,draftVersion:payload.draftVersion!,draftSessionToken:payload.draftSessionToken} satisfies NativeDesignMediaEdit,coverIndex,emptyDraftMetadataOnly};
}
export function buildNativeDesignMediaManifest(assets:DesignEditorAsset[],edit:NativeDesignMediaEdit,uploads:PresignedUpload[]):NativeDesignMediaManifest{
  const local=assets.filter(asset=>!asset.existingMediaId);
  if(uploads.length!==local.length||new Set(uploads.map(upload=>upload.fileId)).size!==uploads.length||
    new Set(uploads.map(upload=>upload.expectedKey)).size!==uploads.length||uploads.some((upload,index)=>
      !manifestUuid(upload.fileId)||!upload.expectedKey||upload.method!=='PUT'||typeof upload.uploadUrl!=='string'||!/^https:\/\//i.test(upload.uploadUrl)||
      upload.viewSlot!==toBackendMediaViewSlot(local[index].viewSlot)))throw new Error('Incomplete upload instructions. Existing design media has not changed.');
  let localIndex=0;
  return {baseMediaIds:[...edit.baseMediaIds],items:assets.map(asset=>asset.existingMediaId?
    {mediaId:asset.existingMediaId,viewSlot:toBackendMediaViewSlot(asset.viewSlot)}:
    {uploadId:uploads[localIndex++].fileId,viewSlot:toBackendMediaViewSlot(asset.viewSlot)})};
}
export type NativeOpenedDesignAuthority={id:string;actorId:string;scope:number;environment:string;securityIdentity:string|null;version:number|undefined;sessionToken:string;baseMediaIds:string[];originalPrices:{minPrice?:number|null;maxPrice?:number|null}};
export type NativeCurrentDesignAuthority=Omit<NativeOpenedDesignAuthority,'originalPrices'>;
export function isNativeOpenedDesignAuthorityCurrent(opened:NativeOpenedDesignAuthority|null,current:NativeCurrentDesignAuthority){
  return !!opened&&opened.id===current.id&&opened.actorId===current.actorId&&opened.scope===current.scope&&opened.environment===current.environment&&opened.securityIdentity===current.securityIdentity&&opened.version===current.version&&opened.sessionToken===current.sessionToken&&opened.baseMediaIds.length===current.baseMediaIds.length&&opened.baseMediaIds.every((id,index)=>id===current.baseMediaIds[index]);
}
// A task snapshot is not a media authority receipt. Existing design recovery
// always reopens the current server detail, never overlays old selections.
export function designRecoveryMode(activeDesignId:string|null|undefined,recoveryTaskId:string|null|undefined){
  return recoveryTaskId?(activeDesignId?'REOPEN_CURRENT':'LOCAL_NEW_DRAFT'):'NONE';
}
// B421 exact metadata parity: omitted preserves locked counterpart, explicit
// null clears, and zero remains zero. Do not coerce absent/invalid receipts.
export type NativeManifestPrices={minPrice:number|null;maxPrice:number|null};
export function resolveNativeManifestPrices(payload:Pick<DesignSavePayload,'minPrice'|'maxPrice'>,original:Pick<DesignDetail,'minPrice'|'maxPrice'>|undefined):NativeManifestPrices{
  const valid=(value:unknown):value is number|null=>value===null||typeof value==='number'&&Number.isFinite(value)&&value>=0;
  if(!original||!valid(original.minPrice)||!valid(original.maxPrice))throw new Error('Design prices could not be verified. Reopen this design.');
  const minimum=payload.minPrice===undefined?original.minPrice:payload.minPrice;
  const maximum=payload.maxPrice===undefined?original.maxPrice:payload.maxPrice;
  if(!valid(minimum)||!valid(maximum)||(minimum!==null&&maximum!==null&&minimum>maximum))throw new Error('Enter a valid non-negative price range.');
  return {minPrice:minimum,maxPrice:maximum};
}
export function nativeManifestPriceInput(raw:string,original:number|null|undefined):number|null|undefined{
  if(!raw.trim())return original===null||original===undefined?undefined:null;
  const value=Number(raw);if(!Number.isFinite(value)||value<0)throw new Error('Enter a valid non-negative price.');
  return value===original?undefined:value;
}
const ambiguousManifestSave=()=>new Error('The design save response could not be verified. Reopen the current saved design before retrying.');
export function matchesNativeManifestOpenDetail(detail:DesignDetail,designId:string,edit:Pick<NativeDesignMediaEdit,'draftVersion'|'baseMediaIds'>){
  return detail.receiptAliasesValid&&detail.receiptId===designId&&detail.id===designId&&isManifestEditableDesignStatus(detail.receiptStatus)&&Number.isSafeInteger(edit.draftVersion)&&edit.draftVersion>=0&&detail.receiptVersion===edit.draftVersion&&detail.medias.length===edit.baseMediaIds.length&&
    detail.medias.every((row,index)=>row.receiptAliasesValid&&manifestUuid(row.receiptId)&&row.receiptId===row.id&&row.id===edit.baseMediaIds[index]&&row.receiptOrderIndex!==undefined&&
      (index===0||row.receiptOrderIndex!>detail.medias[index-1].receiptOrderIndex!||row.receiptOrderIndex===detail.medias[index-1].receiptOrderIndex&&row.id>detail.medias[index-1].id));
}
const isExactEmptyDraftMediaReceipt=(detail:DesignDetail)=>detail.receiptMediaArray===true&&detail.medias.length===0&&detail.receiptCoverMediaId===null&&detail.receiptStatus==='DRAFT';
const matchesNativeManifestFinalHeader=(detail:DesignDetail,designId:string,edit:NativeDesignMediaEdit,expectedPrices:NativeManifestPrices,action:DesignSavePayload['action'])=>
  (action==='draft'?detail.receiptStatus==='DRAFT':detail.receiptStatus==='IN_REVIEW'||detail.receiptStatus==='PUBLISHED')&&detail.receiptAliasesValid&&detail.receiptId===designId&&detail.id===designId&&detail.receiptVersion===edit.draftVersion+1&&detail.minPrice===expectedPrices.minPrice&&detail.maxPrice===expectedPrices.maxPrice;
export function assertNativeManifestFinalReceipt(detail:DesignDetail,designId:string,edit:NativeDesignMediaEdit,manifest:NativeDesignMediaManifest,coverIndex:number,expectedPrices:NativeManifestPrices,action:DesignSavePayload['action']){
  if(manifest.mode==='EMPTY_DRAFT_METADATA_ONLY'){
    if(action!=='draft'||edit.baseMediaIds.length!==0||edit.retainedMediaIds.length!==0||manifest.baseMediaIds.length!==0||manifest.items.length!==0||!matchesNativeManifestFinalHeader(detail,designId,edit,expectedPrices,action)||!isExactEmptyDraftMediaReceipt(detail))throw ambiguousManifestSave();
    return;
  }
  const rowIds=detail.medias.map(row=>row.receiptId),fileIds=detail.medias.map(row=>row.receiptFileId);
  const exact=matchesNativeManifestFinalHeader(detail,designId,edit,expectedPrices,action)&&detail.medias.length===manifest.items.length&&
    rowIds.every(manifestUuid)&&new Set(rowIds).size===rowIds.length&&fileIds.every(manifestUuid)&&new Set(fileIds).size===fileIds.length&&
    manifest.items.every((entry,index)=>{const row=detail.medias[index];return !!row&&row.receiptAliasesValid&&row.receiptId===row.id&&row.receiptOrderIndex===index&&row.receiptViewSlot===entry.viewSlot&&
      (entry.mediaId?row.id===entry.mediaId:row.receiptFileId===entry.uploadId&&!edit.baseMediaIds.includes(row.id));})&&!!detail.medias[coverIndex]&&detail.receiptCoverMediaId===detail.medias[coverIndex].receiptId&&
    detail.minPrice===expectedPrices.minPrice&&detail.maxPrice===expectedPrices.maxPrice;
  if(!exact)throw ambiguousManifestSave();
}
export function matchesNativeManifestSession(session:DraftSessionResponse,designId:string,expectedToken?:string){
  return session.hasConflict===false&&session.designId===designId&&(session.collectionId===undefined||session.collectionId===designId)&&(session.legacyCollectionId===undefined||session.legacyCollectionId===designId)&&manifestUuid(session.sessionToken)&&(!expectedToken||session.sessionToken===expectedToken);
}
async function refreshExactManifestSession(designId:string,edit:NativeDesignMediaEdit,scope:DesignOperationScope){
  scope();
  const session=await startDesignDraftSession(designId,{manifestEdit:true,existingToken:edit.draftSessionToken,forceNew:false},scope);
  scope();
  if(!matchesNativeManifestSession(session,designId,edit.draftSessionToken))throw manifestChanged();
}

export async function saveDesignEditor(
  payload: DesignSavePayload,
  onProgress?: (value: number, message: string) => void,
  onDesignCreated?: (designId: string) => void,
  initiatingScope = getApiSessionScope(),
  preparedMedia?: PreparedDesignImages,
  initiatingIdentity?:{environment:string;securityIdentity:string|null},
): Promise<{ id: string; detail: DesignDetail }> {
  try {
    return await saveDesignEditorWithMedia(payload,onProgress,onDesignCreated,initiatingScope,preparedMedia,initiatingIdentity);
  } finally {
    void preparedMedia?.dispose();
  }
}

async function saveDesignEditorWithMedia(
  payload: DesignSavePayload,
  onProgress?: (value: number, message: string) => void,
  onDesignCreated?: (designId: string) => void,
  initiatingScope = getApiSessionScope(),
  preparedMedia?: PreparedDesignImages,
  initiatingIdentity?:{environment:string;securityIdentity:string|null},
): Promise<{ id: string; detail: DesignDetail }> {
  /**
   * No silent "Untitled design" fallback.
   *
   * This substitution was how untitled drafts got saved at all: the editor let
   * an empty title through and this line invented one, so the owner's Drafts
   * list filled with identical "Untitled design" cards they could not tell
   * apart. The title is now required before Save draft is pressable; this is
   * the boundary guard that keeps any other caller from reintroducing it.
   */
  const initiatingEnvironment=initiatingIdentity?.environment??getApiEnvironmentKey();
  const initiatingSecurityIdentity=initiatingIdentity?initiatingIdentity.securityIdentity:getApiSecurityIdentity();
  const scope = (): SessionRequestConfig => {
    if (getApiSessionScope() !== initiatingScope||getApiEnvironmentKey()!==initiatingEnvironment||getApiSecurityIdentity()!==initiatingSecurityIdentity) {
      throw new Error('Your sign-in changed. Open this design again before saving.');
    }
    return { _authScope: initiatingScope };
  };
  scope();
  const trimmedTitle = payload.title.trim();
  if(payload.assets.length>DESIGN_EDITOR_MAX_MEDIA)throw new Error('Too many design media items. Remove an item before saving.');
  const existingPlan=payload.designId?prepareNativeDesignMediaEdit(payload):null;
  const openedExpectedPrices=existingPlan?resolveNativeManifestPrices(payload,payload.originalPrices):null;
  let expectedPrices=openedExpectedPrices;
  if (!trimmedTitle) {
    throw new Error('Give this design a title before saving it.');
  }

  if(existingPlan&&payload.designId){
    const current=await getDesignDetail(payload.designId,{forceRefresh:true},scope);scope();
    if(!matchesNativeManifestOpenDetail(current,payload.designId,existingPlan.edit)||existingPlan.emptyDraftMetadataOnly&&!isExactEmptyDraftMediaReceipt(current))throw manifestChanged();
    if(current.minPrice!==payload.originalPrices?.minPrice||current.maxPrice!==payload.originalPrices?.maxPrice)throw manifestChanged();
    expectedPrices=resolveNativeManifestPrices(payload,current);
  }
  if(existingPlan?.emptyDraftMetadataOnly&&payload.designId){
    const {edit,coverIndex}=existingPlan;
    // B422 performs exact session/version/owner/zero-row/null-cover validation
    // in its locked metadata transaction. Neither cover key is sent.
    await refreshExactManifestSession(payload.designId,edit,scope);
    const manifest:NativeDesignMediaManifest={mode:'EMPTY_DRAFT_METADATA_ONLY',baseMediaIds:[],items:[]};
    onProgress?.(0.7,'Saving draft...');
    const detail=await finalizeExistingDesign(payload.designId,{...payload,title:trimmedTitle,draftVersion:edit.draftVersion,draftSessionToken:edit.draftSessionToken},[],{},scope,manifest);
    try{scope();}catch{throw ambiguousManifestSave();}
    assertNativeManifestFinalReceipt(detail,payload.designId,edit,manifest,coverIndex,expectedPrices!,'draft');
    onProgress?.(1,'Draft saved.');
    return {id:payload.designId,detail};
  }
  // Two network round trips that depend on nothing below, so they start now
  // and overlap image compression instead of following it. The no-op catch
  // only keeps an early failure from surfacing as an unhandled rejection
  // before it is awaited; the await below still throws it.
  const policyAcknowledged = payload.action === 'publish' ? acknowledgeContentPolicy(scope) : null;
  policyAcknowledged?.catch(() => undefined);

  onProgress?.(0.05, 'Preparing media...');
  const processedFilteredAssets = await Promise.all(
    payload.assets.map(async (asset) => {
      if (asset.mediaKind === 'video' || asset.existingMediaId) return asset;
      try {
        const warmed = await preparedMedia?.get(designMediaPreparationKey(asset,initiatingScope));
        scope();
        const compressed = warmed ?? await compressPickedImage(
          asset.uri,
          asset.width ?? 0,
          asset.height ?? 0,
          asset.fileName,
          'designMedia',
          { mimeType: asset.mimeType, fileSize: asset.fileSize },
        );
        scope();
        return {
          ...asset,
          uri: compressed.uri,
          width: compressed.width,
          height: compressed.height,
          mimeType: compressed.mimeType,
          fileName: compressed.fileName,
          // Validate measured output bytes; keep original bytes on fallback.
          fileSize: compressed.fileSize ?? (compressed.compressed ? 0 : asset.fileSize),
        };
      } catch {
        return asset; // Fallback to original
      }
    })
  );

  const localAssets = processedFilteredAssets.filter((asset) => !asset.existingMediaId);
  const existingMediaIds = processedFilteredAssets
    .map((asset) => asset.existingMediaId)
    .filter((asset): asset is string => Boolean(asset));
    
  assertValidPickedUploadAssets(localAssets, MOBILE_UPLOAD_POLICIES.designMedia, {
    existingCount: existingMediaIds.length,
    maxFiles: DESIGN_EDITOR_MAX_MEDIA,
  });

  await policyAcknowledged;

  if (!payload.designId) {
    onProgress?.(0.1, 'Creating design draft...');
    const initialized = await initializeNewDesignUploads({
      ...payload,
      title: trimmedTitle,
      assets: processedFilteredAssets,
      action: 'draft', // FORCE draft on initialize, only finalize can publish
    }, scope);
    scope();
    const designId = resolveDesignIdFromInitializeResponse(initialized);

    if (!designId) {
      throw new Error('The design draft could not be created.');
    }
    onDesignCreated?.(designId);

    const uploads = Array.isArray(initialized.uploads) ? initialized.uploads : [];

    // Custom-order setup needs only the design id, so it runs alongside the
    // uploads rather than after them. It still completes before finalize.
    const customOrderReady =
      payload.action === 'publish'
        ? ensureDesignCustomOrderConfiguration(designId, payload, scope)
        : null;
    customOrderReady?.catch(() => undefined);

    onProgress?.(0.2, uploads.length > 1 ? `Uploading ${uploads.length} photos...` : 'Uploading media...');
    const completions = await uploadDesignAssetsConcurrently(
      uploads,
      processedFilteredAssets,
      (done, total) => {
        onProgress?.(
          0.2 + (done / Math.max(total, 1)) * 0.55,
          total > 1 ? `Uploaded ${done} of ${total}...` : 'Uploading media...',
        );
      },
      scope,
    );

    if (customOrderReady) {
      onProgress?.(0.78, 'Preparing custom orders...');
      await customOrderReady;
    }

    onProgress?.(0.82, payload.action === 'publish' ? 'Publishing design...' : 'Saving draft...');
    const detail = await finalizeExistingDesign(
      designId,
      {
        ...payload,
        title: trimmedTitle,
        assets: processedFilteredAssets,
      },
      completions,
      selectDesignCover(processedFilteredAssets, uploads, payload.coverMediaId),
      scope,
    );
    scope();
    onProgress?.(1, payload.action === 'publish' ? 'Design published.' : 'Draft saved.');
    return { id: designId, detail };
  }

  // B420 is authoritative for existing media. No metadata PATCH, DELETE or
  // reorder fallback occurs before/after its one exact session/version-bound
  // atomic finalize. A failed upload leaves every prior media reference intact.
  const {edit,coverIndex}=existingPlan!;
  await refreshExactManifestSession(payload.designId,edit,scope);
  const initialized=localAssets.length?
    await initializeExistingDesignMediaUploads(payload.designId,localAssets,scope,edit):
    {designId:payload.designId,uploads:[]};
  scope();
  if(resolveDesignIdFromInitializeResponse(initialized)!==payload.designId)throw manifestChanged();
  const uploads=Array.isArray(initialized.uploads)?initialized.uploads:[];
  const mediaManifest=buildNativeDesignMediaManifest(processedFilteredAssets,edit,uploads);
  if(uploads.length)onProgress?.(0.24,uploads.length>1?`Uploading ${uploads.length} photos...`:'Uploading media...');
  const completions=await uploadDesignAssetsConcurrently(uploads,localAssets,(done,total)=>{
    onProgress?.(0.24+(done/Math.max(total,1))*0.36,total>1?`Uploaded ${done} of ${total}...`:'Uploading media...');
  },scope);
  // Separate existing publication prerequisite, NOT part of the media
  // transaction. Wait until uploads succeeded before touching it. A later
  // finalize failure can leave custom-order configuration changed.
  await refreshExactManifestSession(payload.designId,edit,scope);
  if(payload.action==='publish'){
    const current=await getDesignDetail(payload.designId,{forceRefresh:true},scope);scope();
    if(!matchesNativeManifestOpenDetail(current,payload.designId,edit)||current.minPrice!==payload.originalPrices?.minPrice||current.maxPrice!==payload.originalPrices?.maxPrice)throw manifestChanged();
    onProgress?.(0.66,'Preparing custom orders...');
    await ensureDesignCustomOrderConfiguration(payload.designId,payload,scope);
    await refreshExactManifestSession(payload.designId,edit,scope);
  }
  onProgress?.(0.7,payload.action==='publish'?'Finalizing design...':'Saving draft...');
  let detail = await finalizeExistingDesign(payload.designId,{...payload,title:trimmedTitle,draftVersion:edit.draftVersion,draftSessionToken:edit.draftSessionToken},completions,{coverIndex},scope,mediaManifest);
  try{scope();}catch{throw ambiguousManifestSave();}
  // The B421 no-completion transaction returns the updated collection without
  // include:medias. Only its exact successful retained-only sparse header may
  // be followed by one authoritative fresh read, never another finalize.
  if(completions.length===0&&mediaManifest.items.every(item=>!!item.mediaId)&&detail.medias.length===0){
    if(!matchesNativeManifestFinalHeader(detail,payload.designId,edit,expectedPrices!,payload.action)||detail.receiptCoverMediaId!==mediaManifest.items[coverIndex]?.mediaId)throw ambiguousManifestSave();
    try{scope();detail=await getDesignDetail(payload.designId,{forceRefresh:true},scope);scope();}catch{throw ambiguousManifestSave();}
  }
  assertNativeManifestFinalReceipt(detail,payload.designId,edit,mediaManifest,coverIndex,expectedPrices!,payload.action);
  onProgress?.(1, payload.action === 'publish' ? 'Design published.' : 'Draft saved.');
  return { id: payload.designId, detail };
}
