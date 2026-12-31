import { NotificationCount, notificationCountLabel } from '@/components/navigation/NotificationCount';
import { startMarketSignalRuntime } from '@/src/services/marketSignals';
import { QueueBrandNotices } from '@/components/orders/QueueBrandNotices';
/**
 * RunwayFeedScreen — native design feed (UI label: Runway).
 * Backend domain: Design. Not the commerce Market tab (`MarketScreen` / discover).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Animated, Easing, FlatList, InteractionManager, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { PublicOwnerMediaImage } from '@/components/ui/PublicOwnerMediaImage';

import { useAuth } from '@/src/auth/AuthContext';
import { isBrandAccount, isOwnCatalogueTarget } from '@/src/auth/brandAccess';
import { useTheme } from '@/src/theme/ThemeProvider';
import { tokens } from '@/src/styles/tokens';
import {
  CLIP_ADDED_TOAST,
  CLIP_REMOVED_TOAST,
  clipActionLabel,
} from '@/src/constants/clipping';
import { useAruMicroBounce } from '@/src/icons/useAruMicroBounce';
import Reanimated, { useAnimatedRef } from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { useRunwayNativePagingFallback, useRunwayPagerGesture, type RunwayPagerSettle } from '@/src/features/feed/hooks/useRunwayPagerGesture';
import { useToast } from '@/src/toast/ToastContext';
import { useShopperOnlyAction } from '@/src/features/bagging/useShopperOnlyAction';
import { useAuthAction } from '@/src/hooks/useAuthAction';
import { useAppStateListener } from '@/src/hooks/useAppStateListener';
import { AruIcon } from '@/components/icons/AruIcon';
import { Button } from '@/components/ui/Button';
import { NewDropBadge } from '@/components/ui/NewDropBadge';
import { SocialProofPill } from '@/components/ui/SocialProofPill';
import { Skeleton, SkeletonAvatar, SkeletonText } from '@/components/ui/Skeleton';
import AruMark from '@/src/brand/AruMark';
import { MuseLoader } from '@/components/ui/MuseLoader';
import ThreadRailAction from '../../../../components/catalog/ThreadRailAction';
import { RunwayFeedTab } from './RunwayFeedTab';
import CollectionCommentsSheet, { getCommentsSheetHeight } from '@/components/catalog/CollectionCommentsSheet';
import { brandApi, type CollectionDetailMediaDto } from '@/src/api/BrandApi';
import { SavedItemsApi } from '@/src/api/SavedItemsApi';
import { DEFAULT_MARKET_FILTER_CHIPS, type MarketFilterChip, setCollectionMediaThread } from '@/src/api/MarketApi';
import { trackMobileEvent } from '@/src/analytics/mobileAnalytics';
import { clearMarketFeedSnapshot, consumeMarketFeedDirty, fetchMarketFeedPage, readCachedMarketFeed, readMemoryCachedMarketFeed, writeCachedMarketFeed, persistRunwayPosition } from '@/src/features/feed/api/feedApi';
import { isSessionReadDenied, warmReadDisposition } from '@/src/query/warmReadPolicy';
import { feedSkeletonPhase, reconcileFeedItems, mergeRunwayRefreshIntent, type RunwayRefreshMode } from '../utils/runwayRefreshPolicy';
import { projectRunwayResume, resolveRunwayResumeIndex, createRunwaySettleFence, type RunwayResume, type RunwayListReceipt, type RunwayCorrectionTicket } from '../utils/runwayResume';
import { getFeedCacheMemoryKey, buildFeedCacheIdentity } from '@/src/features/feed/utils/feedKeys';
import { brandAvatarDevLog, feedDevLog, feedMediaDevLog, isWiezDebugEnabled, layoutDevLog, scrollDevLog } from '@/src/features/feed/utils/feedDiagnostics';
import type { MarketItem } from '@/src/types/market';
import { FeedEmptyState } from '@/components/designs/FeedEmptyState';
import { NetworkErrorState } from '@/components/designs/NetworkErrorState';
import { ScreenState } from '@/components/ui/ScreenState';
import { usePublicOwnerMedia } from '@/src/hooks/usePublicOwnerMedia';
import { prefetchFeedImage } from '@/src/features/feed/media/mediaCache';
import { resolveFeedImagePrefetchTarget } from '@/src/features/feed/media/feedImageSourcePolicy';
import { useDeferredScreenWork } from '@/src/hooks/useDeferredScreenWork';
import {
  hydratePatchStore,
  seedBrandPatchStatus,
  toggleBrandPatch,
  usePatchedBrandIds,
} from '@/src/features/patches/patchStore';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';
import { RUNWAY_PAGE_SCALE_MIN } from '@/src/features/feed/utils/runwayTransitCurves';
import { getAvatarFallback } from '@/src/utils/profileImage';
import { AppText } from '@/components/ui/AppText';
import { BagPulseIcon } from '@/components/ui/BagPulseIcon';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { useUnreadNotificationCount } from '@/src/realtime/notifications';
import { useMobileBagging } from '@/src/features/bagging/useMobileBagging';
import { BAG_IT_LABEL } from '@/src/constants/bagging';
import { perfMark } from '@/src/utils/perf';
import { useCommitCost, useRenderCause } from '@/src/perf/commitCost';
import { useScreenArrival, useSkeletonTiming } from '@/src/perf/usePerfStages';
import { navPerf } from '@/src/utils/navPerf';
import { drillDownPush, topLevelNavigate } from '@/src/utils/mobileNavigation';
import { popIslandTabStackToRoot } from '@/src/navigation/islandTabStack';
import { QuickPressable } from '@/components/ui/QuickPressable';
import { fetchMarketFilterChipsQuery } from '@/src/query/bootstrapQueries';
import { RunwayFeedItem } from '@/src/features/feed/components/RunwayFeedItem';
import { RunwayFeedList } from '@/src/features/feed/components/RunwayFeedList';
import type { FeedListEntry, FeedViewerMedia } from '@/src/features/feed/components/feedComponentTypes';
import { formatMoney } from '@/src/utils/money';
import { buildRunwayMessageTarget, runwayPairedAction } from '../utils/runwayCommerceActions';
import { RunwayGuide, useRunwayGuide } from './RunwayGuide';

/**
 * Module-level feed cache - stale-while-revalidate.
 * Persists across component remounts within the same app session.
 * Key: tag (null = 'all'), Value: last successful page 1 response.
 */
// Persists across tab switches / component remounts within the same app session.
let feedScrollOffset = 0;
let feedActiveIndex = 0;
let feedPositionKey: string | null = null;
let feedListReceiptSerial = 0;
let feedMountCount = 0;

/**
 * Has the feed been revalidated against the network yet in THIS app session?
 *
 * Module scope on purpose: it survives screen remounts (tab hops must stay
 * cheap) but resets when the process does, which is exactly the boundary we
 * need. Opening the app is when a user expects a fresh feed, and without this
 * the persisted cache was served whole for its 5-minute TTL — so every restart
 * inside that window replayed the identical order, while a pull-to-refresh
 * reshuffled correctly because it always hits the network. That is the
 * "same content in the same stream" report.
 */
let lastRevalidatedFeedKey: string | null = null;
const carouselIndexMap = new Map<string, number>();

const devLog = __DEV__ ? (prefix: string, ...args: any[]) => feedDevLog(prefix, { args }) : () => {};

/**
 * Whether the feed pays for scroll instrumentation this session.
 *
 * Read once, at module load, because the FlatList viewability props derived from
 * it must keep a stable identity for the list's whole lifetime — FlatList throws
 * on `onViewableItemsChanged` changing on the fly.
 */
const SCROLL_DIAGNOSTICS_ENABLED = isWiezDebugEnabled('scroll');

/** How many pages from the end the next page request fires. */
const FEED_PREFETCH_LEAD_PAGES = 4;

/**
 * The server's message, when it has one.
 *
 * Patch failures are specific and actionable — "Only end users can patch
 * brands", "Cannot patch yourself", "Patch connection not found" — and the feed
 * replaced all of them with "Failed to patch brand", which tells the shopper
 * nothing and tells us nothing when they report it.
 */
function resolvePatchErrorMessage(error: unknown, fallback: string): string {
  const data = (error as any)?.response?.data;
  for (const candidate of [data?.message, data?.data?.message, data?.error]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    if (Array.isArray(candidate) && typeof candidate[0] === 'string' && candidate[0].trim()) {
      return candidate[0].trim();
    }
  }
  return fallback;
}

const toCompactCount = (value: number | null | undefined) => {
  const n = typeof value === 'number' ? value : 0;
  if (n < 1000) return String(n);
  if (n < 1000000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
  return `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}m`;
};

/** How long chrome stays up after a tap before it bows out on its own. */
const META_OVERLAY_AUTO_HIDE_MS = 6000;

const railTextHalo = (scheme: 'light' | 'dark') => scheme === 'dark' ? tokens.scrim(0.95) : tokens.themes.light.colors.textInverse;

const formatMetricCountLabel = (
  value: number | null | undefined,
  singular: string,
  plural: string,
) => {
  const n = typeof value === 'number' ? value : 0;
  return `${toCompactCount(n)} ${n === 1 ? singular : plural}`;
};

const toFeedMediaType = (rawType?: string | null): 'image' | 'video' => {
  const normalized = String(rawType ?? '').toLowerCase();
  return normalized.includes('video') ? 'video' : 'image';
};

const toFiniteNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const buildFallbackMediaItems = (item: MarketItem): FeedViewerMedia[] => {
  const strictMediaItems = Array.isArray(item.mediaItems) && item.mediaItems.length
    ? item.mediaItems
    : item.primaryMedia
      ? [item.primaryMedia]
      : [];
  if (strictMediaItems.length) {
    return strictMediaItems
      .filter((media) => media.status === 'READY' && Boolean(normalizeStableUri(media.displayUrl)))
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map((media, index) => ({
        id: media.id,
        collectionId: item.collectionId,
        mediaIndex: index,
        url: media.displayUrl,
        displayUrl: media.displayUrl,
        thumbnailUrl: media.thumbnailUrl,
        previewUrl: media.previewUrl,
        fileId: media.fileId,
        type: media.type === 'VIDEO' ? 'video' : 'image',
        label: item.title ?? item.collectionTitle,
        threadsCount: typeof item.stats?.threads === 'number' ? item.stats.threads : typeof item.threadsCount === 'number' ? item.threadsCount : 0,
        orderIndex: media.orderIndex,
        blurHash: media.blurHash,
        dominantColor: media.dominantColor,
        width: media.width,
        height: media.height,
        aspectRatio: media.aspectRatio,
      }));
  }

  const detailUrl = item.media?.url ?? item.media?.previewUrl ?? '';
  return detailUrl
    ? [
        {
          id: item.id,
          collectionId: item.collectionId,
          mediaIndex: 0,
          url: detailUrl,
          displayUrl: item.media?.url ?? null,
          previewUrl: item.media?.previewUrl ?? null,
          fileId: item.media?.fileId ?? null,
          type: toFeedMediaType(item.media?.type ?? null),
          label: item.collectionTitle,
          threadsCount: typeof item.threadsCount === 'number' ? item.threadsCount : 0,
          orderIndex: 0,
          aspectRatio: item.media?.aspectRatio ?? null,
        },
      ]
    : [];
};

const isValidMediaItem = (item: MarketItem): boolean => {
  const fallback = buildFallbackMediaItems(item);
  if (fallback.length === 0) return false;
  const media = fallback[0];
  const hasUri = normalizeStableUri(media.url) || normalizeStableUri(media.fileId);
  return Boolean(hasUri);
};

/**
 * The feed's price line.
 *
 * Returns null rather than a placeholder when there is no price: a design that
 * is not for sale is a normal case on the Runway, and "—" or "Price on request"
 * would be inventing a commercial state the brand never set. Sale price wins
 * when present, and a genuine range renders as a range instead of collapsing to
 * a single number the buyer might not actually be able to pay.
 */
const formatFeedAmount = (amount: number, currency = 'NGN') => {
  return formatMoney(amount, currency);
};

const formatFeedPrice = (item: MarketItem): string | null => {
  const isAmount = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0;

  const bounds = (min: unknown, max: unknown) => {
    if (isAmount(min) && isAmount(max)) {
      if (max < min) return null;
      return min === max ? formatFeedAmount(min) : `${formatFeedAmount(min)} – ${formatFeedAmount(max)}`;
    }
    if (isAmount(min)) return `From ${formatFeedAmount(min)}`;
    if (isAmount(max)) return `Up to ${formatFeedAmount(max)}`;
    return null;
  };
  const now = Date.now();
  const starts = item.saleStartAt ? Date.parse(item.saleStartAt) : -Infinity;
  const ends = item.saleEndAt ? Date.parse(item.saleEndAt) : Infinity;
  const sale = starts <= now && now < ends ? bounds(item.saleMinPrice, item.saleMaxPrice) : null;
  return sale ?? bounds(item.minPrice, item.maxPrice);
};

// Preserve server ranking in the instant cache paint; background refresh supplies a new session.
const sortFeedItemsForDisplay = (feedItems: MarketItem[]) =>
  [...feedItems].sort((a, b) => {
    const aValid = isValidMediaItem(a);
    const bValid = isValidMediaItem(b);
    if (aValid && !bValid) return -1;
    if (!aValid && bValid) return 1;
    return 0;
  });

const normalizeStableUri = (value?: string | null) => {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized.length > 0 ? normalized : null;
};

const getCollectionMediaDirectUrl = (media: CollectionDetailMediaDto) =>
  normalizeStableUri(media.url) ??
  normalizeStableUri(media.secureUrl) ??
  normalizeStableUri(media.s3Url) ??
  normalizeStableUri(media.previewUrl) ??
  normalizeStableUri(media.file?.secureUrl) ??
  normalizeStableUri(media.file?.s3Url) ??
  normalizeStableUri(media.file?.url);

const getCollectionMediaFileId = (media: CollectionDetailMediaDto) =>
  normalizeStableUri(media.fileId) ??
  normalizeStableUri(media.fileUploadId) ??
  normalizeStableUri(media.uploadFileId) ??
  normalizeStableUri(media.file?.fileId) ??
  normalizeStableUri(media.file?.id);

const FeedBrandAvatar = React.memo(function FeedBrandAvatar({
  brandId,
  brandName,
  brandLogo,
  brandLogoFileId,
  canPatch,
  isPatched,
  onPatchPress,
  onPress,
}: {
  brandId?: string | null;
  brandName?: string | null;
  brandLogo?: string | null;
  brandLogoFileId?: string | null;
  canPatch: boolean;
  isPatched: boolean;
  onPatchPress: () => void;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const { status, user } = useAuth();
  const media = usePublicOwnerMedia({
    actorId: status === 'authenticated' ? user?.id : status === 'unauthenticated' ? 'guest' : null,
    subjectId: brandId, fileId: brandLogoFileId, slot: 'avatar', sourceUri: brandLogo,
    enabled: Boolean(brandId && (brandLogo || brandLogoFileId)),
    authorizedOwnerFallback: false,
  });
  const uri = media.uri;
  const initials = getAvatarFallback(brandName, brandName);

  useEffect(() => {
    if (!__DEV__) return;
    let host: string | null = null;
    const candidate = uri ?? brandLogo ?? null;
    if (candidate) {
      try {
        host = new URL(candidate).hostname;
      } catch {
        host = null;
      }
    }
    brandAvatarDevLog('summary', {
      brandId: brandId ?? null,
      hasAvatarDisplayUrl: Boolean(brandLogo),
      hasAvatarFileId: Boolean(brandLogoFileId),
      host,
    });
  }, [brandId, brandLogo, brandLogoFileId, uri]);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.ownerAvatarWrap, pressed && { opacity: 0.82, transform: [{ scale: 0.96 }] }]}
      accessibilityRole="button"
      accessibilityLabel={`Open ${brandName ?? 'brand'} profile`}
    >
      <View style={[styles.ownerAvatarCircle, { backgroundColor: theme.colors.primary, borderColor: theme.colors.primarySoft }]}>
        {uri ? (
          <PublicOwnerMediaImage media={media} containerStyle={styles.ownerAvatarImage} />
        ) : (
          <AppText variant="captionBold" tone="inverse">{initials}</AppText>
        )}
      </View>
      {brandId && canPatch ? (
        <Pressable
          onPress={(event) => {
            event.stopPropagation();
            onPatchPress();
          }}
          style={({ pressed }) => [
            styles.ownerPatchBadge,
            { backgroundColor: theme.colors.surfaceOverlay, borderColor: theme.colors.border },
            isPatched && { backgroundColor: theme.colors.success, borderColor: theme.colors.success },
            pressed && styles.ownerPatchBadgePressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${isPatched ? 'Unpatch' : 'Patch'} ${brandName ?? 'brand'}`}
        >
          <AppText variant="captionBold">🪡</AppText>
        </Pressable>
      ) : null}
    </Pressable>
  );
});

/** Quiet period after the last thread tap before its final state is sent. */
const THREAD_SETTLE_MS = 400;

type FeedActionRailProps = {
  item: MarketItem;
  brandName: string;
  currentMediaId: string;
  isThreaded: boolean;
  threads: string;
  comments: string;
  likes: string;
  threadCountRaw: number;
  isSavedLook: boolean;
  isSavingLook: boolean;
  canPatchBrands: boolean;
  isPatched: boolean;
  bottomClearance: number;
  active: boolean;
  pairedBag: boolean;
  canBag: boolean;
  onPatchBrand: (brandId?: string | null, brandName?: string | null) => void;
  onOpenBrand: (brandId?: string | null, username?: string | null) => void;
  onSaveLook: (item: MarketItem) => void;
  onThreadPress: (
    mediaId: string | null | undefined,
    collectionId?: string | null,
    fallbackThreaded?: boolean,
    fallbackCount?: number,
  ) => void;
  onOpenComments: (item: MarketItem) => void;
  guideCommentRef?: (view:View|null)=>void;
};

type FeedBagActionProps = {
  item: MarketItem;
  active: boolean;
  paired?: boolean;
};

const FeedBagAction = React.memo(function FeedBagAction({ item, active, paired = false }: FeedBagActionProps) {
  const { bagSource, loadingByProductId } = useMobileBagging();
  const reduceMotion = useReduceMotion();
  const { scheme, theme } = useTheme();
  const sourceId = item.collectionId;
  const loadingKey = `DESIGN:${sourceId}`;
  const isLoading = Boolean(loadingByProductId[loadingKey]);
  const feedViewerCanBag = Boolean(item.viewerState?.canBag);

  const handlePress = useCallback(() => {
    if (!active || !feedViewerCanBag || isLoading || item.acceptsOrders === false) return;
    trackMobileEvent('bag_tapped', {
      sourceScreen: 'runway_feed',
      sourceType: 'DESIGN',
      sourceId,
      designId: sourceId,
      eligibilityState: item.viewerState?.canBag ? 'eligible' : 'not_eligible',
    });
    trackMobileEvent('custom_order_tapped', {
      sourceScreen: 'runway_feed',
      sourceType: 'DESIGN',
      sourceId,
      brandId: item.brandId,
      eligibilityState: item.viewerState?.canBag ? 'eligible' : 'not_eligible',
    });
    void bagSource({
      sourceType: 'DESIGN',
      sourceId,
      name: item.collectionTitle,
    });
  }, [active, bagSource, feedViewerCanBag, isLoading, item.acceptsOrders, item.brandId, item.collectionTitle, item.viewerState?.canBag, sourceId]);

  if (!feedViewerCanBag) return null;

  const ordersOff = item.acceptsOrders === false;
  const pulseStatus = ordersOff
    ? 'disabled'
    : isLoading
    ? 'bagging'
    : item.viewerState?.isBagged
      ? 'currently_bagged'
      : 'not_bagged';

  const mode = 'custom';
  const label = ordersOff ? 'Orders closed' : BAG_IT_LABEL;

  if (paired) return (
    <QuickPressable onPress={handlePress} disabled={!active || isLoading || ordersOff}
      style={[styles.pairedBagButton, { backgroundColor: ordersOff ? theme.colors.surfaceOverlay : theme.colors.primary }]}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !active || isLoading || ordersOff, busy: isLoading }}>
      <BagPulseIcon status={pulseStatus} context="rail" mode={mode} size={24} surface="bare" onBrand={!ordersOff} animated={!reduceMotion && active && !ordersOff} />
      <AppText variant="captionBold" tone="inverse" style={styles.pairedActionText}>{label}</AppText>
    </QuickPressable>
  );

  return (
    <View style={styles.railItem}>
      <QuickPressable onPress={handlePress} disabled={!active || isLoading || ordersOff} style={styles.railBagButton} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !active || isLoading || ordersOff, busy: isLoading }}>
        <BagPulseIcon
          status={pulseStatus}
          context="rail"
          mode={mode}
          size={38}
          surface="bare"
          animated={!reduceMotion && active && !ordersOff}
        />
      </QuickPressable>
      <AppText variant="captionBold" tone="default" style={[styles.railCountLabel, { textShadowColor: railTextHalo(scheme) }]} >{label}</AppText>
    </View>
  );
});

type FeedSaveLookActionProps = {
  item: MarketItem;
  saved: boolean;
  busy: boolean;
  onPress: (item: MarketItem) => void;
};

const FeedSaveLookAction = React.memo(function FeedSaveLookAction({
  item,
  saved,
  busy,
  onPress,
}: FeedSaveLookActionProps) {
  const { scheme } = useTheme();
  const clipBounce = useAruMicroBounce();
  const handlePress = useCallback(() => {
    clipBounce.triggerBounce();
    onPress(item);
  }, [clipBounce, item, onPress]);

  return (
    <View style={styles.railItem}>
      <QuickPressable
        onPress={handlePress}
        disabled={busy}
        hitSlop={4}
        style={({ pressed }) => [styles.railBareButton, pressed && styles.railBarePressed, busy && styles.railBareDisabled]}
        accessibilityRole="button"
        accessibilityLabel={clipActionLabel(saved)}
        accessibilityState={{ selected: saved, disabled: busy, busy }}
      >
        <Reanimated.View style={clipBounce.animatedStyle}>
          <AruIcon name="clip" size={20} active={saved} theme="dark" />
        </Reanimated.View>
      </QuickPressable>
      <AppText variant="captionBold" tone="default" style={[styles.railCountLabel, { textShadowColor: railTextHalo(scheme) }]} numberOfLines={1}>
        {clipActionLabel(saved)}
      </AppText>
    </View>
  );
});

const FeedCommentsAction = React.memo(function FeedCommentsAction({
  comments,
  onPress,
  guideRef,
}: {
  comments: string;
  onPress: () => void;
  guideRef?: (view:View|null)=>void;
}) {
  const { scheme } = useTheme();
  const commentsBounce = useAruMicroBounce();
  const handlePress = useCallback(() => {
    commentsBounce.triggerBounce();
    onPress();
  }, [commentsBounce, onPress]);

  return (
    <View style={styles.railItem}>
      <QuickPressable ref={guideRef} onPress={handlePress} hitSlop={4} style={({ pressed }) => [styles.railBareButton, pressed && styles.railBarePressed]} accessibilityRole="button" accessibilityLabel={`Open ${comments}`}>
        <Reanimated.View style={commentsBounce.animatedStyle}>
          <AruIcon name="comments-chat" size={20} theme="dark" />
        </Reanimated.View>
      </QuickPressable>
      <AppText
        variant="captionBold"
        tone="default"
        style={[styles.railCommentsLabel, { textShadowColor: railTextHalo(scheme) }]}
      >
        {comments}
      </AppText>
    </View>
  );
});

const FeedActionRail = React.memo(function FeedActionRail({
  item,
  brandName,
  currentMediaId,
  isThreaded,
  threads,
  comments,
  likes,
  threadCountRaw,
  isSavedLook,
  isSavingLook,
  canPatchBrands,
  isPatched,
  bottomClearance,
  active,
  pairedBag,
  canBag,
  onPatchBrand,
  onOpenBrand,
  onSaveLook,
  onThreadPress,
  onOpenComments,
  guideCommentRef,
}: FeedActionRailProps) {
  const handlePatchPress = useCallback(() => {
    onPatchBrand(item.brandId, brandName);
  }, [brandName, item.brandId, onPatchBrand]);

  const handleBrandPress = useCallback(() => {
    onOpenBrand(item.brandId, item.username);
  }, [item.brandId, item.username, onOpenBrand]);

  const handleThreadActionPress = useCallback(() => {
    onThreadPress(currentMediaId, item.collectionId, isThreaded, threadCountRaw);
  }, [currentMediaId, isThreaded, item.collectionId, onThreadPress, threadCountRaw]);

  const handleCommentsPress = useCallback(() => {
    onOpenComments(item);
  }, [item, onOpenComments]);

  return (
    <View style={[styles.rail, { bottom: bottomClearance + 24 }]}>
      <FeedBrandAvatar
        brandId={item.brandId}
        brandName={brandName}
        brandLogo={item.brandLogo}
        brandLogoFileId={item.brandLogoFileId}
        canPatch={canPatchBrands}
        isPatched={isPatched}
        onPatchPress={handlePatchPress}
        onPress={handleBrandPress}
      />

      <ThreadRailAction
        threaded={isThreaded}
        count={threads}
        stacked
        onPress={handleThreadActionPress}
      />

      {canBag && !pairedBag ? <FeedBagAction item={item} active={active} /> : null}

      <FeedSaveLookAction
        item={item}
        saved={isSavedLook}
        busy={isSavingLook}
        onPress={onSaveLook}
      />

      <FeedCommentsAction comments={comments} onPress={handleCommentsPress} guideRef={guideCommentRef} />

    </View>
  );
});

type FeedMetaOverlayProps = {
  itemId: string;
  mediaId?: string | null;
  handle: string;
  brandName: string;
  title: string;
  description?: string | null;
  tags: string[];
  priceLabel: string | null;
  threadCount: number;
  feedPosition?: number;
  bottomClearance: number;
  visible: boolean;
  commerceActions?: React.ReactNode;
  onBrandPress: () => void;
};

/**
 * The caption band.
 *
 * This was a bordered, blurred card floating over the media. Two problems: the
 * hairline border drew a hard rectangle around the text — the "too compact"
 * look — and a fixed-size card cannot guarantee contrast, because the media
 * behind it is arbitrary.
 *
 * A full-width gradient wash solves both. It has no edge to read as a box, and
 * because it darkens the media itself rather than covering it with a panel, the
 * text stays legible over a white dress and a night shot alike. The band spans
 * the full page width so the gradient has nowhere to terminate visibly; the
 * text keeps its own inset (clear of the action rail) inside it.
 */
const FeedMetaOverlay = React.memo(function FeedMetaOverlay({
  itemId,
  mediaId,
  handle,
  brandName,
  title,
  description,
  tags,
  priceLabel,
  threadCount,
  feedPosition,
  bottomClearance,
  visible,
  commerceActions,
  onBrandPress,
}: FeedMetaOverlayProps) {
  // The stage matte is themed; the meta's legibility depends on which one is
  // behind it whenever the media is letterboxed rather than full-bleed.
  const { scheme } = useTheme();
  const isLightStage = scheme !== 'dark';

  return (
    <>
    <View
      style={[styles.meta, { paddingBottom: bottomClearance + tokens.spacing.sm + (priceLabel ? 24 : 0), opacity: visible ? 1 : 0 }]}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      <LinearGradient
        pointerEvents="none"
        /*
         * Ramp fast, then hold — and hold harder on a light stage.
         *
         * Two things were wrong. First, the ramp's steep section was in the
         * WRONG PLACE: the band is bottom-anchored with
         * `paddingBottom: bottomClearance + sm` (~110pt of island clearance),
         * so the text actually sits between roughly 25% and 55% down the band
         * while the gradient did not pass 0.46 until 68%. The darkest part of
         * the wash was spent on empty padding below the text.
         *
         * Second, the premise in the screen-level comment above — "chrome that
         * sits on the media stays light-on-dark, because a photograph is dark
         * in either theme" — does not hold for LETTERBOXED media. A portrait
         * that does not fill the page leaves `runwayStage` matte top and
         * bottom, and in the light theme that matte is a pale neutral. The meta
         * then sits on near-white, and at 0.18 scrim white text on white is
         * exactly the reported "you can't see anything".
         *
         * So: reach full strength by the top of the text and stay flat through
         * it (a constant tail has no edge to read as a panel, which is what the
         * full-width wash was chosen to avoid), and take the light theme to
         * 0.86 because it has to survive a white ground. The dark theme keeps a
         * lighter tail since its matte is already near-black.
         */
        colors={
          isLightStage
            ? [tokens.scrim(0), tokens.scrim(0.5), tokens.scrim(0.86), tokens.scrim(0.86)]
            : [tokens.scrim(0), tokens.scrim(0.34), tokens.scrim(0.72), tokens.scrim(0.72)]
        }
        locations={[0, 0.16, 0.3, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.metaContent} pointerEvents="box-none">
        <Pressable
          onPress={onBrandPress}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Open ${brandName} catalog`}
          style={({ pressed }) => pressed && styles.metaHandlePressed}
        >
          <AppText variant="bodyBold" tone="inverse" style={styles.metaTextShadow}>{brandName}</AppText>
          {handle ? <AppText variant="captionBold" tone="inverse" style={[styles.metaTextShadow, styles.metaHandle]}>{handle}</AppText> : null}
        </Pressable>
        <AppText
          variant="bodyBold"
          tone="inverse"
          numberOfLines={2}
          ellipsizeMode="tail"
          style={styles.metaTextShadow}
        >
          {title}
        </AppText>
        {description ? <AppText variant="captionRegular" tone="inverse" numberOfLines={2} style={[styles.metaTextShadow,styles.metaDescription]}>{description}</AppText> : null}
        {tags.length > 0 ? <AppText variant="captionRegular" tone="inverse" numberOfLines={1} style={styles.metaTextShadow}>{tags.map(tag => `#${tag.replace(/^#/, '')}`).join(' ')}</AppText> : null}

        <SocialProofPill
          itemId={itemId}
          mediaId={mediaId}
          threadCount={threadCount}
          sourceScreen="runway_feed"
          feedPosition={feedPosition}
          visible={visible}
        />
        {visible ? commerceActions : null}
      </View>
    </View>
    {priceLabel ? (
      <View pointerEvents="none" style={[styles.alwaysPrice, { bottom: bottomClearance + tokens.spacing.sm }]}>
        <AppText variant="moneySmall" tone="itemPrice" onDarkStage numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[styles.metaTextShadow, styles.metaPriceInk]}>{priceLabel}</AppText>
      </View>
    ) : null}
    </>
  );
});

// Feed Skeleton Component for loading state.
//
// Placeholders resolve the ambient scheme. They used to be pinned `onDarkStage`
// because the stage was black in both themes and the light palette's 90%-white
// shimmer strobed across it on cold start — the "shiny black and white" report.
// Now the stage is themed, so the light sweep lands on a light matte and the
// dark sweep on a dark one; the placeholder recedes into the stage either way.
const FeedSkeleton = ({
  pageHeight,
  topOffset,
  bottomClearance,
}: {
  pageHeight: number;
  topOffset: number;
  bottomClearance: number;
}) => {
  const { theme } = useTheme();

  return (
    <View style={[styles.feedSkeletonRoot, { backgroundColor: theme.colors.runwayStage }]}>
      <View style={[styles.feedSkeletonHeader, { paddingTop: topOffset + 8 }]}>
        <View style={styles.feedSkeletonLogoWrap}>
          <AruMark size={28} style={{ opacity: 0.92 }} />
        </View>
        <View style={styles.feedSkeletonHeaderActions}>
          <Skeleton width={40} height={40} borderRadius={20} />
          <Skeleton width={40} height={40} borderRadius={20} />
        </View>
      </View>

      <View style={[styles.feedSkeletonChips, { top: topOffset + 56 }]}>
        <Skeleton width={68} height={34} borderRadius={999} />
        <Skeleton width={88} height={34} borderRadius={999} />
        <Skeleton width={76} height={34} borderRadius={999} />
        <Skeleton width={92} height={34} borderRadius={999} />
      </View>

      <View style={{ height: pageHeight, width: '100%', position: 'relative' }}>
        {/* Main image skeleton */}
        <Skeleton width="100%" height="100%" borderRadius={0} />

        {/* Right rail skeleton (action buttons) */}
        <View style={{ position: 'absolute', right: 12, bottom: bottomClearance + 44, alignItems: 'center', gap: 20 }}>
          {/* Avatar skeleton */}
          <View style={{ marginBottom: 8 }}>
            <SkeletonAvatar size={44} />
          </View>

          {/* Like button skeleton */}
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Skeleton width={30} height={30} borderRadius={15} />
            <Skeleton width={24} height={12} borderRadius={4} />
          </View>

          {/* Comment button skeleton */}
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Skeleton width={30} height={30} borderRadius={15} />
            <Skeleton width={24} height={12} borderRadius={4} />
          </View>

          {/* Clip button skeleton (the rail carries no share control: deciding
              what to pass on happens in the viewer, not while scrolling) */}
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Skeleton width={30} height={30} borderRadius={15} />
            <Skeleton width={24} height={12} borderRadius={4} />
          </View>

          {/* Save button skeleton */}
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Skeleton width={30} height={30} borderRadius={15} />
          </View>
        </View>

        {/* Bottom info skeleton */}
        <View style={{ position: 'absolute', left: 16, right: 88, bottom: bottomClearance, gap: 8 }}>
          {/* Brand name skeleton */}
          <Skeleton width={120} height={18} borderRadius={4} />
          {/* Price skeleton */}
          <Skeleton width={80} height={22} borderRadius={4} />
          {/* Description skeleton */}
          <SkeletonText lines={2} lineHeight={14} spacing={8} lastLineWidth="70%" />
        </View>
      </View>
    </View>
  );
};

/**
 * The runway follows the ambient theme like every other screen.
 *
 * It used to be a deep-black stage in BOTH themes, which is why the chrome on it
 * is threaded with dark-stage overrides — the island resolved dark tokens for
 * this route, placeholders forced their dark shimmer, and the ARU mark tinted
 * itself with `theme.colors.text` and vanished into the black. All of that goes
 * away here: the stage is `theme.colors.runwayStage`, a token with a value per
 * theme, so the same components read correctly in both without opting in.
 *
 * Chrome that sits on the *media* rather than on the stage — the meta card, the
 * action rail, the bottom gradient — stays light-on-dark, because a photograph
 * is dark in either theme.
 */
export function RunwayFeedScreen() {
  const { status, user } = useAuth();
  const viewerKey = JSON.stringify([status, getFeedCacheMemoryKey(buildFeedCacheIdentity({ tag: null, userId: status === 'authenticated' ? user?.id ?? null : null }))]);
  return <RunwayFeedSession key={viewerKey} />;
}

function RunwayFeedSession() {
  useCommitCost('Runway');
  const flowKey = 'runway';
  // Phase 1 instrumentation - safe, gated, no behavior change
  React.useEffect(() => {
    navPerf.screenMounted(flowKey);
  }, []);

  React.useLayoutEffect(() => {
    navPerf.shellVisible(flowKey);
  }, []);

  React.useEffect(() => {
    // Approximate first visible UI on initial mount (shell + basic structure)
    // More precise placement (e.g. after first media or list item layout) can be added later.
    navPerf.firstVisibleUi(flowKey);
  }, []);

  const { scheme, theme } = useTheme();
  const { status, user } = useAuth();
  const toast = useToast();
  const { refuseIfBrand } = useShopperOnlyAction();
  const requireAuth = useAuthAction();
  const guide = useRunwayGuide(status === 'loading' ? null : user?.id ?? 'guest');
  const guideStage = useRef<View>(null);
  const guideCommentViews = useRef(new Map<number,View>());
  const guideMessageViews = useRef(new Map<number,View>());
  const handleMessageBrand = useCallback((item: MarketItem) => {
    const target = buildRunwayMessageTarget(user, status, item);
    if (!target) return;
    requireAuth(() => { drillDownPush(target as any); }, { message: 'Sign in to message this brand.', nextPath: '/' });
  }, [requireAuth, status, user]);
  // Single shared notification source — same store the catalog/profile bell and
  // the island "Me" badge read from, so every 🔔 count stays in sync with web.
  const unreadNotificationCount = useUnreadNotificationCount();
  const {
    insets,
    windowWidth,
    windowHeight,
    immersiveOverlayBottomClearance,
  } = useScreenChrome();
  const deferredWorkReady = useDeferredScreenWork();
  
  // Invalidate market feed when app comes to foreground
  // Prevents stale data after backgrounding
  useAppStateListener([['market', 'feed'], ['market', 'sections']], 5 * 60 * 1000);

  const initialFeedChip = DEFAULT_MARKET_FILTER_CHIPS.find(chip => chip.id === (status === 'authenticated' ? 'discover' : 'explore'))!;
  const initialFeedCacheRef = useRef<ReturnType<typeof readMemoryCachedMarketFeed> | null | undefined>(undefined);
  if (initialFeedCacheRef.current === undefined) {
    initialFeedCacheRef.current = status === 'loading' ? null : readMemoryCachedMarketFeed(buildFeedCacheIdentity({
      tag: initialFeedChip.tag ?? null,
      userId: status === 'authenticated' ? user?.id ?? null : null,
    }));
  }
  const initialFeedSnapshot = initialFeedCacheRef.current?.snapshot ?? null;
  const initialResumeIndex = resolveRunwayResumeIndex(sortFeedItemsForDisplay(initialFeedSnapshot?.items ?? []), initialFeedSnapshot?.resume ?? null);
  
  const feedListRef = useAnimatedRef<FlatList<FeedListEntry>>();
  // Drives the per-page transit scrim (see RunwayFeedItem). Native-driven, so it
  // never touches the JS thread and cannot regress the paging work above.
  const feedScrollY = useRef(new Animated.Value(0)).current;
  const handleFeedScroll = useMemo(
    () => Animated.event([{ nativeEvent: { contentOffset: { y: feedScrollY } } }], { useNativeDriver: true }),
    [feedScrollY],
  );
  // Scale is OFF while RUNWAY_PAGE_SCALE_MIN === 1 (vertical GPU cost). Always
  // call useReduceMotion — never gate the hook behind `false &&` (short-circuit
  // skips the call and breaks React's rules-of-hooks queue).
  const reduceMotion = useReduceMotion();
  const pageScaleEnabled = !reduceMotion && RUNWAY_PAGE_SCALE_MIN < 1;
  const initializedLoopKeyRef = useRef<string | null>(null);
  useEffect(() => startMarketSignalRuntime(), []);
  const [filterChips, setFilterChips] = useState<MarketFilterChip[]>(DEFAULT_MARKET_FILTER_CHIPS);
  const [selectedFilterId, setSelectedFilterId] = useState(initialFeedChip.id);
  const [activePageIndex, setActivePageIndex] = useState(initialResumeIndex);
  const [resumePlaceholder, setResumePlaceholder] = useState<{ key: string; resume: RunwayResume } | null>(null);
  const [carouselRevision, setCarouselRevision] = useState(0);
  const nativePagingFallback = useRunwayNativePagingFallback();
  const feedGestureActiveRef = useRef(false);
  const deferredFeedRefreshRef = useRef<(() => void) | null>(null);
  const deferredPaginationRef = useRef<(() => void) | null>(null);
  const [measuredFeedViewportHeight, setFeedViewportHeight] = useState(0);
  const [commentsTarget, setCommentsTarget] = useState<{ collectionId: string; title: string } | null>(null);
  /**
   * The Runway page scales down into the band above the comment sheet.
   *
   * Opening comments used to paint an opaque black scrim over the whole screen,
   * so the design you were commenting on simply vanished. The model users
   * expect (Reels, IG) keeps it visible: the sheet takes the bottom, and the
   * page SCALES — uniformly, nothing cropped — until the whole frame fits the
   * remaining strip, then scales back as the sheet goes down.
   *
   * `commentsProgress` is handed to the sheet, which drives it and interpolates
   * its own slide from it. One value, so the two motions cannot drift: the page
   * is exactly as small as the sheet is tall, on every frame, including a drag
   * released half way.
   */
  const commentsProgress = useRef(new Animated.Value(0)).current;
  /*
    DERIVED, not measured.

    This was `useState(0)` filled by the sheet's `onLayout`, which lands a frame
    or two after the open animation has already begun — so on the first open
    `commentsStageStyle` was still `null`, the page did not scale down WITH the
    sheet, and it snapped to its smaller size once the measurement arrived. The
    sheet is a fixed fraction of the window now and both sides read the same
    function, so the rearrangement is something the user watches happen.
  */
  const [commentsSheetHeight, setCommentsSheetHeight] = useState(() =>
    getCommentsSheetHeight(windowHeight),
  );
  const pendingCollectionIdsRef = useRef(new Set<string>());
  const hydratedCollectionIdsRef = useRef(new Set<string>());
  const feedTeleportingRef = useRef(false);
  const loadingMoreInFlightRef = useRef(false);
  const lastLoggedPageHeightRef = useRef<number | null>(null);
  const hasLoggedInitialPageHeightRef = useRef(false);
  const previousActivePageIndexRef = useRef(0);
  const pageHeightMeasurementRef = useRef<{ geometryKey: string; height: number } | null>(null);
  const appliedPageHeightRef = useRef(0);
  const correctionCountRef = useRef(0);
  const scrollStartedAtRef = useRef(0);
  const latestViewableIndexRef = useRef(0);
  const settledFromIndexRef = useRef(0);
  const settledWorkRef = useRef<{ cancel: () => void } | null>(null);
  const metaOverlayHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [visibleMetaCollectionId, setVisibleMetaCollectionId] = useState<string | null>(null);

  const [items, setItems] = useState<MarketItem[]>(() =>
    initialFeedSnapshot
      ? sortFeedItemsForDisplay(initialFeedSnapshot.items)
      : [],
  );
  /**
   * What is currently painted, readable synchronously from async callbacks.
   * `loadFirstPage` needs it AFTER awaiting the network to decide what to pin
   * (see `reconcileFeedItems`), and by then its captured `items` closure is a
   * render or two stale.
   */
  const itemsRef = useRef<MarketItem[]>(items);
  const [collectionMediaMap, setCollectionMediaMap] = useState<Record<string, FeedViewerMedia[]>>({});
  const collectionMediaMapRef = useRef<Record<string, FeedViewerMedia[]>>({});
  // Carousel index is tracked in module-level carouselIndexMap (persists across remounts).
  const [threadStateByMedia, setThreadStateByMedia] = useState<Record<string, { threaded: boolean; count: number }>>({});
  const [savedLookByCollectionId, setSavedLookByCollectionId] = useState<Record<string, boolean>>({});
  const [savingLookByCollectionId, setSavingLookByCollectionId] = useState<Record<string, boolean>>({});
  const threadStateByMediaRef = useRef<Record<string, { threaded: boolean; count: number }>>({});
  const savedLookByCollectionIdRef = useRef<Record<string, boolean>>({});
  const lastSavedCheckKeyRef = useRef<string | null>(null);
  const savingLookByCollectionIdRef = useRef<Record<string, boolean>>({});
  /**
   * Per-media thread sync: what the shopper wants, what the server last said,
   * and the pending send. See `handleThreadPress`.
   */
  const threadSyncRef = useRef(
    new Map<
      string,
      {
        desired: boolean;
        confirmed: { threaded: boolean; count: number };
        collectionId: string | null;
        timer: ReturnType<typeof setTimeout> | null;
        inFlight: boolean;
      }
    >(),
  );
  const viewedFeedItemKeysRef = useRef<Set<string>>(new Set());
  // The shared patch store: the same pills as the catalog and every other
  // screen, persisted across restarts (src/features/patches/patchStore.ts).
  const patchedBrandIds = usePatchedBrandIds();
  const [nextCursor, setNextCursor] = useState<string | null>(() => initialFeedSnapshot?.nextCursor ?? null);
  const [hasNextPage, setHasNextPage] = useState(() => initialFeedSnapshot?.hasNextPage ?? false);
  const [loading, setLoading] = useState(() => !initialFeedSnapshot?.items.length);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isNetworkError, setIsNetworkError] = useState(false);
  const [hasLoadedFirstPage, setHasLoadedFirstPage] = useState(() => Boolean(initialFeedSnapshot?.items.length));

  // Staleness guards - prevent refetch on every tab focus

  const showBlockingLoader = warmReadDisposition({ hasData: hasLoadedFirstPage, pending: loading, error: null }) === 'loading';

  // Dev-only nav timing for tabs→runway. Shell (skeleton or cached items)
  // renders at mount; data is ready once the initial feed load settles.
  useEffect(() => {
    navPerf.screenMounted('tabs→runway');
    navPerf.shellVisible('tabs→runway');
    navPerf.firstVisibleUi('tabs→runway');
    if (initialFeedSnapshot) {
      navPerf.mark('cache_hit', 'tabs→runway');
      navPerf.mark('stale_ui_rendered', 'tabs→runway');
    } else {
      navPerf.mark('cache_miss', 'tabs→runway');
      navPerf.mark('cold_skeleton_rendered', 'tabs→runway');
    }
  }, []);
  useEffect(() => {
    if (!loading) navPerf.dataReady('tabs→runway');
  }, [loading]);
  // T10 from the flag that actually decides whether a skeleton is on screen.
  useScreenArrival('tabs→runway');
  useSkeletonTiming(loading, 'tabs→runway');

  React.useLayoutEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const skeletonOpacity = useRef(new Animated.Value(1)).current;
  const [isSkeletonFadingOut, setIsSkeletonFadingOut] = useState(false);

  const blockingWasVisible = useRef(false);
  React.useLayoutEffect(() => {
    const phase = feedSkeletonPhase(blockingWasVisible.current, showBlockingLoader);
    blockingWasVisible.current = showBlockingLoader;
    if (phase === 'fade') {
      navPerf.mark('runway_blocking_skeleton_fade', 'tabs→runway');
      setIsSkeletonFadingOut(true);
      Animated.timing(skeletonOpacity, {
        toValue: 0,
        duration: 350,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
        isInteraction: false,
      }).start(() => {
        setIsSkeletonFadingOut(false);
      });
      return () => skeletonOpacity.stopAnimation();
    }
    if (phase === 'block') {
      navPerf.mark('runway_blocking_skeleton_visible', 'tabs→runway');
      setIsSkeletonFadingOut(false);
      skeletonOpacity.setValue(1);
    }
  }, [showBlockingLoader, skeletonOpacity]);

  /** Throttled inside the store: at most one list fetch a minute. */
  const loadPatchedBrands = useCallback(async () => {
    if (status !== 'authenticated' || !user?.id || user?.type === 'BRAND') return;
    await hydratePatchStore(user.id);
  }, [status, user?.id, user?.type]);

  /**
   * Pre-measurement stand-in for the stage height.
   *
   * This is NOT `windowHeight`. The feed renders inside `SafeAreaView edges={[]}`
   * — deliberately full-bleed — so the stage spans the whole screen, insets
   * included, while `useWindowDimensions` reports the height *excluding* the
   * system bars. On the reported device that was 892.19 vs a real 937.14
   * (892.19 + 28.95 top + 16 bottom): every row, `getItemLayout` offset and snap
   * interval was 5% short until `handleFeedViewportLayout` landed, and then all
   * of them changed underneath a live scroll position. That mid-flight resize is
   * the "settles, shakes up and down, settles again" report — and it also made
   * the skeleton a different height from the feed it hands off to.
   *
   * Unrounded, for the same reason `pageHeight` is (see below).
   */
  const fallbackPageHeight = useMemo(
    () => Math.max(1, (windowHeight || 0) + insets.top + insets.bottom),
    [insets.bottom, insets.top, windowHeight],
  );
  const measuredBasePageHeight = measuredFeedViewportHeight > 0 ? measuredFeedViewportHeight : fallbackPageHeight;
  // Deliberately NOT rounded to whole dp. Native paging snaps to multiples of the
  // scroll view's own pixel height, so the row height has to describe that same
  // box exactly. Rounding put row k at round(k * pageHeight * density) while
  // paging targeted k * viewportPx; on fractional-density devices (2.625, 2.75,
  // 3.5) those drift ~0.5px per page until a sliver of the neighbouring page
  // shows at the edge. Sub-dp measurement jitter cannot thrash this: the height
  // is locked on the first measure per window geometry (handleFeedViewportLayout).
  const pageHeight = Math.max(1, measuredBasePageHeight || fallbackPageHeight);
  const feedViewportHeight = pageHeight;
  const feedViewportReady = measuredFeedViewportHeight > 0;
  const viewportGeometryKey = `${Math.round(windowWidth)}x${Math.round(windowHeight)}`;

  const activeFilter = useMemo(
    () => filterChips.find((chip) => chip.id === selectedFilterId) ?? filterChips[0] ?? DEFAULT_MARKET_FILTER_CHIPS[0],
    [filterChips, selectedFilterId],
  );
  const visibleFilterChips = useMemo(() => filterChips.filter(chip => chip.id !== 'for-you' || Boolean(user?.id)), [filterChips, user?.id]);
  const activeTag = activeFilter?.tag ?? null;
  const cacheIdentity = useMemo(() => buildFeedCacheIdentity({
    tag: activeTag,
    userId: status === 'authenticated' ? user?.id ?? null : null,
  }), [activeTag, status, user?.id]);
  const feedKey = getFeedCacheMemoryKey(cacheIdentity);
  const requestScope = useMemo(() => ({ feedKey, live: false }), [feedKey]);
  React.useLayoutEffect(() => {
    requestScope.live = true;
    return () => { requestScope.live = false; };
  }, [requestScope]);
  const paintedFeedKey = useRef(initialFeedSnapshot?.items.length ? feedKey : null);
  const previousFeedKey = useRef(feedKey);
  const allowInitialResumeRef = useRef(true);
  const positionInitializedRef = useRef(false);
  React.useLayoutEffect(() => {
    const changedFilter = previousFeedKey.current !== feedKey;
    if (changedFilter) allowInitialResumeRef.current = false;
    if (!positionInitializedRef.current || feedPositionKey !== feedKey || changedFilter) {
      positionInitializedRef.current = true;
      feedPositionKey = feedKey;
      // The memory window can have been trimmed around a deep anchor. The
      // global index belonged to the old list and must not seed this mount.
      feedActiveIndex = changedFilter ? 0 : initialResumeIndex;
      feedScrollOffset = 0;
    }
  }, [feedKey, initialResumeIndex]);
  const scopeHasPainted = paintedFeedKey.current === feedKey;
  const safeResumePlaceholder = resumePlaceholder?.key === feedKey ? resumePlaceholder.resume : null;
  const cursorGeneration = useRef(0);
  const firstPageFlight = useRef<{ scope: typeof requestScope; mode: RunwayRefreshMode; done: Promise<void> } | null>(null);
  const feedLoopEnabled = false;
  const fallbackMediaByCollection = useMemo(() => {
    const next: Record<string, FeedViewerMedia[]> = {};
    items.forEach((item) => {
      next[item.collectionId] = buildFallbackMediaItems(item).map((media) => ({
        ...media,
        url: normalizeStableUri(media.url) ?? media.url,
        fileId: normalizeStableUri(media.fileId),
      }));
    });
    return next;
  }, [items]);
  const feedListKey = useMemo(
    () => `market-feed-${feedLoopEnabled ? 'loop' : 'linear'}-${feedKey}`,
    [feedKey, feedLoopEnabled],
  );
  const settleFence = useMemo(() => createRunwaySettleFence(Boolean(initialFeedSnapshot?.resume && initialFeedSnapshot.items.length)), []);
  const pendingCorrectionRef = useRef<RunwayCorrectionTicket | null>(null);
  const listReceipt = useMemo<RunwayListReceipt>(() => ({
    scope: requestScope, key: feedKey, rows: items, height: pageHeight, serial: ++feedListReceiptSerial,
  }), [requestScope, feedKey, items, pageHeight]);
  React.useLayoutEffect(() => {
    settleFence.activate(listReceipt);
    let frame: number | null = null;
    const ticket = pendingCorrectionRef.current;
    if (ticket && ticket.scope !== requestScope) pendingCorrectionRef.current = null;
    if (ticket?.scope === requestScope && ticket.rows === listReceipt.rows) {
      pendingCorrectionRef.current = null;
      // The next data array must already have committed. A newer real gesture,
      // anchor, geometry or list receipt makes this old correction obsolete.
      frame = requestAnimationFrame(() => {
        if (!settleFence.canCorrect(ticket, listReceipt, requestScope.live,
          paintedFeedKey.current === feedKey && feedPositionKey === feedKey,
          itemsRef.current, feedActiveIndex, feedGestureActiveRef.current)) return;
        if (listReceipt.height <= 0) return;
        feedScrollOffset = ticket.index * listReceipt.height;
        feedListRef.current?.scrollToOffset({ offset: feedScrollOffset, animated: false });
      });
    }
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      settleFence.deactivate(listReceipt);
    };
  }, [settleFence, listReceipt, requestScope, feedKey]);

  /**
   * Circular buffer: [ghost(last)] [item0...itemN] [ghost(first)]
   *
   * When user scrolls to ghost(first) at index N+2, we silently teleport to
  * item0 at index 1 - same content, zero visual difference.
   * When user scrolls to ghost(last) at index 0, we teleport to itemN at
  * index N+1 - same content, zero visual difference.
   *
   * The teleport uses scrollToOffset({ animated: false }) SYNCHRONOUSLY inside
  * the same onMomentumScrollEnd handler - no RAF gap, no frame flash.
   */
  const canPatchBrands = user?.type !== 'BRAND';

  const feedItems = useMemo<FeedListEntry[]>(() => {
    const realEntries = items.map((item, realIndex) => ({
      item,
      realIndex,
      listKey: `real-${item.collectionId}`,
      isGhost: false,
    }));

    if (!feedLoopEnabled || realEntries.length < 2) {
      return realEntries;
    }

    const firstEntry = realEntries[0];
    const lastEntry = realEntries[realEntries.length - 1];

    return [
      {
        ...lastEntry,
        listKey: `ghost-head-${lastEntry.item.collectionId}`,
        isGhost: true,
      },
      ...realEntries,
      {
        ...firstEntry,
        listKey: `ghost-tail-${firstEntry.item.collectionId}`,
        isGhost: true,
      },
    ];
  }, [feedLoopEnabled, items]);
  const feedLoopHeadOffset = feedLoopEnabled ? 1 : 0;
  const currentLoopKey = useMemo(
    () => `${activeTag ?? 'all'}-${items.length}-${pageHeight}`,
    [activeTag, items.length, pageHeight],
  );
  const bottomClearance = immersiveOverlayBottomClearance;

  /**
   * Scale so the WHOLE page fits the strip left above the sheet, then lift it
   * so the shrink happens toward the top edge rather than about the centre.
   *
   * A `scale` transform contracts around the view's midpoint, which would leave
   * the page floating in the middle of the strip with dead space above it. The
   * compensating translate is half the height the page just lost, minus the
   * safe-area top so it sits under the status bar rather than behind it.
   *
   * The sheet height is derived from the window, not measured after layout, so
   * this is never null on the frame the animation starts. The guard below is
   * kept for a degenerate window size, not for a pending measurement.
   */
  const commentsStageStyle = useMemo(() => {
    if (commentsSheetHeight <= 0 || pageHeight <= 0) {
      return null;
    }
    const visibleBand = Math.max(0, pageHeight - commentsSheetHeight);
    const targetScale = Math.max(0.35, Math.min(1, visibleBand / pageHeight));
    const liftedBy = (pageHeight * (1 - targetScale)) / 2;

    return {
      transform: [
        {
          translateY: commentsProgress.interpolate({
            inputRange: [0, 1],
            outputRange: [0, -(liftedBy - insets.top / 2)],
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
  }, [commentsProgress, commentsSheetHeight, insets.top, pageHeight]);
  const overlayScrollPadding = bottomClearance;
  // `overlaySurface` (pinned dark glass for the caption card) lived here. The
  // caption is a gradient wash now — see FeedMetaOverlay — so there is no pane
  // to colour. The concern it encoded still holds and is why the wash is a fixed
  // dark ramp rather than a themed one: it sits on the photograph, not the stage.

  useEffect(() => {
    feedMountCount += 1;
    devLog('HomeFeed', 'Feed mounted', {
      feedMountCount,
      restoredScrollOffset: feedScrollOffset,
    });
    return () => {
      devLog('HomeFeed', 'Feed unmounted', {
        feedMountCount,
        savedScrollOffset: feedScrollOffset,
      });
    };
  }, []);

  useEffect(() => {
    if (hasLoggedInitialPageHeightRef.current) return;
    hasLoggedInitialPageHeightRef.current = true;
    devLog('HomeFeed', 'Initial page height candidate', {
      windowHeight,
      insetsTop: insets.top,
      insetsBottom: insets.bottom,
      fallbackPageHeight,
      measuredPageHeight: measuredFeedViewportHeight || null,
      feedViewportHeight,
      snapToInterval: pageHeight || null,
      itemLayoutLength: pageHeight || null,
      bottomClearance,
      model: 'measured-visible-viewport',
    });
  }, [bottomClearance, fallbackPageHeight, feedViewportHeight, insets.bottom, insets.top, measuredFeedViewportHeight, pageHeight, windowHeight]);

  useEffect(() => {
    if (!pageHeight || lastLoggedPageHeightRef.current === pageHeight) return;
    lastLoggedPageHeightRef.current = pageHeight;
    layoutDevLog('feed-page-height', {
      windowHeight,
      insetsTop: insets.top,
      insetsBottom: insets.bottom,
      measuredPageHeight: measuredFeedViewportHeight || null,
      feedViewportHeight,
      pageHeight,
      snapToInterval: pageHeight,
      itemHeight: pageHeight,
      bottomClearance,
      model: 'measured-visible-viewport',
    });
  }, [bottomClearance, feedViewportHeight, insets.bottom, insets.top, measuredFeedViewportHeight, pageHeight, windowHeight]);

  const handleFeedViewportLayout = useCallback((event: LayoutChangeEvent) => {
    // Unrounded on purpose — see the pageHeight note above.
    const nextHeight = event.nativeEvent.layout.height;
    if (nextHeight <= 0) return;

    const previous = pageHeightMeasurementRef.current;
    if (!previous) {
      pageHeightMeasurementRef.current = { geometryKey: viewportGeometryKey, height: nextHeight };
      setFeedViewportHeight(nextHeight);
      return;
    }

    if (previous.geometryKey !== viewportGeometryKey) {
      pageHeightMeasurementRef.current = { geometryKey: viewportGeometryKey, height: nextHeight };
      setFeedViewportHeight(nextHeight);
      layoutDevLog('feed-page-height-window-change', {
        previousGeometry: previous.geometryKey,
        nextGeometry: viewportGeometryKey,
        previousHeight: previous.height,
        nextHeight,
      });
      return;
    }

    if (Math.abs(previous.height - nextHeight) > 1) {
      scrollDevLog('page-height-remeasure-ignored', {
        geometry: viewportGeometryKey,
        lockedHeight: previous.height,
        measuredHeight: nextHeight,
        reason: 'same-window-geometry',
      });
    }
  }, [viewportGeometryKey]);

  useEffect(() => {
    if (!feedViewportReady) return;
    const previousHeight = appliedPageHeightRef.current;
    appliedPageHeightRef.current = pageHeight;
    if (previousHeight <= 0) {
      feedScrollOffset = activePageIndex * pageHeight;
      return;
    }
    if (previousHeight === pageHeight || feedActiveIndex <= 0) return;

    correctionCountRef.current += 1;
    const targetOffset = feedActiveIndex * pageHeight;
    scrollDevLog('vertical-correction', {
      reason: 'window-geometry-change',
      correctionCount: correctionCountRef.current,
      previousHeight,
      pageHeight,
      currentIndex: feedActiveIndex,
      targetOffset,
    });
    const ticket = settleFence.correction(requestScope, itemsRef.current, feedActiveIndex);
    if (!ticket) return;
    const frame = requestAnimationFrame(() => {
      if (!settleFence.canCorrect(ticket, listReceipt, requestScope.live,
        paintedFeedKey.current === feedKey && feedPositionKey === feedKey,
        itemsRef.current, feedActiveIndex, feedGestureActiveRef.current)) return;
      feedScrollOffset = targetOffset;
      feedListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [feedViewportReady, pageHeight, activePageIndex, settleFence, listReceipt, requestScope, feedKey]);

  useEffect(() => {
    if (!feedLoopEnabled || feedViewportHeight <= 0 || pageHeight <= 1 || feedItems.length < 3) {
      return;
    }
    if (initializedLoopKeyRef.current === currentLoopKey) {
      return;
    }

    devLog('HomeFeed', 'Scroll to offset', { offset: feedLoopHeadOffset * pageHeight, reason: 'loop init', currentLoopKey });
    initializedLoopKeyRef.current = currentLoopKey;
    requestAnimationFrame(() => {
      feedListRef.current?.scrollToOffset({
        offset: feedLoopHeadOffset * pageHeight,
        animated: false,
      });
    });
  }, [currentLoopKey, feedItems.length, feedLoopEnabled, feedLoopHeadOffset, feedViewportHeight, pageHeight]);

  useEffect(() => {
    collectionMediaMapRef.current = collectionMediaMap;
  }, [collectionMediaMap]);

  /**
   * Seed the pill from the feed payload itself.
   *
   * `viewerState.isPatched` is hydrated server-side with the page, so a brand
   * the shopper already patched paints correctly before the patch list lands.
   * The store ignores it once the full list has loaded, and for any brand with
   * a tap in progress.
   */
  useEffect(() => {
    if (status !== 'authenticated' || items.length === 0 || !scopeHasPainted) return;
    for (const item of items) {
      if (!item.brandId) continue;
      seedBrandPatchStatus(item.brandId, Boolean(item.viewerState?.isPatched ?? item.isPatched));
    }
  }, [items, status, scopeHasPainted]);

  useEffect(() => {
    if (!deferredWorkReady) return;
    void loadPatchedBrands();
  }, [deferredWorkReady, loadPatchedBrands]);

  useEffect(() => {
    if (!scopeHasPainted) return;
    const activeItem = items[activePageIndex];
    const previousIndex = previousActivePageIndexRef.current;
    const jumpDistance = Math.abs(activePageIndex - previousIndex);
    previousActivePageIndexRef.current = activePageIndex;
    scrollDevLog('active-index', {
      visibleIndex: activePageIndex,
      previousIndex,
      jumpDistance,
      itemId: activeItem?.id,
      itemTitle: activeItem?.collectionTitle,
      snapToInterval: pageHeight || null,
      itemLayoutLength: pageHeight || null,
      isModernAdre: activeItem?.collectionTitle?.includes('Modern Ad') || false,
    });
  }, [activePageIndex, items, pageHeight, scopeHasPainted]);

  // Warm the image cache as soon as feed rows exist, rather than waiting for
  // deferred non-visual work. A user can swipe before idle work runs, which
  // previously left the incoming design competing with its own download.
  // The shared prefetch helper deduplicates requests for five minutes, so this
  // remains bounded when paging appends rows.
  useEffect(() => {
    if (!scopeHasPainted) return;
    const candidateIndices = [
      activePageIndex + 1,
      activePageIndex - 1,
      activePageIndex + 2,
      activePageIndex + 3,
    ];
    candidateIndices.forEach((candidateIndex) => {
      const candidateItem = candidateIndex >= 0 ? items[candidateIndex] : null;
      const candidateMedia = candidateItem ? buildFallbackMediaItems(candidateItem)[0] : null;
      if (!candidateMedia) return;
      // Same source and cache key `FeedMediaSlide` -> `FeedImage` renders, or
      // the prefetch lands under a key the visible image never reads.
      const target = resolveFeedImagePrefetchTarget({
        displayUrl: normalizeStableUri(candidateMedia.displayUrl) ?? normalizeStableUri(candidateMedia.url),
        previewUrl: candidateMedia.previewUrl,
        thumbnailUrl: candidateMedia.thumbnailUrl,
        fileId: candidateMedia.fileId,
      });
      void prefetchFeedImage({
        src: target.src,
        cacheKey: target.cacheKey,
        fileId: candidateMedia.fileId,
        collectionId: candidateItem?.collectionId,
        mediaIndex: candidateMedia.mediaIndex,
      });
    });
  }, [activePageIndex, items, scopeHasPainted]);

  useEffect(() => {
    if (!deferredWorkReady) return undefined;
    let mounted = true;

    void fetchMarketFilterChipsQuery(user?.id).then((chips) => {
      if (!mounted || !chips.length) return;
      devLog('HomeFeed', 'Filter chips loaded', chips.map(c => ({ id: c.id, label: c.label, tag: c.tag })));
      setFilterChips(chips);
      setSelectedFilterId((current) => {
        if (chips.some((chip) => chip.id === current)) {
          return current;
        }
        return chips[0]?.id ?? DEFAULT_MARKET_FILTER_CHIPS[0].id;
      });
    });

    return () => {
      mounted = false;
    };
  }, [deferredWorkReady, user?.id]);

  useEffect(() => {
    if (previousFeedKey.current === feedKey) return;
    previousFeedKey.current = feedKey;
    pendingCorrectionRef.current = null;
    settleFence.clearRestoration();
    paintedFeedKey.current = null;
    itemsRef.current = [];
    setItems([]);
    setLoading(true);
    setHasLoadedFirstPage(false);
    setResumePlaceholder(null);
    devLog('HomeFeed', 'Filter change', { activeTag, oldIndex: activePageIndex, reason: 'activeTag changed' });
    setActivePageIndex(0);
    initializedLoopKeyRef.current = null;
    setCommentsTarget(null);
    setCollectionMediaMap({});
    collectionMediaMapRef.current = {};
    carouselIndexMap.clear();
    feedGestureActiveRef.current = false;
    deferredFeedRefreshRef.current = null;
    deferredPaginationRef.current = null;
    feedScrollOffset = 0;
    feedActiveIndex = 0;
    setThreadStateByMedia({});
    setSavingLookByCollectionId({});
    threadStateByMediaRef.current = {};
    savingLookByCollectionIdRef.current = {};
    threadSyncRef.current.forEach((entry) => {
      if (entry.timer) clearTimeout(entry.timer);
    });
    threadSyncRef.current.clear();
    viewedFeedItemKeysRef.current.clear();
    pendingCollectionIdsRef.current.clear();
    hydratedCollectionIdsRef.current.clear();
  }, [feedKey]);

  const toErrorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong');
  const isLikelyNetworkError = (msg: string) => /network|timeout|failed to fetch|connection/i.test(msg);

  const loadFirstPage = useCallback((mode: RunwayRefreshMode) => {
    if (!requestScope.live || status === 'loading' || (status === 'authenticated' && !user?.id)) return Promise.resolve();
    const existing = firstPageFlight.current;
    if (existing?.scope === requestScope) {
      existing.mode = mergeRunwayRefreshIntent(existing.mode, mode);
      if (mode === 'pull') setRefreshing(true);
      return existing.done;
    }

    const flight = { scope: requestScope, mode, done: Promise.resolve() };
    firstPageFlight.current = flight;
    setRefreshing(mode === 'pull');
    setError(null);
    setIsNetworkError(false);
    flight.done = Promise.resolve().then(async () => {
      try {
        let resume: RunwayResume | null = null;
        if (flight.mode === 'initial') {
          const cached = await readCachedMarketFeed(cacheIdentity);
          if (!requestScope.live) return;
          if (cached && flight.mode === 'initial') {
            resume = allowInitialResumeRef.current ? cached.snapshot.resume : null;
            if (resume && !cached.snapshot.items.length) {
              setResumePlaceholder({ key: feedKey, resume });
              setHasLoadedFirstPage(true);
              setLoading(false);
            }
            if (cached.snapshot.items.length && paintedFeedKey.current !== feedKey) {
              const cachedItems = sortFeedItemsForDisplay(cached.snapshot.items);
              paintedFeedKey.current = feedKey;
              const restoreIndex = resolveRunwayResumeIndex(cachedItems, resume);
              feedActiveIndex = restoreIndex;
              setActivePageIndex(restoreIndex);
              if (resume) settleFence.suppressRestoration();
              itemsRef.current = cachedItems;
              setItems(cachedItems);
              setNextCursor(cached.snapshot.nextCursor);
              setHasNextPage(cached.snapshot.hasNextPage);
              setHasLoadedFirstPage(true);
              setLoading(false);
            }
            if (cached.snapshot.items.length && cached.isFresh && lastRevalidatedFeedKey === feedKey) return;
          }
        }

        navPerf.mark(`runway_refresh_${flight.mode}`, 'tabs→runway');
        const result = await fetchMarketFeedPage({ cursor: null, tag: activeTag, counts: 'combined' });
        if (!requestScope.live) return;
        const incoming = sortFeedItemsForDisplay(result.items);
        const paint = () => {
          if (!requestScope.live) return;
          const previous = paintedFeedKey.current === feedKey ? itemsRef.current : [];
          // A cached anchor is a location hint, never authority. The fresh
          // response supplies every rendered row and every viewer action.
          const previousAnchor = projectRunwayResume(previous, previous[feedActiveIndex]?.collectionId);
          const desiredResume = flight.mode === 'pull' ? null : previousAnchor ?? resume;
          const incomingIds = new Set(incoming.map(item => item.collectionId));
          const currentById = new Map(incoming.map(item => [item.collectionId, item]));
          const safePrevious = previous.filter(item => incomingIds.has(item.collectionId)).map(item => currentById.get(item.collectionId)!);
          const previousIndex = resolveRunwayResumeIndex(safePrevious, desiredResume);
          const next = reconcileFeedItems(safePrevious, incoming, previousIndex, flight.mode);
          const targetIndex = resolveRunwayResumeIndex(next, desiredResume);
          const oldIndex = feedActiveIndex;
          feedActiveIndex = targetIndex;
          setActivePageIndex(targetIndex);
          if (desiredResume && (!previous.length || oldIndex !== targetIndex)) settleFence.suppressRestoration();
          if (flight.mode === 'pull') settleFence.clearRestoration();
          setResumePlaceholder(null);
          pendingCorrectionRef.current = previous.length && oldIndex !== targetIndex && feedListRef.current
            ? settleFence.correction(requestScope, next, targetIndex) : null;
          cursorGeneration.current += 1;
          lastRevalidatedFeedKey = feedKey;
          paintedFeedKey.current = feedKey;
          itemsRef.current = next;
          setItems(next);
          setNextCursor(result.nextCursor ?? null);
          setHasNextPage(result.hasNextPage);
          setHasLoadedFirstPage(true);
          void writeCachedMarketFeed(cacheIdentity, {
            items: next,
            nextCursor: result.nextCursor ?? null,
            hasNextPage: result.hasNextPage,
          }, next[targetIndex]?.collectionId).catch(() => {});
        };
        if (feedGestureActiveRef.current && paintedFeedKey.current === feedKey && itemsRef.current.length) {
          deferredFeedRefreshRef.current = paint;
        } else paint();
      } catch (failure) {
        if (!requestScope.live) return;
        const denied = isSessionReadDenied(failure);
        if (denied) {
          deferredFeedRefreshRef.current = null;
          deferredPaginationRef.current = null;
          pendingCorrectionRef.current = null;
          lastRevalidatedFeedKey = null;
          void clearMarketFeedSnapshot(cacheIdentity);
          paintedFeedKey.current = null;
          setResumePlaceholder(null);
          feedActiveIndex = 0;
          feedScrollOffset = 0;
          setActivePageIndex(0);
          cursorGeneration.current += 1;
          itemsRef.current = [];
          setItems([]);
          setNextCursor(null);
          setHasNextPage(false);
          setHasLoadedFirstPage(false);
        }
        if (warmReadDisposition({ hasData: paintedFeedKey.current === feedKey, pending: false, error: failure }) === 'error') {
          const message = denied ? 'Runway is unavailable for this session.' : toErrorMessage(failure);
          setError(message);
          setIsNetworkError(!denied && isLikelyNetworkError(message));
        }
      } finally {
        if (firstPageFlight.current === flight) firstPageFlight.current = null;
        if (requestScope.live) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    });
    return flight.done;
  }, [activeTag, cacheIdentity, feedKey, requestScope, status, user?.id, settleFence]);

  const hydrateCollectionMedia = useCallback(async (item: MarketItem | null | undefined) => {
    const collectionId = item?.collectionId?.trim();
    if (!collectionId || !item || !requestScope.live || paintedFeedKey.current !== feedKey ||
        !itemsRef.current.some(current => current.collectionId === collectionId)) return;
    const hasStrictFeedMedia = Boolean(
      (Array.isArray(item.mediaItems) && item.mediaItems.length > 0) || item.primaryMedia,
    );
    if (hasStrictFeedMedia) {
      // The market DTO already contains every angle. Avoid copying identical
      // arrays into parent state, which previously rerendered every visible row.
      hydratedCollectionIdsRef.current.add(collectionId);
      return;
    }
    if (collectionMediaMapRef.current[collectionId]?.length) {
      return;
    }
    if (hydratedCollectionIdsRef.current.has(collectionId)) return;
    if (pendingCollectionIdsRef.current.has(collectionId)) return;

    pendingCollectionIdsRef.current.add(collectionId);
    try {
      const detail = await brandApi.getCollectionDetail(collectionId, { scope: 'design' });
      if (!requestScope.live) return;
      if (!detail) {
        hydratedCollectionIdsRef.current.add(collectionId);
        return;
      }

      const medias = Array.isArray(detail.medias) ? detail.medias : [];
      const validMedias = medias.filter((media) => {
        const directUrl = getCollectionMediaDirectUrl(media);
        const fileId = getCollectionMediaFileId(media);
        return directUrl || fileId;
      });
      const nextMediaItems = validMedias.map((media: CollectionDetailMediaDto, index) => {
        const directUrl = getCollectionMediaDirectUrl(media);
        const fileId = getCollectionMediaFileId(media);
        const url = directUrl ?? '';
        const rawMedia = media as unknown as Record<string, unknown>;
        const rawFile = media.file as unknown as Record<string, unknown> | undefined;
        const width = toFiniteNumber(rawMedia.width ?? rawFile?.width);
        const height = toFiniteNumber(rawMedia.height ?? rawFile?.height);
        const aspectRatio =
          toFiniteNumber(rawMedia.aspectRatio ?? rawFile?.aspectRatio) ??
          (width && height ? width / height : null);
        return {
          id: media.id || media.file?.id || `${collectionId}-${index}`,
          collectionId,
          mediaIndex: index,
          url,
          displayUrl: url,
          fileId,
          type: toFeedMediaType(media.mediaType ?? null),
          label: media.caption ?? detail.title ?? item?.collectionTitle ?? 'Runway view',
          orderIndex: typeof media.orderIndex === 'number' ? media.orderIndex : index,
          width,
          height,
          aspectRatio,
          threadsCount:
            typeof media.threadsCount === 'number'
              ? media.threadsCount
              : media.id === item?.id && typeof item?.threadsCount === 'number'
                ? item.threadsCount
                : 0,
        } satisfies FeedViewerMedia;
      });

      const normalizedMediaItems = nextMediaItems
        .filter((media) => Boolean(media.id))
        .map((media) => ({
          ...media,
          url: normalizeStableUri(media.url) ?? media.url,
          displayUrl: normalizeStableUri(media.displayUrl) ?? normalizeStableUri(media.url),
          fileId: normalizeStableUri(media.fileId),
        }))
        .sort((a, b) => (a.orderIndex ?? a.mediaIndex) - (b.orderIndex ?? b.mediaIndex));
      if (!normalizedMediaItems.length) {
        hydratedCollectionIdsRef.current.add(collectionId);
        return;
      }

      setCollectionMediaMap((prev) => {
        if (prev[collectionId]?.length) return prev;
        return {
          ...prev,
          [collectionId]: normalizedMediaItems,
        };
      });
      // Only write thread state when there are NEW keys. A no-op map clone was
      // re-rendering every visible row after each settle hydration — the
      // progressive "shakier after a few scrolls" report.
      setThreadStateByMedia((prev) => {
        let changed = false;
        const next = { ...prev };
        normalizedMediaItems.forEach((media) => {
          if (!next[media.id]) {
            changed = true;
            next[media.id] = {
              threaded: media.id === item?.id ? Boolean(item?.isThreaded) : false,
              count: media.threadsCount,
            };
          }
        });
        return changed ? next : prev;
      });
      hydratedCollectionIdsRef.current.add(collectionId);
    } catch {
      // Keep the feed on its current fallback media if hydration fails.
    } finally {
      if (requestScope.live) pendingCollectionIdsRef.current.delete(collectionId);
    }
  }, [requestScope, feedKey]);

  // Hydrate the current design and its immediate runway before the swipe
  // settles. Legacy feed rows need their angle list from the detail endpoint;
  // waiting for InteractionManager after landing made a left/right swipe race
  // the request. The refs inside `hydrateCollectionMedia` deduplicate and bound
  // this to the current page, two forward pages, and one backward page.
  useEffect(() => {
    if (!items.length || !scopeHasPainted) return;
    const candidateIndices = [
      activePageIndex,
      activePageIndex + 1,
      activePageIndex + 2,
      activePageIndex - 1,
    ];
    const seenCollectionIds = new Set<string>();
    candidateIndices.forEach((candidateIndex) => {
      const candidate = candidateIndex >= 0 ? items[candidateIndex] : null;
      const collectionId = candidate?.collectionId;
      if (!candidate || !collectionId || seenCollectionIds.has(collectionId)) return;
      seenCollectionIds.add(collectionId);
      void hydrateCollectionMedia(candidate);
    });
  }, [activePageIndex, hydrateCollectionMedia, items, scopeHasPainted]);

  // Viewability is DIAGNOSTICS ONLY here — `latestViewableIndexRef` is read in
  // exactly one place, the `vertical-settle-warning` in handleFeedMomentumEnd.
  // Paging, prefetch and the active row all key off the settle handler, never
  // off viewability.
  //
  // It is therefore attached only when the scroll debug scope is on. A live
  // `onViewableItemsChanged` makes VirtualizedList build a viewability tuple and
  // run `_updateViewableItems` inside `_onScroll` — JS work on EVERY scroll
  // event, in both directions, for a value nothing in the product reads. That is
  // the frame budget the drag start and the pre-settle leg were spending.
  //
  // Read once at module scope so the props keep a stable identity for the whole
  // session; FlatList throws if `onViewableItemsChanged` changes on the fly.
  const viewabilityConfigRef = useRef(
    SCROLL_DIAGNOSTICS_ENABLED
      ? {
          itemVisiblePercentThreshold: 80,
          minimumViewTime: 120,
        }
      : undefined,
  );

  const stableOnViewableItemsChangedRef = useRef(
    SCROLL_DIAGNOSTICS_ENABLED
      ? ({ viewableItems }: { viewableItems: Array<{ item: FeedListEntry | null; index?: number | null }> }) => {
          const primaryEntry = viewableItems.find(({ item }) => item && !item.isGhost)?.item;
          if (primaryEntry && !primaryEntry.isGhost) {
            latestViewableIndexRef.current = primaryEntry.realIndex;
          }
        }
      : undefined,
  );

  const scheduleSettledFeedWork = useCallback((previousIndex: number, nextIndex: number) => {
    settledWorkRef.current?.cancel();
    const activeItem = items[nextIndex] ?? null;
    const adjacentIndex = feedLoopEnabled && items.length > 0
      ? (nextIndex + 1) % items.length
      : nextIndex + 1;
    const adjacentItem = items[adjacentIndex] ?? null;

    settledWorkRef.current = InteractionManager.runAfterInteractions(() => {
      settledWorkRef.current = null;
      if (!activeItem || !requestScope.live || paintedFeedKey.current !== feedKey ||
          itemsRef.current[nextIndex]?.collectionId !== activeItem.collectionId) return;

      const viewedKey = `${activeItem.collectionId}:${nextIndex}`;
      if (!viewedFeedItemKeysRef.current.has(viewedKey)) {
        viewedFeedItemKeysRef.current.add(viewedKey);
        const mediaItems = collectionMediaMapRef.current[activeItem.collectionId] ?? buildFallbackMediaItems(activeItem);
        const media = mediaItems[carouselIndexMap.get(activeItem.collectionId) ?? 0] ?? mediaItems[0] ?? null;
        trackMobileEvent('feed_item_viewed', {
          sourceScreen: 'runway_feed',
          itemId: activeItem.collectionId,
          itemType: activeItem.entityType,
          feedPosition: nextIndex,
          collectionId: activeItem.collectionId,
          mediaId: media?.id ?? null,
          brandId: activeItem.brandId,
          categoryFilter: activeTag,
        });
      }

      if (nextIndex !== previousIndex) {
        trackMobileEvent('feed_item_swiped', {
          sourceScreen: 'runway_feed',
          fromItemId: items[previousIndex]?.collectionId ?? null,
          toItemId: activeItem.collectionId,
          direction: nextIndex > previousIndex ? 'down' : 'up',
          fromPosition: previousIndex,
          toPosition: nextIndex,
          categoryFilter: activeTag,
        });
      }

      // Strict feed DTO rows already contain all media. Legacy rows alone need
      // detail hydration, bounded to the settled row and one forward neighbor.
      void hydrateCollectionMedia(activeItem);
      if (adjacentItem) void hydrateCollectionMedia(adjacentItem);
      scrollDevLog('settled-work-complete', {
        activeIndex: nextIndex,
        hydratedCandidates: adjacentItem ? 2 : 1,
        deferredUntilIdle: true,
      });
    });
  }, [activeTag, feedLoopEnabled, hydrateCollectionMedia, items, feedKey, requestScope]);

  useEffect(() => {
    if (!items.length || paintedFeedKey.current !== feedKey) return;
    if (!settleFence.mayScheduleSettledWork()) {
      // Keep suppression across background refreshes and automatic native
      // offset callbacks, including an anchor at index zero. A real accepted
      // gesture alone clears it (or an explicit filter/pull).
      settledFromIndexRef.current = activePageIndex;
      return;
    }
    const previousIndex = settledFromIndexRef.current;
    settledFromIndexRef.current = activePageIndex;
    scheduleSettledFeedWork(previousIndex, activePageIndex);
    return () => settledWorkRef.current?.cancel();
  }, [activePageIndex, items.length, scheduleSettledFeedWork, feedKey, settleFence]);

  const openCommentsSheet = useCallback((item: MarketItem) => {
    if (!item.collectionId) return;
    setCommentsTarget({
      collectionId: item.collectionId,
      title: item.collectionTitle,
    });
    void hydrateCollectionMedia(item);
  }, [hydrateCollectionMedia]);

  const closeCommentsSheet = useCallback(() => {
    setCommentsTarget(null);
  }, []);

  /** Paint one media item's thread state (ref first, for the async paths). */
  const paintThreadState = useCallback(
    (mediaId: string, next: { threaded: boolean; count: number }) => {
      const current = threadStateByMediaRef.current[mediaId];
      if (current && current.threaded === next.threaded && current.count === next.count) return;
      threadStateByMediaRef.current = { ...threadStateByMediaRef.current, [mediaId]: next };
      setThreadStateByMedia((prev) => ({ ...prev, [mediaId]: next }));
    },
    [],
  );

  /**
   * Send the shopper's latest wish for one media item, once their taps stop.
   *
   * What is painted is always derived from (server truth, wish): the count the
   * server last returned, plus or minus one while the wish differs. So a tap
   * moves the count and the "threaded" state at once, a reply never makes the
   * number jump backwards, and a refusal lands exactly on the server's state.
   */
  const flushThreadIntent = useCallback(
    async (mediaId: string) => {
      const entry = threadSyncRef.current.get(mediaId);
      if (!entry || entry.inFlight || entry.timer) return;
      const want = entry.desired;
      if (want === entry.confirmed.threaded) {
        threadSyncRef.current.delete(mediaId);
        return;
      }
      entry.inFlight = true;
      const previous = entry.confirmed;
      try {
        const result = await setCollectionMediaThread(mediaId, want);
        entry.confirmed = { threaded: result.threaded, count: result.threads };
        trackMobileEvent('thread_toggled', {
          sourceScreen: 'runway_feed',
          itemId: entry.collectionId ?? mediaId,
          mediaId,
          collectionId: entry.collectionId,
          previousThreaded: previous.threaded,
          nextThreaded: result.threaded,
          threadCount: result.threads,
          result: 'success',
        });
      } catch {
        trackMobileEvent('thread_toggled', {
          sourceScreen: 'runway_feed',
          itemId: entry.collectionId ?? mediaId,
          mediaId,
          collectionId: entry.collectionId,
          previousThreaded: previous.threaded,
          nextThreaded: want,
          threadCount: previous.count,
          result: 'failure',
          errorCode: 'thread_toggle_failed',
        });
        if (entry.timer) clearTimeout(entry.timer);
        if (threadSyncRef.current.get(mediaId) === entry) {
          threadSyncRef.current.delete(mediaId);
          paintThreadState(mediaId, previous);
        }
        return;
      }
      entry.inFlight = false;
      if (threadSyncRef.current.get(mediaId) !== entry) return; // feed was reset
      const { confirmed } = entry;
      if (entry.desired === confirmed.threaded) {
        threadSyncRef.current.delete(mediaId);
        paintThreadState(mediaId, confirmed);
        return;
      }
      // Changed their mind while this was in flight: show it, then send it.
      paintThreadState(mediaId, {
        threaded: entry.desired,
        count: Math.max(0, confirmed.count + (entry.desired ? 1 : -1)),
      });
      if (!entry.timer) void flushThreadIntent(mediaId);
    },
    [paintThreadState],
  );

  /**
   * Thread / unthread. The spool and the count change on the tap; the request
   * goes 400ms after the last tap, as a SET of the final state, so a double tap
   * sends nothing and a burst sends one request. No spinner: the button stays
   * live, which is what lets a second tap take the first back.
   */
  const handleThreadPress = useCallback(
    (
      mediaId: string | null | undefined,
      collectionId?: string | null,
      fallbackThreaded = false,
      fallbackCount = 0,
    ) => {
      const normalizedMediaId = typeof mediaId === 'string' ? mediaId.trim() : '';
      if (!normalizedMediaId) return;
      if (status !== 'authenticated') return;

      const normalizedCollectionId = typeof collectionId === 'string' ? collectionId.trim() : '';
      const shown = threadStateByMediaRef.current[normalizedMediaId] ?? {
        threaded: fallbackThreaded,
        count: fallbackCount,
      };
      let entry = threadSyncRef.current.get(normalizedMediaId);
      if (!entry) {
        entry = {
          desired: shown.threaded,
          confirmed: shown,
          collectionId: normalizedCollectionId || null,
          timer: null,
          inFlight: false,
        };
        threadSyncRef.current.set(normalizedMediaId, entry);
      }
      entry.desired = !shown.threaded;
      const { confirmed } = entry;
      paintThreadState(normalizedMediaId, {
        threaded: entry.desired,
        count:
          entry.desired === confirmed.threaded
            ? confirmed.count
            : Math.max(0, confirmed.count + (entry.desired ? 1 : -1)),
      });

      trackMobileEvent('thread_tapped', {
        sourceScreen: 'runway_feed',
        itemId: normalizedCollectionId || normalizedMediaId,
        mediaId: normalizedMediaId,
        collectionId: normalizedCollectionId || null,
        currentThreaded: shown.threaded,
        threadCount: shown.count,
        feedPosition: activePageIndex,
      });

      if (entry.timer) clearTimeout(entry.timer);
      const target = entry;
      target.timer = setTimeout(() => {
        target.timer = null;
        void flushThreadIntent(normalizedMediaId);
      }, THREAD_SETTLE_MS);
    },
    [activePageIndex, flushThreadIntent, paintThreadState, status],
  );

  /**
   * Patch/unpatch, applied OPTIMISTICALLY.
   *
   * The button used to wait for the round trip before it changed, so a tap on
   * a feed that had just settled did nothing visible for a beat and then
   * flipped — a state change arriving late on a still screen, which is what
   * reads as the feed shaking. The pill now flips on the tap and reverts only
   * if the server refuses, so the common path has exactly one visual change and
   * it happens under the finger.
   *
   * `setBrandPatchStatus` publishes into the shared patch cache, so the catalog
   * header and design viewer follow without refetching (and the effect below
   * subscribes, so this feed follows them).
   */
  const handlePatchBrand = useCallback(
    (brandId?: string | null, brandName?: string | null) => {
      const normalizedBrandId = typeof brandId === 'string' ? brandId.trim() : '';
      if (!normalizedBrandId) return;

      requireAuth(
        async () => {
          // Flips the pill now; rapid taps settle into one request. Toast once,
          // for a change that actually happened, never per tap.
          const outcome = await toggleBrandPatch(normalizedBrandId);
          if (outcome.status === 'settled' && outcome.changed) {
            toast.success(`${outcome.patched ? 'Patched' : 'Unpatched'} ${brandName ?? 'brand'}`);
          } else if (outcome.status === 'failed') {
            // `patched` is the state it went back to, so the attempt was the
            // opposite. The server's message is the only actionable one.
            toast.error(
              resolvePatchErrorMessage(
                outcome.error,
                `Could not ${outcome.patched ? 'unpatch' : 'patch'} ${brandName ?? 'this brand'}.`,
              ),
            );
          }
        },
        { message: 'Sign in to patch brands' },
      );
    },
    [requireAuth, toast],
  );

  const handleOpenBrand = useCallback((brandId?: string | null, username?: string | null) => {
    const normalizedBrandId = typeof brandId === 'string' ? brandId.trim() : '';
    if (!normalizedBrandId && !username) return;
    trackMobileEvent('brand_opened', {
      sourceScreen: 'runway_feed',
      brandId: normalizedBrandId,
      feedPosition: activePageIndex,
    });
    // Your own card is the owner catalogue, not a public `[brandId]` screen.
    // Pushing the public route is what left the owner looking at visitor
    // controls, and it parked that screen for the next Me press.
    if (isOwnCatalogueTarget(user, normalizedBrandId, username)) {
      if (isBrandAccount(user)) {
        popIslandTabStackToRoot('catalog');
        topLevelNavigate('/catalog' as any);
        return;
      }
      popIslandTabStackToRoot('me');
      topLevelNavigate('/(tabs)/me' as any);
      return;
    }
    if (!normalizedBrandId) return;
    drillDownPush({ pathname: '/catalog/[brandId]', params: { brandId: normalizedBrandId } } as any);
  }, [activePageIndex, user]);

  const handleOpenSearch = useCallback(() => {
    perfMark('runway-search-tap');
    // drillDownPush is single-flight: rapid re-taps while the route is slow
    // must not stack N search screens (same for notifications below).
    drillDownPush('/search' as any);
  }, []);

  const handleOpenNotifications = useCallback(() => {
    navPerf.tap('runway→notifications');
    if (status === 'authenticated') {
      drillDownPush('/notifications' as any);
      return;
    }
    drillDownPush({
      pathname: '/(auth)/login',
      params: { next: '/notifications' },
    } as any);
  }, [status]);

  const handleSaveLook = useCallback((item: MarketItem) => {
    // Brand accounts sell; they do not save looks.
    if (refuseIfBrand('saving looks')) return;
    const collectionId = item.collectionId?.trim();
    if (!collectionId) return;

    requireAuth(
      async () => {
        if (savingLookByCollectionIdRef.current[collectionId]) return;

        const wasSaved = Boolean(savedLookByCollectionIdRef.current[collectionId]);
        const nextSaved = !wasSaved;

        savedLookByCollectionIdRef.current = {
          ...savedLookByCollectionIdRef.current,
          [collectionId]: nextSaved,
        };
        savingLookByCollectionIdRef.current = {
          ...savingLookByCollectionIdRef.current,
          [collectionId]: true,
        };
        setSavedLookByCollectionId((current) => ({ ...current, [collectionId]: nextSaved }));
        setSavingLookByCollectionId((current) => ({ ...current, [collectionId]: true }));

        try {
          if (wasSaved) {
            await SavedItemsApi.unsaveCatalogTarget({
              targetType: 'DESIGN',
              designId: collectionId,
              legacyCollectionId: collectionId,
            });
            trackMobileEvent('design_unsaved', {
              sourceScreen: 'runway_feed',
              targetType: 'DESIGN',
              targetId: collectionId,
              collectionId,
              brandId: item.brandId,
              feedPosition: activePageIndex,
            });
            toast.success(CLIP_REMOVED_TOAST);
          } else {
            await SavedItemsApi.saveCatalogTarget({
              targetType: 'DESIGN',
              designId: collectionId,
              legacyCollectionId: collectionId,
            });
            trackMobileEvent('design_saved', {
              sourceScreen: 'runway_feed',
              targetType: 'DESIGN',
              targetId: collectionId,
              collectionId,
              brandId: item.brandId,
              feedPosition: activePageIndex,
            });
            toast.success(CLIP_ADDED_TOAST);
          }
        } catch (error) {
          savedLookByCollectionIdRef.current = {
            ...savedLookByCollectionIdRef.current,
            [collectionId]: wasSaved,
          };
          setSavedLookByCollectionId((current) => ({ ...current, [collectionId]: wasSaved }));
          toast.error(toErrorMessage(error));
        } finally {
          const nextBusy = { ...savingLookByCollectionIdRef.current };
          delete nextBusy[collectionId];
          savingLookByCollectionIdRef.current = nextBusy;
          setSavingLookByCollectionId((current) => {
            const next = { ...current };
            delete next[collectionId];
            return next;
          });
        }
      },
      { message: 'Sign in to save looks' },
    );
  }, [activePageIndex, requireAuth, toast]);

  const handleCarouselIndexChange = useCallback((collectionId: string, nextIndex: number) => {
    if ((carouselIndexMap.get(collectionId) ?? 0) === nextIndex) return;
    carouselIndexMap.set(collectionId, nextIndex);
    setCarouselRevision(value => value + 1);
  }, []);

  const hideMetaOverlay = useCallback(() => {
    if (metaOverlayHideTimerRef.current) {
      clearTimeout(metaOverlayHideTimerRef.current);
      metaOverlayHideTimerRef.current = null;
    }
    // Bail when already hidden so every drag does not re-render every row
    // (rowRenderVersion includes isMetaVisible).
    setVisibleMetaCollectionId((current) => (current == null ? current : null));
  }, []);

  /**
   * Tap toggles. It does not "show, then dissolve on a timer".
   *
   * A tap used to call this unconditionally, which set the overlay visible and
   * armed a 4-second self-dismiss. So tapping again while it was up just reset
   * that timer — the overlay stayed, then vanished on its own a moment later,
   * and the user's second tap appeared to do nothing. What they were seeing
   * dismiss it was the timeout, not their finger.
   *
   * Toggling makes the control honest: tap on, tap off, and the same tap
   * target either way. The timer survives only as a courtesy for the show
   * direction — chrome should not sit on a photograph forever if the viewer
   * walks away — and is cancelled the moment a tap dismisses it, so the two
   * can never race.
   *
   * This is a Pressable's `onPress`, so scroll and horizontal swipe are
   * unaffected: a gesture that moves is a scroll and never becomes a press.
   */
  const toggleMetaOverlay = useCallback((collectionId: string) => {
    if (metaOverlayHideTimerRef.current) {
      clearTimeout(metaOverlayHideTimerRef.current);
      metaOverlayHideTimerRef.current = null;
    }

    setVisibleMetaCollectionId((current) => {
      if (current === collectionId) return null;

      metaOverlayHideTimerRef.current = setTimeout(() => {
        setVisibleMetaCollectionId((latest) => (latest === collectionId ? null : latest));
        metaOverlayHideTimerRef.current = null;
      }, META_OVERLAY_AUTO_HIDE_MS);

      return collectionId;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (metaOverlayHideTimerRef.current) {
        clearTimeout(metaOverlayHideTimerRef.current);
      }
    };
  }, []);

  // Every input `renderFeedItem` reads. Whichever of these moves when a screen
  // is pushed over Runway is what re-renders all the rows behind it.
  useRenderCause('Runway', {
    activePageIndex,
    bottomClearance,
    canPatchBrands,
    collectionMediaMap,
    fallbackMediaByCollection,
    feedScrollY,
    handleOpenBrand,
    handlePatchBrand,
    handleSaveLook,
    handleThreadPress,
    openCommentsSheet,
    pageHeight,
    pageScaleEnabled,
    patchedBrandIds,
    savedLookByCollectionId,
    savingLookByCollectionId,
    scheme,
    status,
    threadStateByMedia,
    userId: user?.id,
    visibleMetaCollectionId,
    items,
    unreadNotificationCount,
  });
  const renderFeedItem = useCallback(
    ({ item: entry, index }: { item: FeedListEntry; index: number }) => {
      const item = entry.item;
      const fallbackMediaItems = fallbackMediaByCollection[item.collectionId] ?? [];
      const hydratedMediaItems = collectionMediaMap[item.collectionId] ?? [];
      const mediaItems =
        hydratedMediaItems.length > fallbackMediaItems.length
          ? hydratedMediaItems
          : fallbackMediaItems.length
            ? fallbackMediaItems
            : hydratedMediaItems;
      const brandName = item.brandName ?? item.username ?? 'Brand';
      const handle = item.username ? `@${item.username}` : '';
      const activeMediaIndex = mediaItems.length
        ? Math.min(carouselIndexMap.get(item.collectionId) ?? 0, mediaItems.length - 1)
        : 0;
      if (__DEV__) {
        const uniqueSources = new Set(
          mediaItems.map((media) => normalizeStableUri(media.displayUrl) ?? normalizeStableUri(media.url) ?? normalizeStableUri(media.fileId) ?? media.id),
        );
        feedMediaDevLog('carousel-summary', {
          collectionId: item.collectionId,
          mediaCount: mediaItems.length,
          uniqueMediaIds: Array.from(new Set(mediaItems.map((media) => media.id))),
          uniqueDisplayUrls: uniqueSources.size,
          activeIndex: activeMediaIndex,
          nextIndex: mediaItems.length > 1 ? Math.min(mediaItems.length - 1, activeMediaIndex + 1) : null,
          strictMediaCount: fallbackMediaItems.length,
          hydratedMediaCount: hydratedMediaItems.length,
        });
      }
      const currentMedia = mediaItems[activeMediaIndex] ?? fallbackMediaItems[0] ?? null;
      const currentMediaId = currentMedia?.id ?? item.id;
      const currentMediaThreadState = currentMedia ? threadStateByMedia[currentMedia.id] : undefined;
      const isThreaded = currentMedia
        ? currentMediaThreadState?.threaded ?? (currentMedia.id === item.id ? Boolean(item.isThreaded) : false)
        : Boolean(item.isThreaded);
      const likes = toCompactCount(item.likesCount ?? 0);
      const commentCountRaw = item.combinedCommentsCount ?? item.commentsCount ?? 0;
      const comments = formatMetricCountLabel(commentCountRaw, 'comment', 'comments');
      const threadCountRaw =
        currentMediaThreadState?.count ??
        currentMedia?.threadsCount ??
        item.threadsCount ??
        0;
      const threads = formatMetricCountLabel(threadCountRaw, 'thread', 'threads');
      const isSavedLook = Boolean(savedLookByCollectionId[item.collectionId]);
      const isSavingLook = Boolean(savingLookByCollectionId[item.collectionId]);
      const isActiveFeedItem = activePageIndex === entry.realIndex;
      const isPatchedBrand = Boolean(item.brandId && patchedBrandIds.has(item.brandId));
      const isMetaVisible = visibleMetaCollectionId === item.collectionId;
      const isCommercePageActive = isActiveFeedItem && index === entry.realIndex + feedLoopHeadOffset && guide.focused;
      const availableActions = runwayPairedAction(user, status, item, true);
      const pairedActions = runwayPairedAction(user, status, item, isMetaVisible && isCommercePageActive);
      const rowRenderVersion = [
        item.updatedAt ?? item.id,
        activeMediaIndex,
        currentMediaId,
        isActiveFeedItem,
        isThreaded,
        threadCountRaw,
        isSavedLook,
        isSavingLook,
        isPatchedBrand,
        isMetaVisible,
        availableActions.bag,
        pairedActions.bag,
        pairedActions.message,
        isCommercePageActive,
        item.brandId,
        item.collectionTitle,
        item.viewerState?.canBag,
        item.viewerState?.isBagged,
        item.acceptsOrders,
        formatFeedPrice(item),
        item.collectionDescription ?? item.description,
        item.tags.join('|'),
        likes,
        comments,
        canPatchBrands,
        status,
        user?.id ?? null,
        scheme,
        bottomClearance,
      ].join('|');

      return (
        <RunwayFeedItem
          collectionId={item.collectionId}
          pageHeight={pageHeight}
          pageIndex={index}
          scrollY={feedScrollY}
          // The stage colour, not `theme.colors.bg`. A receding page dissolves
          // toward whatever the matte behind it is, so this has to track the
          // stage exactly; scrimming toward `bg` would make mid-swipe a brighter
          // frame than either page in the light theme — the "my eyes were
          // starting to bother me" report. `runwayStage` is a settled neutral
          // in light rather than paper white for the same reason.
          scrimColor={theme.colors.runwayStage}
          pageScaleEnabled={pageScaleEnabled}
          nativePagingFallback={nativePagingFallback}
          reduceMotion={reduceMotion}
          mediaItems={mediaItems}
          activeMediaIndex={activeMediaIndex}
          isActive={isActiveFeedItem}
          renderVersion={rowRenderVersion}
          onCarouselIndexChange={handleCarouselIndexChange}
          onContentPress={toggleMetaOverlay}
          badgeOverlay={
            <NewDropBadge
              itemId={item.collectionId}
              createdAt={item.createdAt ?? item.media?.createdAt}
              sourceScreen="runway_feed"
              feedPosition={entry.realIndex}
              isActive={isActiveFeedItem}
              style={styles.newDropBadge}
            />
          }
          actionRail={
            <FeedActionRail
              item={item}
              brandName={brandName}
              currentMediaId={currentMediaId}
              isThreaded={isThreaded}
              likes={likes}
              comments={comments}
              threads={threads}
              threadCountRaw={threadCountRaw}
              isSavedLook={isSavedLook}
              isSavingLook={isSavingLook}
              canPatchBrands={canPatchBrands}
              isPatched={isPatchedBrand}
              bottomClearance={bottomClearance}
              active={isCommercePageActive}
              pairedBag={pairedActions.bag}
              canBag={availableActions.bag}
              onPatchBrand={handlePatchBrand}
              onOpenBrand={handleOpenBrand}
              onSaveLook={handleSaveLook}
              onThreadPress={handleThreadPress}
              onOpenComments={openCommentsSheet}
              guideCommentRef={guide.visible&&isCommercePageActive ? view=>{if(view)guideCommentViews.current.set(index,view);else guideCommentViews.current.delete(index);} : undefined}
            />
          }
          metaOverlay={
            <FeedMetaOverlay
              itemId={item.collectionId}
              mediaId={currentMediaId}
              handle={handle}
              brandName={brandName}
              title={item.collectionTitle}
              description={item.collectionDescription ?? item.description}
              tags={item.tags}
              priceLabel={formatFeedPrice(item)}
              threadCount={threadCountRaw}
              feedPosition={entry.realIndex}
              bottomClearance={bottomClearance}
              visible={isMetaVisible}
              commerceActions={pairedActions.bag || pairedActions.message ? (
                <View style={styles.pairedCommerce}>
                  {pairedActions.bag ? <FeedBagAction item={item} active={isCommercePageActive} paired /> : null}
                  {pairedActions.message ? (
                    <QuickPressable ref={guide.visible&&isCommercePageActive ? view=>{if(view)guideMessageViews.current.set(index,view);else guideMessageViews.current.delete(index);} : undefined} style={styles.pairedMessageButton} onPress={() => handleMessageBrand(item)}
                      accessibilityRole="button" accessibilityLabel="Message Brand">
                      <AppText variant="captionBold" tone="inverse" style={styles.pairedActionText}>Message Brand</AppText>
                    </QuickPressable>
                  ) : null}
                </View>
              ) : null}
              onBrandPress={() => handleOpenBrand(item.brandId, item.username)}
            />
          }
        />
      );
    },
    [
      activePageIndex,
      carouselRevision,
      nativePagingFallback,
      reduceMotion,
      bottomClearance,
      canPatchBrands,
      collectionMediaMap,
      fallbackMediaByCollection,
      feedLoopHeadOffset,
      feedScrollY,
      handleCarouselIndexChange,
      handleOpenBrand,
      handleMessageBrand,
      guide.focused,
      guide.visible,
      handlePatchBrand,
      handleSaveLook,
      handleThreadPress,
      openCommentsSheet,
      pageHeight,
      pageScaleEnabled,
      patchedBrandIds,
      savedLookByCollectionId,
      savingLookByCollectionId,
      scheme,
      toggleMetaOverlay,
      status,
      threadStateByMedia,
      user,
      visibleMetaCollectionId,
    ],
  );

  const handleFeedScrollBeginDrag = useCallback(() => {
    if (!settleFence.begin(listReceipt, requestScope.live,
      paintedFeedKey.current === feedKey && feedPositionKey === feedKey, itemsRef.current)) return;
    feedGestureActiveRef.current = true;
    scrollStartedAtRef.current = Date.now();
    hideMetaOverlay();
  }, [hideMetaOverlay, settleFence, listReceipt, requestScope, feedKey]);

  const commitFeedSettledOffset = useCallback(
    (offset: number, result?: RunwayPagerSettle): boolean => {
      // Reject a queued native/custom callback before it mutates any global,
      // gesture state, React state, persistence or analytics inputs.
      if (!Number.isFinite(offset) || pageHeight <= 0 || !feedItems.length ||
          !settleFence.settle(listReceipt, requestScope.live,
            paintedFeedKey.current === feedKey && feedPositionKey === feedKey,
            itemsRef.current, feedGestureActiveRef.current)) return false;
      feedGestureActiveRef.current = false;
      const rawIndex = Math.max(
        0,
        Math.min(feedItems.length - 1, Math.round(offset / pageHeight)),
      );
      const previousIndex = feedActiveIndex;
      const measuredRealIndex = feedItems[rawIndex]?.realIndex ?? rawIndex;
      const jumpDistance = Math.abs(measuredRealIndex - previousIndex);
      const settleDurationMs = scrollStartedAtRef.current > 0
        ? Date.now() - scrollStartedAtRef.current
        : null;
      const latestViewableIndex = latestViewableIndexRef.current;
      feedScrollOffset = offset;

      scrollDevLog('vertical-momentum', {
        measuredIndex: measuredRealIndex,
        targetIndex: measuredRealIndex,
        previousIndex,
        flingDistance: jumpDistance,
        corrected: false,
        correctionReason: null,
        correctionCount: correctionCountRef.current,
        pageHeight,
        snapInterval: pageHeight,
        rowHeight: pageHeight,
        contentOffsetY: offset,
        pagerOwner: result ? 'ui-gesture' : 'native-accessibility',
        gestureAnchor: result?.anchor ?? null,
        velocity: result?.velocity ?? null,
        settleDurationMs,
        latestViewableIndex,
      });

      if (jumpDistance > 1 || (SCROLL_DIAGNOSTICS_ENABLED && latestViewableIndex !== measuredRealIndex) || (settleDurationMs ?? 0) > 1200) {
        scrollDevLog('vertical-settle-warning', {
          previousIndex,
          targetIndex: measuredRealIndex,
          flingDistance: jumpDistance,
          latestViewableIndex,
          settleDurationMs,
          reason: jumpDistance > 1
            ? 'multi-page-fling'
            : latestViewableIndex !== measuredRealIndex
              ? 'viewability-late'
              : 'settle-late',
        });
      }

      if (feedLoopEnabled) {
        if (rawIndex === feedItems.length - 1) {
          const targetOffset = feedLoopHeadOffset * pageHeight;
          feedTeleportingRef.current = true;
          feedListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
          setActivePageIndex(0);
          setTimeout(() => {
            feedTeleportingRef.current = false;
          }, 80);
          return true;
        }

        if (rawIndex === 0) {
          const realLastIndex = items.length;
          const targetOffset = realLastIndex * pageHeight;
          feedTeleportingRef.current = true;
          feedListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
          setActivePageIndex(items.length - 1);
          setTimeout(() => {
            feedTeleportingRef.current = false;
          }, 80);
          return true;
        }

        const realIndex = feedItems[rawIndex]?.realIndex ?? 0;
        setActivePageIndex(Math.min(realIndex, items.length - 1));
        return true;
      }

      settledFromIndexRef.current = previousIndex;
      feedActiveIndex = measuredRealIndex;
      setActivePageIndex(measuredRealIndex);
      const anchor = feedItems[rawIndex]?.item.collectionId;
      if (anchor && requestScope.live && paintedFeedKey.current === feedKey) {
        void persistRunwayPosition(cacheIdentity, { items: itemsRef.current, nextCursor, hasNextPage }, anchor);
      }
      const refreshPaint = deferredFeedRefreshRef.current;
      const pagePaint = deferredPaginationRef.current;
      deferredFeedRefreshRef.current = null;
      deferredPaginationRef.current = null;
      refreshPaint?.();
      pagePaint?.();
      // Four pages of runway, not two. `loadMore` resolves into `setItems`,
      // which rebuilds `fallbackMediaByCollection`, `feedItems` and therefore
      // every mounted row. At a two-page lead that landed while the next swipe
      // was already in flight — a full list re-render mid-gesture, felt as the
      // stall just before the page settles. Four pages puts the mutation inside
      // a dwell instead. Also defer one frame past the settle setState so the
      // active-row paint commits before pagination mutates the list.
      if (measuredRealIndex >= items.length - FEED_PREFETCH_LEAD_PAGES && hasNextPage) {
        requestAnimationFrame(() => {
          if (!settleFence.currentList(listReceipt, requestScope.live,
            paintedFeedKey.current === feedKey && feedPositionKey === feedKey, itemsRef.current) ||
            feedActiveIndex !== measuredRealIndex || feedGestureActiveRef.current) return;
          void loadMore();
        });
      }
      return true;
    },
    [activePageIndex, feedItems, feedLoopEnabled, feedLoopHeadOffset, hasNextPage, items.length, pageHeight, cacheIdentity, feedKey, nextCursor, requestScope, settleFence, listReceipt],
  );

  // Android drops onMomentumScrollEnd when the finger releases exactly on a
  // page boundary (zero velocity → no momentum phase). A stale activePageIndex
  // then froze detail upgrades, prefetch, and settled work until the next full
  // fling. Drag end with ~zero vertical velocity is the missing settle signal;
  // the index math is idempotent with the momentum handler.
  const handleFeedMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (nativePagingFallback) commitFeedSettledOffset(e.nativeEvent.contentOffset.y);
    }, [nativePagingFallback, commitFeedSettledOffset],
  );
  const handleFeedScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offset = e.nativeEvent.contentOffset.y;
      const velocityY = e.nativeEvent.velocity?.y;
      if (!nativePagingFallback || (typeof velocityY === 'number' && Math.abs(velocityY) > 0.05)) return;
      if (Math.abs(offset - Math.round(offset / pageHeight) * pageHeight) > 1) return;
      commitFeedSettledOffset(offset);
    },
    [nativePagingFallback, pageHeight, commitFeedSettledOffset],
  );

  const getFeedItemLayout = useCallback(
    (_: ArrayLike<FeedListEntry> | null | undefined, index: number) => ({
      length: pageHeight,
      offset: pageHeight * index,
      index,
    }),
    [pageHeight],
  );

  /*
    The list's last two unstable props.

    MEASURED on `636fec4`: `commits=RunwayList=8956.5ms×27` — the list
    committing twenty-seven times in one flow at ~400ms each, which accounts
    for the whole of that flow's `blockedMs=8358`. `FeedItem` is absent or at
    ×1-2 on those same flows, so the ROWS were memoizing correctly and the cost
    was the list shell being re-rendered over and over.

    `RunwayFeedList` is memoized now, which makes an unchanged re-render free.
    But `React.memo` compares props shallowly, and an inline arrow and an inline
    element are a fresh reference on every single render — either one alone
    defeats the comparison completely and keeps the old behaviour while looking
    like it was fixed. Every other prop on the list is already a `useCallback`,
    a `useMemo` or a primitive; these two were the whole gap.
  */
  const feedKeyExtractor = useCallback((entry: FeedListEntry) => entry.listKey, []);

  const handleScrollToIndexFailed = useCallback(({ index }: { index: number }) => {
    if (!settleFence.currentList(listReceipt, requestScope.live,
      paintedFeedKey.current === feedKey && feedPositionKey === feedKey, itemsRef.current) ||
      index !== feedActiveIndex || feedGestureActiveRef.current) return;
    const ticket = settleFence.correction(requestScope, itemsRef.current, index);
    if (!ticket) return;
    correctionCountRef.current += 1;
    scrollDevLog('vertical-correction', {
      reason: 'initial-index-recovery',
      correctionCount: correctionCountRef.current,
      currentIndex: feedActiveIndex,
      targetIndex: index,
      pageHeight,
    });
    requestAnimationFrame(() => {
      if (!settleFence.canCorrect(ticket, listReceipt, requestScope.live,
        paintedFeedKey.current === feedKey && feedPositionKey === feedKey,
        itemsRef.current, feedActiveIndex, feedGestureActiveRef.current)) return;
      feedScrollOffset = index * pageHeight;
      feedListRef.current?.scrollToOffset({ offset: feedScrollOffset, animated: false });
    });
  }, [pageHeight, settleFence, listReceipt, requestScope, feedKey]);

  const loadMore = useCallback(async () => {
    if (!hasNextPage || !nextCursor || loading || refreshing || loadingMoreInFlightRef.current || deferredPaginationRef.current) return;
    if (!requestScope.live || paintedFeedKey.current !== feedKey) return;
    const generation = cursorGeneration.current;
    loadingMoreInFlightRef.current = true;

    try {
      const res = await fetchMarketFeedPage({ cursor: nextCursor, tag: activeTag, counts: 'combined' });
      if (!requestScope.live || generation !== cursorGeneration.current) return;
      const paint = () => {
        if (!requestScope.live || generation !== cursorGeneration.current) return;
        setItems((prev) => {
          const seenCollectionIds = new Set(prev.map((item) => item.collectionId));
          const nextItems = res.items.filter((item) => !seenCollectionIds.has(item.collectionId));
          return [...prev, ...nextItems];
        });
        setNextCursor(res.nextCursor ?? null);
        setHasNextPage(res.hasNextPage);
      };
      if (feedGestureActiveRef.current) deferredPaginationRef.current = paint;
      else paint();
    } catch {
      // Best-effort pagination; keep current items.
    } finally {
      loadingMoreInFlightRef.current = false;
    }
  }, [activeTag, feedKey, hasNextPage, loading, nextCursor, refreshing, requestScope]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' || !requestScope.live || paintedFeedKey.current !== feedKey || feedGestureActiveRef.current) return;
      const anchor = itemsRef.current[feedActiveIndex]?.collectionId;
      if (anchor) void persistRunwayPosition(cacheIdentity, { items: itemsRef.current, nextCursor, hasNextPage }, anchor);
    });
    return () => subscription.remove();
  }, [cacheIdentity, feedKey, nextCursor, hasNextPage, requestScope]);

  const onRefresh = useCallback(() => loadFirstPage('pull'), [loadFirstPage]);
  const feedGestureScope = `${status}:${user?.id ?? 'guest'}:${feedListKey}`;
  const feedGestureIdentity = `${feedGestureScope}:${listReceipt.serial}:${pageHeight}`;
  const previousGestureScope = useRef(feedGestureScope);
  useEffect(() => {
    const sameScope = previousGestureScope.current === feedGestureScope;
    previousGestureScope.current = feedGestureScope;
    if (!feedGestureActiveRef.current) return;
    feedGestureActiveRef.current = false;
    const refreshPaint = deferredFeedRefreshRef.current;
    const pagePaint = deferredPaginationRef.current;
    deferredFeedRefreshRef.current = null;
    deferredPaginationRef.current = null;
    if (sameScope) {
      refreshPaint?.();
      pagePaint?.();
    }
  }, [feedGestureIdentity, feedGestureScope, nativePagingFallback]);

  const feedPagerGesture = useRunwayPagerGesture({ axis: 'vertical', scrollRef: feedListRef, pageSize: pageHeight,
    count: feedItems.length, identity: feedGestureIdentity, enabled: !nativePagingFallback && feedViewportReady && !commentsTarget && feedItems.length > 0,
    reduceMotion, refreshEnabled: !refreshing && activePageIndex === 0,
    onStart: handleFeedScrollBeginDrag, onSettled: result => {
      if (commitFeedSettledOffset(result.offset, result) && result.refresh) void onRefresh();
    },
  });

  /*
    Hoisted out of the list's props, where it was a fresh element every render.

    `RunwayFeedList` is `React.memo`'d, and `React.memo` compares props
    shallowly — so one inline element among forty props defeats the comparison
    entirely and keeps the measured `RunwayList=...×27` behaviour while looking
    as though it was fixed. See the note on the memo itself.
  */
  const feedRefreshControl = useMemo(
    () => nativePagingFallback ? (
      <RefreshControl
        refreshing={refreshing}
        onRefresh={onRefresh}
        tintColor={theme.colors.primary}
        enabled={activePageIndex === 0}
      />
    ) : undefined,
    [nativePagingFallback, activePageIndex, onRefresh, refreshing, theme.colors.primary],
  );

  useEffect(() => {
    // `loadFirstPage` is keyed on the auth identity (it rides in the feed cache
    // key). Auth boots as 'loading', so running here would fetch an anonymous
    // feed, then refetch the moment the stored session resolves — a guaranteed
    // extra cold load on every launch. Wait for auth to settle; the memory
    // snapshot already gives us something to paint in the meantime.
    void loadFirstPage('initial');
  }, [loadFirstPage, status]);

  useFocusEffect(
    useCallback(() => {
      // A realtime content event (e.g. a design approval/publish) flagged the
      // feed as stale while we were away. Silently revalidate so the newly
      // surfaced content shows on return without a manual pull-to-refresh.
      if (requestScope.live && status !== 'loading' && consumeMarketFeedDirty()) {
        void loadFirstPage('dirty');
      }
      // The store refetches at most once a minute, so every visit can ask.
      void loadPatchedBrands();
      // Clear any stale comments target on tab focus
      setCommentsTarget(null);
      // Native interval snapping owns the resting position. Observe drift on
      // refocus, but never teleport the visible list back into place.
      if (feedScrollOffset > 0 && pageHeight > 0) {
        const safeIndex = Math.max(0, Math.min(feedActiveIndex, feedItems.length - 1));
        const expectedOffset = safeIndex * pageHeight;
        const drift = Math.abs(feedScrollOffset - expectedOffset);
        if (drift > pageHeight * 0.1) {
          scrollDevLog('vertical-restore-drift', {
            currentIndex: safeIndex,
            expectedOffset,
            observedOffset: feedScrollOffset,
            drift,
            correctionCount: correctionCountRef.current,
            correctionSkipped: true,
            reason: 'native-snap-owns-restoration',
          });
        }
      }
    }, [feedItems.length, loadFirstPage, loadPatchedBrands, pageHeight, requestScope, status]),
  );

  const guideTarget = useCallback((step:number):View|null=>{
    if(step===0) return guideStage.current;
    const pageIndex=activePageIndex + feedLoopHeadOffset;
    return (step===1 ? guideCommentViews.current : guideMessageViews.current).get(pageIndex) ?? null;
  },[activePageIndex,feedLoopHeadOffset]);
  return (
    <SafeAreaView ref={guideStage}
      edges={[]}
      // `runwayStage`, not `bg`: the matte behind letterboxed media is a
      // deliberate surface per theme, and it must be the same colour everywhere
      // the stage shows through — root, skeleton, inter-page scrim — or the feed
      // flashes a different shade the moment it has nothing to paint (empty,
      // error, or pre-first-page).
      style={[styles.root, { backgroundColor: theme.colors.runwayStage }]}
    >
      {/* Status bar icons contrast with the stage, which now follows the theme. */}
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />

      {/* The header is NOT gated on `loading`. It used to be, so every
          revalidation cycle blanked the filter row and painted it back — one of
          the flashes in the cold-start blink report. The chips are stage chrome:
          they belong on screen from first frame to last. */}
      {!showBlockingLoader ? (
        <>
          {/* Chips sit on the runway stage, which is black where media is
              letterboxed but is the photo itself where media edge-fills. This
              scrim guarantees the row reads over both. */}
          <LinearGradient
            colors={[theme.colors.runwayStage, `${theme.colors.runwayStage}00`]}
            style={[styles.headerScrim, { height: insets.top + 72 }]}
            pointerEvents="none"
          />
          <View
            style={[
              styles.header,
              {
                paddingTop: insets.top + tokens.spacing.xs,
              },
            ]}
            pointerEvents="box-none"
          >
            <View style={styles.headerRow} pointerEvents="box-none">
                <View style={styles.headerLeftGroup}>
                {/* Header controls act on touch-down: fixed chrome over the feed, never a scroll. */}
                <QuickPressable
                  actOnTouchDown
                  onPress={() => { topLevelNavigate('/'); }}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.headerLogoButton,
                    pressed && { backgroundColor: theme.colors.surfaceOverlay, opacity: 0.82 },
                  ]}
                    accessibilityRole="button"
                    accessibilityLabel="Go to home">
                    <AruMark size={30} style={styles.brandLogo} />
                  </QuickPressable>
                </View>

                <View style={styles.headerCenterGroup}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.headerChipsContent}
                    style={styles.headerChipsScroll}>
                    {visibleFilterChips.map((chip) => (
                      <RunwayFeedTab
                        key={chip.id}
                        label={chip.label}
                        selected={chip.id === selectedFilterId}
                        onPress={() => setSelectedFilterId(chip.id)}
                      />
                    ))}
                  </ScrollView>
                </View>

                <View style={styles.headerRightGroup}>
                  <QuickPressable
                    actOnTouchDown
                    onPress={handleOpenNotifications}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.headerIconButton, styles.notificationButton,
                      pressed && { backgroundColor: theme.colors.surfaceOverlay, opacity: 0.8 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={notificationCountLabel("Notifications", unreadNotificationCount)}
                  >
                    <AppText variant="bodyBold" style={styles.headerEmoji}>🔔</AppText>
                    <NotificationCount count={unreadNotificationCount} />
                  </QuickPressable>
                  <QuickPressable
                    actOnTouchDown
                    onPress={handleOpenSearch}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.headerIconButton,
                      pressed && { backgroundColor: theme.colors.surfaceOverlay, opacity: 0.8 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Search"
                  >
                    <AruIcon name="search" size={18} />
                  </QuickPressable>
                </View>
            </View>
            <QueueBrandNotices key={user?.id ?? 'guest'} enabled={status === 'authenticated' && isBrandAccount(user)} />
          </View>
        </>
      ) : null}

      {!showBlockingLoader && scopeHasPainted && guide.visible && items.length > 0 ? <RunwayGuide onDismiss={guide.dismiss} targetForStep={guideTarget} targetRevision={`${activePageIndex}:${visibleMetaCollectionId??""}`} /> : null}

      {(showBlockingLoader || isSkeletonFadingOut) ? (
        <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 100, opacity: skeletonOpacity }]} pointerEvents={showBlockingLoader ? 'auto' : 'none'}>
          <FeedSkeleton pageHeight={pageHeight || fallbackPageHeight} topOffset={insets.top} bottomClearance={bottomClearance} />
        </Animated.View>
      ) : null}

      {/* Non-content states sit directly on the stage, which is a themed surface
          now, so they resolve ambient tokens like every other screen's do. */}
      {!scopeHasPainted && safeResumePlaceholder ? (
        <View style={styles.loadingWrap} testID="runway-resume-placeholder">
          <AppText variant="bodyBold">{safeResumePlaceholder.rows.find(row => row.collectionId === safeResumePlaceholder.anchorCollectionId)?.title || 'Runway'}</AppText>
          <AppText variant="captionRegular">{error ? 'Reconnect to restore this design.' : 'Restoring your place on Runway…'}</AppText>
          {error ? <NetworkErrorState onRetry={() => void loadFirstPage('initial')} /> : null}
        </View>
      ) : !scopeHasPainted && !error && items.length > 0 ? (
        <FeedSkeleton pageHeight={pageHeight} topOffset={insets.top} bottomClearance={bottomClearance} />
      ) : error && isNetworkError && !showBlockingLoader ? (
        <View style={styles.loadingWrap}>
          <NetworkErrorState onRetry={() => void loadFirstPage('dirty')} />
        </View>
      ) : error && !showBlockingLoader ? (
        <View style={styles.loadingWrap}>
          <ScreenState
            kind="server"
            title="Unable to load the runway"
            message={error}
            onAction={() => void loadFirstPage('dirty')}
          />
        </View>
      ) : items.length === 0 && !showBlockingLoader ? (
        <ScrollView
          contentInset={Platform.OS === 'ios' ? { bottom: overlayScrollPadding } : undefined}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: overlayScrollPadding }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.primary} />}
          showsVerticalScrollIndicator={false}>
          <FeedEmptyState onStartExploring={() => setSelectedFilterId(visibleFilterChips[0]?.id ?? DEFAULT_MARKET_FILTER_CHIPS[0].id)} />
        </ScrollView>
      ) : (
        <Animated.View
          style={[
            styles.feedListContainer,
            { backgroundColor: theme.colors.runwayStage },
            commentsStageStyle,
          ]}
          onLayout={handleFeedViewportLayout}
        >
          {!feedViewportReady || !scopeHasPainted || !feedItems.length ? (
            <FeedSkeleton pageHeight={fallbackPageHeight} topOffset={insets.top} bottomClearance={bottomClearance} />
          ) : (
          <GestureDetector gesture={feedPagerGesture}>
          <RunwayFeedList
            ref={feedListRef}
            key={feedListKey}
            data={feedItems}
            keyExtractor={feedKeyExtractor}
            pagingEnabled={nativePagingFallback}
            getItemLayout={getFeedItemLayout}
            directionalLockEnabled
            nestedScrollEnabled={false}
            /* Pull-to-refresh needs overscroll to exist, and these two flags
               removed it everywhere. The RefreshControl below was mounted and
               correctly gated to the first page, but `bounces={false}` /
               `overScrollMode="never"` meant the pull that arms it could never
               happen — the control was unreachable, not broken.

               They are still right for every OTHER page, where an overscroll at
               a page boundary reads as a failed swipe. So overscroll is enabled
               exactly where refresh lives (the first design) and nowhere else,
               which leaves the paging feel documented above untouched. */
            bounces={activePageIndex === 0}
            overScrollMode={activePageIndex === 0 ? 'auto' : 'never'}
            removeClippedSubviews={false}
            initialNumToRender={2}
            maxToRenderPerBatch={3}
            updateCellsBatchingPeriod={16}
            windowSize={5}
            resumeIndex={activePageIndex}
            scrollEnabled={!commentsTarget && nativePagingFallback}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onScrollBeginDrag={handleFeedScrollBeginDrag}
            /* Native-driven offset for the per-page transit scrim. This is the
               ONLY onScroll on the list and it carries no JS listener, so the
               per-frame work stays entirely on the native thread. */
            onScroll={handleFeedScroll}
            scrollEventThrottle={16}
            style={styles.feedList}
            viewabilityConfig={viewabilityConfigRef.current}
            onViewableItemsChanged={stableOnViewableItemsChangedRef.current}
            onScrollToIndexFailed={handleScrollToIndexFailed}
            onMomentumScrollEnd={handleFeedMomentumEnd}
            onScrollEndDrag={handleFeedScrollEndDrag}
            /* Pull-to-refresh only at the first page. On Android a live
               RefreshControl on a paging FlatList steals the start of many
               downward drags ("it drags, then scrolls"), which is the exact
               asymmetry vs the horizontal angle carousel that has no PTR. */
            refreshControl={feedRefreshControl}
            renderItem={renderFeedItem}
          />
          </GestureDetector>
          )}
          {!nativePagingFallback && refreshing && activePageIndex === 0 ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 8, alignSelf: 'center', zIndex: 120 }}>
              <ActivityIndicator color={theme.colors.primary} accessibilityLabel="Refreshing Runway" />
            </View>
          ) : null}
        </Animated.View>
      )}

      <CollectionCommentsSheet
        progress={commentsProgress}
        onSheetHeight={setCommentsSheetHeight}
        contentScaled
        visible={Boolean(commentsTarget)}
        collectionId={commentsTarget?.collectionId ?? null}
        collectionTitle={commentsTarget?.title ?? null}
        onClose={closeCommentsSheet}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  header: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: 0,
    zIndex: 20,
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  headerCenterGroup: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    paddingHorizontal: 0,
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 2,
  },
  headerChipsScroll: {
    flexGrow: 1,
    flexShrink: 1,
  },
  headerChipsContent: {
    flexGrow: 1,
    // Text tabs, not pills: the space between words is what separates them.
    gap: 20,
    justifyContent: 'center',
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 34,
    gap: 2,
  },
  headerLogoButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogo: {
    width: 24,
    height: 24,
    resizeMode: 'contain',
  },
  headerIconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerEmoji: {
    fontSize: 16,
    lineHeight: 18,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
  },
  notificationButton: {
    width: 58,
    flexDirection: 'row',
    gap: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedSkeletonWrap: {
    flex: 1,
    alignItems: 'stretch',
    justifyContent: 'flex-start',
  },
  feedSkeletonRoot: {
    flex: 1,
    position: 'relative',
  },
  feedSkeletonHeader: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
    paddingHorizontal: 16,
  },
  feedSkeletonHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  feedSkeletonLogoWrap: {
    width: 64,
    height: 40,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    // No fill: a themed `surfaceAlt` plate here was a bright white slab on the
    // black stage in light mode. The mark carries itself.
    backgroundColor: 'transparent',
  },
  feedSkeletonChips: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 15,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
  },
  headerScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    zIndex: 19,
  },
  feedListContainer: {
    flex: 1,
    overflow: 'hidden',
    // `backgroundColor` is applied inline from `theme.colors.runwayStage`: any
    // not-yet-painted gap between pages has to read as the stage matte, and the
    // stage is themed, so it cannot be baked into the stylesheet.
  },
  feedList: {
    backgroundColor: 'transparent',
  },
  /**
   * Action rail inset.
   *
   * The visible gap was never `right` — it was the 88pt item boxes. Each rail
   * control is a 44pt circle centred in an 88pt column, so 22pt of empty
   * column sat between every glyph and the screen edge on top of the 12pt
   * inset: the glyphs floated ~34pt in from the edge while the caption widths
   * they were sized for needed nothing like that. The column is now sized to
   * the control it holds plus room for a short count, and the rail sits closer
   * to the edge, which is what pushes the content out.
   */
  rail: {
    position: 'absolute',
    right: 8,
    alignItems: 'center',
    gap: 12,
  },
  newDropBadge: {
    position: 'absolute',
    top: 92,
    left: 16,
    zIndex: 7,
  },
  ownerAvatarWrap: {
    position: 'relative',
    marginBottom: 2,
  },
  ownerAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    overflow: 'hidden',
  },
  ownerPatchBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  },
  ownerPatchBadgePressed: {
    transform: [{ scale: 0.95 }],
  },
  ownerAvatarImage: {
    ...StyleSheet.absoluteFill,
  },
  avatarWrap: {
    marginBottom: 8,
  },
  userAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    overflow: 'hidden',
  },
  userAvatarImage: {
    ...StyleSheet.absoluteFill,
  },
  profileMenuWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 100,
  },
  profileMenu: {
    borderWidth: 2,
    borderRadius: 22,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.35,
    shadowRadius: 32,
    elevation: 28,
  },
  profileMenuIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 2,
  },
  profileMenuAvatar: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'hidden',
  },
  profileMenuAvatarImage: {
    ...StyleSheet.absoluteFill,
  },
  profileMenuAvatarText: {},
  profileMenuChevron: {},
  profileMenuTitle: {},
  profileMenuSubtitle: {
    marginTop: 2,
  },
  profileMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 2,
  },
  profileMenuItemLast: {
    borderBottomWidth: 0,
  },
  profileMenuEmoji: {
    width: 24,
    textAlign: 'center',
  },
  profileMenuTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  profileMenuItemTitle: {},
  profileMenuItemSubtitle: {
    marginTop: 2,
  },
  railItem: {
    width: 56,
    alignItems: 'center',
    gap: 0,
  },
  railBagButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    overflow: 'visible',
  },
  railBareButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 2,
    backgroundColor: 'transparent',
    overflow: 'visible',
  },
  railBarePressed: { opacity: 0.8 },
  railBareDisabled: { opacity: 0.5 },
  railCommentsLabel: {
    width: 68,
    alignSelf: 'center',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 2,
  },
  railCountLabel: {
    width: 56,
    textAlign: 'center',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 2,
  },
  meta: {
    // Full-bleed so the gradient has no visible left/right termination. The
    // text inset that used to live here moved to `metaContent`.
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 64,
    justifyContent: 'flex-end',
  },
  metaContent: {
    paddingLeft: 16,
    // Clear of the action rail: rail inset (8) + column width (56), rounded up
    // to the grid. Narrowing the rail hands this text 24pt it did not have.
    paddingRight: 72,
    gap: 3,
  },
  // Belt and braces with the gradient: on a blown-out highlight the wash alone
  // can still leave white-on-white, and a shadow costs nothing on text this size.
  pairedCommerce: { flexDirection:'row', gap:6, marginTop:5, alignItems:'stretch' },
  pairedBagButton: { flex:3, minHeight:40, borderRadius:10, flexDirection:'row', alignItems:'center', justifyContent:'center', paddingHorizontal:4, gap:3 },
  pairedMessageButton: { flex:2, minHeight:40, borderRadius:10, backgroundColor:tokens.scrim(.55), alignItems:'center', justifyContent:'center', paddingHorizontal:4 },
  pairedActionText: { textAlign:'center', flexShrink:1 },
  metaTextShadow: {
    textShadowColor: tokens.scrim(0.55),
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  alwaysPrice: {
    position: 'absolute',
    left: 16,
    right: 72,
  },
  metaPriceInk: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: tokens.scrim(0.75),
    paddingHorizontal: 3,
    borderRadius: 3,
  },
  metaDescription: {fontSize:11,lineHeight:14},
  metaHandle: {
    opacity: 1,
  },
  metaHandlePressed: {
    opacity: 0.72,
  },
  brandLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandTextWrap: {
    flex: 1,
  },
  brandNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    opacity: 0.95,
  },
});
