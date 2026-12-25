import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  Share,
  StyleSheet,
  View,
  useWindowDimensions,
  // The metadata sheet is Reanimated; the comments sheet is the RN Animated API
  // and drives an `Animated.Value` the caller can read. The stage transform has
  // to be on the SAME system as the value driving it, so this is imported under
  // its own name rather than shadowed by the Reanimated default import below.
  Animated as RNAnimated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useAnimatedScrollHandler,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { classifyMetadataDrag, metadataSnapTarget, metadataSheetTranslation, type MetadataDragSurface } from '@/src/features/market/metadataSheetGesture';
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
import { hasCompleteMarketDesign, marketDesignPublicBrand, marketDesignPrice, marketDesignPublicReviewId } from './marketDesignDetail';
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
  /**
   * Cover the caller already has on screen (the tapped card's image). Painted as
   * the first frame so opening an item is instant instead of a spinner held for
   * the length of the detail request — the calling surface has already loaded
   * and cached this exact bitmap.
   */
  initialMediaUrl?: string | null;
  initialMediaFileId?: string | null;
  fallbackHref?: string;
  /**
   * Open the comments sheet on arrival.
   *
   * Set by comment notifications and by deep links that used to land on the
   * retired `CollectionDetailViewer` — that screen was the only one with a
   * comments affordance, so folding it into this viewer meant bringing the
   * comments with it rather than dropping them.
   */
  openComments?: boolean;
  /** Scroll to and highlight one comment (a reply notification's target). */
  initialCommentId?: string | null;
};

const EMPTY_MEDIA_ID = 'empty-media';
const ACTION_KIND_BAG = 'bag';
const ACTION_KIND_SAVE = 'save';
const ACTION_KIND_MESSAGE = 'message';
const ACTION_KIND_SHARE = 'share';

/**
 * Docked height of the metadata sheet.
 *
 * Was 56 with a 48pt handle block inside it — a slab across the bottom of a
 * full-bleed photograph for the sake of one line of type. 40 keeps the 44pt tap
 * target (the handle Pressable overhangs via hitSlop) while giving the image
 * back the strip it was eating.
 */
const COLLAPSED_SHEET_HEIGHT = 40;
const IN_BAG_PILL_GLASS_SIZE = { width: 152, height: 30 } as const;
/** dp/ms past which a release counts as a fling rather than a position. */
/** Emoji-only dock actions — the sheet is chrome over media, not a toolbar. */
/*
  Direct messages take the envelope, which is already the Inbox tab's own mark.

  This was 💬 while the Runway action rail used 💬 for COMMENTS — the same glyph
  opening a private thread on one screen and a public comment list on the next.
  Splitting them is what lets both actions live on this viewer at once.
*/
const MESSAGE_EMOJI = '✉️';
const WISHLIST_EMOJI_ON = '💖';
const WISHLIST_EMOJI_OFF = '🤍';
/** Rule: navigation affordances are emoji, never icon glyphs. Matches `AppBackButton`. */
const BACK_EMOJI = '\u{1F448}';
/**
 * The stage behind the media is deep black in BOTH themes, so a letterboxed
 * image sits in one continuous field instead of on the light-theme app
 * background. This is a focused viewer opened over the app, not a tab surface —
 * unlike the Runway, which follows the theme through `theme.colors.runwayStage`.
 */
const VIEWER_STAGE_MATTE = tokens.themes.dark.colors.bg;
/** Shadow under the bare chrome glyphs — stage-scoped, so it does not follow the theme. */
const VIEWER_GLYPH_SHADOW = tokens.themes.dark.colors.backdrop;
const WHY_SIZE_EMOJI = 'ℹ️';
/** Spring config shared by open and close so the sheet feels attached, not canned. */
const SHEET_SPRING = {
  damping: 22,
  stiffness: 220,
  mass: 0.85,
  overshootClamping: true,
  reduceMotion: ReduceMotion.System,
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

/**
 * One entry per image, where "same image" means same file OR same URL path.
 *
 * The previous key was `${url}:${fileId}`, which cannot collapse duplicates of
 * a pre-signed asset: every read of the same S3 object carries a fresh
 * signature, so two entries for one photo differ in the one part of the string
 * that has nothing to do with which image it is. Comparing the URL WITHOUT its
 * query fixes that, and matching on either field (rather than a single
 * composite key) also catches the case where one copy knows the file id and the
 * other only knows the URL. That pair is how a product with five photos paged
 * through ten dots.
 */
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
  // Detail DTO is loosely typed at the edges; width/height ride optional file
  // metadata when the backend has preprocessed the asset. Prefer them so the
  // viewer commits cover/contain on first paint instead of after onLoad.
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
  // Prefer the medias array. Cover is only a fallback when medias is empty —
  // prepending cover *and* medias doubled the pager (dots/count) whenever the
  // cover file was the same shot under a different id.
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
          // A viewer shows the whole piece. Cover-fitting cropped up to 28% of
          // a photo, and it was chosen only once the image reported its size —
          // so the photo opened whole, then visibly zoomed and lost its sides.
          allowCrop={false}
          // Viewer pages are full-bleed and stable; a 160ms cross-fade on every
          // strategy settle was reading as a shake on open.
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

  // Seed from React Query cache so returning to a previously viewed item shows
  // content immediately and revalidates in the background (no full-screen loader).
  const initialSourceId = String(sourceId ?? '').trim();
  const productCacheKey = queryKeys.store.product(initialSourceId);
  const designCacheKey = queryKeys.brand.collectionDetail(initialSourceId, 'design');
  const cachedProduct =
    sourceType === 'PRODUCT'
      ? queryClient.getQueryData<StoreProduct>(productCacheKey) ?? null
      : null;
  const cachedDesignCandidate = sourceType === 'DESIGN'
    ? queryClient.getQueryData<CollectionDetailDto>(designCacheKey) ?? null
    : null;
  const cachedDesign = cachedDesignCandidate &&
    (cachedDesignCandidate.designId ?? cachedDesignCandidate.id) === initialSourceId
    ? cachedDesignCandidate : null;

  const [product, setProduct] = useState<StoreProduct | null>(cachedProduct);
  const [design, setDesign] = useState<CollectionDetailDto | null>(cachedDesign);
  const [publicReviewDesignId, setPublicReviewDesignId] = useState<string | null>(null);
  const [bagStatus, setBagStatus] = useState<ProductBagStatus | null>(null);
  const [saved, setSaved] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [loading, setLoading] = useState(!(cachedProduct || cachedDesign));
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  /*
    Comments are a DESIGN affordance, not a product one.

    A design is a post — it is threaded, commented on and shared, and the
    notification "X commented on your design" has to land somewhere that can
    show the comment. A product is a listing: it collects reviews (already in
    this sheet) rather than comments, and there is no backend comment thread on
    one to open.
  */
  const [commentsOpen, setCommentsOpen] = useState(openComments && sourceType === 'DESIGN');
  /**
   * The viewer page scales down into the band above the comment sheet.
   *
   * Mounting the sheet was not enough: a sheet over an unchanged full-bleed
   * photograph covers the bottom half of the piece being discussed, which is the
   * one thing a comment thread needs to stay next to. The Runway has done this
   * correctly since the comments work landed (`commentsStageStyle` in
   * `RunwayFeedScreen`) and the viewer did not, so the same design behaved
   * differently depending on which screen you opened its comments from.
   *
   * `commentsProgress` is handed to the SHEET, which drives it and interpolates
   * its own slide from it. One value, so the two motions cannot drift: the page
   * is exactly as small as the sheet is tall on every frame, including a drag
   * released half way. Nothing is cropped — the scale is uniform.
   */
  const commentsProgress = useRef(new RNAnimated.Value(0)).current;
  /*
    DERIVED, not measured.

    This used to be `useState(0)` filled by the sheet's `onLayout`, which lands
    a frame or two after the open animation has already begun — so on the first
    open `commentsStageStyle` below was still `null` and the page did not scale
    down with the sheet, it snapped down late. Both sides read the same pure
    function of the window now, so the page and the sheet start on the same
    frame. `onSheetHeight` stays wired as the correction path.
  */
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
  // Under Android edge-to-edge `useWindowDimensions().height` EXCLUDES the
  // system bars, so a page sized to it stops short of the gesture bar and the
  // root's own background shows through as a band along the bottom — white in
  // light theme, which read as "an extra padding the phone added". The Runway
  // solves the same problem the same way (`windowHeight + insets.top +
  // insets.bottom`); this screen was the one full-bleed surface still using the
  // bare window height.
  const mediaHeight = height + chrome.insets.top + chrome.insets.bottom;

  /*
    Scale the stage until the whole frame fits the strip the sheet leaves, then
    lift it so it sits AT the top of that strip rather than floating in the
    middle of it.

    A uniform scale about the view's centre moves the top edge down by half the
    height lost, so the compensating translate is exactly that — minus half the
    safe-area top, which tucks it under the status bar instead of behind it.
    Identical maths to the Runway; the two have to agree or the same design
    settles at a different size depending on where its comments were opened.

    The sheet height is derived, not measured, so this is never null on the
    frame the animation starts — which is what makes the rearrangement visible
    rather than a snap after the fact.
  */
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
  // Top-of-media chrome (pagination, in-bag confirmation) now that bag/wishlist/
  // message have moved down to the dock and freed this band.
  const topChromeBaseline = chrome.insets.top + tokens.spacing['3xl'] + tokens.spacing.md;

  // ── Metadata dock: collapse/expand ────────────────────────────────────────
  //
  // `sheetProgress` (0 collapsed → 1 expanded) is the single source of truth for
  // both the height and the content fade, and it lives on the UI thread. The
  // previous version had NO animation at all: `height` jumped between two
  // numbers while the body was conditionally mounted, so expanding was a hard
  // cut plus a layout spike. The sheet uses a fixed-height clipped viewport
  // and a UI-thread translation, avoiding layout recalculation per drag frame.
  //
  // The drag maps 1:1 onto the same value, which is what makes the gesture feel
  // attached to the finger rather than being a switch that plays a canned
  // animation on release.
  const sheetProgress = useSharedValue(0);
  const [sheetBodyMounted, setSheetBodyMounted] = useState(false);
  const [sheetReviewsReady, setSheetReviewsReady] = useState(false);
  const sheetExpandedRef = useRef(sheetExpanded);
  sheetExpandedRef.current = sheetExpanded;

  const dragOrigin = useSharedValue(0);
  const dragging = useSharedValue(false);
  const sheetBodyOffset = useSharedValue(0);
  const sheetTargetExpanded = useSharedValue(false);
  const touchOrigin = useSharedValue({ x: 0, y: 0, offset: 0, expanded: false });
  const ignoreHandleTapUntil = useSharedValue(0);
  const commitSheetTarget = useCallback((expand:boolean) => {
    sheetExpandedRef.current = expand;
    setSheetExpanded(expand);
    if (expand) setSheetBodyMounted(true);
  }, []);
  const commitSheetSettled = useCallback((expand:boolean) => {
    if (sheetExpandedRef.current === expand) setSheetReviewsReady(expand);
  }, []);
  const animateSheet = useCallback(
    (expand: boolean, velocity = 0) => {
      sheetTargetExpanded.value = expand;
      sheetProgress.value = withSpring(expand ? 1 : 0, { ...SHEET_SPRING, velocity }, (finished) => {
        if (finished && sheetTargetExpanded.value === expand) runOnJS(commitSheetSettled)(expand);
      });
      commitSheetTarget(expand);
    },
    [commitSheetSettled, commitSheetTarget, sheetProgress, sheetTargetExpanded],
  );

  const toggleSheet = useCallback(() => {
    if (Date.now() < ignoreHandleTapUntil.value) return;
    animateSheet(!sheetExpandedRef.current);
  }, [animateSheet, ignoreHandleTapUntil]);

  const collapseSheet = useCallback(() => {
    if (sheetExpandedRef.current) animateSheet(false);
  }, [animateSheet]);

  const onSheetBodyScroll = useAnimatedScrollHandler((event) => {
    sheetBodyOffset.value = Math.max(0, event.contentOffset.y);
  });

  const sheetGesture = useMemo(() => {
    const panFor = (surface: MetadataDragSurface) => Gesture.Pan()
      .manualActivation(true)
      .maxPointers(1)
      .cancelsTouchesInView(true)
      .onTouchesDown((event, manager) => {
        'worklet';
        const start = event.allTouches[0];
        if (!start || event.allTouches.length !== 1) {
          manager.fail();
          return;
        }
        const expanded = sheetTargetExpanded.value;
        const offset = sheetBodyOffset.value;
        if (surface === 'body' && (!expanded || offset > 1)) {
          manager.fail();
          return;
        }
        touchOrigin.value = { x: start.absoluteX, y: start.absoluteY, offset, expanded };
      })
      .onTouchesMove((event, manager) => {
        'worklet';
        if (dragging.value) return;
        const point = event.allTouches[0];
        if (!point || event.allTouches.length !== 1) {
          manager.fail();
          return;
        }
        const start = touchOrigin.value;
        const decision = classifyMetadataDrag(surface, start.expanded, start.offset, point.absoluteX - start.x, point.absoluteY - start.y);
        if (decision === 'claim') manager.activate();
        else if (decision === 'fail') manager.fail();
      })
      .onStart(({ translationY }) => {
        'worklet';
        dragging.value = true;
        if (surface === 'handle') ignoreHandleTapUntil.value = Date.now() + 200;
        cancelAnimation(sheetProgress);
        const travel = Math.max(1, expandedSheetHeight - COLLAPSED_SHEET_HEIGHT);
        dragOrigin.value = sheetProgress.value + translationY / travel;
        runOnJS(setSheetBodyMounted)(true);
      })
      .onUpdate(({ translationY }) => {
        'worklet';
        const travel = Math.max(1, expandedSheetHeight - COLLAPSED_SHEET_HEIGHT);
        sheetProgress.value = Math.min(1, Math.max(0, dragOrigin.value - translationY / travel));
      })
      .onEnd(({ translationY, velocityY }) => {
        'worklet';
        const travel = Math.max(1, expandedSheetHeight - COLLAPSED_SHEET_HEIGHT);
        const target = metadataSnapTarget(touchOrigin.value.expanded, translationY, velocityY, travel);
        if (surface === 'handle') ignoreHandleTapUntil.value = Date.now() + 150;
        sheetTargetExpanded.value = target;
        runOnJS(commitSheetTarget)(target);
        sheetProgress.value = withSpring(target ? 1 : 0, { ...SHEET_SPRING, velocity: -velocityY / travel }, finished => {
          if (finished && sheetTargetExpanded.value === target) runOnJS(commitSheetSettled)(target);
        });
      })
      .onFinalize((_event, success) => {
        'worklet';
        if (!success && dragging.value) {
          const target = sheetTargetExpanded.value;
          sheetProgress.value = withSpring(target ? 1 : 0, SHEET_SPRING, finished => {
            if (finished && sheetTargetExpanded.value === target) runOnJS(commitSheetSettled)(target);
          });
        }
        dragging.value = false;
      });

    const handle = panFor('handle');
    const body = panFor('body');
    const scroll = Gesture.Native().simultaneousWithExternalGesture(body);
    return { handle, body, scroll };
  }, [commitSheetSettled, commitSheetTarget, dragOrigin, dragging, expandedSheetHeight, ignoreHandleTapUntil, sheetBodyOffset, sheetProgress, sheetTargetExpanded, touchOrigin]);

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{translateY: metadataSheetTranslation(sheetProgress.value, COLLAPSED_SHEET_HEIGHT, expandedSheetHeight)}],
  }));

  // Collapsed, the sheet has NO surface at all — just the grab handle floating
  // on the media, the way a short-form video player marks its pull-up. The old
  // always-on panel painted a plate the full width of the dock, and because the
  // emoji flanks sit above it the whole row read as one opaque island glued
  // over the photograph. The surface now belongs to the *expanded* state only.
  //
  // It is a separate fading layer rather than an animated `backgroundColor`:
  // `interpolateColor` treats `'transparent'` as fully-transparent BLACK, so
  // tweening from it toward a light surface passes through a grey wash mid-drag.
  const sheetSurfaceAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sheetProgress.value, [0, 0.3, 1], [0, 0, 1]),
  }));

  // The collapsed state is the handle alone; the label belongs to the open
  // panel. Fading (not unmounting) keeps the handle band's layout constant.
  const sheetLabelAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sheetProgress.value, [0, 0.6, 1], [0, 0, 1]),
  }));

  // Body fades in earlier (from ~20%) so expand does not feel like an empty
  // growing slab that only populates at the end.
  const sheetBodyAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sheetProgress.value, [0, 0.2, 0.55, 1], [0, 0, 1, 1]),
  }));

  // Flanking actions stay mounted for the whole expand so they fade under the
  // sheet instead of popping out (the old `{!sheetExpanded ? … : null}` cut).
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
    // Only show the full-screen loader when there is nothing cached to render.
    const productKey = queryKeys.store.product(normalizedSourceId);
    const designKey = queryKeys.brand.collectionDetail(normalizedSourceId, 'design');
    const hasCached = Boolean(
      sourceType === 'PRODUCT'
        ? queryClient.getQueryData(productKey)
        : queryClient.getQueryData(designKey),
    );
    setLoading(!hasCached);
    setError(null);
    setPublicReviewDesignId(null);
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

      // Cached media remains visible, but review access must use fresh exact
      // public publication state rather than a former owner/visitor snapshot.
      const nextDesign = await queryClient.fetchQuery({
        queryKey: designKey,
        queryFn: () => brandApi.getCollectionDetail(normalizedSourceId, {
          scope: 'design',
          forceRefresh: true,
        }),
        staleTime: 0,
      });
      if (!nextDesign || (nextDesign.designId ?? nextDesign.id) !== normalizedSourceId) {
        throw new Error('Design unavailable.');
      }
      setProduct(null);
      setDesign(nextDesign);
      setPublicReviewDesignId(marketDesignPublicReviewId(nextDesign, normalizedSourceId));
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
    // Shell (media pager + action cluster) renders immediately; the loader is an
    // overlay, so mount == first visible UI here.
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
            // Handed down from the tapped card, so the first frame is the image
            // the user just pressed rather than an empty state.
            url: initialMediaUrl ?? null,
            fileId: initialMediaFileId ?? null,
            label: initialTitle ?? 'Market item',
          },
        ];
  }, [design, initialMediaFileId, initialMediaUrl, initialTitle, product]);

  /** A cover was handed in, so there is something real to look at while the detail loads. */
  const hasPreviewFrame = Boolean(initialMediaUrl || initialMediaFileId);

  const title = product?.name ?? design?.title ?? initialTitle ?? 'Market item';
  const designBrand = marketDesignPublicBrand(design);
  const brandName = product?.brandName ?? designBrand.name ?? initialBrandName ?? 'ARU brand';
  const brandId = sourceType === 'DESIGN' ? designBrand.id : product?.brandId ?? initialBrandId ?? null;
  const description = product?.description ?? design?.description ?? null;
  const productStock = product ? getTotalStock(product) : null;
  const designPrice = marketDesignPrice(design, formatPrice);
  const priceLabel = product
    ? formatPrice(getProductPrice(product), product.currency)
    : designPrice.current ?? (hasCompleteMarketDesign(design, normalizedSourceId) ? null : initialPriceLabel) ?? 'Custom quote';
  const formerPriceLabel = product && typeof product.compareAtPrice === 'number' &&
    product.compareAtPrice > getProductPrice(product)
    ? formatPrice(product.compareAtPrice, product.currency)
    : designPrice.former;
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
  /*
    The price is NOT on the bag button.

    It was — the button read "🛍️ Bag It - ₦50,000" on one line with
    `numberOfLines={1}`, so on a phone it rendered as "🛍️ Bag It - ₦50,0…".
    A truncated price is worse than no price: the digits that survive look like
    a complete number, and a shopper reading "₦50,0" has been told something
    false rather than nothing. Naira amounts on this platform routinely run to
    six figures, so this was the normal case, not an edge one.

    Bagging and pricing are also two different questions. The button answers
    "put this in my bag"; the price belongs where the other facts about the item
    are, in the sheet's own price pill beside the title, at a size that can hold
    it. The accessibility label still carries both, because a screen-reader user
    gets no equivalent of glancing at the pill next to the button.
  */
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
    // Brand accounts sell; they do not wishlist. Without this a brand tapping
    // the heart got a success toast for an action their account cannot perform.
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

  /**
   * Open this brand's catalogue, keeping the piece behind us.
   *
   * `drillDownPush` is `router.push`, so the catalogue stacks ON TOP of the
   * viewer and Back returns to exactly this piece at exactly this scroll — the
   * same contract as opening a similar piece from the rail below.
   */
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

    /*
      The item travels with the tap. This screen is reached for both kinds of
      content — a Market product and a Runway design — and `sourceType` already
      says which, so one call covers both.
    */
    drillDownPush({
      pathname: '/messages/[threadId]',
      params: {
        threadId: 'resolve',
        brandId,
        ...contentReferenceToParams({
          kind: sourceType === 'PRODUCT' ? 'PRODUCT' : 'DESIGN',
          id: normalizedSourceId,
          title,
          // First frame of the gallery — the image the shopper is looking at.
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

  /*
    Comments — designs only, and the reason 💬 now means comments here.

    It used to mean "message the brand" on this screen while meaning "comments"
    on the Runway rail and in the retired detail viewer. One speech bubble, two
    destinations, on adjacent surfaces. Direct messages now take ✉️, which is
    already the Inbox tab's mark, so each glyph points at exactly one place.
  */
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

  /**
   * Bottom dock.
   *
   * Collapsed: absolute flanks over a full-width sheet
   *   [💬][🤍]  ——— metadata ———  [👜]
   * Expanded: sheet alone, edge-to-edge of the dock padding (same width as
   * before the flank row was introduced — flanks must NOT steal flex width).
   */
  const renderMetadataDock = () => (
    <View
      style={[styles.bottomDock, { bottom: chrome.immersiveOverlayBottomClearance, height: expandedSheetHeight }]}
      pointerEvents="box-none"
    >
      <Animated.View style={[styles.metadataSheet, {height:expandedSheetHeight}, sheetAnimatedStyle]}>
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
        {sheetBodyMounted ? <Animated.View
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
        </Animated.View> : null}

        <GestureDetector gesture={sheetGesture.handle}>
        <View collapsable={false}>
          <Pressable
            onPress={toggleSheet}
            hitSlop={12}
            style={styles.sheetHandleWrap}
            accessibilityRole="button"
            accessibilityLabel={sheetExpanded ? 'Collapse details' : 'Expand details'}
            accessibilityHint={sheetExpanded ? 'Swipe down to collapse, or double-tap' : 'Swipe up to expand, or double-tap'}
            accessibilityState={{ expanded: sheetExpanded }}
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
        </GestureDetector>

        {sheetBodyMounted ? (
          <GestureDetector gesture={sheetGesture.body}>
          <Animated.View
            collapsable={false}
            style={[styles.sheetBody, sheetBodyAnimatedStyle]}
            pointerEvents={sheetExpanded ? 'auto' : 'none'}
            accessibilityElementsHidden={!sheetExpanded}
            importantForAccessibility={sheetExpanded ? 'auto' : 'no-hide-descendants'}
          >
            <View style={styles.sheetActionRow}>
              {renderWishlistAction('sheet')}
              {renderCommentsAction('sheet')}
              {renderMessageAction('sheet')}
              {renderBagAction('sheet')}
            </View>
            {renderSheetBody()}
          </Animated.View>
          </GestureDetector>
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
        <GestureDetector gesture={sheetGesture.scroll}>
        <Animated.ScrollView
          onScroll={onSheetBodyScroll}
          scrollEventThrottle={16}
          bounces={false}
          overScrollMode="never"
          showsVerticalScrollIndicator={true}
          keyboardShouldPersistTaps="handled"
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
              <AppText variant="moneySmall" tone="itemPrice" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {priceLabel ?? 'Custom quote'}
              </AppText>
              {formerPriceLabel ? (
                <AppText variant="caption" tone="secondary" numberOfLines={1} style={{ textDecorationLine: 'line-through' }}>
                  {formerPriceLabel}
                </AppText>
              ) : null}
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

          {sheetReviewsReady && !error && ((sourceType === 'PRODUCT' && product?.id === normalizedSourceId) || (sourceType === 'DESIGN' && publicReviewDesignId === normalizedSourceId && marketDesignPublicReviewId(design, normalizedSourceId))) ? (
            <View style={styles.reviewSummaryWrap}>
              {/* Only fetch reviews while the sheet is open — remounting the
                  compact tab on every parent re-render was hammering
                  /reviews/product (7× in one open session in the logs). */}
              <AppText variant="bodyBold">Reviews</AppText>
              <ReviewsTab productId={sourceType === 'PRODUCT' ? normalizedSourceId : null} designId={sourceType === 'DESIGN' ? publicReviewDesignId : null} compact enabled={sheetReviewsReady} />
            </View>
          ) : null}

          {sourceType === 'PRODUCT' ? (
            /*
              Not collapsible.

              This was a +/− disclosure that started CLOSED, so the shopper who
              scrolled to the bottom of the details found a row of text and had
              to guess that a second tap would reveal anything. Similar pieces
              are the reason a shopper keeps scrolling — the point of putting
              them here is that they are seen on the way past, which a control
              that hides them by default cannot do.
            */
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
        </Animated.ScrollView>
        </GestureDetector>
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
  /*
    The scalable page. Fills the root exactly, so every absolutely-positioned
    child inside it resolves against the same box it did when they were direct
    children of the SafeAreaView — the wrapper changes what transforms them, not
    where they sit.
  */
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
    overflow:'hidden',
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
  // Emoji-only dock glyphs: no glass plate, no border. A frosted chip behind
  // the emoji made the actions read as broken links over the photograph.
  //
  // With no plate the glyphs have to earn their own contrast, so they carry a
  // soft drop shadow (the standard trick for bare controls over unpredictable
  // photography). `textShadow*` is not in AppText's forbidden-style list —
  // only typography and colour must come from variant/tone.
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
    // Radii stay on the clipping container so the expanded body is cut to the
    // same rounded shape the surface layer paints. Harmless while collapsed —
    // the container itself is transparent.
    borderTopLeftRadius: tokens.radius.xl,
    borderTopRightRadius: tokens.radius.xl,
    borderBottomLeftRadius: tokens.radius.lg,
    borderBottomRightRadius: tokens.radius.lg,
    overflow: 'hidden',
  },
  // Painted separately from `metadataSheet` so it can fade independently of the
  // handle and body (see `sheetSurfaceAnimatedStyle`).
  sheetSurface: {
    ...StyleSheet.absoluteFill,
    // The glass layer is a child, so the surface has to clip it or it paints
    // square corners over the rounded sheet.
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
    // Clears the absolute-positioned emoji flanks so the grabber stays centered
    // in the free middle band of the full-width sheet.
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
