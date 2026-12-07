import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  PanResponder,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
  useWindowDimensions,
  Animated as RNAnimated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { BagPulseIcon } from '@/components/ui/BagPulseIcon';
import CollectionCommentsSheet, { getCommentsSheetHeight } from '@/components/catalog/CollectionCommentsSheet';
import ReviewsTab from '@/components/reviews/ReviewsTab';
import { MuseLoader } from '@/components/ui/MuseLoader';
import { StableImage } from '@/components/ui/StableImage';
import { WiezLiquidGlass } from '@/components/ui/WiezLiquidGlass';
import { AspectAwareMedia } from '@/src/components/media/AspectAwareMedia';
import {
  MobileStoreApi,
  type BagSourceType,
  type ProductBagStatus,
  type StoreProduct,
} from '@/src/api/StoreApi';
import {
  brandApi,
  type CollectionDetailDto,
  type CollectionDetailMediaDto,
} from '@/src/api/BrandApi';
import { SavedItemsApi } from '@/src/api/SavedItemsApi';
import { trackMobileEvent } from '@/src/analytics/mobileAnalytics';
import { useAuth } from '@/src/auth/AuthContext';
import { useMobileBagging } from '@/src/features/bagging/useMobileBagging';
import { useResolvedImageAsset } from '@/src/hooks/useResolvedImageUri';
import { queryClient, WIEZ_QUERY_STALE_TIME_MS } from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';
import { navPerf } from '@/src/utils/navPerf';
import { contentReferenceToParams } from '@/src/features/messaging/contentReference';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { BAG_IT_LABEL } from '@/src/constants/bagging';
import { AruIcon } from '@/components/icons/AruIcon';
import { tokens } from '@/src/styles/tokens';
import { CLIP_ADDED_TOAST, CLIP_REMOVED_TOAST, clipAccessibilityLabel, clipActionLabel } from '@/src/constants/clipping';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { useShopperOnlyAction } from '@/src/features/bagging/useShopperOnlyAction';
import type { SizeRecommendationResponse } from '@/src/api/ProfileApi';
import { CONFIDENCE_LABELS, SIZING_REGION_LABELS } from '@/src/utils/sizeRecommendation';
import { isWiezDebugEnabled } from '@/src/features/feed/utils/feedDiagnostics';
import { backOrNavigate, drillDownPush } from '@/src/utils/mobileNavigation';
import MobileMarketSuggestionBlocks from './MobileMarketSuggestionBlocks';
import { formatMoney } from '@/src/utils/money';

type CommerceSourceType = Extract<BagSourceType, 'PRODUCT' | 'DESIGN'>;

type ViewerMediaEntry = {
  id: string;
  url: string | null;
  fileId: string | null;
  label: string;
  imageWidth?: number;
  imageHeight?: number;
  imageAspectRatio?: number;
  blurhash?: string | null;
  dominantColor?: string | null;
};

type MarketCommerceViewerProps = {
  sourceType: CommerceSourceType;
  sourceId: string;
  initialTitle?: string | null;
  initialBrandId?: string | null;
  initialBrandName?: string | null;
  initialPriceLabel?: string | null;
  initialMediaUrl?: string | null;
  initialMediaFileId?: string | null;
  fallbackHref?: string;
  openComments?: boolean;
  initialCommentId?: string | null;
};

const EMPTY_MEDIA_ID = 'empty-media';
const ACTION_KIND_BAG = 'bag';
const ACTION_KIND_SAVE = 'save';
const ACTION_KIND_MESSAGE = 'message';
const ACTION_KIND_SHARE = 'share';

const COLLAPSED_SHEET_HEIGHT = 40;
const IN_BAG_PILL_GLASS_SIZE = { width: 152, height: 30 } as const;
const SHEET_FLING_VELOCITY = 0.4;
const MESSAGE_EMOJI = '✉️';
const WISHLIST_EMOJI_ON = '💖';
const WISHLIST_EMOJI_OFF = '🤍';
const BACK_EMOJI = '\u{1F448}';
const VIEWER_STAGE_MATTE = tokens.themes.dark.colors.bg;
const VIEWER_GLYPH_SHADOW = tokens.themes.dark.colors.backdrop;
const WHY_SIZE_EMOJI = 'ℹ️';
const SHEET_SPRING = {
  damping: 22,
  stiffness: 220,
  mass: 0.85,
  overshootClamping: true,
} as const;

const shouldLogViewerTiming = () =>
  isWiezDebugEnabled('network') ||
  process.env.EXPO_PUBLIC_BAGGING_OBSERVABILITY === 'true';

const logViewerTiming = (event: string, startedAt: number, context: Record<string, unknown>) => {
  if (!shouldLogViewerTiming()) return;
  console.debug('[bagging:timing]', {
    event: `mobile.market_viewer.${event}.duration`,
    durationMs: Date.now() - startedAt,
    ...context,
  });
};

const asString = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const formatPrice = (amount?: number | null, currency = 'NGN') => {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
  return formatMoney(amount, currency);
};

const getProductPrice = (product: StoreProduct) =>
  product.effectivePrice ?? product.salePrice ?? product.price;

const getTotalStock = (product: Pick<StoreProduct, 'stock' | 'variants'>) => {
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    return product.variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0);
  }
  return Number(product.stock || 0);
};

const getOwnerName = (owner?: CollectionDetailDto['owner'] | null) => {
  if (!owner) return null;
  const name = [
    owner.brandFullName,
    owner.username,
    [owner.firstName, owner.lastName].filter(Boolean).join(' '),
  ].map(asString).find(Boolean);
  return name ?? null;
};

const getCollectionMediaDirectUrl = (media: CollectionDetailMediaDto) =>
  asString(media.url) ??
  asString(media.secureUrl) ??
  asString(media.s3Url) ??
  asString(media.previewUrl) ??
  asString(media.file?.secureUrl) ??
  asString(media.file?.s3Url) ??
  asString(media.file?.url);

const getCollectionMediaFileId = (media: CollectionDetailMediaDto) =>
  asString(media.fileId) ??
  asString(media.fileUploadId) ??
  asString(media.uploadFileId) ??
  asString(media.file?.fileId) ??
  asString(media.file?.id) ??
  asString(media.id);

const viewerMediaUrlPath = (url: string | null): string | null => {
  if (!url) return null;
  const queryStart = url.indexOf('?');
  return queryStart >= 0 ? url.slice(0, queryStart) : url;
};

const dedupeViewerMedia = (entries: ViewerMediaEntry[]): ViewerMediaEntry[] => {
  const kept: ViewerMediaEntry[] = [];
  for (const entry of entries) {
    if (!entry.url && !entry.fileId) continue;
    const path = viewerMediaUrlPath(entry.url);
    const duplicate = kept.some(
      (candidate) =>
        (entry.fileId && candidate.fileId === entry.fileId) ||
        (path !== null && viewerMediaUrlPath(candidate.url) === path),
    );
    if (!duplicate) kept.push(entry);
  }
  return kept;
};

const buildProductMedia = (product: StoreProduct): ViewerMediaEntry[] => {
  const fromImages = product.images.map((image, index) => ({
    id: `${product.id}:image:${image.fileId ?? image.url ?? index}`,
    url: image.url ?? null,
    fileId: image.fileId ?? null,
    label: `${product.name} ${index + 1}`,
  }));
  const entries: ViewerMediaEntry[] =
    fromImages.length > 0
      ? fromImages
      : [
          {
            id: `${product.id}:cover`,
            url: product.coverImage ?? null,
            fileId: product.coverImageId ?? null,
            label: product.name,
          },
        ];

  return dedupeViewerMedia(entries);
};

const readPositiveNumber = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
};

const getMediaGeometry = (media: CollectionDetailMediaDto) => {
  const file = media.file as (CollectionDetailMediaDto['file'] & {
    width?: number | null;
    height?: number | null;
    aspectRatio?: number | null;
    blurhash?: string | null;
    dominantColor?: string | null;
  }) | null | undefined;
  const raw = media as CollectionDetailMediaDto & {
    width?: number | null;
    height?: number | null;
    aspectRatio?: number | null;
    blurhash?: string | null;
    dominantColor?: string | null;
  };
  const imageWidth = readPositiveNumber(raw.width) ?? readPositiveNumber(file?.width);
  const imageHeight = readPositiveNumber(raw.height) ?? readPositiveNumber(file?.height);
  const imageAspectRatio =
    readPositiveNumber(raw.aspectRatio) ??
    readPositiveNumber(file?.aspectRatio) ??
    (imageWidth && imageHeight ? imageWidth / imageHeight : undefined);
  return {
    imageWidth,
    imageHeight,
    imageAspectRatio,
    blurhash: asString(raw.blurhash) ?? asString(file?.blurhash),
    dominantColor: asString(raw.dominantColor) ?? asString(file?.dominantColor),
  };
};

const buildDesignMedia = (detail: CollectionDetailDto): ViewerMediaEntry[] => {
  const fromMedias = (detail.medias ?? []).map((media, index) => ({
    id: `${detail.id}:media:${media.id ?? index}`,
    url: getCollectionMediaDirectUrl(media),
    fileId: getCollectionMediaFileId(media),
    label: media.caption ?? `${detail.title} ${index + 1}`,
    ...getMediaGeometry(media),
  }));

  const entries: ViewerMediaEntry[] =
    fromMedias.length > 0
      ? fromMedias
      : [
          {
            id: `${detail.id}:cover`,
            url: detail.coverImageUrl ?? null,
            fileId: detail.coverMediaId ?? null,
            label: detail.title,
          },
        ];

  return dedupeViewerMedia(entries);
};

function MediaSlide({
  item,
  width,
  height,
  sourceId,
  sourceType,
  index,
}: {
  item: ViewerMediaEntry;
  width: number;
  height: number;
  sourceId: string;
  sourceType: CommerceSourceType;
  index: number;
}) {
  const { theme } = useTheme();
  const [failed, setFailed] = useState(false);
  const debugContext = useMemo(
    () => ({
      designId: sourceType === 'DESIGN' ? sourceId : undefined,
      productId: sourceType === 'PRODUCT' ? sourceId : undefined,
      fileId: item.fileId ?? undefined,
      mediaIndex: index,
    }),
    [index, item.fileId, sourceId, sourceType],
  );
  const { uri, loading } = useResolvedImageAsset({
    src: item.url,
    fileId: item.fileId,
    enabled: Boolean(item.url || item.fileId),
    debugContext,
  });

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const fallback = (
    <View style={[styles.mediaFallback, { backgroundColor: theme.colors.surfaceAlt }]}>
      <AruIcon name="bag-it" size={44} />
      <AppText variant="captionBold" tone="muted">Preview unavailable</AppText>
    </View>
  );

  return (
    <View style={[styles.mediaPage, { width, height, backgroundColor: theme.colors.bg }]}>
      {loading && !uri ? (
        <View style={[styles.mediaFallback, { backgroundColor: theme.colors.surfaceAlt }]}>
          <MuseLoader size={20} />
          <AppText variant="captionBold" tone="muted">Loading image</AppText>
        </View>
      ) : uri && !failed ? (
        <AspectAwareMedia
          source={{ uri }}
          imageWidth={item.imageWidth}
          imageHeight={item.imageHeight}
          imageAspectRatio={item.imageAspectRatio}
          style={[styles.mediaImage, { width, height }]}
          imageStyle={styles.mediaImage}
          blurhash={item.blurhash}
          dominantColor={item.dominantColor}
          allowCrop={false}
          transition={item.imageAspectRatio || item.imageWidth ? 0 : 120}
          diagnosticsLabel={`MarketCommerceViewer:${sourceType}`}
          onError={() => setFailed(true)}
        />
      ) : (
        fallback
      )}
    </View>
  );
}

export function MarketCommerceViewer({
  sourceType,
  sourceId,
  initialTitle,
  initialBrandId,
  initialBrandName,
  initialPriceLabel,
  initialMediaUrl,
  initialMediaFileId,
  fallbackHref = '/(tabs)/discover',
  openComments = false,
  initialCommentId = null,
}: MarketCommerceViewerProps) {
  const { theme, scheme } = useTheme();
  const toast = useToast();
  const { refuseIfBrand } = useShopperOnlyAction();
  const { status: authStatus, user } = useAuth();
  const { width, height } = useWindowDimensions();
  const chrome = useScreenChrome();
  const mediaRef = useRef<FlatList<ViewerMediaEntry> | null>(null);
  const {
    bagProduct,
    bagSource,
    prepareBag,
    prepareSourceBag,
    loadingByProductId,
  } = useMobileBagging();

  const initialSourceId = String(sourceId ?? '').trim();
  const productCacheKey = queryKeys.store.product(initialSourceId);
  const designCacheKey = queryKeys.brand.collectionDetail(initialSourceId, 'design');
  const cachedProduct =
    sourceType === 'PRODUCT'
      ? queryClient.getQueryData<StoreProduct>(productCacheKey) ?? null
      : null;
  const cachedDesign =
    sourceType === 'DESIGN'
      ? queryClient.getQueryData<CollectionDetailDto>(designCacheKey) ?? null
      : null;

  const [product, setProduct] = useState<StoreProduct | null>(cachedProduct);
  const [design, setDesign] = useState<CollectionDetailDto | null>(cachedDesign);
  const [bagStatus, setBagStatus] = useState<ProductBagStatus | null>(null);
  const [saved, setSaved] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [loading, setLoading] = useState(!(cachedProduct || cachedDesign));
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [commentsOpen, setCommentsOpen] = useState(openComments && sourceType === 'DESIGN');
  const commentsProgress = useRef(new RNAnimated.Value(0)).current;
  const [commentsSheetHeight, setCommentsSheetHeight] = useState(() =>
    getCommentsSheetHeight(height),
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [sizeRecommendation, setSizeRecommendation] = useState<SizeRecommendationResponse | null>(null);
  const [sizeRecommendationLoading, setSizeRecommendationLoading] = useState(false);
  const [sizeRecommendationError, setSizeRecommendationError] = useState<string | null>(null);
  const [whySizeOpen, setWhySizeOpen] = useState(false);

  const normalizedSourceId = String(sourceId ?? '').trim();
  const sourceStatusKey = sourceType === 'PRODUCT' ? normalizedSourceId : `${sourceType}:${normalizedSourceId}`;
  const bagBusy = Boolean(loadingByProductId[sourceStatusKey] || busyAction === ACTION_KIND_BAG);
  const expandedSheetHeight = Math.min(440, Math.max(320, Math.round(height * 0.5)));
  const mediaHeight = height + chrome.insets.top + chrome.insets.bottom;

  const commentsStageStyle = useMemo(() => {
    if (commentsSheetHeight <= 0 || mediaHeight <= 0) return null;
    const visibleBand = Math.max(0, mediaHeight - commentsSheetHeight);
    const targetScale = Math.max(0.35, Math.min(1, visibleBand / mediaHeight));
    const liftedBy = (mediaHeight * (1 - targetScale)) / 2;

    return {
      transform: [
        {
          translateY: commentsProgress.interpolate({
            inputRange: [0, 1],
            outputRange: [0, -(liftedBy - chrome.insets.top / 2)],
          }),
        },
        {
          scale: commentsProgress.interpolate({
            inputRange: [0, 1],
            outputRange: [1, targetScale],
          }),
        },
      ],
    };
  }, [chrome.insets.top, commentsProgress, commentsSheetHeight, mediaHeight]);
  const topChromeBaseline = chrome.insets.top + tokens.spacing['3xl'] + tokens.spacing.md;

  const sheetProgress = useSharedValue(0);
  const [sheetBodyMounted, setSheetBodyMounted] = useState(false);
  const sheetExpandedRef = useRef(sheetExpanded);
  sheetExpandedRef.current = sheetExpanded;

  const animateSheet = useCallback(
    (expand: boolean) => {
      setSheetExpanded(expand);
      if (expand) setSheetBodyMounted(true);
      sheetProgress.value = withSpring(
        expand ? 1 : 0,
        SHEET_SPRING,
        (finished) => {
          if (finished && !expand) runOnJS(setSheetBodyMounted)(false);
        },
      );
    },
    [sheetProgress],
  );

  const toggleSheet = useCallback(() => {
    animateSheet(!sheetExpandedRef.current);
  }, [animateSheet]);

  const collapseSheet = useCallback(() => {
    if (sheetExpandedRef.current) animateSheet(false);
  }, [animateSheet]);

  const sheetPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_event, gesture) => {
          const base = sheetExpandedRef.current ? 1 : 0;
          const travel = Math.max(1, expandedSheetHeight - COLLAPSED_SHEET_HEIGHT);
          const next = base - gesture.dy / travel;
          sheetProgress.value = Math.min(1, Math.max(0, next));
        },
        onPanResponderRelease: (_event, gesture) => {
          const flungOpen = gesture.vy < -SHEET_FLING_VELOCITY;
          const flungShut = gesture.vy > SHEET_FLING_VELOCITY;
          if (flungOpen) return animateSheet(true);
          if (flungShut) return animateSheet(false);
          animateSheet(sheetProgress.value >= 0.5);
        },
        onPanResponderTerminate: () => animateSheet(sheetExpandedRef.current),
      }),
    [animateSheet, expandedSheetHeight, sheetProgress],
  );

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    height: interpolate(sheetProgress.value, [0, 1], [COLLAPSED_SHEET_HEIGHT, expandedSheetHeight]),
  }));

  const sheetSurfaceAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sheetProgress.value, [0, 0.3, 1], [0, 0, 1]),
  }));

  const sheetLabelAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sheetProgress.value, [0, 0.6, 1], [0, 0, 1]),
  }));

  const sheetBodyAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sheetProgress.value, [0, 0.2, 0.55, 1], [0, 0, 1, 1]),
  }));

  const dockFlankAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sheetProgress.value, [0, 0.35, 0.55], [1, 0.35, 0]),
  }));

  const load = useCallback(async () => {
    if (!normalizedSourceId) {
      setError('This market item is missing an identifier.');
      setLoading(false);
      return;
    }

    const startedAt = Date.now();
    const productKey = queryKeys.store.product(normalizedSourceId);
    const designKey = queryKeys.brand.collectionDetail(normalizedSourceId, 'design');
    const hasCached = Boolean(
      sourceType === 'PRODUCT'
        ? queryClient.getQueryData(productKey)
        : queryClient.getQueryData(designKey),
    );
    setLoading(!hasCached);
    setError(null);
    try {
      if (sourceType === 'PRODUCT') {
        const nextProduct = await queryClient.fetchQuery({
          queryKey: productKey,
          queryFn: () => MobileStoreApi.getProductById(normalizedSourceId),
          staleTime: WIEZ_QUERY_STALE_TIME_MS,
        });
        setProduct(nextProduct);
        setDesign(null);
        setSaved(Boolean(nextProduct.isWishlisted));
        void prepareBag(normalizedSourceId)
          .then((nextStatus) => {
            if (nextStatus) setBagStatus(nextStatus);
          })
          .catch(() => undefined);
        return;
      }

      const nextDesign = await queryClient.fetchQuery({
        queryKey: designKey,
        queryFn: () => brandApi.getCollectionDetail(normalizedSourceId, { scope: 'design' }),
        staleTime: WIEZ_QUERY_STALE_TIME_MS,
      });
      if (!nextDesign) {
        throw new Error('Design unavailable.');
      }
      setProduct(null);
      setDesign(nextDesign);
      void prepareSourceBag('DESIGN', normalizedSourceId)
        .then((nextStatus) => {
          if (nextStatus) setBagStatus(nextStatus);
        })
        .catch(() => undefined);

      if (authStatus === 'authenticated') {
        void SavedItemsApi
          .checkBatch('COLLECTION', [normalizedSourceId])
          .then((savedResult: Record<string, boolean>) => {
            setSaved(Boolean(savedResult[normalizedSourceId]));
          })
          .catch(() => undefined);
      } else {
        setSaved(false);
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'This market item is unavailable.');
    } finally {
      setLoading(false);
      logViewerTiming('initial_load', startedAt, {
        sourceType,
        sourceId: normalizedSourceId,
      });
    }
  }, [authStatus, normalizedSourceId, prepareBag, prepareSourceBag, sourceType]);

  useEffect(() => {
    navPerf.screenMounted('product_detail');
    navPerf.shellVisible('product_detail');
    navPerf.firstVisibleUi('product_detail');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!loading && (product || design)) {
      navPerf.dataReady('product_detail');
    }
  }, [loading, product, design]);

  useEffect(() => {
    if (sourceType !== 'PRODUCT' || authStatus !== 'authenticated' || !normalizedSourceId) {
      setSizeRecommendation(null);
      setSizeRecommendationError(null);
      return;
    }
    let active = true;
    setSizeRecommendationLoading(true);
    setSizeRecommendationError(null);
    void MobileStoreApi.getProductSizeRecommendation(normalizedSourceId)
      .then((recommendation) => {
        if (active) setSizeRecommendation(recommendation);
      })
      .catch((error) => {
        const statusCode = Number(error?.response?.status);
        if (active && statusCode !== 404 && statusCode !== 422) {
          setSizeRecommendationError('Size recommendation is temporarily unavailable.');
        }
      })
      .finally(() => {
        if (active) setSizeRecommendationLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authStatus, normalizedSourceId, sourceType]);

  const media = useMemo(() => {
    const entries = product ? buildProductMedia(product) : design ? buildDesignMedia(design) : [];
    return entries.length > 0
      ? entries
      : [
          {
            id: EMPTY_MEDIA_ID,
            url: initialMediaUrl ?? null,
            fileId: initialMediaFileId ?? null,
            label: initialTitle ?? 'Market item',
          },
        ];
  }, [design, initialMediaFileId, initialMediaUrl, initialTitle, product]);

  const hasPreviewFrame = Boolean(initialMediaUrl || initialMediaFileId);

  const title = product?.name ?? design?.title ?? initialTitle ?? 'Market item';
  const brandName =
    product?.brandName ??
    getOwnerName(design?.owner) ??
    initialBrandName ??
    'ARU brand';
  const brandId = product?.brandId ?? initialBrandId ?? design?.owner?.id ?? null;
  const description = product?.description ?? design?.description ?? null;
  const productStock = product ? getTotalStock(product) : null;
  const priceLabel = product
    ? formatPrice(getProductPrice(product), product.currency)
    : initialPriceLabel ?? 'Custom quote';
  const canMessageBrand = Boolean(brandId);
  const isOwnBrand =
    Boolean(bagStatus?.userState.isOwner) ||
    Boolean(brandId && (user?.activeBrandId === brandId || user?.storeId === brandId));
  const disabledReason =
    bagStatus?.ui.disabledReason ??
    (isOwnBrand ? 'Owner view cannot bag or message this brand item.' : null);
  const bagDisabled = Boolean(
    loading ||
      bagBusy ||
      (bagStatus && bagStatus.ui.defaultAction === 'DISABLED') ||
      isOwnBrand,
  );
  const bagAccessibilityLabel = priceLabel ? `${BAG_IT_LABEL}, ${priceLabel}` : BAG_IT_LABEL;

  const itemTags = useMemo(() => {
    const raw = design?.tags ?? product?.tags ?? [];
    return Array.isArray(raw) ? raw.filter(Boolean) : [];
  }, [design?.tags, product?.tags]);

  const productOptions = useMemo(() => {
    if (!product) return [];
    const options: string[] = [];
    if (product.sizes.length > 0) options.push(`Sizes: ${product.sizes.join(', ')}`);
    if (product.colors.length > 0) options.push(`Colors: ${product.colors.join(', ')}`);
    if (product.categoryName) options.push(`Category: ${product.categoryName}`);
    return options;
  }, [product]);

  const designOptions = useMemo(() => {
    if (!design) return [];
    const options: string[] = [];
    if (typeof design.itemCount === 'number') options.push(`${design.itemCount} item${design.itemCount === 1 ? '' : 's'}`);
    if (design.isAvailableInStore) options.push('Available for custom request');
    return options;
  }, [design]);

  const stockMeta = useMemo(() => {
    if (product) {
      if (productStock && productStock > 0) {
        return {
          label: `${productStock} in stock`,
          tone: 'success' as const,
          dotColor: theme.colors.success,
          statusText: 'AVAILABLE NOW',
        };
      }
      if (product.customOrderEnabled) {
        return {
          label: 'Custom-order only',
          tone: 'primary' as const,
          dotColor: theme.colors.primary,
          statusText: 'MADE TO ORDER',
        };
      }
      return {
        label: 'Out of stock',
        tone: 'danger' as const,
        dotColor: theme.colors.danger,
        statusText: 'UNAVAILABLE',
      };
    }
    if (bagStatus?.custom.available || design?.isAvailableInStore) {
      return {
        label: 'Custom request available',
        tone: 'primary' as const,
        dotColor: theme.colors.primary,
        statusText: 'BESPOKE ORDER',
      };
    }
    return {
      label: 'Request unavailable',
      tone: 'muted' as const,
      dotColor: theme.colors.textMuted,
      statusText: 'CLOSED',
    };
  }, [bagStatus?.custom.available, design?.isAvailableInStore, product, productStock, theme.colors]);

  const baggingMeta = useMemo(() => {
    if (bagStatus?.custom.available) {
      const { freshnessState, fittingState } = bagStatus.custom;
      if (freshnessState === 'STALE' || freshnessState === 'VERY_STALE') {
        return {
          label: 'Fittings need confirmation',
          tone: 'warning' as const,
          dotColor: theme.colors.warning,
          statusText: 'MEASUREMENTS EXPIRING',
        };
      }
      if (fittingState === 'MISSING' || fittingState === 'PARTIAL') {
        return {
          label: 'Fittings needed',
          tone: 'warning' as const,
          dotColor: theme.colors.warning,
          statusText: 'MEASUREMENTS NEEDED',
        };
      }
      return {
        label: 'Custom bagging ready',
        tone: 'success' as const,
        dotColor: theme.colors.success,
        statusText: 'FIT PROFILE READY',
      };
    }
    if (sourceType === 'PRODUCT' && product?.customOrderEnabled) {
      return {
        label: 'Checking custom setup',
        tone: 'primary' as const,
        dotColor: theme.colors.primary,
        statusText: 'VERIFYING',
      };
    }
    return {
      label: 'Standard checkout only',
      tone: 'secondary' as const,
      dotColor: theme.colors.textSecondary,
      statusText: 'OFF-THE-RACK',
    };
  }, [bagStatus?.custom, product?.customOrderEnabled, sourceType, theme.colors]);

  const humanFittingStatus = useMemo(() => {
    if (!bagStatus) return { label: 'Eligibility will be checked before bagging', tone: 'secondary' as const, emoji: 'ℹ️', note: null };
    const { freshnessState, fittingState } = bagStatus.custom;
    if (fittingState === 'MISSING') {
      return {
        label: 'Measurements Needed',
        tone: 'warning' as const,
        emoji: '⚠️',
        note: 'Save your profile measurements to enable custom fitting.',
      };
    }
    if (fittingState === 'PARTIAL') {
      return {
        label: 'Partial Measurements Saved',
        tone: 'warning' as const,
        emoji: '📏',
        note: 'Some key measurements are missing for this design.',
      };
    }
    if (freshnessState === 'STALE' || freshnessState === 'VERY_STALE') {
      return {
        label: 'Measurements Need Confirmation',
        tone: 'warning' as const,
        emoji: '⏳',
        note: 'Please confirm your measurements are still up to date.',
      };
    }
    return {
      label: 'Fittings Ready',
      tone: 'success' as const,
      emoji: '✓',
      note: 'Your saved measurements match the requirements for this piece.',
    };
  }, [bagStatus]);

  const stockLabel = stockMeta.label;
  const customLabel = baggingMeta.label;

  const handleBack = useCallback(() => {
    backOrNavigate(fallbackHref as any);
  }, [fallbackHref]);

  const routePath = sourceType === 'PRODUCT'
    ? `/products/${normalizedSourceId}`
    : `/market-viewer?sourceType=DESIGN&sourceId=${normalizedSourceId}`;

  const requireAuth = useCallback((message: string) => {
    if (authStatus === 'authenticated') return true;
    toast.info(message);
    drillDownPush({ pathname: '/(auth)/login', params: { next: routePath } } as any);
    return false;
  }, [authStatus, routePath, toast]);

  const handleBagPress = useCallback(async () => {
    if (!normalizedSourceId || bagDisabled) {
      if (disabledReason) toast.info(disabledReason);
      return;
    }

    const startedAt = Date.now();
    setBusyAction(ACTION_KIND_BAG);
    try {
      trackMobileEvent('bag_tapped', {
        sourceScreen: 'market_viewer',
        sourceType,
        sourceId: normalizedSourceId,
        productId: sourceType === 'PRODUCT' ? normalizedSourceId : null,
        designId: sourceType === 'DESIGN' ? normalizedSourceId : null,
        eligibilityState: bagStatus?.ui.defaultAction ?? null,
      });
      if (sourceType === 'DESIGN') {
        trackMobileEvent('custom_order_tapped', {
          sourceScreen: 'market_viewer',
          sourceType: 'DESIGN',
          sourceId: normalizedSourceId,
          brandId,
          eligibilityState: bagStatus?.ui.defaultAction ?? null,
        });
      }
      const result = sourceType === 'PRODUCT'
        ? await bagProduct({ id: normalizedSourceId, name: title })
        : await bagSource({
            sourceType: 'DESIGN',
            sourceId: normalizedSourceId,
            name: title,
          });
      if (result?.status) setBagStatus(result.status);
    } catch (nextError) {
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to update your bag right now.');
    } finally {
      setBusyAction(null);
      logViewerTiming('bag_action', startedAt, {
        sourceType,
        sourceId: normalizedSourceId,
        defaultAction: bagStatus?.ui.defaultAction ?? null,
      });
    }
  }, [bagDisabled, bagProduct, bagSource, bagStatus?.ui.defaultAction, brandId, disabledReason, normalizedSourceId, sourceType, title, toast]);

  const handleSavePress = useCallback(async () => {
    if (refuseIfBrand('saving items')) return;
    if (!requireAuth('Sign in to save market items.')) return;
    if (!normalizedSourceId || busyAction === ACTION_KIND_SAVE) return;

    const wasSaved = saved;
    setSaved(!wasSaved);
    setBusyAction(ACTION_KIND_SAVE);
    try {
      if (sourceType === 'PRODUCT') {
        if (wasSaved) await MobileStoreApi.removeFromWishlist(normalizedSourceId);
        else await MobileStoreApi.addToWishlist(normalizedSourceId);
      } else if (wasSaved) {
        await SavedItemsApi.unsaveCatalogTarget({
          targetType: 'DESIGN',
          designId: normalizedSourceId,
          legacyCollectionId: normalizedSourceId,
        });
        trackMobileEvent('design_unsaved', {
          sourceScreen: 'market_viewer',
          targetType: 'DESIGN',
          targetId: normalizedSourceId,
          collectionId: normalizedSourceId,
          brandId,
        });
      } else {
        await SavedItemsApi.saveCatalogTarget({
          targetType: 'DESIGN',
          designId: normalizedSourceId,
          legacyCollectionId: normalizedSourceId,
        });
        trackMobileEvent('design_saved', {
          sourceScreen: 'market_viewer',
          targetType: 'DESIGN',
          targetId: normalizedSourceId,
          collectionId: normalizedSourceId,
          brandId,
        });
      }
      toast.success(
        sourceType === 'PRODUCT'
          ? wasSaved ? 'Removed from wishlist.' : 'Saved to wishlist.'
          : wasSaved ? CLIP_REMOVED_TOAST : CLIP_ADDED_TOAST,
      );
    } catch (nextError) {
      setSaved(wasSaved);
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to update saved items.');
    } finally {
      setBusyAction(null);
    }
  }, [brandId, busyAction, normalizedSourceId, requireAuth, saved, sourceType, toast]);

  const handleOpenBrandCatalog = useCallback(() => {
    if (!brandId) return;
    drillDownPush({ pathname: '/catalog/[brandId]', params: { brandId } } as any);
  }, [brandId]);

  const handleMessagePress = useCallback(() => {
    if (!canMessageBrand || !brandId) {
      toast.info('Brand messaging is unavailable for this item.');
      return;
    }
    if (!requireAuth('Sign in to message this brand.')) return;
    if (isOwnBrand) {
      toast.info('Messaging is disabled for your own brand item.');
      return;
    }

    drillDownPush({
      pathname: '/messages/[threadId]',
      params: {
        threadId: 'resolve',
        brandId,
        ...contentReferenceToParams({
          kind: sourceType === 'PRODUCT' ? 'PRODUCT' : 'DESIGN',
          id: normalizedSourceId,
          title,
          coverUrl: media[0]?.url ?? null,
          coverFileId: media[0]?.fileId ?? null,
        }),
      },
    } as any);
  }, [
    brandId,
    canMessageBrand,
    isOwnBrand,
    media,
    normalizedSourceId,
    requireAuth,
    sourceType,
    title,
    toast,
  ]);

  const handleSharePress = useCallback(async () => {
    setBusyAction(ACTION_KIND_SHARE);
    try {
      await Share.share({
        title,
        message: `${title}\n${brandName}\n${routePath}`,
      });
    } catch (nextError) {
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to share this item.');
    } finally {
      setBusyAction(null);
    }
  }, [brandName, routePath, title, toast]);

  const handleMomentumEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width));
    setActiveIndex(Math.max(0, Math.min(media.length - 1, nextIndex)));
  }, [media.length, width]);

  const renderMedia = useCallback(
    ({ item, index }: { item: ViewerMediaEntry; index: number }) => (
      <MediaSlide
        item={item}
        width={width}
        height={mediaHeight}
        sourceId={normalizedSourceId}
        sourceType={sourceType}
        index={index}
      />
    ),
    [mediaHeight, normalizedSourceId, sourceType, width],
  );

  const renderBagAction = (variant: 'dock' | 'sheet') => (
    <Pressable
      onPress={handleBagPress}
      disabled={bagDisabled}
      style={({ pressed }) => [
        variant === 'dock' ? styles.dockBagAction : styles.sheetBagAction,
        variant === 'dock'
          ? null
          : {
              backgroundColor: bagDisabled ? theme.colors.surfaceAlt : theme.colors.actionBrand,
              borderColor: bagDisabled ? theme.colors.border : theme.colors.actionBrand,
            },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={bagAccessibilityLabel}
    >
      {/*
        The heartbeat is a global rule, so it beats in the sheet too.

        The dock glyph and the sheet button used to be two different things: the
        dock drew a bare 🛍️ and the sheet drew text, and neither pulsed. The
        heartbeat is how bagging identifies itself everywhere else in the app —
        `UnifiedProductCard` and the Runway rail both use `BagPulseIcon` — and
        an expanded sheet is exactly when the shopper is deciding, which is when
        it should be alive rather than when it should go still.
      */}
      <BagPulseIcon
        status={bagBusy ? 'bagging' : bagDisabled ? 'disabled' : 'not_bagged'}
        context="single"
        surface="bare"
        size={variant === 'dock' ? 40 : 26}
      />
      {variant === 'sheet' ? (
        <AppText
          variant="captionBold"
          tone={bagDisabled ? 'muted' : 'inverse'}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {BAG_IT_LABEL}
        </AppText>
      ) : null}
    </Pressable>
  );

  const renderCommentsAction = (variant: 'dock' | 'sheet') =>
    sourceType !== 'DESIGN' ? null : (
      <Pressable
        onPress={() => setCommentsOpen(true)}
        style={({ pressed }) => [
          variant === 'dock' ? styles.dockGlyphAction : styles.sheetInlineAction,
          variant === 'dock'
            ? null
            : { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Comments"
      >
        <AruIcon
          name="comments-chat"
          size={variant === 'dock' ? 20 : 16}
          theme={variant === 'dock' ? 'dark' : undefined}
        />
      </Pressable>
    );

  const renderWishlistAction = (variant: 'dock' | 'sheet') => (
    <Pressable
      onPress={handleSavePress}
      disabled={busyAction === ACTION_KIND_SAVE}
      style={({ pressed }) => [
        variant === 'dock' ? styles.dockGlyphAction : styles.sheetInlineAction,
        variant === 'dock'
          ? null
          : { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={
        sourceType === 'PRODUCT'
          ? saved ? 'Remove from wishlist' : 'Save to wishlist'
          : clipAccessibilityLabel(saved)
      }
    >
      {sourceType !== 'PRODUCT' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.xs }}>
          <AruIcon
            name="clip"
            size={variant === 'dock' ? 20 : 16}
            active={saved}
            theme={variant === 'dock' ? 'dark' : undefined}
          />
          {variant === 'sheet' ? (
            <AppText variant="captionBold" tone="default" numberOfLines={1}>
              {clipActionLabel(saved)}
            </AppText>
          ) : null}
        </View>
      ) : (
        <AppText
          variant={variant === 'dock' ? 'title' : 'captionBold'}
          tone={variant === 'dock' ? 'inverse' : 'default'}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
          style={variant === 'dock' ? styles.dockGlyphText : undefined}
        >
          {variant === 'dock'
            ? saved ? WISHLIST_EMOJI_ON : WISHLIST_EMOJI_OFF
            : `${saved ? WISHLIST_EMOJI_ON : WISHLIST_EMOJI_OFF}  ${saved ? 'Wishlisted' : 'Wishlist'}`}
        </AppText>
      )}
    </Pressable>
  );

  const renderMessageAction = (variant: 'dock' | 'sheet') => (
    <Pressable
      onPress={handleMessagePress}
      disabled={!canMessageBrand || busyAction === ACTION_KIND_MESSAGE}
      style={({ pressed }) => [
        variant === 'dock' ? styles.dockGlyphAction : styles.sheetInlineAction,
        variant === 'dock'
          ? { opacity: canMessageBrand ? 1 : 0.5 }
          : {
              backgroundColor: theme.colors.surfaceAlt,
              borderColor: theme.colors.border,
              opacity: canMessageBrand ? 1 : 0.62,
            },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel="Message brand"
    >
      <AppText
        variant={variant === 'dock' ? 'title' : 'captionBold'}
        tone={variant === 'dock' ? 'inverse' : 'default'}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        style={variant === 'dock' ? styles.dockGlyphText : undefined}
      >
        {variant === 'dock' ? MESSAGE_EMOJI : `${MESSAGE_EMOJI}  Message`}
      </AppText>
    </Pressable>
  );

  const renderMetadataDock = () => (
    <View
      style={[styles.bottomDock, { bottom: chrome.immersiveOverlayBottomClearance }]}
      pointerEvents="box-none"
    >
      <Animated.View style={[styles.metadataSheet, sheetAnimatedStyle]}>
        {/*
          Surface layer — invisible while collapsed, so the handle reads as a
          bare grabber on the media rather than a plate.

          Expanded, it is FROSTED, not solid. A solid panel over a full-bleed
          photograph deletes the bottom half of the garment the moment a shopper
          asks for its details — they open the panel precisely because they are
          looking at the piece, and the panel took the piece away. Frosting keeps
          the shape, colour and drape legible underneath while still carrying
          text at full contrast.

          Two layers, and both are needed: the blur alone has no opinion about
          luminance, so text over a bright photo sits on a bright frost and over
          a dark one on a dark frost. The tint above it is what fixes the ground
          the type is set on. It is the same construction as the banner name chip
          in `BrandProfileHeader` — blur, then a token wash — so the two frosted
          surfaces in the app agree.

          `sheetSurfaceAnimatedStyle` drives OPACITY only. Do not move the paint
          onto `metadataSheet`: that view is the clipping container, and a blur
          rendered outside it escapes the rounded corners.
        */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sheetSurface,
            sheetSurfaceAnimatedStyle,
          ]}
        >
          <WiezLiquidGlass
            mode="lightweight"
            intensity="prominent"
            tintAlpha={scheme === 'dark' ? tokens.liquidGlass.fallbackTint.viewerDark : tokens.liquidGlass.fallbackTint.viewerLight}
            highlightIntensity={tokens.liquidGlass.fallbackTint.surfaceHighlight}
            borderRadius={tokens.radius.xl}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        </Animated.View>

        {/* The drag lives on the grab strip, NOT the whole panel. Claiming
            vertical gestures across the panel would steal every scroll from the
            details ScrollView once expanded. Collapsed, the strip *is* the whole
            visible sheet, so a swipe anywhere on it still opens it. */}
        <View {...sheetPan.panHandlers}>
          <Pressable
            onPress={toggleSheet}
            hitSlop={12}
            style={styles.sheetHandleWrap}
            accessibilityRole="button"
            accessibilityLabel={sheetExpanded ? 'Collapse details' : 'Expand details'}
            accessibilityHint="Swipe up or down to change the details panel"
          >
            <View
              style={[
                styles.sheetHandle,
                {
                  backgroundColor: sheetExpanded
                    ? theme.colors.bottomSheetHandle
                    : theme.colors.textInverse,
                },
              ]}
            />
            <Animated.View style={sheetLabelAnimatedStyle} pointerEvents="none">
              <AppText variant="captionBold" tone="muted" numberOfLines={1}>
                Details
              </AppText>
            </Animated.View>
          </Pressable>
        </View>

        {sheetBodyMounted ? (
          <Animated.View style={[styles.sheetBody, sheetBodyAnimatedStyle]}>
            <View style={styles.sheetActionRow}>
              {renderWishlistAction('sheet')}
              {renderCommentsAction('sheet')}
              {renderMessageAction('sheet')}
              {renderBagAction('sheet')}
            </View>
            {renderSheetBody()}
          </Animated.View>
        ) : null}
      </Animated.View>

      {/* Flanks are absolute so they never shrink the sheet's width. */}
      <Animated.View
        style={[styles.dockFlankLeft, dockFlankAnimatedStyle]}
        pointerEvents={sheetExpanded ? 'none' : 'box-none'}
      >
        {renderCommentsAction('dock')}
        {renderMessageAction('dock')}
        {renderWishlistAction('dock')}
      </Animated.View>
      <Animated.View
        style={[styles.dockFlankRight, dockFlankAnimatedStyle]}
        pointerEvents={sheetExpanded ? 'none' : 'box-none'}
      >
        {renderBagAction('dock')}
      </Animated.View>
    </View>
  );

  const renderSheetBody = () => (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.sheetContent}
        >
          <View style={styles.sheetTitleRow}>
            <View style={styles.sheetTitleCopy}>
              {/*
                The brand name is a way IN to the brand, not a caption.

                Wherever a maker's name appears on a piece, pressing it has to
                open their catalogue — that is the one navigation a shopper
                tries without being told. Here it was plain text, so expanding
                the details and tapping the name did nothing at all, and the
                only route to the brand was to close the piece and search.
              */}
              {brandId ? (
                <Pressable
                  onPress={handleOpenBrandCatalog}
                  accessibilityRole="link"
                  accessibilityLabel={`View ${brandName}'s catalogue`}
                  hitSlop={8}
                  style={({ pressed }) => [styles.brandNameLink, pressed && styles.pressed]}
                >
                  <AppText variant="captionBold" tone="primary" numberOfLines={1}>
                    {brandName}
                  </AppText>
                </Pressable>
              ) : (
                <AppText variant="captionBold" tone="primary" numberOfLines={1}>
                  {brandName}
                </AppText>
              )}
              <AppText variant="title" numberOfLines={2}>
                {title}
              </AppText>
            </View>
            <View style={[styles.pricePill, { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.primary }]}>
              <AppText variant="captionBold" tone="primary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {priceLabel ?? 'Custom quote'}
              </AppText>
            </View>
          </View>

          <View style={styles.metaGrid}>
            <View style={[styles.metaCell, { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border }]}>
              <View style={styles.metaCellHeader}>
                <View style={[styles.statusDot, { backgroundColor: stockMeta.dotColor }]} />
                <AppText variant="captionBold" tone="muted">{stockMeta.statusText}</AppText>
              </View>
              <AppText variant="bodyBold" tone={stockMeta.tone} numberOfLines={2}>{stockMeta.label}</AppText>
            </View>
            <View style={[styles.metaCell, { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border }]}>
              <View style={styles.metaCellHeader}>
                <View style={[styles.statusDot, { backgroundColor: baggingMeta.dotColor }]} />
                <AppText variant="captionBold" tone="muted">{baggingMeta.statusText}</AppText>
              </View>
              <AppText variant="bodyBold" tone={baggingMeta.tone} numberOfLines={2}>{baggingMeta.label}</AppText>
            </View>
          </View>

          {sourceType === 'PRODUCT' && authStatus === 'authenticated' ? (
            <View style={[styles.sizeRecommendationCard, { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border }]}>
              <AppText variant="captionBold" tone="muted">Recommended for you</AppText>
              {sizeRecommendationLoading ? (
                <AppText variant="body" tone="secondary">Checking saved measurements...</AppText>
              ) : sizeRecommendation?.recommendedSize ? (
                <>
                  <View style={styles.sizeRecommendationHeader}>
                    <AppText variant="title">{sizeRecommendation.recommendedSize}</AppText>
                    <AppText variant="captionBold" tone="primary">
                      {CONFIDENCE_LABELS[sizeRecommendation.confidenceLabel]}
                    </AppText>
                  </View>
                  {sizeRecommendation.alternativeSize ? (
                    <AppText variant="caption" tone="muted">Alternative: {sizeRecommendation.alternativeSize}</AppText>
                  ) : null}
                  {sizeRecommendation.fallbackUsed ? (
                    <AppText variant="caption" tone="muted">
                      This uses the best available fallback chart because this product does not have a more specific approved chart yet.
                    </AppText>
                  ) : null}
                  {sizeRecommendation.selectedRegion === 'NG_WEST_AFRICA' ? (
                    <AppText variant="caption" tone="muted">
                      Nigeria/West Africa support uses approved product, brand, regional, or mapped chart data where available.
                    </AppText>
                  ) : null}
                  <Pressable
                    onPress={() => setWhySizeOpen((current) => !current)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.inlineLinkButton, pressed && styles.pressed]}
                  >
                    <AppText variant="captionBold" tone="primary">
                      {WHY_SIZE_EMOJI} Why this size?
                    </AppText>
                  </Pressable>
                  {whySizeOpen ? (
                    <View style={styles.whySizeBlock}>
                      <AppText variant="caption" tone="muted">
                        Region: {SIZING_REGION_LABELS[sizeRecommendation.selectedRegion]}
                      </AppText>
                      {(sizeRecommendation.reasons.length ? sizeRecommendation.reasons : ['ARU compared your saved measurements with approved chart ranges.']).map((reason) => (
                        <AppText key={reason} variant="caption">- {reason}</AppText>
                      ))}
                      <AppText variant="caption" tone="muted">
                        Size charts are guides. Fit may vary by brand, fabric, and cut.
                      </AppText>
                    </View>
                  ) : null}
                </>
              ) : (
                <AppText variant="body" tone={sizeRecommendationError ? 'warning' : 'muted'}>
                  {sizeRecommendationError || 'Add your measurements to get size recommendations.'}
                </AppText>
              )}
            </View>
          ) : null}

          {description ? (
            <View style={styles.detailBlock}>
              <AppText variant="bodyBold">Details</AppText>
              <AppText variant="body" tone="secondary">{description}</AppText>
            </View>
          ) : null}

          {itemTags.length > 0 ? (
            <View style={styles.detailBlock}>
              <AppText variant="bodyBold">Tags & Aesthetics</AppText>
              <View style={styles.tagChipsWrap}>
                {itemTags.map((tag) => (
                  <Pressable
                    key={tag}
                    onPress={() => {
                      drillDownPush({
                        pathname: '/search',
                        params: { q: tag.startsWith('#') ? tag : `#${tag}` },
                      } as any);
                    }}
                    style={({ pressed }) => [
                      styles.tagChip,
                      {
                        backgroundColor: theme.colors.surfaceAlt,
                        borderColor: theme.colors.border,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <AppText variant="captionBold" tone="primary">
                      #{tag.replace(/^#/, '')}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.detailBlock}>
            <AppText variant="bodyBold">Options</AppText>
            {[...productOptions, ...designOptions].length > 0 ? (
              [...productOptions, ...designOptions].map((option) => (
                <AppText key={option} variant="body" tone="secondary">{option}</AppText>
              ))
            ) : (
              <AppText variant="body" tone="muted">No size, color, or product option details are listed.</AppText>
            )}
          </View>

          <View style={styles.detailBlock}>
            <AppText variant="bodyBold">Fittings & Custom Tailoring</AppText>
            <View
              style={[
                styles.fittingCard,
                {
                  backgroundColor: theme.colors.surfaceAlt,
                  borderColor: humanFittingStatus.tone === 'warning' ? theme.colors.warning : theme.colors.border,
                },
              ]}
            >
              <View style={styles.fittingHeaderRow}>
                <AppText variant="bodyBold" tone={humanFittingStatus.tone}>
                  {humanFittingStatus.emoji} {humanFittingStatus.label}
                </AppText>
              </View>
              {humanFittingStatus.note ? (
                <AppText variant="caption" tone="secondary">
                  {humanFittingStatus.note}
                </AppText>
              ) : null}
            </View>
            {disabledReason ? (
              <AppText variant="captionBold" tone="warning" style={{ marginTop: tokens.spacing.xs }}>
                {disabledReason}
              </AppText>
            ) : null}
          </View>

          {sourceType === 'PRODUCT' && sheetExpanded ? (
            <View style={styles.reviewSummaryWrap}>
              {/* Only fetch reviews while the sheet is open — remounting the
                  compact tab on every parent re-render was hammering
                  /reviews/product (7× in one open session in the logs). */}
              <ReviewsTab productId={normalizedSourceId} compact enabled={sheetExpanded} />
            </View>
          ) : null}

          {sourceType === 'PRODUCT' ? (
            <View style={styles.detailBlock}>
              <AppText variant="bodyBold">Similar pieces</AppText>
              <MobileMarketSuggestionBlocks
                context="PRODUCT_DETAIL"
                targetType="PRODUCT"
                targetId={normalizedSourceId}
                surface="PRODUCT_DETAIL"
                screenContext="PRODUCT_DETAIL"
                style={styles.suggestionBlocks}
              />
            </View>
          ) : null}
        </ScrollView>
  );

  return (
    <SafeAreaView edges={[]} style={[styles.root, { backgroundColor: VIEWER_STAGE_MATTE }]}>
      <StatusBar style="light" />

      {/* Everything except the comment sheet lives on the STAGE, so opening
          comments scales the media AND its chrome together as one page. The
          sheet is deliberately outside it — it must not scale with what it is
          scaling. */}
      <RNAnimated.View style={[styles.stage, commentsStageStyle]}>
      <FlatList
        ref={mediaRef}
        data={media}
        keyExtractor={(item) => item.id}
        renderItem={renderMedia}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleMomentumEnd}
        onScrollToIndexFailed={() => undefined}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        scrollEnabled={media.length > 1}
      />

      <LinearGradient
        pointerEvents="none"
        colors={[theme.colors.backdropStrong, theme.colors.backdrop, 'transparent']}
        style={[styles.topGradient, { height: Math.max(150, chrome.insets.top + 112) }]}
      />

      {/* Bottom scrim. With the dock's plate gone the bare emojis and grabber
          have to read over whatever photograph is behind them; a gradient is
          the affordance that buys that contrast WITHOUT reintroducing a bounded
          box. Mirrors `topGradient`. */}
      <LinearGradient
        pointerEvents="none"
        colors={['transparent', theme.colors.backdrop, theme.colors.backdropStrong]}
        style={[
          styles.bottomScrim,
          { height: chrome.immersiveOverlayBottomClearance + COLLAPSED_SHEET_HEIGHT + tokens.spacing.xl },
        ]}
      />

      <View style={[styles.topControls, { top: chrome.insets.top + tokens.spacing.md }]}>
        <Pressable
          onPress={handleBack}
          hitSlop={12}
          style={({ pressed }) => [styles.iconButtonBare, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <AppText variant="title" tone="inverse" style={styles.dockGlyphText}>
            {BACK_EMOJI}
          </AppText>
        </Pressable>

        <Pressable
          onPress={handleSharePress}
          disabled={busyAction === ACTION_KIND_SHARE}
          hitSlop={12}
          style={({ pressed }) => [styles.iconButtonBare, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Share"
        >
          <AppText variant="title" tone="inverse" style={styles.dockGlyphText}>
            ↗️
          </AppText>
        </Pressable>
      </View>

      {media.length > 1 ? (
        <View style={[styles.paginationDots, { top: topChromeBaseline }]} pointerEvents="none">
          {media.map((entry, index) => (
            <View
              key={entry.id}
              style={[
                styles.paginationDot,
                {
                  opacity: index === activeIndex ? 1 : 0.38,
                  width: index === activeIndex ? 16 : 6,
                  backgroundColor: theme.colors.textInverse,
                },
              ]}
            />
          ))}
        </View>
      ) : null}

      {bagStatus?.standard.inBag || bagStatus?.custom.alreadyBagged ? (
        <WiezLiquidGlass
          mode="lightweight"
          intensity="prominent"
          tintMode="dark"
          tintAlpha={tokens.liquidGlass.fallbackTint.mediaPill}
          borderRadius={tokens.radius.full}
          initialSize={IN_BAG_PILL_GLASS_SIZE}
          pointerEvents="none"
          style={[styles.inBagPill, { top: topChromeBaseline }]}
          contentStyle={styles.inBagPillContent}
        >
          <AppText variant="captionBold" tone="inverse" style={styles.dockGlyphText}>
            Already in My Bag
          </AppText>
        </WiezLiquidGlass>
      ) : null}

      {/* Tap-outside-to-collapse. Only mounted while the sheet is open, so it
          never sits between the user and the media pager. */}
      {sheetExpanded ? (
        <Pressable
          style={styles.sheetDismissLayer}
          onPress={collapseSheet}
          accessibilityRole="button"
          accessibilityLabel="Collapse details"
        />
      ) : null}

      {renderMetadataDock()}
      </RNAnimated.View>

      {/* Designs only — see `renderCommentsAction`. Outside the stage, because
          the sheet is what the stage is making room for; and outside the dock,
          so it is not clipped by the metadata sheet's rounded container.

          `progress` and `onSheetHeight` are what make this the Reels/Facebook
          presentation rather than a panel dropped on top of the design: the
          sheet reports its measured height, the page scales to the strip that
          leaves, and both move on the same frames. */}
      {sourceType === 'DESIGN' ? (
        <CollectionCommentsSheet
          visible={commentsOpen}
          collectionId={normalizedSourceId}
          collectionTitle={title}
          initialCommentId={initialCommentId}
          progress={commentsProgress}
          onSheetHeight={setCommentsSheetHeight}
          contentScaled
          onClose={() => setCommentsOpen(false)}
        />
      ) : null}

      {/* The blocking loader is only for a cold open with nothing to show. When
          the caller handed down the tapped card's cover, that image IS the
          screen while the detail request finishes — covering it with a spinner
          is what made opening content feel like a second of dead time. */}
      {loading && !hasPreviewFrame ? (
        <View style={[styles.stateOverlay, { backgroundColor: theme.colors.backdrop }]}>
          <MuseLoader size={20} />
          <AppText variant="bodyBold" tone="inverse">Loading market item</AppText>
        </View>
      ) : error ? (
        <View style={[styles.stateOverlay, { backgroundColor: theme.colors.backdropStrong }]}>
          <AppText variant="subtitle" tone="inverse">Item unavailable</AppText>
          <AppText variant="body" tone="inverse">{error}</AppText>
          <Button
            title="Retry"
            variant="secondary"
            onPress={() => void load()}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  stage: {
    flex: 1,
  },
  mediaPage: {
    overflow: 'hidden',
  },
  mediaImage: {
    width: '100%',
    height: '100%',
  },
  mediaFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  bottomScrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  topControls: {
    position: 'absolute',
    left: tokens.spacing.lg,
    right: tokens.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconButton: {
    width: 46,
    height: 46,
    borderRadius: tokens.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonBare: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  paginationDots: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 20,
  },
  paginationDot: {
    height: 6,
    borderRadius: tokens.radius.full,
  },
  inBagPill: {
    position: 'absolute',
    alignSelf: 'center',
    minHeight: 30,
    borderRadius: tokens.radius.full,
    borderWidth: 0,
  },
  inBagPillContent: {
    paddingHorizontal: tokens.spacing.md,
    minHeight: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetDismissLayer: {
    ...StyleSheet.absoluteFill,
  },
  bottomDock: {
    position: 'absolute',
    left: tokens.spacing.md,
    right: tokens.spacing.md,
    // Sheet is full dock width; flanks float over it via absolute position so
    // expand never narrows the panel.
  },
  dockFlankLeft: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  dockFlankRight: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  dockGlyphText: {
    textShadowColor: VIEWER_GLYPH_SHADOW,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  dockGlyphAction: {
    width: 44,
    height: COLLAPSED_SHEET_HEIGHT,
    borderRadius: tokens.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  dockBagAction: {
    width: 52,
    height: COLLAPSED_SHEET_HEIGHT,
    borderRadius: tokens.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  metadataSheet: {
    width: '100%',
    borderTopLeftRadius: tokens.radius.xl,
    borderTopRightRadius: tokens.radius.xl,
    borderBottomLeftRadius: tokens.radius.lg,
    borderBottomRightRadius: tokens.radius.lg,
    overflow: 'hidden',
  },
  sheetSurface: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    borderTopLeftRadius: tokens.radius.xl,
    borderTopRightRadius: tokens.radius.xl,
    borderBottomLeftRadius: tokens.radius.lg,
    borderBottomRightRadius: tokens.radius.lg,
    borderWidth: 0,
  },
  sheetHandleWrap: {
    height: COLLAPSED_SHEET_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 96,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: tokens.radius.full,
  },
  sheetBody: {
    flex: 1,
    minHeight: 0,
  },
  sheetActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.lg,
    paddingBottom: tokens.spacing.sm,
  },
  sheetInlineAction: {
    flex: 1,
    minHeight: 40,
    borderRadius: tokens.radius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.sm,
  },
  sheetBagAction: {
    flex: 1.1,
    minHeight: 40,
    borderRadius: tokens.radius.full,
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.sm,
  },
  sheetContent: {
    paddingHorizontal: tokens.spacing.lg,
    paddingBottom: tokens.spacing.xl,
    gap: tokens.spacing.md,
  },
  sheetTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.md,
  },
  sheetTitleCopy: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spacing.xs,
  },
  brandNameLink: {
    alignSelf: 'flex-start',
  },
  pricePill: {
    maxWidth: 142,
    minHeight: 34,
    borderRadius: tokens.radius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.md,
  },
  metaGrid: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  metaCell: {
    flex: 1,
    minHeight: 78,
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    padding: tokens.spacing.md,
    gap: tokens.spacing.xs,
  },
  metaCellHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: tokens.radius.full,
  },
  tagChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  tagChip: {
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.full,
    borderWidth: 2,
  },
  fittingCard: {
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    padding: tokens.spacing.md,
    gap: tokens.spacing.xs,
  },
  fittingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sizeRecommendationCard: {
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    padding: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  sizeRecommendationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  inlineLinkButton: {
    alignSelf: 'flex-start',
    paddingVertical: tokens.spacing.xs,
  },
  whySizeBlock: {
    gap: tokens.spacing.xs,
  },
  detailBlock: {
    gap: tokens.spacing.xs,
  },
  reviewSummaryWrap: {
    gap: tokens.spacing.sm,
  },
  suggestionBlocks: {
    marginTop: tokens.spacing.lg,
    paddingBottom: tokens.spacing.lg,
  },
  stateOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.xl,
  },
  retryButton: {
    minHeight: 44,
    borderRadius: tokens.radius.md,
    borderWidth: 2,
    paddingHorizontal: tokens.spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
});

export default MarketCommerceViewer;
