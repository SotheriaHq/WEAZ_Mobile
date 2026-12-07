import { startMarketSignalRuntime } from '@/src/services/marketSignals';
import { QueueBrandNotices } from '@/components/orders/QueueBrandNotices';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, FlatList, InteractionManager, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { Image as ExpoImage } from 'expo-image';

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
import Reanimated from 'react-native-reanimated';
import { useToast } from '@/src/toast/ToastContext';
import { useShopperOnlyAction } from '@/src/features/bagging/useShopperOnlyAction';
import { useAuthAction } from '@/src/hooks/useAuthAction';
import { useAppStateListener } from '@/src/hooks/useAppStateListener';
import { AruIcon } from '@/components/icons/AruIcon';
import { IconButton } from '@/components/ui/IconButton';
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
import { consumeMarketFeedDirty, fetchMarketFeedPage, readCachedMarketFeed, readMemoryCachedMarketFeed, writeCachedMarketFeed } from '@/src/features/feed/api/feedApi';
import { buildFeedCacheIdentity } from '@/src/features/feed/utils/feedKeys';
import { brandAvatarDevLog, feedDevLog, feedLoadDevLog, feedMediaDevLog, isWiezDebugEnabled, layoutDevLog, scrollDevLog } from '@/src/features/feed/utils/feedDiagnostics';
import type { MarketItem } from '@/src/types/market';
import { FeedEmptyState } from '@/components/designs/FeedEmptyState';
import { NetworkErrorState } from '@/components/designs/NetworkErrorState';
import { ScreenState } from '@/components/ui/ScreenState';
import { useResolvedImageAsset } from '@/src/hooks/useResolvedImageUri';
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

let feedScrollOffset = 0;
let feedActiveIndex = 0;
let feedMountCount = 0;

let feedRevalidatedThisSession = false;
const carouselIndexMap = new Map<string, number>();

const devLog = __DEV__ ? (prefix: string, ...args: any[]) => feedDevLog(prefix, { args }) : () => {};

const SCROLL_DIAGNOSTICS_ENABLED = isWiezDebugEnabled('scroll');

const FEED_PREFETCH_LEAD_PAGES = 4;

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

const META_OVERLAY_AUTO_HIDE_MS = 6000;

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

const formatFeedAmount = (amount: number, currency = 'NGN') => {
  return formatMoney(amount, currency);
};

const formatFeedPrice = (item: MarketItem): string | null => {
  const isAmount = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0;

  const min = isAmount(item.saleMinPrice) ? item.saleMinPrice : item.minPrice;
  const max = isAmount(item.saleMaxPrice) ? item.saleMaxPrice : item.maxPrice;

  if (!isAmount(min)) return null;
  if (isAmount(max) && max > min) {
    return `${formatFeedAmount(min)} – ${formatFeedAmount(max)}`;
  }
  return formatFeedAmount(min);
};

const sortFeedItemsForDisplay = (feedItems: MarketItem[]) =>
  [...feedItems].sort((a, b) => {
    const aValid = isValidMediaItem(a);
    const bValid = isValidMediaItem(b);
    if (aValid && !bValid) return -1;
    if (!aValid && bValid) return 1;
    return 0;
  });

const reconcileFeedItems = (
  previous: MarketItem[],
  incoming: MarketItem[],
  keepThroughIndex: number,
): MarketItem[] => {
  if (previous.length === 0) return incoming;
  const keepCount = Math.min(previous.length, Math.max(1, keepThroughIndex + 1));
  const head = previous.slice(0, keepCount);
  const heldIds = new Set(head.map((item) => item.id));
  return [...head, ...incoming.filter((item) => !heldIds.has(item.id))];
};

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
  const { uri, loading } = useResolvedImageAsset({
    src: brandLogo,
    fileId: brandLogoFileId,
    enabled: Boolean(brandId || brandLogo || brandLogoFileId),
    allowSignedFallback: false,
  });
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
          <ExpoImage
            source={{ uri }}
            style={styles.ownerAvatarImage}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={uri}
            transition={80}
          />
        ) : loading ? (
          <MuseLoader size={26} />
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
};

type FeedBagActionProps = {
  item: MarketItem;
};

const FeedBagAction = React.memo(function FeedBagAction({ item }: FeedBagActionProps) {
  const { bagSource, loadingByProductId } = useMobileBagging();
  const sourceId = item.collectionId;
  const loadingKey = `DESIGN:${sourceId}`;
  const isLoading = Boolean(loadingByProductId[loadingKey]);
  const feedViewerCanBag = Boolean(item.viewerState?.canBag);

  const handlePress = useCallback(() => {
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
  }, [bagSource, item.brandId, item.collectionTitle, item.viewerState?.canBag, sourceId]);

  if (!feedViewerCanBag) return null;

  const pulseStatus = isLoading
    ? 'bagging'
    : item.viewerState?.isBagged
      ? 'currently_bagged'
      : 'not_bagged';

  const mode = 'custom';

  return (
    <View style={styles.railItem}>
      <IconButton size={44} onPress={handlePress} disabled={isLoading} style={styles.railBagButton}>
        <BagPulseIcon
          status={pulseStatus}
          context="rail"
          mode={mode}
          size={38}
        />
      </IconButton>
      <AppText variant="captionBold" tone="inverse">{BAG_IT_LABEL}</AppText>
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
  const { theme } = useTheme();
  const clipBounce = useAruMicroBounce();
  const handlePress = useCallback(() => {
    clipBounce.triggerBounce();
    onPress(item);
  }, [clipBounce, item, onPress]);

  return (
    <View style={styles.railItem}>
      <IconButton
        size={44}
        onPress={handlePress}
        disabled={busy}
        style={
          saved
            ? {
                backgroundColor: theme.colors.primary,
                borderColor: theme.colors.primary,
                borderWidth: 2,
              }
            : undefined
        }
      >
        <Reanimated.View style={clipBounce.animatedStyle}>
          <AruIcon name="clip" size={20} active={saved} theme="dark" />
        </Reanimated.View>
      </IconButton>
      <AppText variant="captionBold" tone="inverse" style={styles.railCountLabel} numberOfLines={1}>
        {clipActionLabel(saved)}
      </AppText>
    </View>
  );
});

const FeedCommentsAction = React.memo(function FeedCommentsAction({
  comments,
  onPress,
}: {
  comments: string;
  onPress: () => void;
}) {
  const commentsBounce = useAruMicroBounce();
  const handlePress = useCallback(() => {
    commentsBounce.triggerBounce();
    onPress();
  }, [commentsBounce, onPress]);

  return (
    <View style={styles.railItem}>
      <IconButton size={44} onPress={handlePress}>
        <Reanimated.View style={commentsBounce.animatedStyle}>
          <AruIcon name="comments-chat" size={20} theme="dark" />
        </Reanimated.View>
      </IconButton>
      <AppText
        variant="captionBold"
        tone="inverse"
        style={styles.railCountLabel}
        numberOfLines={1}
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
  onPatchBrand,
  onOpenBrand,
  onSaveLook,
  onThreadPress,
  onOpenComments,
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
        onPress={handleThreadActionPress}
      />

      <FeedBagAction item={item} />

      <FeedSaveLookAction
        item={item}
        saved={isSavedLook}
        busy={isSavingLook}
        onPress={onSaveLook}
      />

      <FeedCommentsAction comments={comments} onPress={handleCommentsPress} />

    </View>
  );
});

type FeedMetaOverlayProps = {
  itemId: string;
  mediaId?: string | null;
  handle: string;
  title: string;
  priceLabel: string | null;
  threadCount: number;
  feedPosition?: number;
  bottomClearance: number;
  visible: boolean;
  onBrandPress: () => void;
};

const FeedMetaOverlay = React.memo(function FeedMetaOverlay({
  itemId,
  mediaId,
  handle,
  title,
  priceLabel,
  threadCount,
  feedPosition,
  bottomClearance,
  visible,
  onBrandPress,
}: FeedMetaOverlayProps) {
  const { scheme } = useTheme();
  const isLightStage = scheme !== 'dark';

  return (
    <View
      style={[styles.meta, { paddingBottom: bottomClearance + tokens.spacing.sm, opacity: visible ? 1 : 0 }]}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      <LinearGradient
        pointerEvents="none"
        colors={
          isLightStage
            ? [tokens.scrim(0), tokens.scrim(0.5), tokens.scrim(0.86), tokens.scrim(0.86)]
            : [tokens.scrim(0), tokens.scrim(0.34), tokens.scrim(0.72), tokens.scrim(0.72)]
        }
        locations={[0, 0.16, 0.3, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.metaContent} pointerEvents="box-none">
        <AppText
          variant="subtitle"
          tone="inverse"
          numberOfLines={2}
          ellipsizeMode="tail"
          style={styles.metaTextShadow}
        >
          {title}
        </AppText>
        {priceLabel ? (
          <AppText variant="bodyBold" tone="inverse" numberOfLines={1} style={styles.metaTextShadow}>
            {priceLabel}
          </AppText>
        ) : null}
        {handle ? (
          <Pressable
            onPress={onBrandPress}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Open ${handle} catalog`}
            style={({ pressed }) => pressed && styles.metaHandlePressed}
          >
            <AppText
              variant="captionRegular"
              tone="inverse"
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[styles.metaTextShadow, styles.metaHandle]}
            >
              by {handle}
            </AppText>
          </Pressable>
        ) : null}
        <SocialProofPill
          itemId={itemId}
          mediaId={mediaId}
          threadCount={threadCount}
          sourceScreen="runway_feed"
          feedPosition={feedPosition}
          visible={visible}
        />
      </View>
    </View>
  );
});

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

export function RunwayFeedScreen() {
  useCommitCost('Runway');
  const flowKey = 'runway';
  React.useEffect(() => {
    navPerf.screenMounted(flowKey);
  }, []);

  React.useLayoutEffect(() => {
    navPerf.shellVisible(flowKey);
  }, []);

  React.useEffect(() => {
    navPerf.firstVisibleUi(flowKey);
  }, []);

  const { scheme, theme } = useTheme();
  const { status, user } = useAuth();
  const toast = useToast();
  const { refuseIfBrand } = useShopperOnlyAction();
  const requireAuth = useAuthAction();
  const unreadNotificationCount = useUnreadNotificationCount();
  const {
    insets,
    windowWidth,
    windowHeight,
    immersiveOverlayBottomClearance,
  } = useScreenChrome();
  const deferredWorkReady = useDeferredScreenWork();
  
  useAppStateListener([['market', 'feed'], ['market', 'sections']], 5 * 60 * 1000);

  const initialFeedChip = DEFAULT_MARKET_FILTER_CHIPS.find(chip => chip.id === (status === 'authenticated' ? 'discover' : 'explore'))!;
  const initialFeedCacheRef = useRef<ReturnType<typeof readMemoryCachedMarketFeed> | null | undefined>(undefined);
  if (initialFeedCacheRef.current === undefined) {
    initialFeedCacheRef.current = readMemoryCachedMarketFeed(buildFeedCacheIdentity({
      tag: initialFeedChip.tag ?? null,
      userId: status === 'authenticated' ? user?.id ?? null : null,
    }));
  }
  const initialFeedSnapshot = initialFeedCacheRef.current?.snapshot ?? null;
  
  const feedListRef = useRef<FlatList<FeedListEntry> | null>(null);
  const feedScrollY = useRef(new Animated.Value(0)).current;
  const handleFeedScroll = useMemo(
    () => Animated.event([{ nativeEvent: { contentOffset: { y: feedScrollY } } }], { useNativeDriver: true }),
    [feedScrollY],
  );
  const reduceMotion = useReduceMotion();
  const pageScaleEnabled = !reduceMotion && RUNWAY_PAGE_SCALE_MIN < 1;
  const initializedLoopKeyRef = useRef<string | null>(null);
  useEffect(() => startMarketSignalRuntime(), []);
  const [filterChips, setFilterChips] = useState<MarketFilterChip[]>(DEFAULT_MARKET_FILTER_CHIPS);
  const [selectedFilterId, setSelectedFilterId] = useState(initialFeedChip.id);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [measuredFeedViewportHeight, setFeedViewportHeight] = useState(0);
  const [commentsTarget, setCommentsTarget] = useState<{ collectionId: string; title: string } | null>(null);
  const commentsProgress = useRef(new Animated.Value(0)).current;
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
  const itemsRef = useRef<MarketItem[]>(items);
  const [collectionMediaMap, setCollectionMediaMap] = useState<Record<string, FeedViewerMedia[]>>({});
  const collectionMediaMapRef = useRef<Record<string, FeedViewerMedia[]>>({});
  const [threadStateByMedia, setThreadStateByMedia] = useState<Record<string, { threaded: boolean; count: number }>>({});
  const [savedLookByCollectionId, setSavedLookByCollectionId] = useState<Record<string, boolean>>({});
  const [savingLookByCollectionId, setSavingLookByCollectionId] = useState<Record<string, boolean>>({});
  const threadStateByMediaRef = useRef<Record<string, { threaded: boolean; count: number }>>({});
  const savedLookByCollectionIdRef = useRef<Record<string, boolean>>({});
  const lastSavedCheckKeyRef = useRef<string | null>(null);
  const savingLookByCollectionIdRef = useRef<Record<string, boolean>>({});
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
  const patchedBrandIds = usePatchedBrandIds();
  const [nextCursor, setNextCursor] = useState<string | null>(() => initialFeedSnapshot?.nextCursor ?? null);
  const [hasNextPage, setHasNextPage] = useState(() => initialFeedSnapshot?.hasNextPage ?? false);
  const [loading, setLoading] = useState(() => !initialFeedSnapshot);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isNetworkError, setIsNetworkError] = useState(false);
  const [hasLoadedFirstPage, setHasLoadedFirstPage] = useState(() => Boolean(initialFeedSnapshot));
  const hasLoadedFirstPageRef = useRef(Boolean(initialFeedSnapshot));


  const showBlockingLoader = loading && !hasLoadedFirstPage;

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
  useScreenArrival('tabs→runway');
  useSkeletonTiming(loading, 'tabs→runway');

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const skeletonOpacity = useRef(new Animated.Value(1)).current;
  const [isSkeletonFadingOut, setIsSkeletonFadingOut] = useState(false);

  useEffect(() => {
    if (!showBlockingLoader) {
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
    } else {
      skeletonOpacity.setValue(1);
    }
  }, [showBlockingLoader, skeletonOpacity]);

  const loadPatchedBrands = useCallback(async () => {
    if (status !== 'authenticated' || !user?.id || user?.type === 'BRAND') return;
    await hydratePatchStore(user.id);
  }, [status, user?.id, user?.type]);

  const fallbackPageHeight = useMemo(
    () => Math.max(1, (windowHeight || 0) + insets.top + insets.bottom),
    [insets.bottom, insets.top, windowHeight],
  );
  const measuredBasePageHeight = measuredFeedViewportHeight > 0 ? measuredFeedViewportHeight : fallbackPageHeight;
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
    () => `market-feed-${feedLoopEnabled ? 'loop' : 'linear'}-${activeTag ?? 'all'}`,
    [activeTag, feedLoopEnabled],
  );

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
    if (previousHeight <= 0 || previousHeight === pageHeight || feedActiveIndex <= 0) return;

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
    requestAnimationFrame(() => {
      feedScrollOffset = targetOffset;
      feedListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
    });
  }, [feedViewportReady, pageHeight]);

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

  useEffect(() => {
    if (status !== 'authenticated' || items.length === 0) return;
    for (const item of items) {
      if (!item.brandId) continue;
      seedBrandPatchStatus(item.brandId, Boolean(item.viewerState?.isPatched ?? item.isPatched));
    }
  }, [items, status]);

  useEffect(() => {
    if (!deferredWorkReady) return;
    void loadPatchedBrands();
  }, [deferredWorkReady, loadPatchedBrands]);

  useEffect(() => {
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
  }, [activePageIndex, items, pageHeight]);

  useEffect(() => {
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
  }, [activePageIndex, items]);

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
    devLog('HomeFeed', 'Filter change', { activeTag, oldIndex: activePageIndex, reason: 'activeTag changed' });
    setActivePageIndex(0);
    initializedLoopKeyRef.current = null;
    setCommentsTarget(null);
    setCollectionMediaMap({});
    collectionMediaMapRef.current = {};
    carouselIndexMap.clear();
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
  }, [activeTag]);

  const toErrorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong');
  const isLikelyNetworkError = (msg: string) => /network|timeout|failed to fetch|connection/i.test(msg);

  const loadFirstPage = useCallback(async () => {
    setError(null);
    setIsNetworkError(false);
    setCommentsTarget(null);

    const cacheIdentity = buildFeedCacheIdentity({
      tag: activeTag,
      userId: status === 'authenticated' ? user?.id ?? null : null,
    });
    const cached = await readCachedMarketFeed(cacheIdentity);
    const startedAt = Date.now();
    const wasColdLoad = !cached && !hasLoadedFirstPageRef.current;
    let didStartBackgroundRefresh = false;
    if (cached) {
      navPerf.mark('cache_hit', 'tabs→runway');
      const sortedCachedItems = sortFeedItemsForDisplay(cached.snapshot.items);
      devLog('HomeFeed', 'Cache applied', sortedCachedItems.slice(0, 5).map((item, idx) => ({
        index: idx,
        id: item.id,
        collectionId: item.collectionId,
        title: item.collectionTitle,
        brand: item.brandName,
        username: item.username,
        mediaUrl: item.media.url,
        mediaFileId: item.media.fileId,
        mediaType: item.media.type,
        validity: isValidMediaItem(item) ? 'valid' : 'invalid',
        isModernAdre: item.collectionTitle?.includes('Modern Ad') || false,
      })));
      setItems(sortedCachedItems);
      itemsRef.current = sortedCachedItems;
      setNextCursor(cached.snapshot.nextCursor);
      setHasNextPage(cached.snapshot.hasNextPage);
      hasLoadedFirstPageRef.current = true;
      setHasLoadedFirstPage(true);
      feedLoadDevLog('summary', {
        cacheHit: true,
        blockingSkeleton: false,
        fetchMs: 0,
        itemCount: sortedCachedItems.length,
      });
      if (cached.isFresh && feedRevalidatedThisSession) {
        setLoading(false);
        return;
      }
      setLoading(false);
      navPerf.mark('stale_ui_rendered', 'tabs→runway');
      navPerf.mark('background_refresh_started', 'tabs→runway');
      didStartBackgroundRefresh = true;
    } else {
      setLoading(!hasLoadedFirstPageRef.current);
      navPerf.mark('cache_miss', 'tabs→runway');
      if (wasColdLoad) navPerf.mark('cold_skeleton_rendered', 'tabs→runway');
      feedLoadDevLog('summary', {
        cacheHit: false,
        blockingSkeleton: wasColdLoad,
        fetchMs: 0,
        itemCount: 0,
      });
    }

    try {
      const res = await fetchMarketFeedPage({ cursor: null, tag: activeTag, counts: 'combined' });
      devLog('HomeFeed', 'API response', res.items.slice(0, 5).map((item, idx) => ({
        index: idx,
        id: item.id,
        collectionId: item.collectionId,
        title: item.collectionTitle,
        brand: item.brandName,
        username: item.username,
        mediaUrl: item.media.url,
        mediaFileId: item.media.fileId,
        mediaType: item.media.type,
        validity: isValidMediaItem(item) ? 'valid' : 'invalid',
        isModernAdre: item.collectionTitle?.includes('Modern Ad') || false,
      })));
      const sortedItems = sortFeedItemsForDisplay(res.items);
      devLog('HomeFeed', 'After sort', sortedItems.slice(0, 5).map((item, idx) => ({
        index: idx,
        id: item.id,
        title: item.collectionTitle,
        isModernAdre: item.collectionTitle?.includes('Modern Ad') || false,
      })));
      feedRevalidatedThisSession = true;
      const nextItems = reconcileFeedItems(itemsRef.current, sortedItems, feedActiveIndex);
      setItems(nextItems);
      setNextCursor(res.nextCursor ?? null);
      setHasNextPage(res.hasNextPage);
      hasLoadedFirstPageRef.current = true;
      setHasLoadedFirstPage(true);
      void writeCachedMarketFeed(cacheIdentity, {
        items: nextItems,
        nextCursor: res.nextCursor ?? null,
        hasNextPage: res.hasNextPage,
      }).catch((cacheError) => {
        feedLoadDevLog('cache-write-failed', {
          reason: cacheError instanceof Error ? cacheError.message : 'unknown',
        });
      });
      feedLoadDevLog('summary', {
        cacheHit: Boolean(cached),
        blockingSkeleton: wasColdLoad,
        fetchMs: Date.now() - startedAt,
        itemCount: sortedItems.length,
      });
    } catch (err) {
      if (!cached) {
        const message = toErrorMessage(err);
        setError(message);
        setIsNetworkError(isLikelyNetworkError(message));
      }
    } finally {
      setLoading(false);
      if (didStartBackgroundRefresh) {
        navPerf.mark('background_refresh_completed', 'tabs→runway');
      }
    }
  }, [activeTag, status, user?.id]);

  const hydrateCollectionMedia = useCallback(async (item: MarketItem | null | undefined) => {
    const collectionId = item?.collectionId?.trim();
    if (!collectionId) return;
    if (!item) return;
    const hasStrictFeedMedia = Boolean(
      (Array.isArray(item.mediaItems) && item.mediaItems.length > 0) || item.primaryMedia,
    );
    if (hasStrictFeedMedia) {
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
      pendingCollectionIdsRef.current.delete(collectionId);
    }
  }, []);

  useEffect(() => {
    if (!items.length) return;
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
  }, [activePageIndex, hydrateCollectionMedia, items]);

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
      if (!activeItem) return;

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

      void hydrateCollectionMedia(activeItem);
      if (adjacentItem) void hydrateCollectionMedia(adjacentItem);
      scrollDevLog('settled-work-complete', {
        activeIndex: nextIndex,
        hydratedCandidates: adjacentItem ? 2 : 1,
        deferredUntilIdle: true,
      });
    });
  }, [activeTag, feedLoopEnabled, hydrateCollectionMedia, items]);

  useEffect(() => {
    if (!items.length) return;
    const previousIndex = settledFromIndexRef.current;
    settledFromIndexRef.current = activePageIndex;
    scheduleSettledFeedWork(previousIndex, activePageIndex);
    return () => settledWorkRef.current?.cancel();
  }, [activePageIndex, items.length, scheduleSettledFeedWork]);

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

  const paintThreadState = useCallback(
    (mediaId: string, next: { threaded: boolean; count: number }) => {
      const current = threadStateByMediaRef.current[mediaId];
      if (current && current.threaded === next.threaded && current.count === next.count) return;
      threadStateByMediaRef.current = { ...threadStateByMediaRef.current, [mediaId]: next };
      setThreadStateByMedia((prev) => ({ ...prev, [mediaId]: next }));
    },
    [],
  );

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
      paintThreadState(mediaId, {
        threaded: entry.desired,
        count: Math.max(0, confirmed.count + (entry.desired ? 1 : -1)),
      });
      if (!entry.timer) void flushThreadIntent(mediaId);
    },
    [paintThreadState],
  );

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

  const handlePatchBrand = useCallback(
    (brandId?: string | null, brandName?: string | null) => {
      const normalizedBrandId = typeof brandId === 'string' ? brandId.trim() : '';
      if (!normalizedBrandId) return;

      requireAuth(
        async () => {
          const outcome = await toggleBrandPatch(normalizedBrandId);
          if (outcome.status === 'settled' && outcome.changed) {
            toast.success(`${outcome.patched ? 'Patched' : 'Unpatched'} ${brandName ?? 'brand'}`);
          } else if (outcome.status === 'failed') {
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
    carouselIndexMap.set(collectionId, nextIndex);
  }, []);

  const hideMetaOverlay = useCallback(() => {
    if (metaOverlayHideTimerRef.current) {
      clearTimeout(metaOverlayHideTimerRef.current);
      metaOverlayHideTimerRef.current = null;
    }
    setVisibleMetaCollectionId((current) => (current == null ? current : null));
  }, []);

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
          scrimColor={theme.colors.runwayStage}
          pageScaleEnabled={pageScaleEnabled}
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
              onPatchBrand={handlePatchBrand}
              onOpenBrand={handleOpenBrand}
              onSaveLook={handleSaveLook}
              onThreadPress={handleThreadPress}
              onOpenComments={openCommentsSheet}
            />
          }
          metaOverlay={
            <FeedMetaOverlay
              itemId={item.collectionId}
              mediaId={currentMediaId}
              handle={handle}
              title={item.collectionTitle}
              priceLabel={formatFeedPrice(item)}
              threadCount={threadCountRaw}
              feedPosition={entry.realIndex}
              bottomClearance={bottomClearance}
              visible={isMetaVisible}
              onBrandPress={() => handleOpenBrand(item.brandId, item.username)}
            />
          }
        />
      );
    },
    [
      activePageIndex,
      bottomClearance,
      canPatchBrands,
      collectionMediaMap,
      fallbackMediaByCollection,
      feedScrollY,
      handleCarouselIndexChange,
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
      toggleMetaOverlay,
      status,
      threadStateByMedia,
      user?.id,
      visibleMetaCollectionId,
    ],
  );

  const handleFeedScrollBeginDrag = useCallback(() => {
    scrollStartedAtRef.current = Date.now();
    hideMetaOverlay();
  }, [hideMetaOverlay]);

  const handleFeedMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const rawIndex = Math.max(
        0,
        Math.min(feedItems.length - 1, Math.round(e.nativeEvent.contentOffset.y / pageHeight)),
      );
      const previousIndex = activePageIndex;
      const measuredRealIndex = feedItems[rawIndex]?.realIndex ?? rawIndex;
      const jumpDistance = Math.abs(measuredRealIndex - previousIndex);
      const settleDurationMs = scrollStartedAtRef.current > 0
        ? Date.now() - scrollStartedAtRef.current
        : null;
      const latestViewableIndex = latestViewableIndexRef.current;
      feedScrollOffset = e.nativeEvent.contentOffset.y;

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
        contentOffsetY: e.nativeEvent.contentOffset.y,
        settleDurationMs,
        latestViewableIndex,
      });

      if (jumpDistance > 1 || latestViewableIndex !== measuredRealIndex || (settleDurationMs ?? 0) > 1200) {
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
          return;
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
          return;
        }

        const realIndex = feedItems[rawIndex]?.realIndex ?? 0;
        setActivePageIndex(Math.min(realIndex, items.length - 1));
        return;
      }

      settledFromIndexRef.current = previousIndex;
      feedActiveIndex = measuredRealIndex;
      setActivePageIndex(measuredRealIndex);
      if (measuredRealIndex >= items.length - FEED_PREFETCH_LEAD_PAGES && hasNextPage) {
        requestAnimationFrame(() => {
          void loadMore();
        });
      }
    },
    [activePageIndex, feedItems, feedLoopEnabled, feedLoopHeadOffset, hasNextPage, items.length, pageHeight],
  );

  const handleFeedScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const velocityY = e.nativeEvent.velocity?.y ?? 0;
      if (Math.abs(velocityY) > 0.05) return;
      handleFeedMomentumEnd(e);
    },
    [handleFeedMomentumEnd],
  );

  const getFeedItemLayout = useCallback(
    (_: ArrayLike<FeedListEntry> | null | undefined, index: number) => ({
      length: pageHeight,
      offset: pageHeight * index,
      index,
    }),
    [pageHeight],
  );

  const feedKeyExtractor = useCallback((entry: FeedListEntry) => entry.listKey, []);

  const handleScrollToIndexFailed = useCallback(({ index }: { index: number }) => {
    correctionCountRef.current += 1;
    scrollDevLog('vertical-correction', {
      reason: 'initial-index-recovery',
      correctionCount: correctionCountRef.current,
      currentIndex: feedActiveIndex,
      targetIndex: index,
      pageHeight,
    });
    requestAnimationFrame(() => {
      feedScrollOffset = index * pageHeight;
      feedListRef.current?.scrollToOffset({
        offset: index * pageHeight,
        animated: false,
      });
    });
  }, [pageHeight]);

  const loadMore = useCallback(async () => {
    if (!hasNextPage || !nextCursor || loading || refreshing || loadingMoreInFlightRef.current) return;
    loadingMoreInFlightRef.current = true;

    try {
      const res = await fetchMarketFeedPage({ cursor: nextCursor, tag: activeTag, counts: 'combined' });
      setItems((prev) => {
        const seenCollectionIds = new Set(prev.map((item) => item.collectionId));
        const nextItems = res.items.filter((item) => !seenCollectionIds.has(item.collectionId));
        return [...prev, ...nextItems];
      });
      setNextCursor(res.nextCursor ?? null);
      setHasNextPage(res.hasNextPage);
    } catch {
      // Best-effort pagination; keep current items.
    } finally {
      loadingMoreInFlightRef.current = false;
    }
  }, [activeTag, hasNextPage, loading, nextCursor, refreshing]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    setIsNetworkError(false);
    setCommentsTarget(null);

    try {
      const res = await fetchMarketFeedPage({ cursor: null, tag: activeTag, counts: 'combined' });
      const sortedItems = sortFeedItemsForDisplay(res.items);
      feedRevalidatedThisSession = true;
      setItems(sortedItems);
      setNextCursor(res.nextCursor ?? null);
      setHasNextPage(res.hasNextPage);
      hasLoadedFirstPageRef.current = true;
      setHasLoadedFirstPage(true);
      void writeCachedMarketFeed(buildFeedCacheIdentity({
        tag: activeTag,
        userId: status === 'authenticated' ? user?.id ?? null : null,
      }), {
        items: sortedItems,
        nextCursor: res.nextCursor ?? null,
        hasNextPage: res.hasNextPage,
      }).catch((cacheError) => {
        feedLoadDevLog('cache-write-failed', {
          reason: cacheError instanceof Error ? cacheError.message : 'unknown',
        });
      });
    } catch (err) {
      if (!hasLoadedFirstPageRef.current) {
        const message = toErrorMessage(err);
        setError(message);
        setIsNetworkError(isLikelyNetworkError(message));
      }
    } finally {
      setRefreshing(false);
    }
  }, [activeTag, items.length, status, user?.id]);

  const feedRefreshControl = useMemo(
    () => (
      <RefreshControl
        refreshing={refreshing}
        onRefresh={onRefresh}
        tintColor={theme.colors.primary}
        enabled={activePageIndex === 0}
      />
    ),
    [activePageIndex, onRefresh, refreshing, theme.colors.primary],
  );

  useEffect(() => {
    if (status === 'loading' && !hasLoadedFirstPageRef.current) return;
    loadFirstPage();
  }, [loadFirstPage, status]);

  useFocusEffect(
    useCallback(() => {
      if (consumeMarketFeedDirty()) {
        void onRefresh();
      }
      void loadPatchedBrands();
      setCommentsTarget(null);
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
    }, [feedItems.length, loadPatchedBrands, onRefresh, pageHeight]),
  );

  return (
    <SafeAreaView
      edges={[]}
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
                      styles.headerIconButton,
                      pressed && { backgroundColor: theme.colors.surfaceOverlay, opacity: 0.8 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Notifications"
                  >
                    <AppText variant="bodyBold" style={styles.headerEmoji}>🔔</AppText>
                    {unreadNotificationCount > 0 ? (
                      <View style={styles.headerBadge} pointerEvents="none">
                        <AppText variant="badgeLabel" tone="primary" style={styles.headerBadgeText}>
                          {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                        </AppText>
                      </View>
                    ) : null}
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
            <QueueBrandNotices enabled={status === 'authenticated' && isBrandAccount(user)} />
          </View>
        </>
      ) : null}

      {(showBlockingLoader || isSkeletonFadingOut) ? (
        <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 100, opacity: skeletonOpacity }]} pointerEvents={showBlockingLoader ? 'auto' : 'none'}>
          <FeedSkeleton pageHeight={pageHeight || fallbackPageHeight} topOffset={insets.top} bottomClearance={bottomClearance} />
        </Animated.View>
      ) : null}

      {/* Non-content states sit directly on the stage, which is a themed surface
          now, so they resolve ambient tokens like every other screen's do. */}
      {error && isNetworkError && !showBlockingLoader ? (
        <View style={styles.loadingWrap}>
          <NetworkErrorState onRetry={loadFirstPage} />
        </View>
      ) : error && !showBlockingLoader ? (
        <View style={styles.loadingWrap}>
          <ScreenState
            kind="server"
            title="Unable to load the runway"
            message={error}
            onAction={loadFirstPage}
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
          {!feedViewportReady ? (
            <FeedSkeleton pageHeight={fallbackPageHeight} topOffset={insets.top} bottomClearance={bottomClearance} />
          ) : (
          <RunwayFeedList
            ref={feedListRef}
            key={feedListKey}
            data={feedItems}
            keyExtractor={feedKeyExtractor}
            pagingEnabled
            getItemLayout={getFeedItemLayout}
            directionalLockEnabled
            nestedScrollEnabled={false}
            bounces={activePageIndex === 0}
            overScrollMode={activePageIndex === 0 ? 'auto' : 'never'}
            removeClippedSubviews={false}
            initialNumToRender={2}
            maxToRenderPerBatch={3}
            updateCellsBatchingPeriod={16}
            windowSize={5}
            initialScrollIndex={feedActiveIndex > 0 ? Math.min(feedActiveIndex, feedItems.length - 1) : undefined}
            scrollEnabled={!commentsTarget}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onScrollBeginDrag={handleFeedScrollBeginDrag}
            onScroll={handleFeedScroll}
            scrollEventThrottle={16}
            style={styles.feedList}
            viewabilityConfig={viewabilityConfigRef.current}
            onViewableItemsChanged={stableOnViewableItemsChangedRef.current}
            onScrollToIndexFailed={handleScrollToIndexFailed}
            onMomentumScrollEnd={handleFeedMomentumEnd}
            onScrollEndDrag={handleFeedScrollEndDrag}
            refreshControl={feedRefreshControl}
            renderItem={renderFeedItem}
          />
          )}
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
  headerBadge: {
    position: 'absolute',
    top: -tokens.spacing.xs,
    right: -tokens.spacing.xs,
    minWidth: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBadgeText: {
    textAlign: 'center',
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
    gap: 4,
  },
  railBagButton: {
    borderRadius: tokens.radius.md,
    overflow: 'visible',
  },
  railCountLabel: {
    width: 56,
    textAlign: 'center',
    textShadowColor: tokens.scrim(0.55),
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  meta: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 64,
    justifyContent: 'flex-end',
  },
  metaContent: {
    paddingLeft: 16,
    paddingRight: 72,
    gap: 3,
  },
  metaTextShadow: {
    textShadowColor: tokens.scrim(0.55),
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  metaHandle: {
    opacity: 0.86,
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
