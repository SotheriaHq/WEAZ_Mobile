import { useScopedMediaPicker } from '@/src/hooks/useScopedMediaPicker';
import { normalizeCategoryProposal, type CategoryProposal } from '@/src/api/CategorySuggestionsApi';
import { createDesignMediaPreparation } from './designEditorMediaPreparation';
import { getApiSessionScope,getApiEnvironmentKey,getApiSecurityIdentity } from '@/src/api/httpClient';
import {useDesignManifestBootstrapFence} from './useDesignManifestBootstrapFence';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, InteractionManager, Linking, LayoutAnimation } from 'react-native';
import { useIsFocused } from 'expo-router';
import { router } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';

import {
  getDesignDetail,
  getActiveDesignCustomConfiguration,
  deleteDesign,
  saveDesignEditor,
  startDesignDraftSession,
  isManifestEditableDesignStatus,
  resolveNativeManifestPrices,nativeManifestPriceInput,matchesNativeManifestSession,matchesNativeManifestOpenDetail,
  isNativeOpenedDesignAuthorityCurrent,designRecoveryMode,type NativeOpenedDesignAuthority,
  type DesignCustomOrderConfigurationInput,
  type DesignCustomOrderConfiguration,
  type DesignCategoryOption,
  type DesignDetail,
  type DesignEditorAsset,
  type DesignFilterSelection,
  type DraftSessionResponse,
  type FilterDimensionOption,
  type MeasurementPointOption,
} from '@/src/api/DesignApi';
import { useAuth, useAuthSession } from '@/src/auth/AuthContext';
import {
  fetchDesignCategoriesQuery,
  fetchDesignFilterDimensionsQuery,
  fetchMeasurementPointsQuery,
} from '@/src/query/bootstrapQueries';
import { queryClient } from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';
import { useToast } from '@/src/toast/ToastContext';
import {
  getSelectedFilterValueIds,
  isLegacyDiscoveryDimensionSlug,
  mapCreatorMetadataError,
} from '@/src/utils/creatorMetadata';
import { getRangeError } from '@/src/utils/rangeValidation';
import { apiClient } from '@/src/api/httpClient';
import {
  getCustomOrderLeadTimeMaxDays,
  productionLeadCapMessage,
  readCustomOrderLeadTime,
  readStoreCustomOrderCapabilities,
} from '@/src/utils/customOrderLeadTime';
import {
  consumeDesignEditorAssetBundle,
  DESIGN_EDITOR_MAX_MEDIA,
  pickDesignEditorMediaAssets,
  type MediaPermissionIssue,
} from './designEditorMediaFlow';
import {
  DESIGN_REQUIRED_MEDIA_COUNT,
  MEDIA_VIEW_SLOT_OPTIONS,
  blankZeroAmount,
  formatNaira,
  getRushFeeCap,
  getMediaViewSlotLabel,
  getMissingRequiredImageMediaSlots,
  getMissingRequiredMediaSlots,
  normalizeMediaViewSlot,
  type ContentPublicationStatus,
} from './designCreationRules';
import {
  createDesignEditorBackgroundTask,
  readDesignEditorRecoverySnapshot,
  removeDesignEditorBackgroundTask,
  updateDesignEditorBackgroundTask,
  type DesignEditorRecoverySnapshot,
} from './designEditorBackgroundTasks';
import {
  readDraftSessionToken,
  writeDraftSessionToken,
} from './designDraftSessionStore';

type Visibility = 'PUBLIC' | 'PRIVATE';
type Audience = 'MALE' | 'FEMALE' | 'EVERYBODY';
type FitPreference = 'SLIM' | 'REGULAR' | 'LOOSE' | 'OVERSIZED';
type TargetAgeGroup = 'ADULT' | 'CHILD';

type FormState = {
  title: string;
  description: string;
  tagsInput: string;
  visibility: Visibility;
  audience: Audience;
  categoryId: string;
  pendingCategoryProposal: CategoryProposal | null;
  subCategoryId: string;
  minPrice: string;
  maxPrice: string;
  productionLeadDays: string;
  buyerInstructionText: string;
  baseProductionCharge: string;
  fabricCostPerYard: string;
  deliveryMinDays: string;
  deliveryMaxDays: string;
  deliveryScope: string;
  revisionPolicy: string;
  returnPolicy: string;
  defectPolicy: string;
  fabricSourcingMode: 'BRAND_SOURCED' | 'BUYER_SUPPLIED' | 'EITHER';
  fallbackOutputYards: string;
  averageBaseYards: string;
  fitPreference: FitPreference;
  targetAgeGroup: TargetAgeGroup;
  rushEnabled: boolean;
  rushFee: string;
  rushProductionLeadDays: string;
  notes: string;
};

type SaveAction = 'draft' | 'publish';
type ContextValue = {
  booting: boolean;
  loadingError: string | null;
  draftConflict: DraftSessionResponse | null;
  categories: DesignCategoryOption[];
  filterDimensions: FilterDimensionOption[];
  measurementPoints: MeasurementPointOption[];
  customOrderConfigurations: DesignCustomOrderConfiguration[];
  selectedCustomOrderConfigurationId: string;
  form: FormState;
  /** Largest rush fee the server accepts for the current terms (null = no estimate yet). */
  rushFeeCap: number | null;
  productionLeadCap: number | null;
  storeCustomOrderLeadTime: string | null;
  storeCustomOrdersAllowed: boolean | null;
  storeRushAllowed: boolean | null;
  assets: DesignEditorAsset[];
  coverAssetId: string | null;
  filterSelection: DesignFilterSelection;
  customMeasurementKeys: string[];
  originalMediaIds: string[];
  activeDesignId: string | null;
  /** The design's publication status — CHANGES_REQUESTED drives the review feedback and "Resubmit for review". */
  activeDesignStatus: ContentPublicationStatus;
  isEditMode: boolean;
  isDraft: boolean;
  saveState: {
    action: SaveAction | null;
    progress: number;
    message: string;
  };
  permissionIssue: MediaPermissionIssue | null;
  selectedCategory: DesignCategoryOption | null;
  subCategories: DesignCategoryOption['subCategories'];
  tags: string[];
  canSaveDraft: boolean;
  canPublish: boolean;
  updateField: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  setFilterSelection: React.Dispatch<React.SetStateAction<DesignFilterSelection>>;
  toggleFilterValue: (dimensionId: string, valueId: string, isMulti: boolean) => void;
  toggleMeasurementKey: (key: string) => void;
  selectCustomOrderConfiguration: (configurationId: string) => void;
  pickMedia: (source?: 'camera' | 'library') => Promise<boolean>;
  mediaPickerReady: boolean;
  clearPermissionIssue: () => void;
  openMediaPermissionSettings: () => Promise<void>;
  removeAsset: (assetId: string) => void;
  setCoverAssetId: (assetId: string | null) => void;
  save: (action: SaveAction) => Promise<void>;
  deleteDraft: () => Promise<void>;
  retryBootstrap: () => Promise<void>;
  takeOverDraftConflict: () => Promise<void>;
};

/**
 * Custom-order values the platform falls back to.
 *
 * These are DEFAULTS, not initial values, and the difference is the whole bug.
 * Every one of them used to be seeded straight into `FormState`, so the field
 * opened already holding the value — while ALSO declaring the same string as
 * its `placeholder`. Delivery min literally rendered `value="2"` under
 * `placeholder="2"`, and the value wins, so what looked like a hint was real
 * text with the caret parked after it: typing 3 gave you 23, and the only way
 * out was backspacing first. That is the placeholder complaint, exactly.
 *
 * The fields now open EMPTY and show these as placeholders, which is what a
 * placeholder is for — it disappears the moment you type. Nothing about what
 * gets saved changes: every consumer below substitutes the same value for a
 * blank field, so a brand who leaves them alone publishes identical terms.
 */
export const DESIGN_CUSTOM_ORDER_DEFAULTS = {
  deliveryMinDays: '2',
  deliveryMaxDays: '5',
  fallbackOutputYards: '4',
  deliveryScope: 'Nigeria',
  revisionPolicy: 'One revision after delivery confirmation.',
  returnPolicy: 'Custom orders are not returnable except where required by policy.',
  defectPolicy: 'Defects and material faults are reviewed through support.',
} as const;

const INITIAL_FORM: FormState = {
  title: '',
  description: '',
  tagsInput: '',
  visibility: 'PUBLIC',
  audience: 'EVERYBODY',
  categoryId: '',
  pendingCategoryProposal: null,
  subCategoryId: '',
  minPrice: '',
  maxPrice: '',
  productionLeadDays: '',
  buyerInstructionText: '',
  baseProductionCharge: '',
  fabricCostPerYard: '',
  deliveryMinDays: '',
  deliveryMaxDays: '',
  deliveryScope: '',
  revisionPolicy: '',
  returnPolicy: '',
  defectPolicy: '',
  fabricSourcingMode: 'BRAND_SOURCED',
  fallbackOutputYards: '',
  averageBaseYards: '',
  fitPreference: 'REGULAR',
  targetAgeGroup: 'ADULT',
  rushEnabled: false,
  rushFee: '',
  rushProductionLeadDays: '',
  notes: '',
};

function restoreRecoveryForm(value: Record<string, unknown>): FormState {
  const restored = { ...INITIAL_FORM };
  (Object.keys(INITIAL_FORM) as Array<keyof FormState>).forEach((key) => {
    const candidate = value[key];
    if (typeof candidate === typeof INITIAL_FORM[key]) {
      (restored as Record<keyof FormState, unknown>)[key] = candidate;
    }
  });
  restored.pendingCategoryProposal = normalizeCategoryProposal(value.pendingCategoryProposal);
  return restored;
}

const DesignEditorContext = createContext<ContextValue | null>(null);
const DEFAULT_PRODUCTION_LEAD_DAYS = 7;
const MAX_PRODUCTION_LEAD_DAYS = 7;
const MAX_RUSH_LEAD_DAYS = 3;

function parseTags(input: string): string[] {
  const tags = input
    .split(',')
    .map((value) => value.trim().replace(/^#/, ''))
    .filter(Boolean);
  return Array.from(new Set(tags)).slice(0, 10);
}

function syncFormFromDetail(detail: DesignDetail): FormState {
  return {
    title: detail.title ?? '',
    description: detail.description ?? '',
    tagsInput: Array.isArray(detail.tags) ? detail.tags.join(', ') : '',
    visibility: detail.visibility,
    audience: detail.type,
    categoryId: detail.categoryId ?? '',
    pendingCategoryProposal: detail.pendingCategoryProposal ?? null,
    subCategoryId: detail.subCategoryId ?? '',
    // For manifest price parity, displayed zero is distinct from blank/null.
    // Clearing a stored zero is an explicit null edit; leaving '0' omits it.
    minPrice: typeof detail.minPrice === 'number' ? String(detail.minPrice) : '',
    maxPrice: typeof detail.maxPrice === 'number' ? String(detail.maxPrice) : '',
    productionLeadDays: '',
    buyerInstructionText: '',
    baseProductionCharge: '',
    fabricCostPerYard: '',
    deliveryMinDays: '',
    deliveryMaxDays: '',
    deliveryScope: '',
    revisionPolicy: '',
    returnPolicy: '',
    defectPolicy: '',
    fabricSourcingMode: 'BRAND_SOURCED',
    fallbackOutputYards: '',
    averageBaseYards: '',
    fitPreference: detail.fitPreference ?? 'REGULAR',
    targetAgeGroup: detail.targetAgeGroup ?? 'ADULT',
    rushEnabled: false,
    rushFee: '',
    rushProductionLeadDays: '',
    notes: '',
  };
}

function syncAssetsFromDetail(detail: DesignDetail): DesignEditorAsset[] {
  return detail.medias.map((media, index) => ({
    id: media.id || `existing-${index}`,
    uri: media.previewUrl ?? media.url ?? '',
    mimeType: media.mediaType === 'video' ? 'video/mp4' : 'image/jpeg',
    fileName: `${media.mediaType}-${index + 1}`,
    fileSize: 0,
    mediaKind: media.mediaType,
    existingMediaId: media.id,
    remoteFileId: media.fileId ?? null,
    remoteUrl: media.previewUrl ?? media.url ?? null,
    aspectRatio: media.aspectRatio ?? null,
    viewSlot:
      normalizeMediaViewSlot(media.viewSlot) ??
      MEDIA_VIEW_SLOT_OPTIONS[index]?.value ??
      MEDIA_VIEW_SLOT_OPTIONS[MEDIA_VIEW_SLOT_OPTIONS.length - 1].value,
  }));
}

function measurementGenderForAudience(audience: Audience): 'MEN' | 'WOMEN' | 'UNISEX' | undefined {
  if (audience === 'MALE') return 'MEN';
  if (audience === 'FEMALE') return 'WOMEN';
  return undefined;
}

function hasMeaningfulDraftContent(form: FormState, tags: string[], filterSelection: DesignFilterSelection) {
  if (form.title.trim().length > 0) return true;
  if (form.description.trim().length > 0) return true;
  if (tags.length > 0) return true;
  if (Boolean(form.categoryId) || Boolean(form.subCategoryId) || Boolean(form.pendingCategoryProposal)) return true;
  if (form.minPrice.trim().length > 0 || form.maxPrice.trim().length > 0) return true;
  if (form.visibility !== 'PUBLIC') return true;
  if (form.audience !== 'EVERYBODY') return true;
  if (form.productionLeadDays.trim().length > 0) return true;
  if (form.buyerInstructionText.trim().length > 0) return true;
  if (form.baseProductionCharge.trim().length > 0) return true;
  if (form.fabricCostPerYard.trim().length > 0) return true;
  if (form.fitPreference !== 'REGULAR') return true;
  if (form.targetAgeGroup !== 'ADULT') return true;
  return Object.values(filterSelection).some((values) => values.length > 0);
}

function getCustomOrderProductionValidationMessage(
  form: FormState,
  productionLeadCap: number | null,
  storeLeadTime: string | null,
): string | null {
  const productionLeadDays = form.productionLeadDays.trim()
    ? Number(form.productionLeadDays)
    : productionLeadCap ?? DEFAULT_PRODUCTION_LEAD_DAYS;

  if (
    !Number.isInteger(productionLeadDays) ||
    productionLeadDays < 1 ||
    productionLeadDays > MAX_PRODUCTION_LEAD_DAYS
  ) {
    return 'Set standard production time between 1 and 7 days.';
  }
  if (productionLeadCap != null && productionLeadDays > productionLeadCap) {
    return productionLeadCapMessage(productionLeadCap, storeLeadTime);
  }

  return null;
}

// Mirrors the backend custom-order rush rules so the creator gets clear inline
// guidance instead of a raw 400 from POST /custom-order-configurations. Returns
// null when rush is disabled (rush fields are then ignored).
function getCustomOrderRushValidationMessage(
  form: FormState,
  rushFeeCap: number | null,
  productionLeadCap: number | null,
): string | null {
  if (!form.rushEnabled) return null;

  const rushFee = Number(form.rushFee);
  if (!form.rushFee.trim() || !Number.isFinite(rushFee) || rushFee <= 0) {
    return 'Add a rush fee greater than 0, or turn off rush orders.';
  }
  if (rushFeeCap != null && rushFee > rushFeeCap) {
    return `Rush fee can be at most ${formatNaira(rushFeeCap)} (70% of the outfit estimate before delivery).`;
  }

  const rushLeadDays = Number(form.rushProductionLeadDays);
  if (
    !form.rushProductionLeadDays.trim() ||
    !Number.isInteger(rushLeadDays) ||
    rushLeadDays < 1 ||
    rushLeadDays > MAX_RUSH_LEAD_DAYS
  ) {
    return 'Set rush production lead time between 1 and 3 days (72 hours max).';
  }

  const standardLeadDays = form.productionLeadDays.trim()
    ? Number(form.productionLeadDays)
    : productionLeadCap ?? DEFAULT_PRODUCTION_LEAD_DAYS;
  if (rushLeadDays >= standardLeadDays) {
    return 'Rush production lead time must be shorter than the standard production lead time.';
  }

  return null;
}

// Phase 2B: delivery/production range is locked to 1-7 days (web/native/backend
// must agree). Mirrors the backend custom-order-configurations guardrails.
function getCustomOrderDeliveryValidationMessage(form: FormState): string | null {
  // Blank means "use the default", not "invalid" — the fields show the default
  // as their placeholder now, so leaving one alone is a deliberate choice.
  const min = Number(
    form.deliveryMinDays.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.deliveryMinDays,
  );
  const max = Number(
    form.deliveryMaxDays.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.deliveryMaxDays,
  );
  const isValidDay = (value: number) =>
    Number.isInteger(value) && value >= 1 && value <= 7;

  if (!isValidDay(min)) {
    return 'Set the minimum delivery time between 1 and 7 days.';
  }
  if (!isValidDay(max)) {
    return 'Set the maximum delivery time between 1 and 7 days.';
  }
  return getRangeError(min, max, { label: 'delivery time', unit: 'days' }).summary;
}

// Phase 2B: enforce minPrice <= maxPrice before Preview so the creator never
// hits a backend PRICE_RANGE_INVALID at submit time.
function getPriceRangeValidationMessage(form: FormState): string | null {
  return getRangeError(form.minPrice, form.maxPrice, { label: 'price' }).summary;
}

function getPublishValidationMessage({
  assets,
  form,
  tags,
  filterValueIds,
  customMeasurementKeys,
  rushFeeCap,
  productionLeadCap,
  storeLeadTime,
}: {
  assets: DesignEditorAsset[];
  form: FormState;
  tags: string[];
  filterValueIds: string[];
  customMeasurementKeys: string[];
  rushFeeCap: number | null;
  productionLeadCap: number | null;
  storeLeadTime: string | null;
}) {
  const missingRequiredSlots = getMissingRequiredMediaSlots(assets);
  const missingRequiredImageSlots = getMissingRequiredImageMediaSlots(assets);
  if (assets.length === 0) return 'Add Front, Back, Left Side, and Right Side media before previewing.';
  if (missingRequiredSlots.length > 0) {
    return `Add ${missingRequiredSlots.map(getMediaViewSlotLabel).join(', ')} media before previewing.`;
  }
  if (missingRequiredImageSlots.length > 0) {
    return `${missingRequiredImageSlots.map(getMediaViewSlotLabel).join(', ')} must be image uploads before previewing. Replace videos or unsupported files in those views.`;
  }
  if (assets.length < DESIGN_REQUIRED_MEDIA_COUNT) return 'Add Front, Back, Left Side, and Right Side media before previewing.';
  if (assets.length > DESIGN_EDITOR_MAX_MEDIA) return 'Remove extra media before previewing.';
  if (form.title.trim().length === 0) return 'Add a title before previewing.';
  const hasPendingPair = Boolean(form.pendingCategoryProposal?.garmentTypeName && form.pendingCategoryProposal.status !== 'REJECTED');
  if (!form.categoryId && !hasPendingPair) return 'Choose what this item is, or propose a category and garment type.';
  if (!form.subCategoryId && !hasPendingPair) return 'Choose a garment type.';
  if (!form.audience) return 'Choose who this item is for.';
  if (!form.targetAgeGroup) return 'Choose an age group.';
  if (filterValueIds.length === 0) return 'Add at least one style detail.';
  if (tags.length === 0) return 'Add at least one hashtag.';
  const priceRangeMessage = getPriceRangeValidationMessage(form);
  if (priceRangeMessage) return priceRangeMessage;
  if (customMeasurementKeys.length === 0) return 'Choose required custom-order fields.';
  // `fallbackOutputYards` is intentionally absent: it has a platform default
  // and shows it as a placeholder, so blank is a valid answer.
  if (!form.baseProductionCharge.trim() || !form.fabricCostPerYard.trim()) {
    return 'Add custom-order pricing before previewing.';
  }
  const productionMessage = getCustomOrderProductionValidationMessage(form, productionLeadCap, storeLeadTime);
  if (productionMessage) return productionMessage;
  const deliveryMessage = getCustomOrderDeliveryValidationMessage(form);
  if (deliveryMessage) return deliveryMessage;
  const rushMessage = getCustomOrderRushValidationMessage(form, rushFeeCap, productionLeadCap);
  if (rushMessage) return rushMessage;
  return null;
}

// Generic technical/transport noise that must never reach the user. Field-level
// validation text (e.g. "categoryId should not be empty") is intentionally NOT
// listed here so mapCreatorMetadataError can still turn it into friendly guidance.
const TECHNICAL_ERROR_NOISE = [
  'network',
  'formdata',
  'timeout',
  'unsupported',
  'json',
  'axios',
  'request failed',
  'status code',
  'validation failed',
  'internal server error',
  'native module',
  'undefined is not',
  'is not a function',
  'cannot read',
  'null is not',
  'socket',
  'econn',
];

function isTechnicalErrorNoise(message: string) {
  const normalized = message.toLowerCase();
  return TECHNICAL_ERROR_NOISE.some((keyword) => normalized.includes(keyword));
}

function extractApiErrorMessage(error: any, fallback: string) {
  const responseData = error?.response?.data;
  const responseMessage = responseData?.message;

  let candidate: string | null = null;
  if (Array.isArray(responseMessage)) {
    candidate = responseMessage.join(', ');
  } else if (typeof responseMessage === 'string') {
    candidate = responseMessage;
  } else if (
    responseMessage &&
    typeof responseMessage === 'object' &&
    typeof responseMessage.message === 'string'
  ) {
    candidate = responseMessage.message;
  } else if (typeof responseData?.error === 'string') {
    candidate = responseData.error;
  } else if (error instanceof Error && error.message) {
    candidate = error.message;
  }

  // Any transport/runtime noise (Axios, FormData, native module, undefined-is-not-
  // a-function, generic "Validation failed", etc.) is replaced by the safe fallback.
  if (!candidate || isTechnicalErrorNoise(candidate)) {
    return fallback;
  }
  return candidate;
}

export function DesignEditorProvider({
  designId,
  assetHandoffToken,
  recoveryTaskId,
  children,
}: {
  designId?: string;
  assetHandoffToken?: string;
  recoveryTaskId?: string;
  children: React.ReactNode;
}) {
  const toast = useToast();
  const { user } = useAuth();
  const { hasActiveBrandMembership, userEmailVerified } = useAuthSession();
  const [booting, setBooting] = useState(true);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [draftConflict, setDraftConflict] = useState<DraftSessionResponse | null>(null);
  // Seed metadata from the React Query cache so reopening the creator paints the
  // option lists instantly while the cached fetchers revalidate in the background.
  const [categories, setCategories] = useState<DesignCategoryOption[]>(
    () => queryClient.getQueryData<DesignCategoryOption[]>(queryKeys.categories.designCategories()) ?? [],
  );
  const [filterDimensions, setFilterDimensions] = useState<FilterDimensionOption[]>(() =>
    (queryClient.getQueryData<FilterDimensionOption[]>(queryKeys.categories.filters('design-dimensions')) ?? [])
      .filter((dimension) => (dimension.appliesTo.includes('DESIGN') || dimension.appliesTo.includes('COLLECTION')) && !isLegacyDiscoveryDimensionSlug(dimension.slug)),
  );
  const [measurementPoints, setMeasurementPoints] = useState<MeasurementPointOption[]>([]);
  const [customOrderConfigurations, setCustomOrderConfigurations] = useState<DesignCustomOrderConfiguration[]>([]);
  const [selectedCustomOrderConfigurationId, setSelectedCustomOrderConfigurationId] = useState('');
  const [loadedRules, setLoadedRules] = useState<DesignCustomOrderConfiguration['rules'] | null>(null);
  const [loadedSizeExtraYards, setLoadedSizeExtraYards] = useState<any[] | null>(null);
  const [loadedFabricRuleBasisId, setLoadedFabricRuleBasisId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [storeCustomOrderLeadTime, setStoreCustomOrderLeadTime] = useState<string | null>(null);
  const [storeCapabilities, setStoreCapabilities] = useState<{ customOrdersAllowed: boolean; rushAllowed: boolean } | null>(null);
  const storeCustomOrdersAllowed = storeCapabilities?.customOrdersAllowed ?? null;
  const storeRushAllowed = storeCapabilities?.rushAllowed ?? null;
  const productionLeadCap = getCustomOrderLeadTimeMaxDays(storeCustomOrderLeadTime);
  useEffect(() => {
    let cancelled = false;
    setStoreCapabilities(null);
    apiClient
      .get('/store/policies')
      .then((response) => {
        if (cancelled) return;
        const payload = response.data && typeof response.data === 'object' && 'data' in response.data
          ? (response.data as { data: unknown }).data
          : response.data;
        setStoreCustomOrderLeadTime(readCustomOrderLeadTime(payload));
        setStoreCapabilities(readStoreCustomOrderCapabilities(payload));
      })
      .catch(() => {
        if (!cancelled) { setStoreCustomOrderLeadTime(null); setStoreCapabilities(null); }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  // The server's rush cap for the CURRENT terms: base charge + largest rule
  // yardage x fabric/yd (the fallback rule uses the form value or its default).
  const rushFeeCap = useMemo(
    () =>
      getRushFeeCap({
        baseProductionCharge: form.baseProductionCharge,
        fabricCostPerYard: form.fabricCostPerYard,
        outputYards: [
          form.fallbackOutputYards.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.fallbackOutputYards,
          ...(loadedRules ?? []).filter((rule) => !rule.isFallback).map((rule) => rule.outputYards),
        ],
      }),
    [form.baseProductionCharge, form.fabricCostPerYard, form.fallbackOutputYards, loadedRules],
  );

  // Eagerly consume staged assets so they are instantly visible during the route transition,
  // instead of waiting for categories/metadata to load.
  const initialStagedAssets = useMemo(() => {
    const token = assetHandoffToken?.trim();
    if (!designId && token) {
      return consumeDesignEditorAssetBundle(token);
    }
    return null;
  }, [assetHandoffToken, designId]);

  const [assets, setAssets] = useState<DesignEditorAsset[]>(() => {
    if (initialStagedAssets?.length) {
      return initialStagedAssets.slice(0, DESIGN_EDITOR_MAX_MEDIA);
    }
    return [];
  });

  const editorFocused = useIsFocused();
  const mediaPreparation = useMemo(() => createDesignMediaPreparation({
    currentScope: getApiSessionScope,
    mayStart: () => AppState.currentState === 'active',
    schedule: (start) => {
      let nextFrame: number | null = null;
      let interaction: ReturnType<typeof InteractionManager.runAfterInteractions> | null = null;
      const frame=requestAnimationFrame(()=>{
        nextFrame=requestAnimationFrame(()=>{interaction=InteractionManager.runAfterInteractions(start);});
      });
      return {cancel:()=>{cancelAnimationFrame(frame);if(nextFrame!==null)cancelAnimationFrame(nextFrame);interaction?.cancel();}};
    },
  }), []);
  const preparationScope = getApiSessionScope();
  useEffect(() => {
    if (!editorFocused || !user?.id) {
      mediaPreparation.invalidate();
      return;
    }
    mediaPreparation.update(assets,preparationScope);
    if (AppState.currentState === 'active') mediaPreparation.resume();
    const subscription=AppState.addEventListener('change',state=>{
      if(state==='active') mediaPreparation.resume();
      else mediaPreparation.pause();
    });
    const memoryWarning=AppState.addEventListener('memoryWarning',()=>mediaPreparation.invalidate());
    return ()=>{subscription.remove();memoryWarning.remove();mediaPreparation.pause();};
  }, [assets, editorFocused, mediaPreparation, preparationScope, user?.id]);
  useEffect(()=>()=>mediaPreparation.invalidate(),[mediaPreparation]);

  const [coverAssetId, setCoverAssetIdState] = useState<string | null>(() => {
    if (initialStagedAssets?.length) {
      return initialStagedAssets[0]?.id ?? null;
    }
    return null;
  });
  const [filterSelection, setFilterSelection] = useState<DesignFilterSelection>({});
  const [customMeasurementKeys, setCustomMeasurementKeys] = useState<string[]>([]);
  const [originalMediaIds, setOriginalMediaIds] = useState<string[]>([]);
  const [activeDesignId, setActiveDesignId] = useState<string | null>(designId ?? null);
  const [activeDesignStatus, setActiveDesignStatus] = useState<ContentPublicationStatus>('DRAFT');
  const beginBootstrapFence=useDesignManifestBootstrapFence(activeDesignId,user?.id??null);
  const [draftSessionToken, setDraftSessionToken] = useState<string | undefined>(undefined);
  const [draftVersion, setDraftVersion] = useState<number | undefined>(undefined);
  const openedManifestAuthorityRef=useRef<NativeOpenedDesignAuthority|null>(null);
  const [saveAction, setSaveAction] = useState<SaveAction | null>(null);
  const [saveProgress, setSaveProgress] = useState(0);
  const [saveMessage, setSaveMessage] = useState('');
  const [permissionIssue, setPermissionIssue] = useState<MediaPermissionIssue | null>(null);

  const bootstrappedRef = useRef(false);
  const measurementRequestRef = useRef(0);
  const mountedRef = useRef(true);
  const isSavingRef = useRef(false);
  const lastAutoBaseChargeRef = useRef('');
  const savedRushEnabledRef = useRef(false);
  // Tracks the last measurement-point gender we requested so the bootstrap call
  // and the audience-change effect never fire a duplicate request for the same
  // gender during creator bootstrapping.
  const lastMeasurementGenderRef = useRef<string | null>(null);
  const normalizedAssetHandoffToken = assetHandoffToken?.trim() || undefined;
  const normalizedRecoveryTaskId = recoveryTaskId?.trim() || undefined;
  const { pick: pickScoped, ready: mediaPickerReady } = useScopedMediaPicker({ actorId: user?.id, flowId: 'design-editor',
    subjectId: activeDesignId ?? normalizedRecoveryTaskId }, setPermissionIssue);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hydrateFromDetail = useCallback((detail: DesignDetail) => {
    setForm(syncFormFromDetail(detail));
    setFilterSelection(detail.filterSelection ?? {});
    setCustomMeasurementKeys(detail.customMeasurementKeys ?? []);
    setAssets(syncAssetsFromDetail(detail));
    setCoverAssetIdState(detail.coverMediaId ?? null);
    setOriginalMediaIds(detail.medias.map((media) => media.id));
    setDraftVersion(detail.receiptVersion);
    setActiveDesignId(detail.id);
    setActiveDesignStatus(detail.status);
  }, []);

  const hydrateFromRecoverySnapshot = useCallback((snapshot: DesignEditorRecoverySnapshot) => {
    const recoveredForm = restoreRecoveryForm(snapshot.form);
    const recoveredAssets = Array.isArray(snapshot.assets)
      ? snapshot.assets.slice(0, DESIGN_EDITOR_MAX_MEDIA)
      : [];
    const recoveredAssetIds = new Set(recoveredAssets.map((asset) => asset.id));

    setForm(recoveredForm);
    setFilterSelection(snapshot.filterSelection ?? {});
    setCustomMeasurementKeys(
      Array.isArray(snapshot.customMeasurementKeys) ? snapshot.customMeasurementKeys : [],
    );
    setAssets(recoveredAssets);
    setCoverAssetIdState(
      snapshot.coverAssetId && recoveredAssetIds.has(snapshot.coverAssetId)
        ? snapshot.coverAssetId
        : recoveredAssets[0]?.id ?? null,
    );
    setOriginalMediaIds(
      Array.isArray(snapshot.originalMediaIds) ? snapshot.originalMediaIds : [],
    );
    setSelectedCustomOrderConfigurationId(snapshot.selectedCustomOrderConfigurationId ?? '');
    setDraftVersion(snapshot.draftVersion);
    return recoveredForm;
  }, []);

  const loadMeasurementPoints = useCallback(async (audience: Audience) => {
    const gender = measurementGenderForAudience(audience);
    const genderKey = gender ?? 'all';
    // Skip duplicate requests for the same resolved gender (e.g. the audience
    // effect firing right after bootstrap already loaded the same gender).
    if (lastMeasurementGenderRef.current === genderKey) {
      return;
    }
    lastMeasurementGenderRef.current = genderKey;
    const requestId = ++measurementRequestRef.current;

    // Paint cached measurement points immediately if present.
    const cached = queryClient.getQueryData<MeasurementPointOption[]>(
      queryKeys.measurementPoints.byGender(gender ?? null),
    );
    setMeasurementPoints(cached ?? []);

    try {
      const points = await fetchMeasurementPointsQuery(gender);
      if (mountedRef.current && requestId === measurementRequestRef.current) setMeasurementPoints(points);
    } catch {
      if (mountedRef.current && requestId === measurementRequestRef.current) {
        lastMeasurementGenderRef.current = null;
        if (!cached) setMeasurementPoints([]);
      }
    }
  }, []);

  const loadBootstrap = useCallback(
    async (forceTakeOver = false) => {
      openedManifestAuthorityRef.current=null;
      const bootScope=getApiSessionScope(),bootEnvironment=getApiEnvironmentKey(),bootIdentity=getApiSecurityIdentity();
      const bootCurrent=beginBootstrapFence({scope:bootScope,environment:bootEnvironment,securityIdentity:bootIdentity},()=>({scope:getApiSessionScope(),environment:getApiEnvironmentKey(),securityIdentity:getApiSecurityIdentity()}));
      const currentBoot=()=>mountedRef.current&&bootCurrent();
      const bootRequestScope=()=>{if(!currentBoot())throw new Error('Your sign-in changed. Reopen this design.');return {_authScope:bootScope};};
      setBooting(true);
      setLoadingError(null);
      const metadataTask = Promise.allSettled([
        fetchDesignCategoriesQuery().then((items) => { if (currentBoot()) setCategories(items); return items; }),
        fetchDesignFilterDimensionsQuery().then((items) => {
          if (currentBoot()) setFilterDimensions(items.filter((dimension) =>
            (dimension.appliesTo.includes('DESIGN') || dimension.appliesTo.includes('COLLECTION')) && !isLegacyDiscoveryDimensionSlug(dimension.slug)));
          return items;
        }),
      ]);
      // Detail hydration and taxonomy are independent network reads.
      const detailTask = activeDesignId ? getDesignDetail(activeDesignId,{forceRefresh:true},bootRequestScope) : null;
      // Attach rejection handling immediately while taxonomy is still in flight.
      void detailTask?.catch(() => undefined);
      if (!activeDesignId && !normalizedRecoveryTaskId) void loadMeasurementPoints(INITIAL_FORM.audience);
      try {
        const [categoriesResult, filtersResult] = await metadataTask;
        if(!currentBoot())return;

        const metadataWarnings: string[] = [];

        if (categoriesResult.status === 'fulfilled') {
          setCategories(categoriesResult.value);
        } else {
          metadataWarnings.push('Could not load garment categories.');
        }

        if (filtersResult.status === 'fulfilled') {
          setFilterDimensions(
            filtersResult.value.filter(
              (dimension) =>
                (dimension.appliesTo.includes('DESIGN') || dimension.appliesTo.includes('COLLECTION')) &&
                !isLegacyDiscoveryDimensionSlug(dimension.slug),
            ),
          );
        } else {
          metadataWarnings.push('Could not load style details.');
        }

        if (metadataWarnings.length > 0) {
          setLoadingError(`${metadataWarnings.join(' ')} You can still save a draft, but going live needs metadata.`);
        }

        setCustomOrderConfigurations([]);

        // Staged assets are now consumed eagerly during state initialization (see initialStagedAssets above).

        let recoveredForm: FormState | null = null;
        if (designRecoveryMode(activeDesignId,normalizedRecoveryTaskId)==='LOCAL_NEW_DRAFT' && normalizedRecoveryTaskId && user?.id) {
          const snapshot = await readDesignEditorRecoverySnapshot(
            normalizedRecoveryTaskId,
            user.id,
          );
          if (!currentBoot())return;
          if (snapshot) {
            recoveredForm = hydrateFromRecoverySnapshot(snapshot);
          } else {
            toast.error('This failed upload no longer has recoverable local data. Start a new design instead.');
          }
        }

        if (activeDesignId) {
          const detail = await detailTask!;
          if(!currentBoot())return;
          if(detail.id!==activeDesignId||detail.receiptId!==activeDesignId||!detail.receiptAliasesValid||!detail.receiptStatus)throw new Error('The current design could not be verified. Reopen the editor.');
          if(isManifestEditableDesignStatus(detail.receiptStatus)&&!matchesNativeManifestOpenDetail(detail,activeDesignId,{draftVersion:detail.receiptVersion!,baseMediaIds:detail.medias.map(media=>media.id)}))throw new Error('Design media or version could not be verified. Reopen the editor.');
          if(designRecoveryMode(activeDesignId,normalizedRecoveryTaskId)==='REOPEN_CURRENT'){
            // Do not replay an old task's local selections over a fresh server
            // design. No exact task+version+session recovery receipt exists.
            toast.info('The current saved design was reopened. Previous unsaved media selections are not replayed; select them again before saving.');
          }
          hydrateFromDetail(detail);
          const activeCustomConfiguration = await getActiveDesignCustomConfiguration(detail.id,bootRequestScope).catch(() => null);
          if(!currentBoot())return;
          savedRushEnabledRef.current = Boolean(activeCustomConfiguration?.rushEnabled);
          if (activeCustomConfiguration) {
            setSelectedCustomOrderConfigurationId(activeCustomConfiguration.id);
            setCustomMeasurementKeys(activeCustomConfiguration.resolvedRequiredMeasurementKeys);
            setForm((prev) => ({
              ...prev,
              productionLeadDays: String(activeCustomConfiguration.productionLeadDays),
              buyerInstructionText: activeCustomConfiguration.buyerInstructionText ?? '',
              baseProductionCharge: blankZeroAmount(activeCustomConfiguration.baseProductionCharge),
              fabricCostPerYard: blankZeroAmount(activeCustomConfiguration.fabricCostPerYard),
              // Restore rush terms too: reopening a draft (e.g. from Needs
              // Attention) must not silently switch rush orders off.
              rushEnabled: Boolean(activeCustomConfiguration.rushEnabled),
              rushFee: blankZeroAmount(activeCustomConfiguration.rushFee),
              rushProductionLeadDays:
                activeCustomConfiguration.rushProductionLeadDays != null
                  ? String(activeCustomConfiguration.rushProductionLeadDays)
                  : '',
              deliveryMinDays: String(activeCustomConfiguration.deliveryMinDays),
              deliveryMaxDays: String(activeCustomConfiguration.deliveryMaxDays),
              deliveryScope: activeCustomConfiguration.deliveryScope,
              revisionPolicy: activeCustomConfiguration.revisionPolicy,
              returnPolicy: activeCustomConfiguration.returnPolicy,
              defectPolicy: activeCustomConfiguration.defectPolicy,
              fabricSourcingMode:
                activeCustomConfiguration.fabricSourcingMode === 'BUYER_SUPPLIED' ||
                activeCustomConfiguration.fabricSourcingMode === 'EITHER'
                  ? activeCustomConfiguration.fabricSourcingMode
                  : 'BRAND_SOURCED',
              fallbackOutputYards:
                activeCustomConfiguration.rules.find((rule) => rule.isFallback)?.outputYards ??
                DESIGN_CUSTOM_ORDER_DEFAULTS.fallbackOutputYards,
              averageBaseYards: activeCustomConfiguration.yardProfile?.averageBaseYards != null
                ? String(activeCustomConfiguration.yardProfile.averageBaseYards)
                : '',
            }));
            setLoadedRules(activeCustomConfiguration.rules);
            setLoadedSizeExtraYards(activeCustomConfiguration.yardProfile?.sizeExtraYards ?? null);
            setLoadedFabricRuleBasisId(activeCustomConfiguration.fabricRuleBasisId ?? null);
            setCustomOrderConfigurations((prev) => {
              if (prev.some((entry) => entry.id === activeCustomConfiguration.id)) return prev;
              return [activeCustomConfiguration, ...prev];
            });
          } else {
            setSelectedCustomOrderConfigurationId('');
          }

          if (!currentBoot())return;
          if (isManifestEditableDesignStatus(detail.receiptStatus)) {
            /**
             * Resume this device's own session, and take over rather than block.
             *
             * Two things used to go wrong here. The token lived only in this
             * provider's state, so any reroute that unmounted the editor lost
             * it and the next mount asked for a session as if it were a
             * stranger — the server then found the session this same phone had
             * opened moments earlier and reported a conflict. And a conflict
             * was a dead end: it set `draftConflict`, which `save()` refuses to
             * write through, but mobile renders no take-over UI at all, so the
             * owner got "Another device still owns this draft" with nothing on
             * screen able to release it.
             *
             * The token now persists per owner+design, so ordinary
             * back-and-forth reuses the session it already holds. Anything
             * still reported as a conflict is the same account genuinely open
             * elsewhere — the owner, with the same rights to the same draft —
             * so we take the draft over and say so, instead of locking them out
             * of their own work.
             */
            const resumeToken = await readDraftSessionToken(user?.id, activeDesignId);
            if(!currentBoot())return;
            let session = await startDesignDraftSession(activeDesignId, {
              forceNew: forceTakeOver,
              manifestEdit:true,
              existingToken: resumeToken,
              deviceName: 'ARU mobile',
            },bootRequestScope);
            if(!currentBoot())return;
            if (session.hasConflict) {
              session = await startDesignDraftSession(activeDesignId, {
                forceNew: true,
                manifestEdit:true,
                deviceName: 'ARU mobile',
              },bootRequestScope);
              if(!currentBoot())return;
              toast.info('This draft was open in another session. You are editing it here now.');
            }
            if(!matchesNativeManifestSession(session,activeDesignId)||!user?.id||detail.id!==activeDesignId)throw new Error('This design editing session could not be confirmed. Reopen the editor.');
            openedManifestAuthorityRef.current={id:detail.id,actorId:user.id,scope:bootScope,environment:bootEnvironment,securityIdentity:bootIdentity,version:detail.receiptVersion,sessionToken:session.sessionToken,baseMediaIds:detail.medias.map(media=>media.id),originalPrices:{minPrice:detail.minPrice,maxPrice:detail.maxPrice}};
            setDraftConflict(null);
            setDraftSessionToken(session.sessionToken);
            void writeDraftSessionToken(user?.id, activeDesignId, session.sessionToken);
          }

          await loadMeasurementPoints(detail.type);
        } else {
          await loadMeasurementPoints(recoveredForm?.audience ?? INITIAL_FORM.audience);
        }

        bootstrappedRef.current = true;
      } catch (error: any) {
        if(!currentBoot())return;
        const message =
          typeof error?.response?.data?.message === 'string'
            ? error.response.data.message
            : error instanceof Error
              ? error.message
              : 'Could not load the mobile design studio.';
        setLoadingError(message);
      } finally {
        if(currentBoot())setBooting(false);
      }
    },
    [
      activeDesignId,
      beginBootstrapFence,
      draftSessionToken,
      hydrateFromDetail,
      hydrateFromRecoverySnapshot,
      loadMeasurementPoints,
      normalizedAssetHandoffToken,
      normalizedRecoveryTaskId,
      toast,
      user?.id,
    ],
  );

  useEffect(() => {
    if (bootstrappedRef.current) return;
    void loadBootstrap(false);
  }, [loadBootstrap]);

  useEffect(() => {
    if (!bootstrappedRef.current) return;
    void loadMeasurementPoints(form.audience);
  }, [form.audience, loadMeasurementPoints]);

  const selectedCategory = useMemo(
    () => categories.find((entry) => entry.id === form.categoryId) ?? null,
    [categories, form.categoryId],
  );

  const subCategories = selectedCategory?.subCategories ?? [];
  const tags = useMemo(() => parseTags(form.tagsInput), [form.tagsInput]);
  const activeFilterValueIdSet = useMemo(
    () => new Set(filterDimensions.flatMap((dimension) => dimension.values.map((value) => value.id))),
    [filterDimensions],
  );
  const selectedFilterValueIds = useMemo(
    () => getSelectedFilterValueIds(filterSelection).filter((valueId) => activeFilterValueIdSet.has(valueId)),
    [activeFilterValueIdSet, filterSelection],
  );
  const publishValidationMessage = useMemo(
    () =>
      storeCustomOrdersAllowed !== true
        ? (storeCustomOrdersAllowed === false ? "Custom orders are disabled in Store Settings. Enable them to publish a design." : "Store custom-order settings could not be confirmed.")
        : form.rushEnabled && storeRushAllowed !== true && !savedRushEnabledRef.current
          ? "Rush orders are disabled or unconfirmed in Store Settings. Turn rush off or enable it there."
          : getPublishValidationMessage({
        assets,
        form,
        tags,
        filterValueIds: selectedFilterValueIds,
        customMeasurementKeys,
        rushFeeCap,
        productionLeadCap,
        storeLeadTime: storeCustomOrderLeadTime,
      }),
    [assets, customMeasurementKeys, form, productionLeadCap, rushFeeCap, selectedFilterValueIds, storeCustomOrderLeadTime, storeCustomOrdersAllowed, storeRushAllowed, tags],
  );
  /**
   * A title is the one thing a draft cannot be saved without.
   *
   * Everything else on this form can be filled in later — that is what a draft
   * is for — but the title is how the draft is identified afterwards, in the
   * Drafts list, in the expiry warnings and in the publish-failure
   * notifications. Untitled drafts came back to their owner as a row of
   * indistinguishable "Untitled draft" cards with no way to tell which was
   * which, and `saveDesignEditor` was quietly substituting that string rather
   * than refusing. The title can still be changed right up to publish.
   */
  const draftTitle = form.title.trim();
  const canSaveDraft =
    draftTitle.length > 0 &&
    (assets.length > 0 || hasMeaningfulDraftContent(form, tags, filterSelection));
  const canPublish = publishValidationMessage === null;

  useEffect(() => {
    if (!form.subCategoryId) return;
    if (categories.length === 0) return;
    if (
      selectedCategory?.subCategories.some((entry) => entry.id === form.subCategoryId)
    ) {
      return;
    }
    setForm((prev) => ({ ...prev, subCategoryId: '' }));
  }, [categories.length, form.subCategoryId, selectedCategory]);

  const updateField = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    if (key === 'rushEnabled' && value === true && storeRushAllowed !== true) return;
    setForm((prev) => {
      const next: FormState = { ...prev, [key]: value };
      if (key === 'categoryId' || key === 'subCategoryId') next.pendingCategoryProposal = null;
      if (key === 'pendingCategoryProposal' && value) { next.categoryId=''; next.subCategoryId=''; }

      if (key === 'minPrice') {
        const nextDefaultBaseCharge = String(value ?? '').trim();
        const previousDefaultBaseCharge = lastAutoBaseChargeRef.current;
        const shouldSyncBaseCharge =
          nextDefaultBaseCharge.length > 0 &&
          (prev.baseProductionCharge.trim().length === 0 ||
            prev.baseProductionCharge.trim() === previousDefaultBaseCharge);

        if (shouldSyncBaseCharge) {
          next.baseProductionCharge = nextDefaultBaseCharge;
          lastAutoBaseChargeRef.current = nextDefaultBaseCharge;
        } else if (
          // Parity with web: clearing min price clears the base charge only when
          // it was auto-populated (still equal to the last auto value) and the
          // user never manually overrode it.
          nextDefaultBaseCharge.length === 0 &&
          previousDefaultBaseCharge.length > 0 &&
          prev.baseProductionCharge.trim() === previousDefaultBaseCharge
        ) {
          next.baseProductionCharge = '';
          lastAutoBaseChargeRef.current = '';
        } else if (nextDefaultBaseCharge.length > 0 && previousDefaultBaseCharge.length === 0) {
          lastAutoBaseChargeRef.current = nextDefaultBaseCharge;
        }
      }

      return next;
    });
  }, [storeRushAllowed]);

  const toggleFilterValue = useCallback((dimensionId: string, valueId: string, isMulti: boolean) => {
    setFilterSelection((prev) => {
      const current = prev[dimensionId] ?? [];
      let nextValues: string[];
      if (current.includes(valueId)) {
        nextValues = current.filter((entry) => entry !== valueId);
      } else if (isMulti) {
        nextValues = [...current, valueId];
      } else {
        nextValues = [valueId];
      }

      if (nextValues.length === 0) {
        const next = { ...prev };
        delete next[dimensionId];
        return next;
      }

      return { ...prev, [dimensionId]: nextValues };
    });
  }, []);

  const toggleMeasurementKey = useCallback((key: string) => {
    setCustomMeasurementKeys((prev) =>
      prev.includes(key) ? prev.filter((entry) => entry !== key) : [...prev, key],
    );
  }, []);

  const selectCustomOrderConfiguration = useCallback((configurationId: string) => {
    const selected = customOrderConfigurations.find((entry) => entry.id === configurationId);
    setSelectedCustomOrderConfigurationId(configurationId);
    if (selected) {
      setCustomMeasurementKeys(selected.resolvedRequiredMeasurementKeys);
    }
  }, [customOrderConfigurations]);

  const pickMedia = useCallback(async (source: 'camera' | 'library' = 'library') => {
    const result = await pickDesignEditorMediaAssets({
      source,
      existingCount: assets.length,
      maxMedia: DESIGN_EDITOR_MAX_MEDIA,
      pick: pickScoped,
    });

    if (result.status === 'cancelled') {
      return false;
    }

    if (result.status === 'limit') {
      toast.error(result.message);
      return false;
    }

    if (result.status === 'permission') {
      setPermissionIssue(result.issue);
      return false;
    }

    if (!result.isCurrent()) return false;
    setPermissionIssue(null);

    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAssets((prev) => {
      return [...prev, ...result.assets].slice(0, DESIGN_EDITOR_MAX_MEDIA);
    });
    return true;
  }, [assets.length, toast, pickScoped]);

  const clearPermissionIssue = useCallback(() => {
    setPermissionIssue(null);
  }, []);

  const openMediaPermissionSettings = useCallback(async () => {
    try {
      await Linking.openSettings();
    } catch {
      toast.error('Could not open settings on this device.');
    }
  }, [toast]);

  const setCoverAssetId = useCallback((assetId: string | null) => {
    setCoverAssetIdState(assetId);
  }, []);

  const removeAsset = useCallback((assetId: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAssets((prev) => {
      const next = prev.filter((asset) => asset.id !== assetId);
      if (coverAssetId === assetId) {
        setCoverAssetIdState(next.length > 0 ? next[0].id : null);
      }
      return next;
    });
  }, [coverAssetId]);

  useEffect(() => {
    if (coverAssetId == null && assets.length > 0) {
      setCoverAssetIdState(assets[0].id);
    }
  }, [assets, coverAssetId]);

  const save = useCallback(
    async (action: SaveAction) => {
      if (saveAction || isSavingRef.current) {
        return;
      }
      // No draft-conflict gate here any more. Bootstrap resolves ownership
      // before the editor is usable — it resumes this device's own session, or
      // takes the draft over from the same account elsewhere and says so. There
      // is nothing left for a save to refuse: this branch could only ever fire
      // against the owner, and it told them to "take over the draft" through a
      // control mobile does not have.
      if (!user?.id) {
        toast.error('Sign in with a brand account before saving designs.');
        return;
      }
      if (!activeDesignId && !hasActiveBrandMembership) {
        toast.error('Sign in with a brand account before creating designs.');
        return;
      }
      if (!activeDesignId && userEmailVerified !== true) {
        toast.error('Verify your email before creating designs.');
        return;
      }
      if (action === 'publish' && publishValidationMessage) {
        toast.error(publishValidationMessage);
        return;
      }
      if(activeDesignId&&!isManifestEditableDesignStatus(activeDesignStatus)){
        toast.error('Withdraw this design from review before changing its media.');
        return;
      }
      const opened=openedManifestAuthorityRef.current;
      if(activeDesignId&&(!draftSessionToken||!isNativeOpenedDesignAuthorityCurrent(opened,{id:activeDesignId,actorId:user.id,scope:getApiSessionScope(),environment:getApiEnvironmentKey(),securityIdentity:getApiSecurityIdentity(),version:draftVersion,sessionToken:draftSessionToken,baseMediaIds:originalMediaIds}))){
        toast.error('Your editing session or design changed. Reopen this design before saving.');return;
      }
      let manifestPriceInput:{minPrice?:number|null;maxPrice?:number|null}|null=null;
      if(activeDesignId){
        try{manifestPriceInput={minPrice:nativeManifestPriceInput(form.minPrice,opened?.originalPrices.minPrice),maxPrice:nativeManifestPriceInput(form.maxPrice,opened?.originalPrices.maxPrice)};resolveNativeManifestPrices(manifestPriceInput,opened?.originalPrices)}catch(error){toast.error(error instanceof Error?error.message:'Price range unavailable.');return;}
      }
      if(activeDesignId&&!assets.length&&(action!=='draft'||activeDesignStatus!=='DRAFT'||originalMediaIds.length!==0||coverAssetId!=null)){
        toast.error('Add at least one design media item before saving this existing draft.');
        return;
      }
      if (!canSaveDraft) {
        toast.error(
          draftTitle.length === 0
            ? 'Give this design a title before saving it as a draft.'
            : 'Add at least one change before saving.',
        );
        return;
      }
      // Rush config is sent for both draft and publish when custom orders are on,
      // so guard both paths against the backend rush rules (publish is also gated
      // earlier via publishValidationMessage, this catches draft saves too).
      const productionValidationMessage = getCustomOrderProductionValidationMessage(
        form,
        productionLeadCap,
        storeCustomOrderLeadTime,
      );
      if (storeCustomOrdersAllowed === true && productionValidationMessage) {
        toast.error(productionValidationMessage);
        return;
      }
      const rushValidationMessage = getCustomOrderRushValidationMessage(form, rushFeeCap, productionLeadCap);
      if (storeCustomOrdersAllowed === true && rushValidationMessage) {
        toast.error(rushValidationMessage);
        return;
      }
      // Delivery + price-range are sent on both draft and publish, so guard both
      // paths against the backend DELIVERY_RANGE_INVALID / PRICE_RANGE_INVALID
      // contracts (publish is also gated earlier via publishValidationMessage).
      const deliveryValidationMessage = getCustomOrderDeliveryValidationMessage(form);
      if (storeCustomOrdersAllowed === true && deliveryValidationMessage) {
        toast.error(deliveryValidationMessage);
        return;
      }
      const priceRangeValidationMessage = getPriceRangeValidationMessage(form);
      if (priceRangeValidationMessage) {
        toast.error(priceRangeValidationMessage);
        return;
      }

      setSaveAction(action);
      setSaveProgress(0);
      setSaveMessage(action === 'publish' ? 'Preparing to go live...' : 'Preparing draft...');
      isSavingRef.current = true;
      const initiatingScope = getApiSessionScope();
      const initiatingEnvironment=getApiEnvironmentKey(),initiatingIdentity=getApiSecurityIdentity();
      const currentSave=()=>initiatingScope===getApiSessionScope()&&initiatingEnvironment===getApiEnvironmentKey()&&initiatingIdentity===getApiSecurityIdentity();

      /**
       * Let the button paint its spinner before the heavy work starts.
       *
       * Everything below — payload assembly, the recovery snapshot that copies
       * every picked asset — runs synchronously in this same tick, so React
       * batched the `setSaveAction` above into a render that never got a frame
       * to commit. The button stayed idle and the screen sat still for what
       * looked like a hang, with nothing to say the press had registered; users
       * pressed Create a second time. One yield is enough to commit the loading
       * state first, and it costs a frame.
       */
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });

      try {
        if(!currentSave())return;
        const allowedFilterDimensionIds = new Set(filterDimensions.map((dimension) => dimension.id));
        const filterValueIds = selectedFilterValueIds.filter((valueId) =>
          filterDimensions.some(
            (dimension) =>
              allowedFilterDimensionIds.has(dimension.id) &&
              (filterSelection[dimension.id] ?? []).includes(valueId),
          ),
        );
        let rulesPayload: DesignCustomOrderConfigurationInput['rules'] = [
          {
            priority: 1,
            conditionsJson: {},
            outputYards:
              form.fallbackOutputYards.trim() ||
              DESIGN_CUSTOM_ORDER_DEFAULTS.fallbackOutputYards,
            isFallback: true,
          },
        ];
        if (loadedRules && loadedRules.length > 0) {
          rulesPayload = loadedRules.map((rule) => {
            if (rule.isFallback) {
              return {
                ...rule,
                outputYards:
              form.fallbackOutputYards.trim() ||
              DESIGN_CUSTOM_ORDER_DEFAULTS.fallbackOutputYards,
              };
            }
            return rule;
          });
        }

        const customOrderConfiguration: DesignCustomOrderConfigurationInput = {
          title: form.title.trim() || 'Design custom order',
          buyerInstructionText: form.buyerInstructionText || undefined,
          requiredMeasurementKeys: customMeasurementKeys,
          requiredFreeformPointIds: [],
          baseProductionCharge: form.baseProductionCharge,
          fabricCostPerYard: form.fabricCostPerYard,
          rushEnabled: form.rushEnabled,
          rushFee: form.rushFee || undefined,
          rushProductionLeadDays: form.rushProductionLeadDays ? Number(form.rushProductionLeadDays) : undefined,
          notes: form.notes || undefined,
          productionLeadDays: form.productionLeadDays
            ? Number(form.productionLeadDays)
            : productionLeadCap ?? DEFAULT_PRODUCTION_LEAD_DAYS,
          deliveryMinDays: Number(
            form.deliveryMinDays.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.deliveryMinDays,
          ),
          deliveryMaxDays: Number(
            form.deliveryMaxDays.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.deliveryMaxDays,
          ),
          deliveryScope:
            form.deliveryScope.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.deliveryScope,
          revisionPolicy:
            form.revisionPolicy.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.revisionPolicy,
          returnPolicy:
            form.returnPolicy.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.returnPolicy,
          defectPolicy:
            form.defectPolicy.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.defectPolicy,
          fabricSourcingMode: form.fabricSourcingMode,
          averageBaseYards: form.averageBaseYards.trim() ? Number(form.averageBaseYards) : undefined,
          sizeExtraYards: loadedSizeExtraYards || undefined,
          fabricRuleBasisId: loadedFabricRuleBasisId || undefined,
          rules: rulesPayload,
        };
        const payload = {
          title: form.title,
          description: form.description,
          visibility: form.visibility,
          categoryId: form.categoryId || undefined,
          pendingCategorySuggestionId: form.pendingCategoryProposal?.id ?? null,
          subCategoryId: form.subCategoryId || undefined,
          type: form.audience,
          tags,
          minPrice: manifestPriceInput?manifestPriceInput.minPrice:form.minPrice ? Number(form.minPrice) : undefined,
          maxPrice: manifestPriceInput?manifestPriceInput.maxPrice:form.maxPrice ? Number(form.maxPrice) : undefined,
          customMeasurementKeys,
          customOrderConfiguration: storeCustomOrdersAllowed === true ? customOrderConfiguration : undefined,
          productionLeadDays: form.productionLeadDays ? Number(form.productionLeadDays) : undefined,
          buyerInstructionText: form.buyerInstructionText || undefined,
          fitPreference: form.fitPreference,
          targetAgeGroup: form.targetAgeGroup,
          filterValueIds,
          assets,
          coverMediaId: coverAssetId ?? undefined,
          action,
          designId: activeDesignId ?? undefined,
          designStatus:activeDesignStatus,
          originalPrices:opened?.originalPrices,
          originalMediaIds,
          draftSessionToken,
          draftVersion,
        };
        const titleForTask = form.title.trim() || (action === 'draft' ? 'Untitled draft' : 'Untitled design');
        const coverPreviewUri =
          assets.find((asset) => asset.id === coverAssetId)?.uri ??
          assets[0]?.uri ??
          null;
        const task = createDesignEditorBackgroundTask({
          ownerUserId: user.id,
          action,
          title: titleForTask,
          visibility: form.visibility,
          previewUri: coverPreviewUri,
          designId: activeDesignId,
          message: action === 'publish' ? 'Going live...' : 'Saving draft...',
          recoverySnapshot: {
            ownerUserId: user.id,
            form: { ...form },
            assets: assets.map((asset) => ({ ...asset })),
            coverAssetId,
            filterSelection: Object.fromEntries(
              Object.entries(filterSelection).map(([key, value]) => [key, [...value]]),
            ),
            customMeasurementKeys: [...customMeasurementKeys],
            originalMediaIds: [...originalMediaIds],
            selectedCustomOrderConfigurationId,
            draftVersion,
            capturedAt: Date.now(),
          },
        });
        if (normalizedRecoveryTaskId && normalizedRecoveryTaskId !== task.id) {
          removeDesignEditorBackgroundTask(normalizedRecoveryTaskId);
        }
        const preparedMedia = mediaPreparation.claim(assets, initiatingScope);
        const resolvePublishVisibility = (status?: string | null) => {
          /**
           * Route by the design's RESOLVED status, and default to review.
           *
           * The default arm used to return Public/Private — the same as
           * PUBLISHED — so any status this switch did not name (PROCESSING, or
           * an absent field on a slow write) sent the owner to the Public tab
           * for a design that had only just been submitted. The design was not
           * there, because it was in review. Submission does not publish
           * anything, so "unrecognized" must mean review, never live: the only
           * way to land on Public is the server explicitly saying PUBLISHED.
           */
          switch (String(status ?? '').toUpperCase()) {
            case 'IN_REVIEW':
              return 'In Review';
            case 'PUBLISHED':
              return form.visibility === 'PRIVATE' ? 'Private' : 'Public';
            case 'CHANGES_REQUESTED':
            case 'REJECTED':
            case 'FAILED':
            case 'PROCESSING':
              // All merged into the one bucket that means "this needs you".
              return 'Needs Attention';
            case 'DRAFT':
              return 'Drafts';
            default:
              return 'In Review';
          }
        };

        try {
          router.replace({
            pathname: '/catalog',
            params: {
              tab: 'Collections',
              visibility: action === 'publish' ? 'In Review' : 'Drafts',
            },
          } as any);
          const result = await saveDesignEditor(
            payload,
            (value, message) => {
              updateDesignEditorBackgroundTask(task.id, {
                progress: value,
                message,
              });
              if (mountedRef.current) {
                setSaveProgress(value);
                setSaveMessage(message);
              }
            },
            (id) => {
              updateDesignEditorBackgroundTask(task.id, { designId: id });
              if (mountedRef.current) {
                setActiveDesignId(id);
              }
            },
            initiatingScope,
            preparedMedia,
            {environment:initiatingEnvironment,securityIdentity:initiatingIdentity},
          );

          if(!currentSave())return;
          const targetVisibility =
            action === 'draft' ? 'Drafts' : resolvePublishVisibility(result.detail.status);
          const publishCompleteMessage =
            targetVisibility === 'Public' || targetVisibility === 'Private'
              ? 'Design is live.'
              : targetVisibility === 'Needs Attention'
                ? 'Design needs attention. Open Catalog to review it.'
                : targetVisibility === 'Drafts' ? 'Design saved as a draft.' : 'Submitted for review.';

          updateDesignEditorBackgroundTask(task.id, {
            status: 'complete',
            progress: 1,
            designId: result.id,
            message: action === 'publish' ? publishCompleteMessage : 'Draft saved.',
            recoverySnapshot: null,
          });
          toast.success(action === 'publish' ? publishCompleteMessage : 'Draft saved.');

          if (mountedRef.current) {
            hydrateFromDetail(result.detail);
            setActiveDesignId(result.id);
            setDraftVersion(result.detail.receiptVersion);
          }

          // Invalidate owner content caches so the new/updated item appears in the
          // correct tab (e.g. In Review) and is removed from any stale Public list.
          //
          // refetchType: 'all' is load-bearing, not defensive. The default is
          // 'active', which only refetches queries that have a mounted observer
          // at THIS instant — and the owner catalog tabs are lazy, so the tab the
          // new design belongs to (In Review / Drafts) usually has none yet. Those
          // queries were then merely marked invalidated, and because the client
          // sets `refetchOnMount: false` globally (a deliberate perf policy,
          // pinned by scripts/check-perf-regressions.cjs), mounting the tab did
          // NOT fetch either: it rendered the stale cached list. Net effect was
          // that a freshly created design stayed invisible until the user
          // pull-to-refreshed — which worked only because pull-to-refresh
          // invalidates while the screen IS active. 'all' refetches inactive
          // queries too, so the list is already correct when the tab mounts.
          const refetchEverywhere = { refetchType: 'all' } as const;
          void queryClient.invalidateQueries({ queryKey: ['brand', 'collections'], ...refetchEverywhere });
          void queryClient.invalidateQueries({ queryKey: ['designs', 'user'], ...refetchEverywhere });
          void queryClient.invalidateQueries({ queryKey: ['design', 'detail', result.id], ...refetchEverywhere });

          router.replace({
            pathname: '/catalog',
            params: { tab: 'Collections', visibility: targetVisibility },
          } as any);
        } catch (error: any) {
          if(!currentSave())return;
          const draftFallback = 'We couldn’t save this draft. Please try again.';
          const publishFallback = 'We couldn’t publish this design. Please try again.';
          const message = extractApiErrorMessage(
            error,
            action === 'publish' ? publishFallback : draftFallback,
          );
          updateDesignEditorBackgroundTask(task.id, {
            status: 'failed',
            progress: 1,
            message: action === 'publish' ? 'Publish failed.' : 'Draft save failed.',
            error: message,
          });
          if (action === 'publish') {
            const username = user?.username || user?.firstName || user?.brandFullName || 'there';
            toast.error(`Hello ${username}, your upload ${titleForTask || 'design'} was not successful. Tap to review.`, {
              duration: 9000,
              actionLabel: 'Review',
              onPress: () => {
                drillDownPush({
                  pathname: '/catalog',
                  params: { tab: 'Collections', visibility: 'Needs Attention' },
                } as any);
              },
            });
          } else {
            toast.error(message);
          }
        } finally {
          void preparedMedia.dispose();
          isSavingRef.current = false;
          if (mountedRef.current) {
            setSaveAction(null);
          }
        }
      } catch (error: any) {
        const draftFallback = 'We couldn’t save this draft. Please try again.';
        const publishFallback = 'We couldn’t publish this design. Please try again.';
        const message = extractApiErrorMessage(
          error,
          action === 'publish' ? publishFallback : draftFallback,
        );
        toast.error(
          action === 'publish' ? mapCreatorMetadataError(message, publishFallback) : message,
        );
        isSavingRef.current = false;
        if (mountedRef.current) {
          setSaveAction(null);
        }
      }
    },
    [
      activeDesignId,
      activeDesignStatus,
      assets,
      canSaveDraft,
      customMeasurementKeys,
      draftSessionToken,
      draftTitle,
      draftVersion,
      filterDimensions,
      filterSelection,
      form,
      productionLeadCap,
      storeCustomOrderLeadTime,
      storeCustomOrdersAllowed,
      hydrateFromDetail,
      originalMediaIds,
      normalizedRecoveryTaskId,
      publishValidationMessage,
      mediaPreparation,
      saveAction,
      selectedCustomOrderConfigurationId,
      selectedFilterValueIds,
      tags,
      toast,
      user,
      userEmailVerified,
      hasActiveBrandMembership,
    ],
  );

  const deleteDraft = useCallback(async () => {
    // Synchronous ref guard prevents a double-press from firing two deletes
    // before the async saveAction state has a chance to disable the button.
    if (saveAction || isSavingRef.current) {
      return;
    }
    if (!activeDesignId) {
      toast.error('No draft is open.');
      return;
    }
    if (activeDesignStatus !== 'DRAFT') {
      toast.error('Live designs cannot be deleted as drafts.');
      return;
    }

    isSavingRef.current = true;
    setSaveAction('draft');
    setSaveProgress(0);
    setSaveMessage('Deleting draft...');
    try {
      await deleteDesign(activeDesignId);
      toast.success('Draft deleted.');
      router.replace({
        pathname: '/catalog',
        params: { tab: 'Collections', visibility: 'Drafts' },
      } as any);
    } catch (error: any) {
      const responseMessage = error?.response?.data?.message;
      toast.error(typeof responseMessage === 'string' ? responseMessage : 'Failed to delete draft.');
    } finally {
      isSavingRef.current = false;
      setSaveAction(null);
      setSaveMessage('');
      setSaveProgress(0);
    }
  }, [activeDesignId, activeDesignStatus, saveAction, toast]);

  const retryBootstrap = useCallback(async () => {
    bootstrappedRef.current = false;
    await loadBootstrap(false);
  }, [loadBootstrap]);

  const takeOverDraftConflict = useCallback(async () => {
    if (!activeDesignId) return;
    await loadBootstrap(true);
  }, [activeDesignId, loadBootstrap]);

  const value = useMemo<ContextValue>(
    () => ({
      booting,
      loadingError,
      draftConflict,
      categories,
      filterDimensions,
      customOrderConfigurations,
      selectedCustomOrderConfigurationId,
      measurementPoints,
      form,
      rushFeeCap,
      productionLeadCap,
      storeCustomOrderLeadTime,
      storeCustomOrdersAllowed,
      storeRushAllowed,
      assets,
      coverAssetId,
      filterSelection,
      customMeasurementKeys,
      originalMediaIds,
      activeDesignId,
      activeDesignStatus,
      isEditMode: Boolean(activeDesignId),
      isDraft: activeDesignStatus === 'DRAFT',
      saveState: {
        action: saveAction,
        progress: saveProgress,
        message: saveMessage,
      },
      permissionIssue,
      selectedCategory,
      subCategories,
      tags,
      canSaveDraft,
      canPublish,
      updateField,
      setFilterSelection,
      toggleFilterValue,
      toggleMeasurementKey,
      selectCustomOrderConfiguration,
      pickMedia,
      mediaPickerReady,
      clearPermissionIssue,
      openMediaPermissionSettings,
      removeAsset,
      setCoverAssetId,
      save,
      deleteDraft,
      retryBootstrap,
      takeOverDraftConflict,
    }),
    [
      activeDesignId,
      activeDesignStatus,
      assets,
      coverAssetId,
      booting,
      canPublish,
      canSaveDraft,
      categories,
      clearPermissionIssue,
      customOrderConfigurations,
      customMeasurementKeys,
      draftConflict,
      filterDimensions,
      filterSelection,
      form,
      rushFeeCap,
      productionLeadCap,
      storeCustomOrderLeadTime,
      storeCustomOrdersAllowed,
      storeRushAllowed,
      loadingError,
      measurementPoints,
      originalMediaIds,
      openMediaPermissionSettings,
      permissionIssue,
      pickMedia,
      mediaPickerReady,
      removeAsset,
      setCoverAssetId,
      retryBootstrap,
      save,
      deleteDraft,
      saveAction,
      saveMessage,
      saveProgress,
      selectedCategory,
      selectedCustomOrderConfigurationId,
      selectCustomOrderConfiguration,
      subCategories,
      tags,
      takeOverDraftConflict,
      toggleFilterValue,
      toggleMeasurementKey,
      updateField,
    ],
  );

  return <DesignEditorContext.Provider value={value}>{children}</DesignEditorContext.Provider>;
}

export function useDesignEditor() {
  const context = useContext(DesignEditorContext);
  if (!context) {
    throw new Error('useDesignEditor must be used inside DesignEditorProvider');
  }
  return context;
}
