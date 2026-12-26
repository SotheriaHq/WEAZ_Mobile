import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { formatMoneyRange } from '@/src/utils/money';
import {
  AppState,
  InteractionManager,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { KeyboardAwareFormScroll } from '@/components/ui/KeyboardAwareFormScroll';
import Reanimated, {
  FadeIn,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';
import { useQueryClient } from '@tanstack/react-query';
import { DesignTaxonomyProposalField } from '@/src/features/design-editor/DesignTaxonomyProposalField';
import { ReviewFeedbackCard, ReviewFieldHint } from '@/components/content-review/ReviewFeedbackCard';
import { useReviewFeedback } from '@/src/features/content-review/reviewFeedback';

import { AppBackButton } from '@/components/ui/AppBackButton';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import {
  AppFloatingMenu,
  type FloatingMenuOption,
} from '@/components/ui/AppFloatingMenu';
import { AppLoaderScreen } from '@/components/ui/AppLoader';
import {
  AppMultiSelectSheet,
  AppSelectSheet,
  type SelectSheetOption,
} from '@/components/ui/AppSelectSheet';
import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { OptionRow } from '@/components/ui/OptionRow';
import { RequiredFieldLabel } from '@/components/ui/RequiredFieldLabel';
import { StableImage } from '@/components/ui/StableImage';
import { ThemedSwitch } from '@/components/ui/ThemedSwitch';
import type { FilterDimensionOption } from '@/src/api/DesignApi';
import TagsApi from '@/src/api/TagsApi';
import {
  DESIGN_CUSTOM_ORDER_DEFAULTS,
  useDesignEditor,
} from '@/src/features/design-editor/DesignEditorProvider';
import {
  DESIGN_EDITOR_MAX_MEDIA,
  DESIGN_FIT_PREFERENCE_LABELS,
  DESIGN_MEDIA_SLOTS,
  DESIGN_TARGET_AGE_LABELS,
  DESIGN_VISIBILITY_LABELS,
  formatNaira,
  getMediaViewSlotLabel,
  getMissingRequiredMediaSlots,
} from '@/src/features/design-editor/designCreationRules';
import { tokens } from '@/src/styles/tokens';
import { getRangeError } from '@/src/utils/rangeValidation';
import { queryKeys } from '@/src/query/queryKeys';
import { useTheme } from '@/src/theme/ThemeProvider';
import {
  AUTO_OPEN_CONSUMED_PARAMS,
  isBlankComposerStart,
  trackAndroidGalleryReturn,
} from '@/src/features/design-editor/designComposerEntry';
import type { DesignEditorMediaSource } from '@/src/features/design-editor/designEditorMediaFlow';
import { perfMeasure } from '@/src/utils/perf';
import { navPerf } from '@/src/utils/navPerf';
import { useCommitCost } from '@/src/perf/commitCost';
import { DesignMediaStrip } from '@/src/features/design-editor/DesignMediaStrip';
import {
  CREATOR_AUDIENCE_OPTIONS,
  CREATOR_METADATA_HELP,
  getAudienceLabel,
  getDiscoveryDimensionHelp,
  getDiscoveryDimensionLabel,
  getDiscoveryDimensionSortIndex,
  isLegacyDiscoveryDimensionSlug,
  normalizeHashtagLabel,
} from '@/src/utils/creatorMetadata';

const PRIVACY_OPTIONS = [
  { value: 'PUBLIC', label: DESIGN_VISIBILITY_LABELS.PUBLIC },
  { value: 'PRIVATE', label: DESIGN_VISIBILITY_LABELS.PRIVATE },
] as const;

const TARGET_AGE_OPTIONS: Array<{ value: 'ADULT' | 'CHILD'; label: string }> = [
  { value: 'ADULT', label: DESIGN_TARGET_AGE_LABELS.ADULT },
  { value: 'CHILD', label: DESIGN_TARGET_AGE_LABELS.CHILD },
];

const REVISION_POLICY_PRESETS: SelectSheetOption[] = [
  { value: 'One revision after delivery confirmation.', label: 'One revision after delivery confirmation.' },
  { value: 'Two revisions within 7 days of delivery confirmation.', label: 'Two revisions within 7 days of delivery confirmation.' },
  { value: 'One revision before final stitching and one after delivery.', label: 'One revision before final stitching and one after delivery.' },
];

const RETURN_POLICY_PRESETS: SelectSheetOption[] = [
  { value: 'Custom orders are not returnable except where required by policy.', label: 'Custom orders are not returnable except where required by policy.' },
  { value: 'Returns allowed only for manufacturing defects verified by support.', label: 'Returns allowed only for manufacturing defects verified by support.' },
  { value: 'No returns after production starts. Pre-production cancellation may qualify for partial refund.', label: 'No returns after production starts. Pre-production cancellation may qualify for partial refund.' },
];

const DEFECT_POLICY_PRESETS: SelectSheetOption[] = [
  { value: 'Defects and material faults are reviewed through support.', label: 'Defects and material faults are reviewed through support.' },
  { value: 'Brand will repair confirmed defects within 7 days of report.', label: 'Brand will repair confirmed defects within 7 days of report.' },
  { value: 'Confirmed defects qualify for remake or partial refund based on severity.', label: 'Confirmed defects qualify for remake or partial refund based on severity.' },
];

const STYLE_DETAIL_DIMENSION_SLUGS = new Set([
  'style',
  'fabric',
  'color-family',
  'fit',
]);
const STANDALONE_DISCOVERY_DIMENSION_SLUGS = new Set(['heritage', 'occasion']);

function formatPriceSummary(minPrice: string, maxPrice: string) {
  // Raw digits, unseparated, prefixed with the ISO code: "NGN 40000". The
  // shared formatter gives the symbol and thousands grouping the brand's own
  // storefront will show the buyer.
  return formatMoneyRange(
    minPrice.trim() ? Number(minPrice) : null,
    maxPrice.trim() ? Number(maxPrice) : null,
  ) ?? 'Not set';
}

export default function CreateDesignComposerScreen() {
  // Opening Create Design blocked JS for ~1.8s on device with every bit of it
  // unattributed (create_design: worstBlock=1776ms, unattribMs=1776). Labelled
  // so the next capture says whether the composer's own render is the cost.
  useCommitCost('Composer');
  const {
    booting,
    loadingError,
    assets,
    coverAssetId,
    form,
    categories,
    selectedCategory,
    subCategories,
    filterDimensions,
    filterSelection,
    measurementPoints,
    customMeasurementKeys,
    permissionIssue,
    updateField,
    toggleFilterValue,
    toggleMeasurementKey,
    removeAsset,
    setCoverAssetId,
    save,
    saveState,
    canSaveDraft,
    activeDesignId,
    activeDesignStatus,
    isEditMode,
    pickMedia,
    mediaPickerReady,
    clearPermissionIssue,
    openMediaPermissionSettings,
    retryBootstrap,
    rushFeeCap,
    productionLeadCap,
    storeCustomOrderLeadTime,
    storeCustomOrdersAllowed,
    storeRushAllowed,
  } = useDesignEditor();
  const { scheme, theme } = useTheme();
  // What the reviewer asked for, when this design came back with changes.
  const reviewFeedback = useReviewFeedback({ designId: activeDesignId, status: activeDesignStatus });
  const [categorizationExpanded, setCategorizationExpanded] = useState(true);
  const [audienceExpanded, setAudienceExpanded] = useState(false);
  const [availabilityExpanded, setAvailabilityExpanded] = useState(false);
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{
    blank?: string | string[];
    autoOpenPickerSource?: string | string[];
  }>();
  const autoOpenPickerSourceParam = Array.isArray(params.autoOpenPickerSource)
    ? params.autoOpenPickerSource[0]
    : params.autoOpenPickerSource;
  // The user explicitly chose "Start a design" (no media yet) — keep the empty
  // composer open instead of bouncing back to the catalogue.
  const isBlankStart = isBlankComposerStart(params);
  const hasEverHadAssetsRef = useRef(false);

  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const [customOrdersOpen, setCustomOrdersOpen] = useState(false);
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [ageGroupOpen, setAgeGroupOpen] = useState(false);
  const [styleDetailsOpen, setStyleDetailsOpen] = useState(false);
  const [heritageOpen, setHeritageOpen] = useState(false);
  const [occasionOpen, setOccasionOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [revisionPolicyOpen, setRevisionPolicyOpen] = useState(false);
  const [returnPolicyOpen, setReturnPolicyOpen] = useState(false);
  const [defectPolicyOpen, setDefectPolicyOpen] = useState(false);
  // Source chosen in the media option sheet, launched only AFTER the sheet has
  // fully dismissed so the app sheet/backdrop never lingers behind the system
  // picker (see the pending-picker effect below).
  const [pendingPickerSource, setPendingPickerSource] = useState<
    'camera' | 'library' | null
  >(null);
  const [categoryStep, setCategoryStep] = useState<'category' | 'subcategory'>(
    'category',
  );
  const [draftCategoryId, setDraftCategoryId] = useState('');
  const [draftSubCategoryId, setDraftSubCategoryId] = useState('');
  const [tagSuggestions, setTagSuggestions] = useState<
    {
      name: string;
      usageCount: number;
      status?: 'PENDING' | 'APPROVED';
    }[]
  >([]);
  const [tagError, setTagError] = useState<string | null>(null);
  const [tagsLoading, setTagsLoading] = useState(false);
  const mediaAnchorRef = useRef<View | null>(null);
  const [mediaAnchorMetrics, setMediaAnchorMetrics] = useState<{
    pageX: number;
    pageY: number;
    width: number;
    height: number;
  } | null>(null);

  const [renderSheets, setRenderSheets] = useState(false);
  useEffect(() => {
    const handle = InteractionManager.runAfterInteractions(() => {
      setRenderSheets(true);
    });
    return () => handle.cancel();
  }, []);

  const audienceLabel = getAudienceLabel(form.audience);
  const fitPreferenceLabel = DESIGN_FIT_PREFERENCE_LABELS[form.fitPreference];
  const targetAgeLabel = DESIGN_TARGET_AGE_LABELS[form.targetAgeGroup];
  const selectedSubCategory =
    selectedCategory?.subCategories.find(
      (entry) => entry.id === form.subCategoryId,
    ) ?? null;
  const hasPendingTaxonomy=Boolean(form.pendingCategoryProposal?.garmentTypeName&&form.pendingCategoryProposal.status!=='REJECTED');
  const categoryValue = form.pendingCategoryProposal?.name ?? selectedCategory?.name ?? 'Select';
  const garmentTypeValue =
    form.pendingCategoryProposal?.garmentTypeName ?? selectedSubCategory?.name ??
    (selectedCategory ? 'Select' : 'Choose item first');

  const categoryOptions = useMemo(
    () =>
      categories.map((category) => ({
        value: category.id,
        label: category.name,
      })),
    [categories],
  );
  const draftSelectedCategory = useMemo(
    () => categories.find((entry) => entry.id === draftCategoryId) ?? null,
    [categories, draftCategoryId],
  );
  const draftSubCategories = draftSelectedCategory?.subCategories ?? [];

  const discoveryDimensions = useMemo(
    () =>
      [...filterDimensions]
        .filter(
          (dimension) =>
            (dimension.appliesTo.includes('DESIGN') ||
              dimension.appliesTo.includes('COLLECTION')) &&
            !isLegacyDiscoveryDimensionSlug(dimension.slug),
        )
        .sort((a, b) => {
          const orderDelta =
            getDiscoveryDimensionSortIndex(a.slug) -
            getDiscoveryDimensionSortIndex(b.slug);
          return orderDelta || a.name.localeCompare(b.name);
        }),
    [filterDimensions],
  );
  const styleDetailDimensions = useMemo(
    () =>
      discoveryDimensions.filter(
        (dimension) =>
          STYLE_DETAIL_DIMENSION_SLUGS.has(dimension.slug) ||
          !STANDALONE_DISCOVERY_DIMENSION_SLUGS.has(dimension.slug),
      ),
    [discoveryDimensions],
  );
  const heritageDimensions = useMemo(
    () =>
      discoveryDimensions.filter((dimension) => dimension.slug === 'heritage'),
    [discoveryDimensions],
  );
  const occasionDimensions = useMemo(
    () =>
      discoveryDimensions.filter((dimension) => dimension.slug === 'occasion'),
    [discoveryDimensions],
  );
  const selectedDiscoveryFilterCount = discoveryDimensions.reduce(
    (sum, dimension) => sum + (filterSelection[dimension.id]?.length ?? 0),
    0,
  );
  const styleDetailsCount = styleDetailDimensions.reduce(
    (sum, dimension) => sum + (filterSelection[dimension.id]?.length ?? 0),
    0,
  );
  const heritageCount = heritageDimensions.reduce(
    (sum, dimension) => sum + (filterSelection[dimension.id]?.length ?? 0),
    0,
  );
  const occasionCount = occasionDimensions.reduce(
    (sum, dimension) => sum + (filterSelection[dimension.id]?.length ?? 0),
    0,
  );

  const selectedTags = useMemo(
    () =>
      Array.from(
        new Set(
          form.tagsInput
            .split(',')
            .map((value) => value.trim().replace(/^#/, ''))
            .filter(Boolean),
        ),
      ),
    [form.tagsInput],
  );
  const tagOptions = useMemo(
    () =>
      tagSuggestions.map((tag) => ({
        value: tag.name,
        label: normalizeHashtagLabel(tag.name),
        usageCount: tag.usageCount,
        pending: tag.status === 'PENDING',
      })),
    [tagSuggestions],
  );
  // Shared rule, so the price sheet, the delivery fields and the Market filter
  // all reject an inverted range with the same words at the same moment.
  const priceRangeError = useMemo(
    () => getRangeError(form.minPrice, form.maxPrice, { label: 'price' }),
    [form.maxPrice, form.minPrice],
  );
  const priceError = priceRangeError.summary;
  const deliveryRangeError = useMemo(
    () =>
      getRangeError(form.deliveryMinDays, form.deliveryMaxDays, {
        label: 'delivery time',
        unit: 'days',
      }),
    [form.deliveryMaxDays, form.deliveryMinDays],
  );
  const missingRequiredMediaSlots = useMemo(
    () => getMissingRequiredMediaSlots(assets),
    [assets],
  );
  // Per-field inline errors for the custom-order / rush inputs. These mirror the
  // backend rules (custom-order-configurations service + DTO: production 1-7,
  // delivery 1-7, rush 1-3) so the creator sees the problem next to the field and
  // is blocked before Preview — never as a submit-time 400. Null per field = valid.
  /*
    Messages are deliberately SHORT ("Required", "1–7 days", "Max ₦12,600"):
    these inputs sit two to a row, and a message that wraps to a second line
    grows the row and makes the fields jump. Each field reserves one message
    line (Input's feedback row), and the full rule is the muted helper line
    under its row. Blank delivery/production/fallback fields mean "use the
    default shown as the placeholder", exactly as the provider and the server
    treat them, so they never block Preview.
  */
  const customOrderFieldErrors = useMemo(() => {
    const amountError = (value: string, { required }: { required: boolean }) => {
      if (!value.trim()) return required ? 'Required' : null;
      const amount = Number(value);
      if (!Number.isFinite(amount)) return 'Enter a number';
      return amount > 0 ? null : 'Above 0';
    };
    const dayError = (value: string, min: number, max: number) => {
      if (!value.trim()) return null;
      const days = Number(value);
      return Number.isInteger(days) && days >= min && days <= max ? null : `${min}–${max} days`;
    };

    const baseCharge = amountError(form.baseProductionCharge, { required: true });
    const fabricCost = amountError(form.fabricCostPerYard, { required: true });
    const fallbackYards = amountError(form.fallbackOutputYards, { required: false });
    const productionTime =
      dayError(form.productionLeadDays, 1, 7) ??
      (productionLeadCap != null && form.productionLeadDays.trim() && Number(form.productionLeadDays) > productionLeadCap
        ? `Max ${productionLeadCap} days (store lead time${storeCustomOrderLeadTime ? `: ${storeCustomOrderLeadTime} days` : ''})`
        : null);

    // Phase 2B: delivery range locked to 1-7 days, min <= max (the inverted
    // range itself is reported by `deliveryRangeError` next to each field).
    const deliveryMin = dayError(form.deliveryMinDays, 1, 7);
    const deliveryMax = dayError(form.deliveryMaxDays, 1, 7);
    const deliveryMinValue = Number(form.deliveryMinDays.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.deliveryMinDays);
    const deliveryMaxValue = Number(form.deliveryMaxDays.trim() || DESIGN_CUSTOM_ORDER_DEFAULTS.deliveryMaxDays);
    const delivery =
      deliveryMin ?? deliveryMax ?? (deliveryMinValue > deliveryMaxValue ? 'Min above max' : null);

    let rushFee: string | null = null;
    let rushTime: string | null = null;
    if (form.rushEnabled) {
      rushFee = amountError(form.rushFee, { required: true });
      // The server's 70% guardrail, checked here so the creator can never
      // reach Review with a fee that would fail the upload.
      if (!rushFee && rushFeeCap != null && Number(form.rushFee) > rushFeeCap) {
        rushFee = `Max ${formatNaira(rushFeeCap)}`;
      }
      const standardDays = Number(form.productionLeadDays.trim() || productionLeadCap || 7);
      if (!form.rushProductionLeadDays.trim()) {
        rushTime = 'Required';
      } else {
        rushTime = dayError(form.rushProductionLeadDays, 1, 3);
        if (!rushTime && Number(form.rushProductionLeadDays) >= standardDays) {
          rushTime = 'Under production';
        }
      }
    }
    return {
      baseCharge,
      fabricCost,
      fallbackYards,
      productionTime,
      deliveryMin,
      deliveryMax,
      delivery,
      rushFee,
      rushTime,
    };
  }, [
    form.baseProductionCharge,
    form.deliveryMaxDays,
    form.deliveryMinDays,
    form.fabricCostPerYard,
    form.fallbackOutputYards,
    form.productionLeadDays,
    form.rushEnabled,
    form.rushFee,
    form.rushProductionLeadDays,
    productionLeadCap,
    rushFeeCap,
    storeCustomOrderLeadTime,
  ]);
  const missingRequiredFields = useMemo(() => {
    const missing: string[] = [];
    if (assets.length === 0 || missingRequiredMediaSlots.length > 0) {
      const slotText =
        missingRequiredMediaSlots.length > 0
          ? missingRequiredMediaSlots.map(getMediaViewSlotLabel).join(', ')
          : 'Front, Back, Left Side, and Right Side';
      missing.push(`Selected media (${slotText})`);
    }
    if (form.title.trim().length === 0) missing.push('Title');
    if (!form.categoryId&&!hasPendingTaxonomy) missing.push('What is it?');
    if (!form.subCategoryId&&!hasPendingTaxonomy) missing.push('Garment type');
    if (!form.audience) missing.push('Who is it for?');
    if (selectedDiscoveryFilterCount === 0) missing.push('Style details');
    if (selectedTags.length === 0) missing.push('Tags');
    if (customMeasurementKeys.length === 0)
      missing.push('Required custom-order fields');
    if (
      customOrderFieldErrors.baseCharge ||
      customOrderFieldErrors.fabricCost ||
      customOrderFieldErrors.fallbackYards ||
      customOrderFieldErrors.productionTime ||
      customOrderFieldErrors.delivery
    ) {
      missing.push('Custom order pricing');
    }
    if (customOrderFieldErrors.rushFee || customOrderFieldErrors.rushTime) {
      missing.push('Rush order settings');
    }
    return missing;
  }, [
    assets.length,
    customMeasurementKeys.length,
    customOrderFieldErrors,
    form.audience,
    form.categoryId,
    hasPendingTaxonomy,
    form.subCategoryId,
    form.title,
    selectedDiscoveryFilterCount,
    selectedTags.length,
    missingRequiredMediaSlots,
  ]);
  const [galleryPreview, setGalleryPreview] = useState<{
    images: readonly (string | null)[];
    isCurrent: () => boolean;
  } | null>(null);
  const galleryPreviewOperation = useRef<object | null>(null);
  const galleryReturnWatch = useRef<((notify?: boolean) => void) | null>(null);
  const [preparingGalleryMedia, setPreparingGalleryMedia] = useState(false);
  const preparingImages = galleryPreview?.isCurrent() ? galleryPreview.images : undefined;
  const preparingMedia = preparingGalleryMedia || Boolean(preparingImages);
  const canPreview = missingRequiredFields.length === 0 && !preparingMedia;

  const groupedMeasurementPoints = useMemo(() => {
    if (!measurementPoints.length) return [];
    const groups = new Map<string, typeof measurementPoints>();
    for (const point of measurementPoints) {
      const categoryKey = point.category?.trim() || 'Standard';
      const formattedCategory = categoryKey
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
      const existing = groups.get(formattedCategory) ?? [];
      existing.push(point);
      groups.set(formattedCategory, existing);
    }
    return Array.from(groups.entries()).map(([category, points]) => ({
      category,
      points,
    }));
  }, [measurementPoints]);
  // True when something inside the (collapsed) Custom orders sheet is
  // missing/invalid — used to flag the row on the main form so the creator
  // knows to open it, since the inline field errors live in there.
  const customOrderNeedsAttention =
    storeCustomOrdersAllowed !== true ||
    customMeasurementKeys.length === 0 ||
    Boolean(
      customOrderFieldErrors.baseCharge ||
        customOrderFieldErrors.fabricCost ||
        customOrderFieldErrors.fallbackYards ||
        customOrderFieldErrors.productionTime ||
        customOrderFieldErrors.delivery ||
        customOrderFieldErrors.rushFee ||
        customOrderFieldErrors.rushTime,
    );

  useFocusEffect(useCallback(() => () => {
    galleryPreviewOperation.current = null;
    galleryReturnWatch.current?.(false);
    galleryReturnWatch.current = null;
    setGalleryPreview(null);
    setPreparingGalleryMedia(false);
  }, []));

  const handlePickMedia = useCallback(
    async (source: 'camera' | 'library') => {
      if (Platform.OS !== 'android' || source !== 'library') return pickMedia(source);
      if (galleryPreviewOperation.current) return false;
      const operation = {};
      galleryPreviewOperation.current = operation;
      const stop = trackAndroidGalleryReturn({
        subscribe: (listener) => {
          const subscription = AppState.addEventListener('change', listener);
          return () => subscription.remove();
        },
        schedule: (callback) => {
          const timer = setTimeout(callback, 250);
          return () => clearTimeout(timer);
        },
        setWaiting: setPreparingGalleryMedia,
      });
      galleryReturnWatch.current = stop;
      try {
        return await pickMedia(source, (images, isCurrent) => {
          if (galleryPreviewOperation.current !== operation || !isCurrent()) return;
          setGalleryPreview({ images, isCurrent });
        });
      } finally {
        if (galleryPreviewOperation.current === operation) {
          galleryPreviewOperation.current = null;
          galleryReturnWatch.current = null;
          stop();
          setGalleryPreview(null);
        }
      }
    },
    [pickMedia],
  );

  const captureMediaAnchorMetrics = useCallback(() => {
    requestAnimationFrame(() => {
      mediaAnchorRef.current?.measureInWindow((pageX, pageY, width, height) => {
        if (width <= 0 || height <= 0) return;
        setMediaAnchorMetrics({ pageX, pageY, width, height });
      });
    });
  }, []);

  const openMediaMenu = useCallback(() => {
    captureMediaAnchorMetrics();
    setMediaOpen(true);
  }, [captureMediaAnchorMetrics]);

  const mediaMenuOptions = useMemo<FloatingMenuOption[]>(
    () => [
      {
        key: 'camera',
        icon: '📷',
        title: 'Camera',
        onPress: () => {
          setPendingPickerSource('camera');
        },
      },
      {
        key: 'library',
        icon: '🖼️',
        title: 'Photo library',
        onPress: () => {
          setPendingPickerSource('library');
        },
      },
      {
        key: 'attachment',
        icon: '📎',
        title: 'Attachment',
        onPress: () => {
          setPendingPickerSource('library');
        },
      },
    ],
    [],
  );

  // Sequencing guard: only one sheet/picker is active at a time. Once the media
  // option sheet has closed (mediaOpen === false), wait for its dismissal
  // animation/interactions to settle, then launch the system picker. This stops
  // the system picker from opening on top of a still-collapsing app sheet (the
  // "layered/double-collapse" bug).
  useEffect(() => {
    if (mediaOpen || !pendingPickerSource) return;
    const source = pendingPickerSource;
    const handle = InteractionManager.runAfterInteractions(() => {
      setTimeout(() => {
        setPendingPickerSource(null);
        void handlePickMedia(source);
      }, 50);
    });
    return () => handle.cancel();
  }, [mediaOpen, pendingPickerSource, handlePickMedia]);

  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (!mediaPickerReady || autoOpenedRef.current) return;
    if (autoOpenPickerSourceParam !== 'camera' && autoOpenPickerSourceParam !== 'library') return;
    const source = autoOpenPickerSourceParam;
    const interaction = InteractionManager.runAfterInteractions(() => {
      if (autoOpenedRef.current) return;
      autoOpenedRef.current = true;
      router.setParams(AUTO_OPEN_CONSUMED_PARAMS);
      void handlePickMedia(source);
    });
    return () => interaction.cancel();
  }, [autoOpenPickerSourceParam, handlePickMedia, mediaPickerReady]);

  useEffect(() => {
    perfMeasure('catalog-plus-to-composer', 'catalog-plus-tap');
    navPerf.screenMounted('create_design');
    navPerf.mark('composer_mounted');
    navPerf.firstVisibleUi('create_design');
  }, []);

  // data_ready = all metadata finished loading (full readiness).
  useEffect(() => {
    if (!booting) {
      navPerf.dataReady('create_design');
    }
  }, [booting]);

  const loadTags = useCallback(
    async (
      isActive: () => boolean = () => true,
      options?: { forceRefresh?: boolean },
    ) => {
      // Seed from the React Query cache so re-opening the hashtag sheet shows the
      // popular tags immediately instead of flashing a loader (Issue #2).
      const cacheKey = queryKeys.tags.popular(50);
      const cached = queryClient.getQueryData<
        {
          name: string;
          usageCount: number;
          status?: 'PENDING' | 'APPROVED';
        }[]
      >(cacheKey);
      if (cached && cached.length > 0 && !options?.forceRefresh) {
        if (isActive()) {
          setTagSuggestions(cached);
          setTagError(null);
        }
      } else {
        setTagsLoading(true);
      }
      setTagError(null);

      try {
        const items = await queryClient.fetchQuery({
          queryKey: cacheKey,
          queryFn: () => TagsApi.getTags(50),
          staleTime: 5 * 60 * 1000,
        });
        if (isActive()) {
          setTagSuggestions(items);
          setTagError(null);
        }
      } catch {
        if (isActive() && !(cached && cached.length > 0)) {
          setTagSuggestions([]);
          setTagError('Could not load hashtags. You can still add your own.');
        }
      } finally {
        if (isActive()) {
          setTagsLoading(false);
        }
      }
    },
    [queryClient],
  );

  useEffect(() => {
    if (!tagsOpen) return;
    let active = true;
    void loadTags(() => active);
    return () => {
      active = false;
    };
  }, [loadTags, tagsOpen]);

  const closeCategorySheet = useCallback(() => {
    setCategoryOpen(false);
    setCategoryStep('category');
  }, []);

  const openCategorySheet = useCallback(
    (step: 'category' | 'subcategory') => {
      setDraftCategoryId(form.categoryId);
      setDraftSubCategoryId(form.subCategoryId);
      setCategoryStep(
        step === 'subcategory' && form.categoryId ? 'subcategory' : 'category',
      );
      setCategoryOpen(true);
    },
    [form.categoryId, form.subCategoryId],
  );

  const handleCategoryDone = useCallback(() => {
    if (!draftSelectedCategory) return;
    if (draftSubCategories.length > 0 && !draftSubCategoryId) {
      setCategoryStep('subcategory');
      return;
    }
    updateField('categoryId', draftCategoryId);
    updateField('subCategoryId', draftSubCategoryId);
    closeCategorySheet();
  }, [
    closeCategorySheet,
    draftCategoryId,
    draftSelectedCategory,
    draftSubCategories.length,
    draftSubCategoryId,
    updateField,
  ]);

  /**
   * Picking a garment type IS the decision — there is nothing left to confirm.
   *
   * The final step used to set the draft and wait for a Done press, which asks
   * the user to state the same intent twice. Commits from the tapped value
   * rather than from state, because the state write has not landed yet in this
   * tick and reading `draftSubCategoryId` here would commit the previous choice.
   */
  const handleSubCategorySelect = useCallback(
    (subCategoryId: string) => {
      setDraftSubCategoryId(subCategoryId);
      updateField('categoryId', draftCategoryId);
      updateField('subCategoryId', subCategoryId);
      closeCategorySheet();
    },
    [closeCategorySheet, draftCategoryId, updateField],
  );

  useEffect(() => {
    if (assets.length > 0) {
      hasEverHadAssetsRef.current = true;
    }
  }, [assets.length]);

  const shouldRedirectEmptyCreate =
    !booting &&
    !isEditMode &&
    !isBlankStart &&
    assets.length === 0 &&
    !hasEverHadAssetsRef.current &&
    !permissionIssue;

  // usable_ui = the form + footer actions are actually interactive
  useEffect(() => {
    navPerf.mark('usable_ui');
    navPerf.mark('footer_actions_visible');
  }, []);

  useEffect(() => {
    if (shouldRedirectEmptyCreate) {
      router.replace('/catalog' as any);
    }
  }, [shouldRedirectEmptyCreate]);

  const renderDiscoverySections = useCallback(
    (dimensions: FilterDimensionOption[], emptyMessage: string) => {
      if (dimensions.length === 0) {
        return (
          <AppText variant="body" tone="muted">
            {emptyMessage}
          </AppText>
        );
      }

      return dimensions.map((dimension) => {
        const help = getDiscoveryDimensionHelp(dimension.slug);
        const values = [...dimension.values].sort((a, b) => {
          const orderDelta = (a.order ?? 0) - (b.order ?? 0);
          return orderDelta || a.name.localeCompare(b.name);
        });

        return (
          <View key={dimension.id} style={styles.sheetSection}>
            <View style={styles.sheetSectionHeader}>
              <AppText variant="bodyBold">
                {getDiscoveryDimensionLabel(dimension.slug, dimension.name)}
              </AppText>
              {help ? (
                <AppText variant="captionRegular" tone="muted">
                  {help}
                </AppText>
              ) : null}
            </View>
            {values.length > 0 ? (
              <View style={styles.sheetChipWrap}>
                {values.map((value) => (
                  <Chip
                    key={value.id}
                    label={value.name}
                    selected={(filterSelection[dimension.id] ?? []).includes(
                      value.id,
                    )}
                    onPress={() =>
                      toggleFilterValue(
                        dimension.id,
                        value.id,
                        dimension.isMulti,
                      )
                    }
                  />
                ))}
              </View>
            ) : (
              <AppText variant="body" tone="muted">
                No options available yet.
              </AppText>
            )}
          </View>
        );
      });
    },
    [filterSelection, toggleFilterValue],
  );

  if (booting && isEditMode) {
    return <AppLoaderScreen message="Loading composer" />;
  }

  return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <View style={styles.header}>
          <AppBackButton fallbackHref="/catalog" />
          <View style={styles.headerCopy}>
            <AppText variant="title">Create design</AppText>
            <AppText variant="captionRegular" tone="muted">
              Edit the required fields, then preview.
            </AppText>
          </View>
        </View>

        <KeyboardAwareFormScroll
          style={styles.flex}
          contentContainerStyle={styles.content}
          // The actions scroll with the form, so the focused field only needs
          // breathing room above the keyboard, not footer room.
          bottomOffset={tokens.spacing.xl}
          extraKeyboardSpace={0}
          automaticallyAdjustKeyboardInsets={false}
        >
          {reviewFeedback ? <ReviewFeedbackCard feedback={reviewFeedback} /> : null}
          <View style={styles.mediaSection}>
            <ReviewFieldHint feedback={reviewFeedback} focus="media" />
            <View style={styles.sectionTopRow}>
              <View style={styles.sectionTitleCopy}>
                <AppText variant="bodyBold" accessibilityLiveRegion="polite">
                  {preparingMedia ? 'Preparing media…' : 'Selected media'}
                </AppText>
                <AppText
                  variant="captionRegular"
                  tone={missingRequiredMediaSlots.length > 0 || assets.length === 0 ? 'danger' : 'muted'}
                >
                  {assets.length === 0
                      ? 'Required: add Front, Back, Left Side, and Right Side'
                      : missingRequiredMediaSlots.length > 0
                        ? `Required: add ${missingRequiredMediaSlots.map(getMediaViewSlotLabel).join(', ')}`
                        : `${assets.length}/${DESIGN_EDITOR_MAX_MEDIA} selected`}
                </AppText>
              </View>
              <View ref={mediaAnchorRef} onLayout={captureMediaAnchorMetrics} collapsable={false}>
                <Button title="+" size="sm" variant="ghost" onPress={openMediaMenu} />
              </View>
            </View>
            {(assets.length > 0 || preparingImages) && (
              <DesignMediaStrip
                preparingImages={preparingImages}
                assets={assets}
                coverAssetId={coverAssetId}
                onSetCover={setCoverAssetId}
                onRemove={removeAsset}
              />
            )}
          </View>

          {missingRequiredFields.length > 0 && canSaveDraft ? (
            <Card
              padding="md"
              style={[
                styles.formCard,
                {
                  borderColor: theme.colors.danger,
                  backgroundColor: theme.colors.surfaceAlt,
                },
              ]}
            >
              <AppText variant="bodyBold" tone="danger">
                Missing required fields
              </AppText>
              <AppText
                variant="captionRegular"
                tone="muted"
                style={{ marginTop: tokens.spacing.xs }}
              >
                {missingRequiredFields.join(' • ')}
              </AppText>
            </Card>
          ) : null}

          <Card
            padding="lg"
            style={styles.formCard}
          >
            <AppText variant="bodyBold" tone="default" style={styles.sectionHeaderTitle}>
              Basic details
            </AppText>
            <View style={styles.copyBlock}>
              <RequiredFieldLabel required>Title</RequiredFieldLabel>
              <Input
                label="Title"
                hideLabel
                variant="bare"
                value={form.title}
                onChangeText={(value) => updateField('title', value)}
                placeholder="Title"
                containerStyle={styles.copyField}
              />
              <View
                style={[
                  styles.copyDivider,
                  { backgroundColor: theme.colors.border },
                ]}
              />
              <RequiredFieldLabel>Description</RequiredFieldLabel>
              <Input
                label="Description"
                hideLabel
                variant="bare"
                value={form.description}
                onChangeText={(value) => updateField('description', value)}
                placeholder="Description"
                multiline
                containerStyle={styles.copyField}
              />
            </View>
          </Card>

          {/* Section A: Categorization */}
          <Card
            padding="lg"
            style={[styles.formCard, styles.accordionCard]}
          >
            <Pressable
              onPress={() => setCategorizationExpanded(v => !v)}
              style={styles.accordionHeader}
              accessibilityRole="button"
              accessibilityLabel={`Categorization section, ${categorizationExpanded ? 'expanded' : 'collapsed'}`}
            >
              <View style={[styles.accordionIconBadge, { backgroundColor: 'transparent' }]}>
                <AppText variant="subtitle">🏷️</AppText>
              </View>
              <View style={styles.accordionHeaderCopy}>
                <AppText variant="bodyBold" tone="default" style={styles.sectionHeaderTitle}>
                  Categorization
                </AppText>
                <AppText variant="captionRegular" tone="muted">
                  Define what this design is and how it should be classified.
                </AppText>
              </View>
              <View style={[styles.accordionBadge, { backgroundColor: theme.colors.surfaceAlt }]}>
                <AppText variant="captionBold" tone="secondary">
                  3 fields
                </AppText>
              </View>
              <View style={styles.accordionChevron}>
                <AppText variant="subtitle" tone="secondary">
                  {categorizationExpanded ? '⌃' : '⌄'}
                </AppText>
              </View>
            </Pressable>

            <ReviewFieldHint feedback={reviewFeedback} focus="details" />
            {categorizationExpanded ? (
              <View style={styles.accordionBody}>
                <OptionRow
                  appearance="neutral"
                  leading="⊞"
                  title="What is it?"
                  required
                  value={categoryValue}
                  valueTone={form.categoryId||hasPendingTaxonomy ? 'muted' : 'danger'}
                  valueState={form.categoryId||hasPendingTaxonomy ? 'selected' : 'error'}
                  onPress={() => openCategorySheet('category')}
                />
                <OptionRow
                  appearance="neutral"
                  leading="👕"
                  title="Garment type"
                  required
                  value={garmentTypeValue}
                  valueTone={form.subCategoryId||hasPendingTaxonomy ? 'muted' : 'danger'}
                  valueState={form.subCategoryId||hasPendingTaxonomy ? 'selected' : 'error'}
                  onPress={() => openCategorySheet('subcategory')}
                />
                <OptionRow
                  appearance="neutral"
                  leading="#"
                  title="Hashtags"
                  required
                  value={
                    selectedTags.length > 0
                      ? `${selectedTags.length} selected`
                      : 'Select'
                  }
                  valueTone={selectedTags.length > 0 ? 'muted' : 'danger'}
                  valueState={selectedTags.length > 0 ? 'selected' : 'error'}
                  divider={false}
                  onPress={() => setTagsOpen(true)}
                />
                {selectedTags.length > 0 ? (
                  <View style={styles.selectedTagPreview}>
                    {selectedTags.map((tag) => (
                      <Chip
                        key={tag}
                        label={`${normalizeHashtagLabel(tag)}  ×`}
                        selected
                        onPress={() => {
                          updateField(
                            'tagsInput',
                            selectedTags
                              .filter((entry) => entry !== tag)
                              .join(', '),
                          );
                        }}
                      />
                    ))}
                    <Chip
                      label="+ Add"
                      onPress={() => setTagsOpen(true)}
                    />
                  </View>
                ) : null}
                <DesignTaxonomyProposalField value={form.pendingCategoryProposal} scopeKey={activeDesignId??'new'}
                  disabled={saveState.action!==null} onChange={proposal=>updateField('pendingCategoryProposal',proposal)} />
              </View>
            ) : null}
          </Card>

          {/* Section B: Audience & Style */}
          <Card
            padding="lg"
            style={[styles.formCard, styles.accordionCard]}
          >
            <Pressable
              onPress={() => setAudienceExpanded(v => !v)}
              style={styles.accordionHeader}
              accessibilityRole="button"
              accessibilityLabel={`Audience and Style section, ${audienceExpanded ? 'expanded' : 'collapsed'}`}
            >
              <View style={[styles.accordionIconBadge, { backgroundColor: 'transparent' }]}>
                <AppText variant="subtitle">👥</AppText>
              </View>
              <View style={styles.accordionHeaderCopy}>
                <AppText variant="bodyBold" tone="default" style={styles.sectionHeaderTitle}>
                  Audience & Style
                </AppText>
                <AppText variant="captionRegular" tone="muted">
                  Who it's for and the style of the design.
                </AppText>
              </View>
              <View style={[styles.accordionBadge, { backgroundColor: theme.colors.surfaceAlt }]}>
                <AppText variant="captionBold" tone="secondary">
                  4 fields
                </AppText>
              </View>
              <View style={styles.accordionChevron}>
                <AppText variant="subtitle" tone="secondary">
                  {audienceExpanded ? '⌃' : '⌄'}
                </AppText>
              </View>
            </Pressable>

            {audienceExpanded ? (
              <View style={styles.accordionBody}>
                <OptionRow
                  appearance="neutral"
                  leading="👤"
                  title="Who is it for?"
                  value={audienceLabel}
                  valueState="selected"
                  onPress={() => setAudienceOpen(true)}
                />
                <OptionRow
                  appearance="neutral"
                  leading="🎯"
                  title="Age group"
                  value={targetAgeLabel}
                  valueState="selected"
                  onPress={() => setAgeGroupOpen(true)}
                />
                <OptionRow
                  appearance="neutral"
                  leading="✨"
                  title="Style details"
                  required
                  value={
                    styleDetailsCount > 0
                      ? `${styleDetailsCount} selected`
                      : selectedDiscoveryFilterCount > 0
                        ? 'Optional'
                        : 'Select'
                  }
                  valueTone={selectedDiscoveryFilterCount > 0 ? 'muted' : 'danger'}
                  valueState={
                    selectedDiscoveryFilterCount > 0 ? 'selected' : 'error'
                  }
                  onPress={() => setStyleDetailsOpen(true)}
                />
                <OptionRow
                  appearance="neutral"
                  leading="🌍"
                  title="Cultural vibe"
                  value={
                    heritageCount > 0 ? `${heritageCount} selected` : 'Optional'
                  }
                  valueState={heritageCount > 0 ? 'selected' : 'placeholder'}
                  onPress={() => setHeritageOpen(true)}
                />
                <OptionRow
                  appearance="neutral"
                  leading="📍"
                  title="Where would you wear it?"
                  value={
                    occasionCount > 0 ? `${occasionCount} selected` : 'Optional'
                  }
                  valueState={occasionCount > 0 ? 'selected' : 'placeholder'}
                  divider={false}
                  onPress={() => setOccasionOpen(true)}
                />
              </View>
            ) : null}
          </Card>

          {/* Section C: Availability & Pricing */}
          <Card
            padding="lg"
            style={[styles.formCard, styles.accordionCard]}
          >
            <Pressable
              onPress={() => setAvailabilityExpanded(v => !v)}
              style={styles.accordionHeader}
              accessibilityRole="button"
              accessibilityLabel={`Availability and Pricing section, ${availabilityExpanded ? 'expanded' : 'collapsed'}`}
            >
              <View style={[styles.accordionIconBadge, { backgroundColor: 'transparent' }]}>
                <AppText variant="subtitle">📦</AppText>
              </View>
              <View style={styles.accordionHeaderCopy}>
                <AppText variant="bodyBold" tone="default" style={styles.sectionHeaderTitle}>
                  Availability & Pricing
                </AppText>
                <AppText variant="captionRegular" tone="muted">
                  Set the price, fit, custom orders and visibility.
                </AppText>
              </View>
              <View style={[styles.accordionBadge, { backgroundColor: theme.colors.surfaceAlt }]}>
                <AppText variant="captionBold" tone="secondary">
                  4 fields
                </AppText>
              </View>
              <View style={styles.accordionChevron}>
                <AppText variant="subtitle" tone="secondary">
                  {availabilityExpanded ? '⌃' : '⌄'}
                </AppText>
              </View>
            </Pressable>

            {availabilityExpanded ? (
              <View style={styles.accordionBody}>
                <OptionRow
                  appearance="neutral"
                  leading="💰"
                  title="Price"
                  valueTone="primary"
                  value={formatPriceSummary(form.minPrice, form.maxPrice)}
                  valueState={
                    form.minPrice || form.maxPrice ? 'selected' : 'placeholder'
                  }
                  onPress={() => setPriceOpen(true)}
                />
                <OptionRow
                  appearance="neutral"
                  leading="📦"
                  title="Fit preference"
                  value={fitPreferenceLabel}
                  valueState="selected"
                  onPress={() => setAvailabilityOpen(true)}
                />
                <OptionRow
                  appearance="neutral"
                  leading="🧵"
                  title="Custom orders"
                  subtitle={
                    customOrderNeedsAttention
                      ? 'Complete this to submit your design'
                      : `${customMeasurementKeys.length} field${customMeasurementKeys.length === 1 ? '' : 's'}`
                  }
                  value="Required"
                  valueTone={customOrderNeedsAttention ? 'danger' : undefined}
                  valueState={customOrderNeedsAttention ? 'error' : 'selected'}
                  onPress={() => setCustomOrdersOpen(true)}
                />
                <OptionRow
                  appearance="neutral"
                  leading="🌍"
                  title="Who can see this?"
                  value={
                    PRIVACY_OPTIONS.find((entry) => entry.value === form.visibility)
                      ?.label ?? 'Everyone'
                  }
                  valueState="selected"
                  divider={false}
                  onPress={() => setPrivacyOpen(true)}
                />
              </View>
            ) : null}
          </Card>

          {loadingError ? (
            <Card
              padding="md"
              style={[
                styles.requiredCard,
                { borderColor: theme.colors.border },
              ]}
            >
              <AppText variant="bodyBold">
                Metadata could not fully load
              </AppText>
              <AppText variant="captionRegular" tone="muted">
                {loadingError}
              </AppText>
              <Button
                title="Retry metadata"
                size="sm"
                variant="neutralOutline"
                onPress={() => void retryBootstrap()}
              />
            </Card>
          ) : null}
          {/*
            The actions END the form — no pinned bar under it.

            Pinned below the scroll, the footer took its own strip of page
            colour, and the form was cut off at that strip's edge: the dark
            band under Save draft / Preview (owner, Nov 2026: "the idea was to
            have those buttons be without an obvious layer or bg"). 279b20e
            moved them into the form; a later SIT merge brought the pinned
            footer back. In the form they also never sit on a typed field.
          */}
          <View
            style={[
              styles.footerActions,
              {
                paddingTop: tokens.spacing.md,
                paddingBottom: Math.max(
                  insets.bottom + tokens.spacing.xl,
                  tokens.spacing['2xl'],
                ),
              },
            ]}
          >
            {!canSaveDraft ? (
              <AppText
                variant="captionRegular"
                tone="muted"
                style={styles.draftHelper}
              >
                Add a title to save this as a draft.
              </AppText>
            ) : !canPreview ? (
              <AppText
                variant="captionRegular"
                tone="danger"
                style={styles.draftHelper}
              >
                Required: {missingRequiredFields[0]}{' '}
                {missingRequiredFields.length > 1
                  ? `(+${missingRequiredFields.length - 1} more)`
                  : ''}
              </AppText>
            ) : null}
            <View style={styles.actionRow}>
              <View style={styles.actionButton}>
                <Button
                  title={
                    saveState.action === 'draft'
                      ? 'Saving draft...'
                      : 'Save draft'
                  }
                  variant="neutralOutline"
                  loading={saveState.action === 'draft'}
                  disabled={!canSaveDraft || preparingMedia || Boolean(saveState.action)}
                  onPress={() => void save('draft')}
                  fullWidth
                />
              </View>
              <View style={styles.actionButton}>
                <Button
                  title="Preview →"
                  disabled={!canPreview}
                  onPress={() =>
                    drillDownPush('/catalog/create-design/preview' as any)
                  }
                  fullWidth
                />
              </View>
            </View>
          </View>
        </KeyboardAwareFormScroll>
{renderSheets ? (
        <>
          <AppSelectSheet
            visible={privacyOpen}
        title="Who can see this?"
        subtitle={CREATOR_METADATA_HELP.visibility}
        options={PRIVACY_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
        value={form.visibility}
        onChange={(value) => updateField('visibility', value as 'PUBLIC' | 'PRIVATE')}
        onClose={() => setPrivacyOpen(false)}
      />

      <AppBottomSheet
        visible={categoryOpen}
        title={categoryStep === 'category' ? 'What is it?' : 'Garment type'}
        subtitle={categoryStep === 'category' ? 'Choose the garment or item family.' : 'Choose the specific garment type.'}
        onClose={closeCategorySheet}
        onDone={handleCategoryDone}
        doneLabel={categoryStep === 'category' ? 'Next' : 'Done'}
        doneDisabled={!draftSelectedCategory || (draftSubCategories.length > 0 && !draftSubCategoryId)}
        showCloseButton
        keyboardBehavior="none"
      >
        {categoryStep === 'subcategory' && draftSelectedCategory ? (
          <Pressable onPress={() => setCategoryStep('category')} style={styles.sheetBackRow}>
            <AppText variant="captionBold" tone="primary">&lt; Change item family</AppText>
          </Pressable>
        ) : null}
        <View style={styles.optionCardList}>
          {(categoryStep === 'category' ? categoryOptions : draftSubCategories.map((subCategory) => ({
            value: subCategory.id,
            label: subCategory.name,
          }))).map((option) => {
            const selected = categoryStep === 'category'
              ? option.value === draftCategoryId
              : option.value === draftSubCategoryId;
            return (
              <Pressable
                key={option.value}
                onPress={() => {
                  if (categoryStep === 'category') {
                    setDraftCategoryId(option.value);
                    setDraftSubCategoryId('');
                    setCategoryStep('subcategory');
                    return;
                  }
                  handleSubCategorySelect(option.value);
                }}
                style={({ pressed }) => [
                  styles.categoryOption,
                  {
                    backgroundColor: 'transparent',
                    borderColor: 'transparent',
                    borderWidth: 0,
                  },
                  pressed ? styles.optionPressed : null,
                ]}
              >
                <LiquidGlassFill glassRole={selected ? 'brandSoft' : 'control'} borderRadius={tokens.radius.lg} />
                <AppText variant="bodyBold" tone={selected ? 'primary' : 'default'}>
                  {option.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        {categoryStep === 'category' && categoryOptions.length === 0 ? (
          <AppText variant="body" tone="muted">No item families are configured yet.</AppText>
        ) : null}
        {categoryStep === 'subcategory' && draftSelectedCategory && draftSubCategories.length === 0 ? (
          <Card padding="md" style={styles.inlineNotice}>
            <AppText variant="bodyBold">No garment types yet</AppText>
            <AppText variant="captionRegular" tone="muted">
              You can save a draft with this item family. Going live requires a configured garment type.
            </AppText>
          </Card>
        ) : null}
      </AppBottomSheet>

      <AppMultiSelectSheet
        visible={tagsOpen}
        title="Hashtags"
        subtitle={CREATOR_METADATA_HELP.hashtags}
        options={tagOptions}
        values={selectedTags}
        onChange={(values) => {
          updateField('tagsInput', values.join(', '));
        }}
        onClose={() => setTagsOpen(false)}
        emptyMessage="No suggestions found. Type a hashtag and tap Add."
        errorMessage={tagError}
        loading={tagsLoading}
        onRetry={() => void loadTags(() => true, { forceRefresh: true })}
        maxSelected={10}
        popularLabel="Popular Hashtags:"
        searchInputLabel="Search hashtags"
        searchPlaceholder="Search or create a hashtag..."
        searchEmptyMessage="No suggestions found. Type a hashtag and tap Add."
        customInputLabel="Custom hashtag"
        customPlaceholder="Add custom hashtag"
        doneLabel="Save tags"
      />

      <AppBottomSheet
        visible={priceOpen}
        title="Price range"
        onClose={() => setPriceOpen(false)}
        showCloseButton
        footer={
          <View style={styles.sheetActionRow}>
            <View style={styles.actionButton}>
              <Button title="Cancel" variant="neutralOutline" onPress={() => setPriceOpen(false)} fullWidth />
            </View>
            <View style={styles.actionButton}>
              <Button title="Save" disabled={Boolean(priceError)} onPress={() => setPriceOpen(false)} fullWidth />
            </View>
          </View>
        }
      >
        <View style={[styles.priceSummaryCard, { backgroundColor: theme.colors.surfaceCard ?? theme.colors.surface, ...tokens.elevation.sm }]}>
          <AppText variant="captionBold" tone="muted">Displayed price</AppText>
          <AppText variant="subtitle">{formatPriceSummary(form.minPrice, form.maxPrice)}</AppText>
        </View>
        <View style={styles.priceRow}>
          <Input
            label="Minimum"
            value={form.minPrice}
            onChangeText={(value) => updateField('minPrice', value.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="0"
            containerStyle={styles.priceInput}
            error={priceRangeError.min ?? undefined}
          />
          <Input
            label="Maximum"
            value={form.maxPrice}
            onChangeText={(value) => updateField('maxPrice', value.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="0"
            containerStyle={styles.priceInput}
            error={priceRangeError.max ?? undefined}
          />
        </View>
        {priceError ? (
          <AppText variant="captionRegular" tone="danger">{priceError}</AppText>
        ) : (
          <AppText variant="captionRegular" tone="muted">
            Leave either field empty if the design only needs a starting or maximum reference price.
          </AppText>
        )}
      </AppBottomSheet>

      <AppBottomSheet
        visible={availabilityOpen}
        title="Fit preference"
        onClose={() => setAvailabilityOpen(false)}
        showCloseButton
        keyboardBehavior="none"
      >
        <View style={styles.sheetSection}>
          <View style={styles.sheetChipWrap}>
            {(['SLIM', 'REGULAR', 'LOOSE', 'OVERSIZED'] as const).map((value) => (
              <Chip key={value} label={DESIGN_FIT_PREFERENCE_LABELS[value]} selected={form.fitPreference === value} onPress={() => updateField('fitPreference', value)} />
            ))}
          </View>
        </View>

      </AppBottomSheet>

      <AppBottomSheet
        visible={customOrdersOpen}
        title="Custom orders"
        onClose={() => setCustomOrdersOpen(false)}
        showCloseButton
        scrollable
      >
        <AppText variant="captionRegular" tone="muted">
          Every design is made to order. Complete this setup to submit your design and take orders.
        </AppText>

        <View style={styles.sheetSection}>
          <RequiredFieldLabel required>Required custom-order fields</RequiredFieldLabel>
          <AppText variant="captionRegular" tone="muted">
            Select the exact buyer measurement fields for this design.
          </AppText>
          {groupedMeasurementPoints.length > 0 ? (
            groupedMeasurementPoints.map(({ category, points }) => (
              <View key={category} style={styles.measurementGroup}>
                {groupedMeasurementPoints.length > 1 ? (
                  <AppText variant="captionBold" tone="secondary" style={styles.measurementGroupHeader}>
                    {category}
                  </AppText>
                ) : null}
                <View style={styles.sheetChipWrap}>
                  {points.map((point) => (
                    <Chip
                      key={point.key}
                      label={point.label || point.key}
                      selected={customMeasurementKeys.includes(point.key)}
                      onPress={() => toggleMeasurementKey(point.key)}
                    />
                  ))}
                </View>
              </View>
            ))
          ) : (
            <AppText variant="body" tone="muted">
              No measurement fields are available for this audience.
            </AppText>
          )}
          <View style={styles.priceRow}>
            <Input
              label="Base charge (₦)"
              value={form.baseProductionCharge}
              onChangeText={(value) => updateField('baseProductionCharge', value.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="5000"
              containerStyle={styles.priceInput}
              error={customOrderFieldErrors.baseCharge ?? undefined}
            />
            <Input
              label="Fabric / yd (₦)"
              value={form.fabricCostPerYard}
              onChangeText={(value) => updateField('fabricCostPerYard', value.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="2500"
              containerStyle={styles.priceInput}
              error={customOrderFieldErrors.fabricCost ?? undefined}
            />
          </View>
          <View style={[styles.switchRow, { marginTop: tokens.spacing.md }]}>
            <View style={styles.switchCopy}>
              <AppText variant="bodyBold">Rush orders</AppText>
              <AppText variant="captionRegular" tone="muted">
                {storeRushAllowed === true ? "Allow buyers to pay extra for faster production." : storeRushAllowed === false ? "Rush orders are disabled in Store Settings." : "Store rush settings could not be confirmed."}
              </AppText>
            </View>
            <ThemedSwitch
              disabled={storeCustomOrdersAllowed !== true || (storeRushAllowed !== true && !form.rushEnabled)}
              value={form.rushEnabled}
              onValueChange={(value) => updateField('rushEnabled', value)}
            />
          </View>
          {storeCustomOrdersAllowed !== true ? <AppText variant="captionRegular" tone="muted">{storeCustomOrdersAllowed === false ? "Custom orders are disabled in Store Settings. You can still save a design draft." : "Store custom-order settings could not be confirmed."}</AppText> : null}
          {storeRushAllowed !== true && form.rushEnabled ? <AppText variant="captionRegular" tone="muted">Saved rush setup is retained but unavailable for new rush orders.</AppText> : null}
          {form.rushEnabled ? (
            <Reanimated.View
              entering={FadeIn.duration(140)}
              exiting={FadeOut.duration(120)}
              layout={LinearTransition.duration(180)}
              style={styles.sheetSection}
            >
              <View style={styles.priceRow}>
                <Input
                  label="Rush fee (₦)"
                  value={form.rushFee}
                  onChangeText={(value) => updateField('rushFee', value.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="2000"
                  containerStyle={styles.priceInput}
                  error={customOrderFieldErrors.rushFee ?? undefined}
                />
                <Input
                  label="Rush lead (days)"
                  value={form.rushProductionLeadDays}
                  onChangeText={(value) => updateField('rushProductionLeadDays', value.replace(/[^0-9]/g, ''))}
                  keyboardType="numeric"
                  placeholder="3"
                  containerStyle={styles.priceInput}
                  error={customOrderFieldErrors.rushTime ?? undefined}
                />
              </View>
              <AppText variant="captionRegular" tone="muted">
                {rushFeeCap != null
                  ? `Rush fee up to ${formatNaira(rushFeeCap)} (70% of the outfit estimate). `
                  : 'Rush fee up to 70% of the outfit estimate. '}
                Rush lead 1-3 days (72 hours max), shorter than production time.
              </AppText>
            </Reanimated.View>
          ) : null}

          <View style={styles.sheetSection}>
            <RequiredFieldLabel required>Fabric sourcing</RequiredFieldLabel>
            <View style={styles.segmentedControl}>
              {([
                { value: 'BRAND_SOURCED', label: 'Brand Sourced' },
                { value: 'BUYER_SUPPLIED', label: 'Buyer Supplied' },
                { value: 'EITHER', label: 'Either' },
              ] as const).map((opt) => {
                const isSelected = form.fabricSourcingMode === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => updateField('fabricSourcingMode', opt.value)}
                    style={[
                      styles.segmentButton,
                      {
                        backgroundColor: 'transparent',
                        borderColor: 'transparent',
                        borderWidth: 0,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                  >
                    <LiquidGlassFill glassRole={isSelected ? 'brand' : 'control'} borderRadius={tokens.radius.md} />
                    <AppText
                      variant="captionBold"
                      tone={isSelected ? 'inverse' : 'default'}
                      style={styles.segmentButtonText}
                    >
                      {opt.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.priceRow}>
            <Input
              label="Delivery min (days)"
              value={form.deliveryMinDays}
              onChangeText={(value) => updateField('deliveryMinDays', value.replace(/[^0-9]/g, ''))}
              keyboardType="numeric"
              placeholder="2"
              containerStyle={styles.priceInput}
              error={deliveryRangeError.min ?? customOrderFieldErrors.deliveryMin ?? undefined}
            />
            <Input
              label="Delivery max (days)"
              value={form.deliveryMaxDays}
              onChangeText={(value) => updateField('deliveryMaxDays', value.replace(/[^0-9]/g, ''))}
              keyboardType="numeric"
              placeholder="5"
              containerStyle={styles.priceInput}
              error={deliveryRangeError.max ?? customOrderFieldErrors.deliveryMax ?? undefined}
            />
          </View>
          <View style={styles.priceRow}>
            <Input
              label="Production (days)"
              value={form.productionLeadDays}
              onChangeText={(value) => updateField('productionLeadDays', value.replace(/[^0-9]/g, ''))}
              keyboardType="numeric"
              placeholder={String(productionLeadCap ?? 7)}
              containerStyle={styles.priceInput}
              error={customOrderFieldErrors.productionTime ?? undefined}
            />
            <Input
              label="Fallback (yards)"
              value={form.fallbackOutputYards}
              onChangeText={(value) => updateField('fallbackOutputYards', value.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="4"
              containerStyle={styles.priceInput}
              error={customOrderFieldErrors.fallbackYards ?? undefined}
            />
          </View>

          <View style={styles.priceRow}>
            <Input
              label="Average base (yards)"
              value={form.averageBaseYards}
              onChangeText={(value) => updateField('averageBaseYards', value.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="3.5"
              containerStyle={styles.priceInput}
            />
            <Input
              label="Delivery scope"
              value={form.deliveryScope}
              onChangeText={(value) => updateField('deliveryScope', value)}
              placeholder={DESIGN_CUSTOM_ORDER_DEFAULTS.deliveryScope}
              containerStyle={styles.priceInput}
            />
          </View>
          <Input
            label="Additional instructions"
            value={form.buyerInstructionText}
            onChangeText={(value) => updateField('buyerInstructionText', value)}
            multiline
            placeholder="Any special instructions for buyers..."
          />
          <Input
            label="Private notes"
            value={form.notes}
            onChangeText={(value) => updateField('notes', value)}
            multiline
            placeholder="Internal notes about this configuration..."
          />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: tokens.spacing.md }}>
            <AppText variant="captionBold">Revision policy</AppText>
            <Pressable onPress={() => setRevisionPolicyOpen(true)}>
              <AppText variant="captionBold" tone="primary">Presets</AppText>
            </Pressable>
          </View>
          <Input
            label="Revision policy"
            hideLabel
            value={form.revisionPolicy}
            onChangeText={(value) => updateField('revisionPolicy', value)}
            multiline
            placeholder={DESIGN_CUSTOM_ORDER_DEFAULTS.revisionPolicy}
            containerStyle={{ marginTop: 4 }}
          />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: tokens.spacing.md }}>
            <AppText variant="captionBold">Return policy</AppText>
            <Pressable onPress={() => setReturnPolicyOpen(true)}>
              <AppText variant="captionBold" tone="primary">Presets</AppText>
            </Pressable>
          </View>
          <Input
            label="Return policy"
            hideLabel
            value={form.returnPolicy}
            onChangeText={(value) => updateField('returnPolicy', value)}
            multiline
            placeholder={DESIGN_CUSTOM_ORDER_DEFAULTS.returnPolicy}
            containerStyle={{ marginTop: 4 }}
          />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: tokens.spacing.md }}>
            <AppText variant="captionBold">Defect policy</AppText>
            <Pressable onPress={() => setDefectPolicyOpen(true)}>
              <AppText variant="captionBold" tone="primary">Presets</AppText>
            </Pressable>
          </View>
          <Input
            label="Defect policy"
            hideLabel
            value={form.defectPolicy}
            onChangeText={(value) => updateField('defectPolicy', value)}
            multiline
            placeholder={DESIGN_CUSTOM_ORDER_DEFAULTS.defectPolicy}
            containerStyle={{ marginTop: 4 }}
          />
        </View>
      </AppBottomSheet>

      <AppSelectSheet
        visible={audienceOpen}
        title="Who is it for?"
        subtitle={CREATOR_METADATA_HELP.audience}
        options={CREATOR_AUDIENCE_OPTIONS}
        value={form.audience}
        onChange={(value) => updateField('audience', value as typeof form.audience)}
        onClose={() => setAudienceOpen(false)}
      />

      <AppSelectSheet
        visible={ageGroupOpen}
        title="Age group"
        options={TARGET_AGE_OPTIONS}
        value={form.targetAgeGroup}
        onChange={(value) => updateField('targetAgeGroup', value as typeof form.targetAgeGroup)}
        onClose={() => setAgeGroupOpen(false)}
      />

      <AppSelectSheet
        visible={revisionPolicyOpen}
        title="Revision Policy Presets"
        options={REVISION_POLICY_PRESETS}
        value={form.revisionPolicy}
        onChange={(value) => {
          updateField('revisionPolicy', value);
          setRevisionPolicyOpen(false);
        }}
        onClose={() => setRevisionPolicyOpen(false)}
      />

      <AppSelectSheet
        visible={returnPolicyOpen}
        title="Return Policy Presets"
        options={RETURN_POLICY_PRESETS}
        value={form.returnPolicy}
        onChange={(value) => {
          updateField('returnPolicy', value);
          setReturnPolicyOpen(false);
        }}
        onClose={() => setReturnPolicyOpen(false)}
      />

      <AppSelectSheet
        visible={defectPolicyOpen}
        title="Defect Policy Presets"
        options={DEFECT_POLICY_PRESETS}
        value={form.defectPolicy}
        onChange={(value) => {
          updateField('defectPolicy', value);
          setDefectPolicyOpen(false);
        }}
        onClose={() => setDefectPolicyOpen(false)}
      />

      <AppBottomSheet
        visible={styleDetailsOpen}
        title="Style details"
        subtitle={CREATOR_METADATA_HELP.style}
        onClose={() => setStyleDetailsOpen(false)}
        showCloseButton
        keyboardBehavior="none"
      >
        {() => renderDiscoverySections(styleDetailDimensions, 'Style details could not load. You can still save a draft.')}
      </AppBottomSheet>

      <AppBottomSheet
        visible={heritageOpen}
        title="Cultural vibe"
        subtitle={CREATOR_METADATA_HELP.heritage}
        onClose={() => setHeritageOpen(false)}
        showCloseButton
        keyboardBehavior="none"
      >
        {() => renderDiscoverySections(heritageDimensions, 'Cultural vibe options could not load. You can still save a draft.')}
      </AppBottomSheet>

      <AppBottomSheet
        visible={occasionOpen}
        title="Where would you wear it?"
        subtitle={CREATOR_METADATA_HELP.occasion}
        onClose={() => setOccasionOpen(false)}
        showCloseButton
        keyboardBehavior="none"
      >
        {() => renderDiscoverySections(occasionDimensions, 'Occasion options could not load. You can still save a draft.')}
      </AppBottomSheet>

      <AppFloatingMenu
        visible={mediaOpen}
        anchorRef={mediaAnchorRef}
        anchorMetrics={mediaAnchorMetrics}
        options={mediaMenuOptions}
        onClose={() => setMediaOpen(false)}
      />

      <AppBottomSheet
        visible={Boolean(permissionIssue)}
        title={permissionIssue?.title}
        subtitle={permissionIssue?.message}
        onClose={clearPermissionIssue}
        showCloseButton
        keyboardBehavior="none"
        footer={
          <View style={styles.permissionActions}>
            <Button
              title="Try again"
              variant="neutralOutline"
              onPress={() => {
                const source = permissionIssue?.source;
                clearPermissionIssue();
                if (source) void handlePickMedia(source);
              }}
            />
            <Button title="Open settings" onPress={() => void openMediaPermissionSettings()} />
          </View>
        }
      >
        <AppText variant="body" tone="muted">
          You can close this sheet and tap Camera or Select from library again at any time.
        </AppText>
      </AppBottomSheet>
      </>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
    paddingBottom: tokens.spacing.md,
  },
  headerCopy: {
    flex: 1,
    gap: tokens.spacing.xs,
    minWidth: 0,
  },
  content: {
    gap: tokens.spacing.lg,
    paddingHorizontal: tokens.spacing.lg,
    paddingBottom: tokens.spacing.xl,
    paddingTop: tokens.spacing.sm,
  },
  sectionTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
    minHeight: tokens.button.sm.height,
  },
  sectionTitleCopy: {
    flex: 1,
    gap: tokens.spacing.xs,
    minWidth: 0,
  },
  mediaSection: {
    gap: tokens.spacing.md,
  },
  mediaStrip: {
    gap: tokens.spacing.sm,
    paddingRight: tokens.spacing.sm,
  },
  assetCard: {
    width: 172,
    gap: tokens.spacing.sm,
  },
  assetPreview: {
    width: 172,
    height: 224,
    borderRadius: tokens.radius.xl,
  },
  assetBadge: {
    position: 'absolute',
    top: tokens.spacing.sm,
    left: tokens.spacing.sm,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
  },
  assetActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },

  formCard: {
    gap: tokens.spacing.md,
  },
  copyBlock: {
    marginTop: tokens.spacing.xs,
  },
  sectionHeaderTitle: {
    // Colour comes from `tone="primary"` on the call sites. It used to be a
    // `color` here, which AppText strips by design — so the header rendered in
    // default ink and every mount of this screen logged "Ignored forbidden
    // style override".
    marginBottom: tokens.spacing.md,
  },
  copyField: {
    paddingVertical: tokens.spacing.xs,
  },
  copyDivider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  quickChipRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  selectedTagPreview: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
    paddingTop: tokens.spacing.xs,
  },

  requiredCard: {
    gap: tokens.spacing.xs,
  },
  requiredList: {
    gap: tokens.spacing.xs,
  },
  priceRow: {
    flexDirection: 'row',
    gap: tokens.spacing.md,
  },
  priceSummaryCard: {
    borderRadius: tokens.radius.lg,
    gap: tokens.spacing.xs,
    padding: tokens.spacing.md,
  },
  priceInput: {
    flex: 1,
  },
  sheetSection: {
    gap: tokens.spacing.sm,
  },
  sheetSectionHeader: {
    gap: tokens.spacing.xs,
  },
  sheetChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  measurementGroup: {
    gap: tokens.spacing.xs,
    marginTop: tokens.spacing.xs,
  },
  measurementGroupHeader: {
    marginBottom: tokens.spacing.xs,
    letterSpacing: 0.2,
  },
  segmentedControl: {
    flexDirection: 'row',
    gap: tokens.spacing.xs,
    width: '100%',
  },
  segmentButton: {
    overflow: 'hidden',
    flex: 1,
    minHeight: 40,
    paddingHorizontal: tokens.spacing.xs,
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.md,
    borderWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentButtonText: {
    textAlign: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  switchCopy: {
    flex: 1,
    gap: tokens.spacing.xs,
  },
  permissionActions: {
    gap: tokens.spacing.sm,
  },
  optionCardList: {
    gap: tokens.spacing.sm,
  },
  categoryOption: {
    overflow: 'hidden',
    minHeight: tokens.button.md.height,
    borderRadius: tokens.radius.lg,
    borderWidth: 0,
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
  },
  optionPressed: {
    opacity: 0.76,
  },
  sheetBackRow: {
    alignSelf: 'flex-start',
    paddingVertical: tokens.spacing.xs,
  },
  inlineNotice: {
    gap: tokens.spacing.xs,
  },
  sheetActionRow: {
    flexDirection: 'row',
    gap: tokens.spacing.md,
    alignItems: 'stretch',
  },
  footerActions: {
    gap: tokens.spacing.sm,
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
    paddingTop: tokens.spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: tokens.spacing.md,
    alignItems: 'stretch',
  },
  actionButton: {
    flex: 1,
  },
  draftHelper: {
    textAlign: 'center',
  },
  accordionCard: {
    borderWidth: 0,
    borderRadius: tokens.radius.xl,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
  },
  accordionIconBadge: {
    width: 38,
    height: 38,
    borderRadius: tokens.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionHeaderCopy: {
    flex: 1,
    gap: 2,
  },
  accordionBadge: {
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 4,
    borderRadius: tokens.radius.full,
  },
  accordionChevron: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionBody: {
    marginTop: tokens.spacing.md,
    gap: tokens.spacing.xs,
  },
});
