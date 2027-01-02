import { warmDesignEditorMetadata } from '@/src/query/bootstrapQueries';
/**
 * Catalog Screen - Mobile
 * Brand catalog page with profile header, collections, reviews, and about tabs
 * Routes: /catalog (owner view) or /catalog/[brandId] (visitor view)
 * Rule 5: emoji-only markers | Rule 6: rounded-square avatars
 */

import React, { useCallback, useEffect, useMemo, useState, useRef, forwardRef, useImperativeHandle } from 'react';
import {
  AppState,
  BackHandler,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Redirect, router, useLocalSearchParams, useRoute } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { useBoundedForegroundRetry } from '@/src/query/foregroundRecovery';
import Animated, { useSharedValue, useAnimatedScrollHandler, runOnJS } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';

import { AruIcon } from '@/components/icons/AruIcon';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useAuth, useAuthSession } from '@/src/auth/AuthContext';
import { SignedInScreenGuard } from '@/src/auth/SignedInScreenGuard';
import {
  canManageCatalog,
  getActiveBrandId,
  isBrandOwner,
  isBrandAccount,
  isSelfIdentity,
  isUnprovisionedBrandPrincipal,
} from '@/src/auth/brandAccess';
import { brandApi, type BrandProfileDto, type CollectionDto } from '@/src/api/BrandApi';
import { ProfilePhotoViewApi } from '@/src/api/ProfilePhotoViewApi';
import { SavedItemsApi } from '@/src/api/SavedItemsApi';
import { OwnerCatalogMediaHeader } from '@/components/catalog/OwnerCatalogMediaHeader';
import { BrandProfileHeader, BrandProfileHeaderSkeleton, type BrandHeaderContactItem, type BrandHeaderStat } from '@/components/catalog/BrandProfileHeader';
import MobileProfileImageModal from '@/components/profile/ProfileImageModal';
import { Tabs } from '@/components/catalog/Tabs';
import { catalogCollectionsForGrid, CollectionsGrid } from '@/components/catalog/CollectionsGrid';
import { shouldCapGridHeight } from '@/components/catalog/InlineCardGrid';
import { VisibilityFilter } from '@/components/catalog/VisibilityFilter';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/src/toast/ToastContext';
import { BrandPatchUnavailableError, useBrandPatchStatus } from '@/src/hooks/useBrandPatchStatus';
import { useUnreadNotificationCount } from '@/src/realtime/notifications';
import { useResolvedImageUri } from '@/src/hooks/useResolvedImageUri';
import { resolveBannerImageSource, resolveProfileImageSource } from '@/src/utils/profileImage';
import { BrandShopTab } from '@/components/catalog/BrandShopTab';
import { VisitorShopTabs } from '@/components/catalog/VisitorShopTabs';
import { BrandReviewsTab } from '@/components/catalog/BrandReviewsTab';
import EmailVerificationNotice from '@/components/auth/EmailVerificationNotice';
import { getBrandBadges, resolveStoreTabAvailability } from '@/components/catalog/ProfileBadge';
import { resolveCatalogVerificationBadges } from '@/src/utils/catalogVerificationBadge';
import { catalogMeasurementScope, catalogPageHeights, catalogMinimumVisiblePagerHeight, recordCatalogPageHeight, catalogPagePlaceholderHeight, catalogPagerHeight, catalogPagerIndex, catalogRestorableOffset, catalogEmptyTitle, type CatalogPageMeasurements } from '@/src/features/catalog/catalogPagerLayout';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { AppConfirmDialog } from '@/components/ui/AppConfirmDialog';
import { AppActionSheet, type AppActionSheetOption } from '@/components/ui/AppActionSheet';
import { AppFloatingMenu, getProfileMenuWidth, type FloatingMenuOption } from '@/components/ui/AppFloatingMenu';
import { AppQrSheet } from '@/components/ui/AppQrSheet';
import { BrandSwitcherSheet } from '@/components/brand/BrandSwitcherSheet';
import {
  pickDesignEditorMediaAssets,
  stageDesignEditorAssetBundle,
  type DesignEditorMediaSource,
} from '@/src/features/design-editor/designEditorMediaFlow';
import {
  readDesignEditorBackgroundTasks,
  removeDesignEditorBackgroundTask,
  subscribeDesignEditorBackgroundTasks,
  touchDesignEditorBackgroundTask,
  type DesignEditorBackgroundTask,
} from '@/src/features/design-editor/designEditorBackgroundTasks';
import { tokens } from '@/src/styles/tokens';
import { countCatalogTaskBucket, filterCatalogServerItems, latestCatalogTasks, resolveCatalogTaskBucket } from '@/src/utils/catalogTaskStatus';
import { CLIP_REMOVED_TOAST } from '@/src/constants/clipping';
import { catalogDevLog } from '@/src/features/feed/utils/feedDiagnostics';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { formatCount } from '@/src/utils/formatCount';
import { env } from '@/src/config/env';
import { routeForDesignTarget } from '@/src/utils/mobileRouting';
import { backOrNavigate, drillDownPush, topLevelNavigate } from '@/src/utils/mobileNavigation';
import { perfMark } from '@/src/utils/perf';
import { navPerf } from '@/src/utils/navPerf';
import { useCommitCost } from '@/src/perf/commitCost';
import { useScreenArrival } from '@/src/perf/usePerfStages';
import {
  refreshBrandCollectionsQuery,
  refreshBrandDraftsQuery,
  useBrandCollectionsQuery,
  useBrandDraftsQuery,
  useBrandInReviewQuery,
  useBrandNeedsAttentionQuery,
  useOwnerCollectionsQuery,
  useBrandProfileQuery,
} from '@/src/query/catalogQueries';
import { WIEZ_SAVED_STATUS_STALE_TIME_MS } from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';
import { refreshCatalogQueries } from '@/src/query/catalogFreshness';
import { isSessionReadDenied, warmReadDisposition } from '@/src/query/warmReadPolicy';
import { readWarmScreenUiState, writeWarmScreenUiState } from '@/src/state/screenWarmState';
import { useDeferredScreenWork } from '@/src/hooks/useDeferredScreenWork';
import { useStoreSetupStatus } from '@/src/hooks/useStoreSetupStatus';

// Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬
// Types
// Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

type TabType = 'Collections' | 'Shop' | 'Reviews';
type VisibilityType = 'Public' | 'Private' | 'Drafts' | 'In Review' | 'Changes Requested' | 'Rejected' | 'Needs Attention';
type CatalogUiLifetimeState = {
  activeTab: TabType;
  visibilityFilter: VisibilityType;
  // Outer vertical scroll offset, preserved so a warm return restores the exact
  // reading position (not just the active tab/filter). UI-only lifetime state.
  scrollY?: number;
};
const TAB_ORDER: TabType[] = ['Collections', 'Shop', 'Reviews'];
const REVIEW_VISIBILITY_STATUS: Partial<Record<VisibilityType, 'IN_REVIEW' | 'CHANGES_REQUESTED' | 'REJECTED'>> = {
  'In Review': 'IN_REVIEW',
  'Changes Requested': 'CHANGES_REQUESTED',
  Rejected: 'REJECTED',
};
const BRAND_COLLECTIONS_QUERY_ROOT = ['brand', 'collections'] as const;
// Stable identity for "no data yet" — a fresh `?? []` per render makes every
// downstream memo/effect dependency churn, which can loop setState effects
// (Maximum update depth) whenever queries are still loading or failing.
const EMPTY_COLLECTIONS: CollectionDto[] = [];

function removeCollectionFromList(items: CollectionDto[] | undefined, collectionId: string) {
  if (!Array.isArray(items)) return items;
  const next = items.filter((collection) => collection.id !== collectionId);
  return next.length === items.length ? items : next;
}

function readMetricNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function readContactValue(value: unknown): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function buildProfileUrlFromConfig(brandId: string | null, username?: string | null): string | null {
  if (!brandId) return null;

  const baseUrl = env.webAppUrl.trim().replace(/\/+$/, '');
  if (!baseUrl) return null;

  if (!__DEV__ && /(?:localhost|127\.0\.0\.1)/i.test(baseUrl)) {
    return null;
  }

  const cleanUsername = username?.trim();
  const path = cleanUsername
    ? `/u/${encodeURIComponent(cleanUsername)}`
    : `/profile/${encodeURIComponent(brandId)}`;

  return `${baseUrl}${path}`;
}

/** Extract `/u/:username` from backend public profile / QR / share URLs. */
function extractUsernameFromProfileUrl(url?: string | null): string | null {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw) return null;
  try {
    const path = raw.includes('://') ? new URL(raw).pathname : raw.startsWith('/') ? raw : `/${raw}`;
    const match = path.match(/\/u\/([^/?#]+)/i);
    if (!match?.[1]) return null;
    return decodeURIComponent(match[1]).replace(/^@+/, '').trim() || null;
  } catch {
    const match = raw.match(/\/u\/([^/?#]+)/i);
    if (!match?.[1]) return null;
    try {
      return decodeURIComponent(match[1]).replace(/^@+/, '').trim() || null;
    } catch {
      return match[1].replace(/^@+/, '').trim() || null;
    }
  }
}

function resolveCatalogBrandUsername(profile: {
  username?: string | null;
  publicProfileUrl?: string | null;
  qrTargetUrl?: string | null;
  shareUrl?: string | null;
} | null | undefined): string {
  const direct = profile?.username?.trim().replace(/^@+/, '') || '';
  if (direct) return direct;
  return (
    extractUsernameFromProfileUrl(profile?.publicProfileUrl) ||
    extractUsernameFromProfileUrl(profile?.shareUrl) ||
    extractUsernameFromProfileUrl(profile?.qrTargetUrl) ||
    ''
  );
}

function resolveCatalogBrandDisplayName(profile: {
  brandFullName?: string | null;
  username?: string | null;
  publicProfileUrl?: string | null;
  qrTargetUrl?: string | null;
  shareUrl?: string | null;
} | null | undefined): string {
  const fullName = profile?.brandFullName?.trim() || '';
  if (fullName) return fullName;
  const username = resolveCatalogBrandUsername(profile);
  if (username) return username;
  return 'Brand';
}

function resolveCatalogBrandLocation(profile: {
  location?: string | null;
  brandCity?: string | null;
  brandState?: string | null;
  brandCountry?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
} | null | undefined): string | undefined {
  const direct = profile?.location?.trim();
  if (direct) return direct;
  const joined = [
    profile?.brandCity ?? profile?.city,
    profile?.brandState ?? profile?.state,
    profile?.brandCountry ?? profile?.country,
  ]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(', ');
  return joined || undefined;
}

function resolveCatalogBrandTags(profile: {
  brandTags?: string[] | null;
  tags?: string[] | null;
  hashtags?: string[] | null;
} | null | undefined): string[] {
  const raw =
    Array.isArray(profile?.brandTags) && profile.brandTags.length > 0
      ? profile.brandTags
      : Array.isArray((profile as { tags?: string[] } | null | undefined)?.tags)
        ? (profile as { tags?: string[] }).tags!
        : Array.isArray((profile as { hashtags?: string[] } | null | undefined)?.hashtags)
          ? (profile as { hashtags?: string[] }).hashtags!
          : [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const entry of raw) {
    const tag = String(entry ?? '')
      .trim()
      .replace(/^#+/, '');
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

function buildCatalogUiStateKey(targetBrandId: string, isOwner: boolean) {
  return `catalog:${isOwner ? 'owner' : 'visitor'}:${targetBrandId}`;
}

function firstRouteParam(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * A held profile may be shown for this target only when it IS this target.
 *
 * The catalogue screen is one component for `/catalog` and `/catalog/[brandId]`.
 * Its `profile` state survives a param change, and the queries then follow
 * `profile.id`. That is how another brand's catalogue stayed on screen after
 * the route had already moved on.
 */
function profileIsForTarget(
  candidate: BrandProfileDto | null | undefined,
  targetBrandId: string | null,
  user: Parameters<typeof isSelfIdentity>[0],
): boolean {
  if (!candidate?.id) return false;
  if (!targetBrandId) return isSelfIdentity(user, candidate.id);
  if (candidate.id === targetBrandId) return true;
  return isSelfIdentity(user, candidate.id) && isSelfIdentity(user, targetBrandId);
}

function CatalogLoadingSkeleton({ bottomPadding }: { bottomPadding: number }) {
  const { theme } = useTheme();

  return (
    <ScrollView
      style={styles.scrollView}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        styles.skeletonScrollContent,
        { paddingBottom: bottomPadding + tokens.spacing.xl },
      ]}
    >
      <BrandProfileHeaderSkeleton />

      <View style={styles.skeletonTabsRow}>
        <Skeleton width={72} height={32} borderRadius={tokens.radius.full} />
        <Skeleton width={64} height={32} borderRadius={tokens.radius.full} />
        <Skeleton width={72} height={32} borderRadius={tokens.radius.full} />
      </View>

      <View style={styles.skeletonGrid}>
        {Array.from({ length: 6 }).map((_, index) => (
          <View key={index} style={[styles.skeletonCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <Skeleton width="100%" height={180} borderRadius={tokens.radius.lg} />
            <Skeleton width="72%" height={14} borderRadius={tokens.radius.sm} style={styles.skeletonCardTitle} />
            <Skeleton width="48%" height={12} borderRadius={tokens.radius.sm} />
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

// Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬
// Empty States
// Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

const EmptyCollections = ({ isOwner, visibility }: { isOwner: boolean; visibility: VisibilityType }) => (
  <View style={styles.emptyState}>
    <AppText variant="subtitle" tone="muted" style={styles.emptyTitle}>
      {catalogEmptyTitle(visibility, isOwner)}
    </AppText>
  </View>
);

/**
 * What the owner sees on the Shop tab before their store exists.
 *
 * Store setup is itself gated on a verified email, so this states which step is
 * actually next instead of sending the brand to a screen that will turn them
 * away.
 */
const StoreSetupRequiredNotice = ({
  emailVerified,
  onStartSetup,
}: {
  emailVerified: boolean;
  onStartSetup: () => void;
}) => (
  <View style={styles.emptyState}>
    <AruIcon name="market" size={38} />
    <AppText variant="subtitle" style={styles.emptyTitle}>
      {emailVerified ? 'Your store is not set up yet' : 'Verify your email to open a store'}
    </AppText>
    <AppText variant="bodyRegular" tone="muted" style={styles.emptySubtitle}>
      {emailVerified
        ? 'Set up your store to list products, take orders, and get paid. Your Shop tab goes live the moment setup is complete.'
        : 'Confirm the link we sent to your email address, then come back to set up your store.'}
    </AppText>
    {emailVerified ? (
      <Button title="Set up my store" variant="brand" onPress={onStartSetup} size="md" style={styles.emptyButton} />
    ) : null}
  </View>
);

// Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬
// Main Component
// Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

const CreateMenuWrapper = forwardRef<{ open: (e?: any) => void }, { options: FloatingMenuOption[], anchorRef: React.RefObject<any>, width?: number, clearTrigger?:boolean, onOpened?:()=>void }>((props, ref) => {
  const [open, setOpen] = useState(false);
  const [metrics, setMetrics] = useState<{ pageX: number; pageY: number; width: number; height: number } | null>(null);

  useImperativeHandle(ref, () => ({
    open: (e?: any) => {
      const touch=e?.nativeEvent;
      const fallback=touch && Number.isFinite(touch.pageX) && Number.isFinite(touch.pageY)
        ? {pageX:touch.pageX-(Number.isFinite(touch.locationX)?touch.locationX:20),pageY:touch.pageY-(Number.isFinite(touch.locationY)?touch.locationY:20),width:40,height:40} : null;
      if (props.anchorRef?.current) {
        props.anchorRef.current.measureInWindow((x: number, y: number, w: number, h: number) => {
          if (w > 0 && h > 0) {
            setMetrics({ pageX: x, pageY: y, width: w, height: h });
          } else { setMetrics(fallback); }
          setOpen(true);
        });
      } else {
        setMetrics(fallback);
        setOpen(true);
      }
    }
  }));

  useEffect(()=>{
    if(!open || !props.onOpened) return;
    let second:number|null=null;
    const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>props.onOpened?.());});
    return ()=>{cancelAnimationFrame(first);if(second!==null)cancelAnimationFrame(second);};
  },[open,props.onOpened]);
  return (
    <AppFloatingMenu
      visible={open}
      clearTrigger={props.clearTrigger}
      anchorRef={props.anchorRef}
      anchorMetrics={metrics}
      options={props.options}
      width={props.width}
      onClose={() => setOpen(false)}
    />
  );
});

export default function CatalogScreen({ standaloneVisitor = false }: { standaloneVisitor?: boolean } = {}) {
  const routeName = useRoute().name;
  const ownerCatalogRoot = !standaloneVisitor && routeName !== '[brandId]';
  const { status, sessionSettled, userId } = useAuthSession();
  if (ownerCatalogRoot) {
    return (
      <SignedInScreenGuard>
        <OwnerCatalog />
      </SignedInScreenGuard>
    );
  }
  if (status === 'loading' || (status === 'authenticated' && !sessionSettled)) return null;
  return <CatalogScreenContent key={userId} />;
}

function OwnerCatalog() {
  const { user } = useAuth();
  if (!isBrandAccount(user)) return <Redirect href="/(tabs)/me" />;
  return <CatalogScreenContent key={getActiveBrandId(user) ?? user?.id} />;
}

function CatalogScreenContent() {
  useCommitCost('Catalog');
  /*
    T3 on a REVISIT, which is the only kind of visit this screen usually gets.

    `navPerf.screenMounted` below sits in a `[]` effect, and this tab is kept
    alive by `freezeOnBlur` with `detachInactiveScreens={false}` — so after the
    first open that effect never runs again and T3 could not fire at all. Every
    `tabs→catalog` flow in the 2026-10-09 capture reported `mounted=no` with
    `requests=0`, which reads as "the navigation never happened" and is not what
    it meant: the screen was arriving and the instrument could not see it. A
    missing probe and a failed navigation are opposite diagnoses, so the probe
    exists now rather than the ambiguity being left in place.
  */
  useScreenArrival('tabs→catalog');
  const flowKey = 'catalog';
  // Phase 1 instrumentation
  React.useEffect(() => {
    navPerf.screenMounted(flowKey);
  }, []);

  React.useLayoutEffect(() => {
    navPerf.shellVisible(flowKey);
  }, []);

  React.useEffect(() => {
    navPerf.firstVisibleUi(flowKey);
  }, []);

  /*
    This screen's own route, not the app's URL. `usePathname` re-rendered the
    whole Catalogue on every navigation anywhere in the app — harmless while
    hidden tabs were frozen, a full render per press once they are not. The
    route name says the same thing: `[brandId].tsx` re-exports this screen, so
    `index` is the owner's root and `[brandId]` is a visitor.
  */
  const routeName = useRoute().name;
  const {
    brandId: routeBrandIdParam,
    tab: routeTabParam,
    visibility: routeVisibilityParam,
    productId: routeProductIdParam,
    highlightDesign: routeHighlightDesignParam,
  } = useLocalSearchParams<{
    brandId?: string | string[];
    tab?: string | string[];
    visibility?: string | string[];
    productId?: string | string[];
    /** A notification's design: ringed on its shelf until the brand interacts. */
    highlightDesign?: string | string[];
  }>();
  /*
    `/catalog` is the owner's root. A `brandId` search param left over from
    `/catalog/[brandId]` must not keep that root in visitor mode — expo-router
    can hand the same component a param array, and `isSelfIdentity` rejects
    anything that is not a string, which rendered the owner as a visitor.
  */
  const onOwnerCatalogRoot = routeName === 'index';
  const routeBrandId = onOwnerCatalogRoot ? undefined : firstRouteParam(routeBrandIdParam) || undefined;
  const { theme, scheme } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { standardScreenBottomPadding } = useScreenChrome();
  const deferredWorkReady = useDeferredScreenWork();
  const { user } = useAuth();
  // Latest user, readable from callbacks that must not be rebuilt when it
  // changes. See the note at the `updateUser` call in `fetchProfile`.
  const userRef = useRef(user);
  userRef.current = user;
  const { status, userId, userType, userEmailVerified, updateUser } = useAuthSession();
  const toast = useToast();
  const queryClient = useQueryClient();
  const unreadNotificationCount = useUnreadNotificationCount();
  const isDark = scheme === 'dark';
  const activeBrandId = getActiveBrandId(user);
  // Identity by the whole set of ids that mean "me", not by one `===`.
  //
  // `/catalog/[brandId]` is reachable with either the brand id or the owner
  // user id depending on which the originating row carried — the Runway pushes
  // whatever `handleOpenBrand` received. Comparing only against
  // `getActiveBrandId` made "open my own card from the feed" render the owner
  // their own catalogue as a visitor: no owner controls, no drafts, no edit.
  // `isSelfIdentity` accepts any of the account's ids. `canManageCatalog` still
  // supplies the permission half, unchanged.
  const viewingSelf = !routeBrandId || isSelfIdentity(user, routeBrandId);
  // A brand account is the owner of their own catalogue even before
  // `activeBrandId` has been written onto the session — but that is the ONLY
  // extra case. `isBrandAccount` cannot be the permission here: it is true for
  // any active membership regardless of role, so it would hand owner controls
  // to a VIEWER or SUPPORT_AGENT staff member on a brand they cannot write to.
  // `isUnprovisionedBrandPrincipal` is narrow — no memberships, so no role to
  // respect. Once any membership exists, CATALOG_WRITE_ROLES governs again.
  const isOwner = Boolean(
    status === 'authenticated' && viewingSelf && (canManageCatalog(user) || isUnprovisionedBrandPrincipal(user)),
  );
  const { isSetupComplete: storeSetupComplete } = useStoreSetupStatus();
  const targetBrandId = routeBrandId || (onOwnerCatalogRoot ? activeBrandId || userId : null);
  const profileViewerScope = JSON.stringify([userId ?? null, isOwner, activeBrandId ?? null]);
  const catalogUiStateKey = targetBrandId
    ? `${buildCatalogUiStateKey(targetBrandId, isOwner)}:${profileViewerScope}`
    : null;
  const initialCatalogUiStateRef = useRef<CatalogUiLifetimeState | null>(
    catalogUiStateKey ? readWarmScreenUiState<CatalogUiLifetimeState>(catalogUiStateKey) : null,
  );
  const lastCatalogUiStateKeyRef = useRef<string | null>(catalogUiStateKey);
  const skipNextCatalogUiPersistRef = useRef(false);

  const routeTab = Array.isArray(routeTabParam) ? routeTabParam[0] : routeTabParam;
  const routeVisibility = Array.isArray(routeVisibilityParam) ? routeVisibilityParam[0] : routeVisibilityParam;
  const routeProductId = Array.isArray(routeProductIdParam) ? routeProductIdParam[0] : routeProductIdParam;
  const routeHighlightDesign = Array.isArray(routeHighlightDesignParam)
    ? routeHighlightDesignParam[0]
    : routeHighlightDesignParam;
  const normalizeTab = (value?: string): TabType => {
    const key = String(value ?? '').trim().toLowerCase();
    if (key === 'shop' || key === 'store') return 'Shop';
    if (key === 'reviews') return 'Reviews';
    return 'Collections';
  };
  const normalizeVisibility = (value?: string): VisibilityType => {
    const key = String(value ?? '').trim().toLowerCase();
    if (key === 'private') return 'Private';
    if (key === 'drafts' || key === 'draft') return 'Drafts';
    if (key === 'in review' || key === 'in_review' || key === 'in-review') return 'In Review';
    // Changes Requested merged into Needs Attention. Existing deep links,
    // notifications and persisted UI state still carry the old value, so it
    // normalizes onto the surviving bucket rather than silently falling through
    // to Public and stranding the owner on the wrong tab.
    if (
      key === 'changes requested' ||
      key === 'changes_requested' ||
      key === 'changes-requested' ||
      key === 'needs attention' ||
      key === 'needs_attention' ||
      key === 'needs-attention'
    ) {
      return 'Needs Attention';
    }
    if (key === 'rejected') return 'Rejected';
    return 'Public';
  };

  // State
  const [profile, setProfile] = useState<BrandProfileDto | null>(null);
  const profileRef = useRef<BrandProfileDto | null>(null);
  const heldProfileScope = useRef<string | null>(null);
  const catalogInitialSurfaceMarkedRef = useRef(false);
  const catalogBackgroundRefreshActiveRef = useRef(false);
  // No focus flag in state. One lived here and was passed to the two
  // bucket queries, which ignore it — while setting it re-rendered the whole
  // Catalogue on every blur and focus: 37-110ms on presses that only passed
  // through this tab (`Catalog:self=109.6ms` on tabs→market, 2026-10-19).
  const [designBackgroundTasks, setDesignBackgroundTasks] = useState<DesignEditorBackgroundTask[]>(
    () => readDesignEditorBackgroundTasks(userId),
  );
  const designBackgroundTasksRef = useRef(designBackgroundTasks);
  designBackgroundTasksRef.current = designBackgroundTasks;
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [containerWidth, setContainerWidth] = useState(windowWidth);

  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);

  const [visualActiveTab, setVisualActiveTab] = useState<TabType>(() =>
    routeTab ? normalizeTab(routeTab) : initialCatalogUiStateRef.current?.activeTab ?? 'Collections',
  );
  const [dataActiveTab, setDataActiveTab] = useState<TabType>(visualActiveTab);
  const [isTabTransitioning, setIsTabTransitioning] = useState(false);
  const [requestedVisibilityFilter, setVisibilityFilter] = useState<VisibilityType>(() =>
    routeVisibility ? normalizeVisibility(routeVisibility) : initialCatalogUiStateRef.current?.visibilityFilter ?? 'Public',
  );
  const visibilityFilter = isOwner ? requestedVisibilityFilter : 'Public';
  const [draftDeleteTarget, setDraftDeleteTarget] = useState<CollectionDto | null>(null);
  const [draftDeletePhrase, setDraftDeletePhrase] = useState('');
  const [draftDeleteBusy, setDraftDeleteBusy] = useState(false);
  const [savedCatalogById, setSavedCatalogById] = useState<Record<string, boolean>>({});
  const [savingCatalogById, setSavingCatalogById] = useState<Record<string, boolean>>({});
  const [shareActionsOpen, setShareActionsOpen] = useState(false);
  const createAnchorRef = useRef<View | null>(null);
  const [brandQrOpen, setBrandQrOpen] = useState(false);
  const measurementScope = catalogMeasurementScope(targetBrandId, profileViewerScope, containerWidth);
  const measurementScopeRef = useRef(measurementScope);
  measurementScopeRef.current = measurementScope;
  const [pageMeasurements, setPageMeasurements] = useState<CatalogPageMeasurements>(() => ({scope: measurementScope, values: {}}));
  const tabHeights = catalogPageHeights(pageMeasurements, measurementScope);
  const tabPagerRef = useRef<Animated.ScrollView>(null);
  const outerScrollRef = useRef<ScrollView>(null);
  const scrollYRef = useRef<number>(initialCatalogUiStateRef.current?.scrollY ?? 0);
  const hasRestoredScrollRef = useRef(false);
  const restoreTargetRef = useRef(initialCatalogUiStateRef.current?.scrollY ?? 0);
  const [outerViewportHeight, setOuterViewportHeight] = useState(0);
  const [outerContentHeight, setOuterContentHeight] = useState(0);
  const [pagerLayoutScope, setPagerLayoutScope] = useState('');
  const restoreFrameRef = useRef<number | null>(null);
  const cancelPendingRestore = useCallback(() => {
    if (restoreFrameRef.current !== null) cancelAnimationFrame(restoreFrameRef.current);
    restoreFrameRef.current = null;
    hasRestoredScrollRef.current = true;
  }, []);
  const isProgrammaticScrollRef = useRef(false);
  const programmaticScrollTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeTabRef = useRef(visualActiveTab);
  const visibilityFilterRef = useRef(visibilityFilter);
  const lastPagerScopeRef = useRef('');
  const lastPagerIndexRef = useRef(TAB_ORDER.indexOf(visualActiveTab));

  /*
    The card a notification pointed at (owner, Nov 2026).

    "Your design was approved" lands here on the Public (or Private) shelf;
    the brand should SEE which card the notice was about, not just a shelf.
    The card blinks (HighlightRing) and is scrolled into view — the page to
    the tabs, and the capped grid to the card's row — until the brand
    touches the screen or leaves the Catalogue. The param is consumed so a
    later visit does not light it up again.
  */
  const [highlightedDesignId, setHighlightedDesignId] = useState<string | null>(null);
  const [tabsY, setTabsY] = useState<number | null>(null);
  const tabsHeightRef = useRef(44);
  const transitionOriginKeyRef = useRef<string | null>(null);
  const previousMeasuredPageRef = useRef<{scope:string; height:number} | null>(null);
  const [viewportHold,setViewportHold]=useState<{scope:string; height:number}|null>(null);
  useEffect(() => {
    if (!routeHighlightDesign) return;
    setHighlightedDesignId(routeHighlightDesign);
    // The notice decides where the page sits, not the last saved position.
    cancelPendingRestore();
    router.setParams({ highlightDesign: undefined } as never);
  }, [routeHighlightDesign, cancelPendingRestore]);
  useEffect(() => {
    if (!highlightedDesignId || tabsY === null) return;
    const frame = requestAnimationFrame(() => {
      outerScrollRef.current?.scrollTo({ y: Math.max(0, tabsY - tokens.spacing.sm), animated: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [highlightedDesignId, tabsY]);
  const clearHighlight = useCallback(() => {
    setHighlightedDesignId((current) => (current === null ? current : null));
  }, []);
  const handleTabsLayout = useCallback((event: LayoutChangeEvent) => {
    const y = Math.round(event.nativeEvent.layout.y);
    tabsHeightRef.current = Math.max(0, Math.round(event.nativeEvent.layout.height));
    setTabsY((current) => (current === y ? current : y));
  }, []);
  useFocusEffect(useCallback(() => () => setHighlightedDesignId(null), []));

  useEffect(() => {
    activeTabRef.current = visualActiveTab;
  }, [visualActiveTab]);

  visibilityFilterRef.current = visibilityFilter;

  const completedTaskRefreshKeyRef = useRef<string | null>(null);
  const tabSwipeProgress = useSharedValue(TAB_ORDER.indexOf(visualActiveTab));
  const pagerRoundedIndex = useSharedValue(TAB_ORDER.indexOf(visualActiveTab));

  const estimatedPagerHeight = Math.max(360, Math.round(windowHeight * 0.6));
  const visualTabKey = visualActiveTab === 'Collections' ? `Collections:${visibilityFilter}` : visualActiveTab;
  const previousHeight=previousMeasuredPageRef.current?.scope === measurementScope ? previousMeasuredPageRef.current.height : undefined;
  if (tabHeights[visualTabKey] !== undefined) previousMeasuredPageRef.current={scope:measurementScope,height:tabHeights[visualTabKey]};
  const sourceHeight = (transitionOriginKeyRef.current ? tabHeights[transitionOriginKeyRef.current] : undefined) ?? previousHeight;
  const minVisibleHeight=viewportHold?.scope === measurementScope ? viewportHold.height : 0;
  const unmeasuredPageMinHeight = (key: string) => catalogPagePlaceholderHeight(tabHeights[key], sourceHeight ?? estimatedPagerHeight);
  const activeTabPagerHeight = catalogPagerHeight(tabHeights[visualTabKey], sourceHeight, estimatedPagerHeight, isTabTransitioning, minVisibleHeight);
  const holdVisiblePager = useCallback(() => {
    setViewportHold({scope:measurementScope,height:catalogMinimumVisiblePagerHeight({
      viewportHeight:outerViewportHeight || windowHeight,
      pageTop:(tabsY ?? 0) + tabsHeightRef.current,
      scrollOffset:scrollYRef.current,
      endInset:standardScreenBottomPadding + tokens.spacing.xl,
    })});
  }, [measurementScope,outerViewportHeight,windowHeight,tabsY,standardScreenBottomPadding]);
  const handleVisibilityChange=useCallback((next:VisibilityType) => {
    if (next === visibilityFilterRef.current) return;
    cancelPendingRestore();
    holdVisiblePager();
    visibilityFilterRef.current=next;
    setVisibilityFilter(next);
  }, [cancelPendingRestore,holdVisiblePager]);

  const [mountedTabs, setMountedTabs] = useState<Set<TabType>>(
    () => new Set<TabType>(routeProductId ? ['Collections', 'Shop'] : [visualActiveTab]),
  );

  useEffect(() => {
    setMountedTabs((current) => {
      if (current.has(dataActiveTab)) return current;
      const next = new Set(current);
      next.add(dataActiveTab);
      return next;
    });
  }, [dataActiveTab]);

  useEffect(() => {
    if (routeProductId) {
      setMountedTabs((current) => {
        if (current.has('Shop')) return current;
        const next = new Set(current);
        next.add('Shop');
        return next;
      });
    }
  }, [routeProductId]);

  useEffect(() => {
    navPerf.screenMounted('tabs→catalog');
    navPerf.shellVisible('tabs→catalog');
    navPerf.firstVisibleUi('tabs→catalog');
  }, []);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  // Patching is a REGULAR-user-only action. The backend `patches/check` endpoint
  // is guarded by UserTypeGuard(REGULAR) and 403s for BRAND/owner/guest viewers,
  // which surfaced as a runtime "Endpoint requires user type REGULAR" error.
  // Only call it when the current viewer is an authenticated REGULAR user who is
  // not the owner of this brand.
  const patchEnabled = Boolean(
    deferredWorkReady && !isOwner && status === 'authenticated' && userType === 'REGULAR' && targetBrandId,
  );

  const getCollectionOwnerId = useCallback(
    (sourceProfile?: BrandProfileDto | null) => {
      if (profileIsForTarget(sourceProfile, targetBrandId, user)) return sourceProfile?.id ?? null;
      if (heldProfileScope.current === profileViewerScope && profileIsForTarget(profileRef.current, targetBrandId, user)) return profileRef.current?.id ?? null;
      return isOwner ? userId : targetBrandId;
    },
    [isOwner, profileViewerScope, targetBrandId, user, userId],
  );

  const profileQuery = useBrandProfileQuery(targetBrandId, { enabled: Boolean(targetBrandId), viewerScope: profileViewerScope });
  const profileDenied = isSessionReadDenied(profileQuery.error);
  const queriedProfile = profileDenied ? null : profileQuery.data ?? null;
  const heldProfile = heldProfileScope.current === profileViewerScope && profileIsForTarget(profile, targetBrandId, user)
    ? profile : null;
  const effectiveProfile = profileDenied ? null : queriedProfile ?? heldProfile;
  /*
    The patch list is keyed by the brand OWNER's user id, and a brand is
    reachable under two ids. Keyed on the route id, a brand opened by its
    Brand id read as unpatched even when the shopper had patched it. The
    fetched profile's id is the owner id; the route id is only the fallback
    until it lands.
  */
  const patchBrandId = queriedProfile?.id ?? targetBrandId;
  const {
    isPatched,
    loading: patchLoading,
    refresh: refreshPatchStatus,
    toggle: togglePatchStatus,
  } = useBrandPatchStatus({
    brandId: patchEnabled ? patchBrandId : undefined,
    enabled: patchEnabled,
  });
  /*
    The queried profile's own id wins, because it is the canonical one.

    `targetBrandId` is whatever id the route carried, and a brand is reachable
    under two (owner user id or brand id). The collections, products and
    reviews endpoints all key on the brand's canonical owner id, so handing
    them the route id works only when the route happened to carry that one —
    which is why the Shop and Reviews tabs came up empty about half the time.
    A profile fetched FOR this target resolves that ambiguity: take its id.
  */
  // Only the active owner's own session proves this ID before profile hydration.
  // Staff and public alias routes still wait for the canonical profile.
  const sessionCatalogOwnerId = isOwner && onOwnerCatalogRoot && activeBrandId &&
    isBrandOwner(user, activeBrandId)
    ? userId
    : null;
  const collectionOwnerId = queriedProfile?.id ?? heldProfile?.id ?? sessionCatalogOwnerId;
  const catalogIdentityReady = !profileDenied && Boolean(collectionOwnerId);
  const canonicalStoreBrandId = effectiveProfile?.id ?? null;
  const reviewStatusFilter = REVIEW_VISIBILITY_STATUS[visibilityFilter];
  const collectionVisibility = visibilityFilter === 'Drafts' || reviewStatusFilter
    ? undefined
    : visibilityFilter.toUpperCase() as 'PUBLIC' | 'PRIVATE';
  const collectionStatusFilter = visibilityFilter === 'Drafts'
    ? 'DRAFT'
    : reviewStatusFilter ?? 'PUBLISHED';
  const mainListEnabled =
    catalogIdentityReady &&
    visibilityFilter !== 'Drafts' &&
    visibilityFilter !== 'Needs Attention' &&
    visibilityFilter !== 'In Review';
  // The owner's list is a view of the one owner catalogue the bucket counts
  // already load, so it adds no request; visitors keep the public list.
  const ownerCollectionsQuery = useOwnerCollectionsQuery(
    {
      ownerId: collectionOwnerId,
      visibility: collectionVisibility,
      status: collectionStatusFilter,
    },
    { enabled: isOwner && mainListEnabled },
  );
  const visitorCollectionsQuery = useBrandCollectionsQuery(
    {
      ownerId: collectionOwnerId,
      scope: 'all',
      publicView: true,
      visibility: collectionVisibility,
      status: collectionStatusFilter,
      limit: 80,
    },
    { enabled: !isOwner && mainListEnabled },
  );
  const collectionsQuery = isOwner ? ownerCollectionsQuery : visitorCollectionsQuery;
  /**
   * These CANNOT be gated on the active tab.
   *
   * They were, as a network economy — but the tab bar renders each bucket's
   * COUNT from these very queries, so gating them on `visibilityFilter` meant a
   * bucket's count was unknowable until you had already opened it. On first
   * route every count read 0, and tapping Drafts fetched, re-laid-out, and
   * popped a card into what had rendered as an empty tab a frame earlier. The
   * counts exist precisely so you don't have to open a tab to see what's in it.
   *
   * The economy concern was real, so it is paid for differently: `staleTime`
   * keeps re-entry inside the window free, which is the common case (the owner
   * bouncing in and out of their own catalog) — rather than making the first
   * load wrong.
   */
  const ownerBucketsEnabled = isOwner && catalogIdentityReady;
  const draftsQuery = useBrandDraftsQuery({
    ownerId: collectionOwnerId,
    enabled: ownerBucketsEnabled,
  });
  const needsAttentionQuery = useBrandNeedsAttentionQuery({
    ownerId: collectionOwnerId,
    enabled: ownerBucketsEnabled,
  });
  const inReviewQuery = useBrandInReviewQuery({
    ownerId: collectionOwnerId,
    enabled: ownerBucketsEnabled,
  });
  const effectiveDrafts = ownerBucketsEnabled && !isSessionReadDenied(draftsQuery.error)
    ? draftsQuery.data ?? EMPTY_COLLECTIONS : EMPTY_COLLECTIONS;
  const effectiveNeedsAttention = ownerBucketsEnabled && !isSessionReadDenied(needsAttentionQuery.error)
    ? needsAttentionQuery.data ?? EMPTY_COLLECTIONS : EMPTY_COLLECTIONS;
  const effectiveInReview = ownerBucketsEnabled && !isSessionReadDenied(inReviewQuery.error)
    ? inReviewQuery.data ?? EMPTY_COLLECTIONS : EMPTY_COLLECTIONS;
  const effectiveCollections = visibilityFilter === 'Drafts' ? effectiveDrafts
    : visibilityFilter === 'Needs Attention' ? effectiveNeedsAttention
    : visibilityFilter === 'In Review' ? effectiveInReview
    : isSessionReadDenied(collectionsQuery.error) ? EMPTY_COLLECTIONS : collectionsQuery.data ?? EMPTY_COLLECTIONS;
  const catalogItemsRef = useRef<CollectionDto[]>([]);
  catalogItemsRef.current = [...effectiveDrafts, ...effectiveCollections];

  const fetchProfile = useCallback(async (options?: { forceRefresh?: boolean }): Promise<BrandProfileDto | null> => {
    if (!targetBrandId) {
      profileRef.current = null;
      setProfile(null);
      return null;
    }

    if (!options?.forceRefresh && profileDenied) return null;
    try {
      const data = options?.forceRefresh
        ? (await profileQuery.refetch({ throwOnError: true })).data
        : profileQuery.data !== undefined
          ? profileQuery.data
          : heldProfile;
      if (!data) return null;
      heldProfileScope.current = profileViewerScope;
      profileRef.current = data;
      setProfile(data);
      // `userRef`, not `user`. Listing `user` in this callback's dependencies
      // while calling `updateUser` inside it closed a loop: the update replaced
      // the user, which rebuilt this callback, which re-fired and updated
      // again. `updateUser` now bails out on a patch that changes nothing,
      // which breaks the loop at the other end — but a patch that legitimately
      // differs each run would restart it, so the cycle is opened here too.
      // The identity check wants the LATEST user either way, which is what the
      // ref gives it.
      if (isOwner && data && isSelfIdentity(userRef.current, data.id)) {
        updateUser({
          firstName: (data as any).firstName,
          lastName: (data as any).lastName,
          username: (data as any).username,
          brandFullName: (data as any).brandFullName,
          phoneNumber: data?.phoneNumber ?? undefined,
          profileImage: (data as any).profileImage,
          profileImageId: (data as any).profileImageId,
          profileImageFile: (data as any).profileImageFile,
          profilePhotoUpdatedAt: (data as any).profilePhotoUpdatedAt,
          bannerImage: (data as any).bannerImage,
          bannerImageId: (data as any).bannerImageId,
          bannerImageFile: (data as any).bannerImageMeta,
        }, 'tabs/catalog/index');
      }
      return data;
    } catch (error) {
      console.error('Error fetching profile:', error);
      // Don't show toast for profile errors on initial load - will show empty state
      return null;
    }
  }, [heldProfile, isOwner, profileDenied, profileQuery.data, profileQuery.refetch, profileViewerScope, targetBrandId, updateUser]);

  // Fetch collections
  const fetchCollections = useCallback(async (
    profileOverride?: BrandProfileDto | null,
    options?: { forceRefresh?: boolean },
  ) => {
    const collectionOwnerId = getCollectionOwnerId(profileOverride);
    const profileOwnerId = profileOverride?.id ?? profileRef.current?.id ?? null;

    if (!collectionOwnerId) {
      return;
    }

    try {
      if (visibilityFilter === 'Drafts' && isOwner) {
        const data = options?.forceRefresh
          ? await refreshBrandDraftsQuery(queryClient, collectionOwnerId)
          : draftsQuery.data ?? [];
        catalogDevLog('load', {
          tab: visibilityFilter,
          routeBrandId: targetBrandId,
          profileOwnerId,
          collectionOwnerId,
          ownerId: userId,
          endpoint: '/designs/my/drafts',
          itemCount: data.length,
          status: 'DRAFT',
          visibility: null,
        });
      } else {
        const items = options?.forceRefresh
          ? await refreshBrandCollectionsQuery(queryClient, {
            ownerId: collectionOwnerId,
            scope: 'all',
            publicView: !isOwner,
            visibility: collectionVisibility,
            status: collectionStatusFilter,
            limit: 80,
          })
          : collectionsQuery.data ?? [];
        catalogDevLog('load', {
          tab: visibilityFilter,
          routeBrandId: targetBrandId,
          profileOwnerId,
          collectionOwnerId,
          ownerId: userId,
          endpoint: `/collections/user/${collectionOwnerId}`,
          itemCount: items.length,
          status: collectionStatusFilter,
          visibility: collectionVisibility ?? null,
        });
      }
    } catch (error) {
      console.error('Error fetching collections:', error);
      // Collections error will show empty state
    }
  }, [
    collectionStatusFilter,
    collectionVisibility,
    collectionsQuery.data,
    draftsQuery.data,
    getCollectionOwnerId,
    isOwner,
    queryClient,
    targetBrandId,
    userId,
    visibilityFilter,
  ]);

  useEffect(() => {
    if (profileDenied || profileQuery.data === undefined) return;
    const data = profileQuery.data;
    /*
      No identity re-check on QUERIED data. It was rejecting valid profiles.

      `useBrandProfileQuery` is keyed on `targetBrandId` and sets neither
      `placeholderData` nor `keepPreviousData`, so `profileQuery.data` is the
      data for the CURRENT key or it is `undefined` — it can never be the
      previous brand's profile. The query key is the guarantee; an id
      comparison adds nothing to it.

      What it did add was a false negative. `/brands/:id` resolves by OWNER
      USER id while the DTO's `id` is the canonical brand id (the dual-id note
      in `src/auth/brandAccess.ts`), so for any brand reached by the other one
      of its two ids, `candidate.id === targetBrandId` is false and both
      `isSelfIdentity` legs are false too — because it is somebody else's
      brand. So `setProfile` never ran, `profile` stayed null, and
      `getCollectionOwnerId` fell through to the route id, which the
      collections, products and reviews queries then used as an owner id. That
      is the empty Shop tab and the empty Reviews tab, on other brands and on
      your own.

      The leak this predicate was added for is a different thing and is still
      closed: it is the HELD `profile` state surviving a param change, and
      `heldProfile` below is still gated on it. When the target moves and the
      new key has no cache, this effect returns early on `undefined` and that
      gate rejects the stale held value, so the screen shows a skeleton rather
      than another brand's catalogue.
    */
    heldProfileScope.current = profileViewerScope;
    profileRef.current = data ?? null;
    setProfile(data ?? null);
    if (isOwner && data && isSelfIdentity(user, data.id)) {
      updateUser({
        firstName: (data as any).firstName,
        lastName: (data as any).lastName,
        username: (data as any).username,
        brandFullName: (data as any).brandFullName,
        phoneNumber: data?.phoneNumber ?? undefined,
        profileImage: (data as any).profileImage,
        profileImageId: (data as any).profileImageId,
        profileImageFile: (data as any).profileImageFile,
        profilePhotoUpdatedAt: (data as any).profilePhotoUpdatedAt,
        bannerImage: (data as any).bannerImage,
        bannerImageId: (data as any).bannerImageId,
        bannerImageFile: (data as any).bannerImageMeta,
      }, 'tabs/catalog/index');
    }
  }, [isOwner, profileDenied, profileQuery.data, profileViewerScope, targetBrandId, updateUser, user]);

  useEffect(() => {
    if (profileQuery.error) {
      console.error('Error fetching profile:', profileQuery.error);
    }
    if (collectionsQuery.error) {
      console.error('Error fetching collections:', collectionsQuery.error);
    }
    if (draftsQuery.error) {
      console.error('Error fetching drafts:', draftsQuery.error);
    }
  }, [collectionsQuery.error, draftsQuery.error, profileQuery.error]);

  useEffect(() => {
    if (patchEnabled) {
      void refreshPatchStatus({ silent: true });
    }
  }, [patchEnabled, refreshPatchStatus]);

  useEffect(() => {
    if (!deferredWorkReady) return undefined;
    setDesignBackgroundTasks(readDesignEditorBackgroundTasks(userId));
    return subscribeDesignEditorBackgroundTasks(() => {
      setDesignBackgroundTasks(readDesignEditorBackgroundTasks(userId));
    });
  }, [deferredWorkReady, userId]);

  useFocusEffect(
    useCallback(() => {
      // Kept when unchanged: a fresh array on every focus re-rendered the
      // whole screen even when no task had moved.
      setDesignBackgroundTasks((current) => {
        const next = readDesignEditorBackgroundTasks(userId);
        return JSON.stringify(next) === JSON.stringify(current) ? current : next;
      });
    }, [userId]),
  );

  useFocusEffect(
    useCallback(() => {
      void refreshCatalogQueries(queryClient, collectionOwnerId, targetBrandId, true);
      let previousState = AppState.currentState;
      const subscription = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active' && previousState !== 'active') {
          void refreshCatalogQueries(queryClient, collectionOwnerId, targetBrandId, true);
        }
        previousState = nextState;
      });
      return () => subscription.remove();
    }, [collectionOwnerId, queryClient, targetBrandId]),
  );

  useEffect(() => {
    if (!catalogUiStateKey) return;
    if (lastCatalogUiStateKeyRef.current === catalogUiStateKey) return;

    lastCatalogUiStateKeyRef.current = catalogUiStateKey;
    skipNextCatalogUiPersistRef.current = true;
    const savedUiState = readWarmScreenUiState<CatalogUiLifetimeState>(catalogUiStateKey);
    cancelPendingRestore();
    restoreTargetRef.current = routeTab || routeProductId || routeHighlightDesign ? 0 : savedUiState?.scrollY ?? 0;
    hasRestoredScrollRef.current = Boolean(routeHighlightDesign);
    scrollYRef.current = 0;
    setOuterContentHeight(0);
    outerScrollRef.current?.scrollTo({ y: 0, animated: false });
    if (!routeTab && savedUiState?.activeTab) {
      setVisualActiveTab(savedUiState.activeTab);
      setDataActiveTab(savedUiState.activeTab);
    }
    if (!routeVisibility) {
      // Normalize on the way out of storage: state persisted before Changes
      // Requested merged into Needs Attention would otherwise restore a tab
      // that no longer has a chip to show it as selected.
      setVisibilityFilter(normalizeVisibility(savedUiState?.visibilityFilter ?? 'Public'));
    }
  }, [catalogUiStateKey, routeTab, routeProductId, routeHighlightDesign, routeVisibility, cancelPendingRestore]);

  // Single writer for the catalogue's warm UI lifetime state (active tab, filter,
  // and outer scroll offset). Reads the latest values from refs so the scroll
  // handler can persist without forcing a re-render on every scroll frame.
  const persistCatalogUiState = useCallback(() => {
    if (!catalogUiStateKey || !hasRestoredScrollRef.current) return;
    writeWarmScreenUiState<CatalogUiLifetimeState>(catalogUiStateKey, {
      activeTab: activeTabRef.current,
      visibilityFilter: visibilityFilterRef.current,
      scrollY: scrollYRef.current,
    });
  }, [catalogUiStateKey]);

  useEffect(() => {
    if (!catalogUiStateKey) return;
    if (skipNextCatalogUiPersistRef.current) {
      skipNextCatalogUiPersistRef.current = false;
      return;
    }
    persistCatalogUiState();
  }, [visualActiveTab, catalogUiStateKey, persistCatalogUiState, visibilityFilter]);

  // Route-driven selection must move the actual pager even when the profile
  // and its layout scope are unchanged (e.g. a product notification).
  const lastExternalTabRef = useRef('');
  useEffect(() => {
    const tab = routeProductId ? 'Shop' : routeTab ? normalizeTab(routeTab) : null;
    if (!tab) {
      lastExternalTabRef.current = '';
      return;
    }
    if (containerWidth <= 0) return;
    const request = JSON.stringify([measurementScope, routeTab, routeProductId]);
    if (lastExternalTabRef.current === request) return;
    if (pagerLayoutScope === measurementScope && tabPagerRef.current) lastExternalTabRef.current = request;
    cancelPendingRestore();
    holdVisiblePager();
    transitionOriginKeyRef.current = activeTabRef.current === 'Collections' ? `Collections:${visibilityFilterRef.current}` : activeTabRef.current;
    clearTimeout(programmaticScrollTimeout.current);
    isProgrammaticScrollRef.current = false;
    setIsTabTransitioning(false);
    const index = TAB_ORDER.indexOf(tab);
    activeTabRef.current = tab;
    lastPagerIndexRef.current = index;
    setVisualActiveTab(tab);
    setDataActiveTab(tab);
    tabSwipeProgress.value = index;
    pagerRoundedIndex.value = index;
    tabPagerRef.current?.scrollTo({ x: index * containerWidth, animated: false });
  }, [containerWidth, measurementScope, pagerLayoutScope, routeTab, routeProductId, tabSwipeProgress, pagerRoundedIndex, cancelPendingRestore, holdVisiblePager]);

  useEffect(() => {
    if (!routeVisibility) return;
    setVisibilityFilter(normalizeVisibility(routeVisibility));
  }, [routeVisibility]);

  // Visitors only ever see published public content. Owner-only sub-filters
  // (Private/Drafts/In Review/Changes Requested/Rejected) must never be selected
  // for a non-owner Ã¢â‚¬â€ force the Public filter so the visitor view cannot request
  // or display owner-only statuses, and the sub-filter bar is hidden below.
  useEffect(() => {
    if (!isOwner && visibilityFilter !== 'Public') {
      setVisibilityFilter('Public');
    }
  }, [isOwner, visibilityFilter]);

  useEffect(() => {
    setIsAvatarModalOpen(false);
  }, [isOwner, targetBrandId]);

  const handleBackNavigation = useCallback(() => {
    // navigate (not replace) on the no-history fallback so the persistent tab
    // shell is reused instead of remounted/refetched.
    backOrNavigate('/(tabs)');
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return undefined;

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (router.canGoBack()) {
          router.back();
          return true;
        }

        // navigate (not replace) so the persistent tab shell is reused.
        router.navigate('/(tabs)');
        toast.info('Returned to Home. Press back again there to exit.');
        return true;
      });

      return () => subscription.remove();
    }, [toast]),
  );

  useEffect(() => {
    if (containerWidth <= 0 || pagerLayoutScope !== measurementScope || !tabPagerRef.current || lastPagerScopeRef.current === measurementScope) return;
    lastPagerScopeRef.current = measurementScope;
    clearTimeout(programmaticScrollTimeout.current);
    isProgrammaticScrollRef.current = false;
    setIsTabTransitioning(false);
    const index = Math.max(0, TAB_ORDER.indexOf(activeTabRef.current));
    setDataActiveTab(TAB_ORDER[index]);
    lastPagerIndexRef.current = index;
    tabSwipeProgress.value = index;
    pagerRoundedIndex.value = index;
    tabPagerRef.current?.scrollTo({ x: index * containerWidth, animated: false });
  }, [containerWidth, measurementScope, pagerLayoutScope, pagerRoundedIndex, tabSwipeProgress]);

  useEffect(() => () => clearTimeout(programmaticScrollTimeout.current), []);

  // Refresh
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        refreshCatalogQueries(queryClient, collectionOwnerId, targetBrandId),
        refreshPatchStatus({ force: true, silent: true }),
        queryClient.invalidateQueries({ queryKey: ['store', 'brandProducts', canonicalStoreBrandId] }),
        queryClient.invalidateQueries({ queryKey: ['brand', 'visitorShopStoreCollections', canonicalStoreBrandId] }),
        queryClient.invalidateQueries({ queryKey: ['reviews', 'brand', canonicalStoreBrandId] }),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const finishPager = useCallback((index: number) => {
    clearTimeout(programmaticScrollTimeout.current);
    isProgrammaticScrollRef.current = false;
    const nextTab = TAB_ORDER[index];
    if (nextTab) {
      lastPagerIndexRef.current = index;
      activeTabRef.current = nextTab;
      setVisualActiveTab(nextTab);
      React.startTransition(() => setDataActiveTab(nextTab));
    }
    transitionOriginKeyRef.current = null;
    setIsTabTransitioning(false);
  }, []);

  const handleMainTabChange = useCallback(
    (key: string) => {
      const nextTab = key as TabType;
      const index = TAB_ORDER.indexOf(nextTab);
      if (index < 0 || nextTab === activeTabRef.current) return;
      cancelPendingRestore();
      holdVisiblePager();
      transitionOriginKeyRef.current = activeTabRef.current === 'Collections' ? `Collections:${visibilityFilterRef.current}` : activeTabRef.current;

      isProgrammaticScrollRef.current = true;
      setIsTabTransitioning(true);
      clearTimeout(programmaticScrollTimeout.current);
      activeTabRef.current = nextTab;
      lastPagerIndexRef.current = index;
      programmaticScrollTimeout.current = setTimeout(() => finishPager(index), 650);
      setVisualActiveTab(nextTab);
      React.startTransition(() => setDataActiveTab(nextTab));
      if (containerWidth > 0) tabPagerRef.current?.scrollTo({ x: index * containerWidth, animated: true });
    },
    [containerWidth, finishPager, cancelPendingRestore, holdVisiblePager],
  );

  const handlePageChangeSync = useCallback((nextIndex: number) => {
    lastPagerIndexRef.current = nextIndex;
    if (!isProgrammaticScrollRef.current) {
      const nextTab = TAB_ORDER[nextIndex];
      if (nextTab && nextTab !== activeTabRef.current) {
        activeTabRef.current = nextTab;
        setVisualActiveTab(nextTab);
        setIsTabTransitioning(true);
      }
    }
  }, []);

  const handleTabPagerScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      if (containerWidth <= 0) return;
      const progress = event.contentOffset.x / containerWidth;
      tabSwipeProgress.value = progress;
      const nextIndex = Math.max(0, Math.min(TAB_ORDER.length - 1, Math.round(progress)));
      if (nextIndex !== pagerRoundedIndex.value) {
        pagerRoundedIndex.value = nextIndex;
        runOnJS(handlePageChangeSync)(nextIndex);
      }
    },
  }, [containerWidth, handlePageChangeSync, tabSwipeProgress, pagerRoundedIndex]);

  const handleTabPagerBeginDrag = useCallback(() => {
    cancelPendingRestore();
    holdVisiblePager();
    transitionOriginKeyRef.current = activeTabRef.current === 'Collections' ? `Collections:${visibilityFilterRef.current}` : activeTabRef.current;
    clearTimeout(programmaticScrollTimeout.current);
    isProgrammaticScrollRef.current = false;
    setIsTabTransitioning(true);
  }, [cancelPendingRestore,holdVisiblePager]);

  const handleTabPagerMomentumBegin = useCallback(() => {
    clearTimeout(programmaticScrollTimeout.current);
    programmaticScrollTimeout.current = setTimeout(() => finishPager(lastPagerIndexRef.current), 1000);
  }, [finishPager]);

  const handleTabPagerMomentumEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (containerWidth > 0) finishPager(catalogPagerIndex(event.nativeEvent.contentOffset.x, containerWidth, TAB_ORDER.length));
  }, [containerWidth, finishPager]);

  const handleTabPagerScrollEndDrag = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    clearTimeout(programmaticScrollTimeout.current);
    if (containerWidth <= 0) return;
    const index = catalogPagerIndex(event.nativeEvent.contentOffset.x, containerWidth, TAB_ORDER.length);
    lastPagerIndexRef.current = index;
    // Android may complete a low-velocity page drag without a momentum event.
    // Let native paging finish before reconciling the selection/height.
    programmaticScrollTimeout.current = setTimeout(() => finishPager(lastPagerIndexRef.current), 220);
  }, [containerWidth, finishPager]);

  const handleTabPageLayout = useCallback((key: string, event: LayoutChangeEvent) => {
    if (key.startsWith('Collections:') && key !== `Collections:${visibilityFilterRef.current}`) return;
    const height = event.nativeEvent.layout.height;
    setPageMeasurements(current => recordCatalogPageHeight(current, measurementScopeRef.current, measurementScope, key, height));
  }, [measurementScope]);

  // Track the outer vertical scroll offset (cheap ref write Ã¢â‚¬â€ no re-render) and
  // persist it to warm UI state when scrolling settles, so a warm return can
  // restore the exact reading position.
  const handleOuterScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollYRef.current = event.nativeEvent.contentOffset.y;
  }, []);

  const handleOuterScrollSettled = useCallback(() => {
    persistCatalogUiState();
    const available=catalogMinimumVisiblePagerHeight({viewportHeight:outerViewportHeight || windowHeight,pageTop:(tabsY ?? 0)+tabsHeightRef.current,scrollOffset:scrollYRef.current,endInset:standardScreenBottomPadding+tokens.spacing.xl});
    setViewportHold(current=>current?.scope===measurementScope && current.height>available ? {scope:measurementScope,height:available} : current);
  }, [persistCatalogUiState,measurementScope,outerViewportHeight,windowHeight,tabsY,standardScreenBottomPadding]);

  // Restore only when the active page has a real measurement and the
  // actual ScrollView content can accept the saved offset. A swipe/tap wins
  // over an outstanding restore, so late network/layout events cannot jump.
  useEffect(() => {
    if (hasRestoredScrollRef.current || containerWidth <= 0 || isTabTransitioning) return;
    const targetY = catalogRestorableOffset(restoreTargetRef.current, tabHeights[visualTabKey], outerContentHeight, outerViewportHeight);
    if (targetY === null) return;
    const frame = requestAnimationFrame(() => {
      restoreFrameRef.current = null;
      if (hasRestoredScrollRef.current || !outerScrollRef.current) return;
      hasRestoredScrollRef.current = true;
      scrollYRef.current = targetY;
      outerScrollRef.current.scrollTo({ y: targetY, animated: false });
    });
    restoreFrameRef.current = frame;
    return () => {
      cancelAnimationFrame(frame);
      if (restoreFrameRef.current === frame) restoreFrameRef.current = null;
    };
  }, [containerWidth, tabHeights, visualTabKey, outerContentHeight, outerViewportHeight, isTabTransitioning]);

  /**
   * Say what actually went wrong.
   *
   * Every failure produced "Could not update patch status. Please try again." —
   * including the ones retrying can never fix. A brand account or the store's
   * own owner cannot patch at all (`patches/check` is `UserTypeGuard(REGULAR)`
   * and 403s), and a signed-out or expired session 401s. Telling those users to
   * try again sends them round a loop with no exit and no explanation.
   */
  const handlePatch = async () => {
    if (!targetBrandId || patchLoading) return;
    try {
      const nextPatched = await togglePatchStatus();
      // null: superseded by a later tap, or the taps cancelled out. The pill
      // already shows the state, so there is nothing to announce.
      if (nextPatched === null) return;
      toast.success(nextPatched ? 'Brand patched.' : 'Unpatched brand.');
    } catch (error: any) {
      if (error instanceof BrandPatchUnavailableError) {
        toast.info(
          isOwner
            ? 'This is your own store.'
            : 'Patching brands is for shopper accounts.',
        );
        return;
      }
      const statusCode = Number(error?.response?.status ?? 0);
      if (statusCode === 401) {
        toast.error('Your session expired. Sign in again to patch brands.');
        return;
      }
      if (statusCode === 403) {
        toast.info('Patching brands is for shopper accounts.');
        return;
      }
      toast.error('Could not update patch status. Please try again.');
    }
  };

  // Handle collection actions
  const handleCollectionPress = useCallback((collection: CollectionDto) => {
    if (collection.clientStatus) {
      return;
    }

    // Published content opens in the SAME viewer the shop uses — the immersive
    // full-bleed media stage with the collapsible metadata dock — rather than
    // the separate catalog detail screen. One review surface for brands and
    // shoppers means one place to fix, and a brand sees their piece exactly as a
    // shopper will.
    //
    // Unfinished work opens the EDITOR, not a viewer — matching web.
    //
    // A draft, or anything a reviewer has handed back, exists precisely because
    // it is not done. Opening a read-only stage for it offers the one thing the
    // owner cannot use: a preview of something they came to finish. Tapping the
    // card now lands where the work continues, and publishing/resubmitting is
    // reachable from there.
    const ownerStatus = String(collection.publicationStatus ?? collection.status ?? '').toUpperCase();
    /*
      A known status decides; the tab only matters when the payload has none
      (In Review then means "do not edit"). Needs Attention mixes PROCESSING
      with CHANGES_REQUESTED, so the status — not the bucket — keeps an
      uploading design out of the editor.


      Owner taps open the EDITOR, including Public and Private work
      (2026-10-20: "the owner pressing it is routed to the view screen"). The
      card's own Edit action already opened the editor for every status, so
      the tap now matches it. Only states the owner cannot change open the
      viewer: under review (must not change mid-review), still uploading, or
      removed by moderation.
    */
    const VIEWER_STATUSES = ['IN_REVIEW', 'PROCESSING', 'REMOVED'];
    const opensInEditor = !VIEWER_STATUSES.includes(ownerStatus) && visibilityFilter !== 'In Review';

    if (isOwner && opensInEditor) {
      drillDownPush({
        pathname: '/designs/[designId]/edit',
        params: { designId: collection.id },
      } as any);
      return;
    }

    drillDownPush(
      collection.isAvailableInStore
        ? ({ pathname: '/collection-viewer', params: { collectionId: collection.id } } as any)
        : ({
            pathname: '/market-viewer',
            params: {
              sourceType: 'DESIGN',
              sourceId: collection.id,
              title: collection.title ?? '',
              // The card's cover is already decoded and cached on this screen —
              // handing it over lets the viewer paint the image on the first
              // frame instead of holding a spinner for the detail request.
              coverImage: collection.coverImage ?? '',
              coverFileId: collection.coverFileId ?? '',
            },
          } as any),
    );
  }, [isOwner, visibilityFilter]);

  const handleEditCollection = useCallback((id: string) => {
    drillDownPush({
      pathname: '/designs/[designId]/edit',
      params: { designId: id },
    } as any);
  }, []);

  // Dismiss a failed publish/draft background task from the Needs-attention banner.
  const handleDismissFailedTask = useCallback((taskId: string) => {
    removeDesignEditorBackgroundTask(taskId);
    setDesignBackgroundTasks(readDesignEditorBackgroundTasks(userId));
  }, [userId]);

  // Retry a failed publish/draft: route to the editor pre-populated with the
  // previous design when we have its id, otherwise open a fresh composer. Touching
  // the task resets its 24-hour cleanup clock so the failure reason remains
  // available while the creator acts on it.
  const handleRetryFailedTask = useCallback(
    (task: DesignEditorBackgroundTask) => {
      touchDesignEditorBackgroundTask(task.id);
      setDesignBackgroundTasks(readDesignEditorBackgroundTasks(userId));
      if (task.designId) {
        drillDownPush({
          pathname: '/designs/[designId]/edit',
          params: { designId: task.designId, recoveryTaskId: task.id },
        } as any);
        return;
      }
      drillDownPush({
        pathname: '/catalog/create-design/composer',
        params: { recoveryTaskId: task.id, blank: '1' },
      } as any);
    },
    [userId],
  );

  const handleRetryFailedCollection = useCallback(
    (collection: CollectionDto) => {
      const taskId = collection.clientTaskId ?? collection.id;
      const task = designBackgroundTasksRef.current.find((entry) => entry.id === taskId);
      if (task) {
        handleRetryFailedTask(task);
      }
    },
    [handleRetryFailedTask],
  );

  const handleDismissFailedCollection = useCallback(
    (collection: CollectionDto) => {
      handleDismissFailedTask(collection.clientTaskId ?? collection.id);
    },
    [handleDismissFailedTask],
  );

  const handleDeleteCollection = useCallback((id: string) => {
    const target = catalogItemsRef.current.find((collection) => collection.id === id);
    setDraftDeleteTarget(target ?? ({ id, title: 'Untitled collection' } as CollectionDto));
    setDraftDeletePhrase('');
  }, []);

  const confirmDraftDelete = useCallback(async () => {
    if (!draftDeleteTarget || draftDeletePhrase !== 'DELETE' || draftDeleteBusy) return;

    const deletedId = draftDeleteTarget.id;
    const querySnapshots = queryClient.getQueriesData<CollectionDto[]>({
      queryKey: BRAND_COLLECTIONS_QUERY_ROOT,
    });

    setDraftDeleteBusy(true);
    void queryClient.cancelQueries({ queryKey: BRAND_COLLECTIONS_QUERY_ROOT }).catch(() => undefined);
    setSavedCatalogById((current) => {
      if (!Object.prototype.hasOwnProperty.call(current, deletedId)) return current;
      const next = { ...current };
      delete next[deletedId];
      return next;
    });
    queryClient.setQueriesData<CollectionDto[]>(
      { queryKey: BRAND_COLLECTIONS_QUERY_ROOT },
      (current) => removeCollectionFromList(current, deletedId),
    );
    setDraftDeleteTarget(null);
    setDraftDeletePhrase('');

    try {
      await brandApi.deleteDesign(deletedId);
      void queryClient.invalidateQueries({
        queryKey: BRAND_COLLECTIONS_QUERY_ROOT,
        refetchType: 'inactive',
      }).catch(() => undefined);
      toast.success(visibilityFilter === 'Drafts' ? 'Draft deleted.' : 'Collection deleted.');
    } catch {
      querySnapshots.forEach(([queryKey, data]) => {
        queryClient.setQueryData(queryKey, data);
      });
      toast.error('Could not delete this collection. Please try again.');
    } finally {
      setDraftDeleteBusy(false);
    }
  }, [
    draftDeleteBusy,
    draftDeletePhrase,
    draftDeleteTarget,
    queryClient,
    toast,
    visibilityFilter,
  ]);

  const ownerAvatar = useMemo(() => resolveProfileImageSource(effectiveProfile as any), [effectiveProfile]);
  const visitorAvatar = useMemo(() => resolveProfileImageSource(effectiveProfile as any), [effectiveProfile]);
  const visitorBanner = useMemo(() => resolveBannerImageSource(effectiveProfile as any), [effectiveProfile]);
  const ownerAvatarUri = useResolvedImageUri({
    src: ownerAvatar.src ?? undefined,
    fileId: ownerAvatar.fileId ?? undefined,
    allowSignedFallback: true,
  });
  const visitorAvatarUri = useResolvedImageUri({
    src: visitorAvatar.src ?? undefined,
    fileId: visitorAvatar.fileId ?? undefined,
    allowSignedFallback: false,
  });
  const modalAvatarUri = isOwner
    ? ownerAvatarUri ?? ownerAvatar.src ?? null
    : visitorAvatarUri ?? visitorAvatar.src ?? null;
  const profileUsername = useMemo(
    () => resolveCatalogBrandUsername(effectiveProfile),
    [effectiveProfile],
  );
  const profileDisplayName = useMemo(
    () => resolveCatalogBrandDisplayName(effectiveProfile),
    [effectiveProfile],
  );
  const profileLocation = useMemo(
    () => resolveCatalogBrandLocation(effectiveProfile),
    [effectiveProfile],
  );
  const profileTags = useMemo(
    () => resolveCatalogBrandTags(effectiveProfile),
    [effectiveProfile],
  );
  const profileShareUrl = useMemo(
    () =>
      effectiveProfile?.shareUrl ??
      effectiveProfile?.publicProfileUrl ??
      effectiveProfile?.qrTargetUrl ??
      buildProfileUrlFromConfig(
        targetBrandId,
        profileUsername || effectiveProfile?.username || user?.username || null,
      ),
    [
      effectiveProfile?.publicProfileUrl,
      effectiveProfile?.qrTargetUrl,
      effectiveProfile?.shareUrl,
      effectiveProfile?.username,
      profileUsername,
      targetBrandId,
      user?.username,
    ],
  );
  const profileQrTargetUrl = useMemo(
    () =>
      effectiveProfile?.qrTargetUrl ??
      effectiveProfile?.publicProfileUrl ??
      effectiveProfile?.shareUrl ??
      profileShareUrl,
    [effectiveProfile?.publicProfileUrl, effectiveProfile?.qrTargetUrl, effectiveProfile?.shareUrl, profileShareUrl],
  );
  const profileShareMessage = useMemo(() => {
    if (!profileShareUrl) return undefined;
    return `Check out ${effectiveProfile?.brandFullName || 'this brand'} on ARU: ${profileShareUrl}`;
  }, [effectiveProfile?.brandFullName, profileShareUrl]);

  const applyProfilePhotoViewState = useCallback(
    (nextState: NonNullable<BrandProfileDto['profilePhotoViewState']>) => {
      if (!targetBrandId) return;
      setProfile((current) => {
        const next = current
          ? {
              ...current,
              profilePhotoUpdatedAt: nextState.profilePhotoUpdatedAt,
              profilePhotoViewState: nextState,
            }
          : current;
        profileRef.current = next;
        return next;
      });
      queryClient.setQueryData(
        queryKeys.brand.profile(targetBrandId, profileViewerScope),
        (current: BrandProfileDto | null | undefined) =>
          current
            ? {
                ...current,
                profilePhotoUpdatedAt: nextState.profilePhotoUpdatedAt,
                profilePhotoViewState: nextState,
              }
            : current,
      );
      brandApi.invalidateBrandProfileCache(targetBrandId);
    },
    [queryClient, targetBrandId, profileViewerScope],
  );

  /**
   * The user id that owns this profile photo.
   *
   * `targetBrandId` comes off the route and may be a Brand-table id;
   * `GET /brands/:id` resolves either form, but `/users/:id/profile-photo-view`
   * does not. The brand profile response always carries the owner's user id, so
   * prefer it and keep the route param only as a fallback.
   */
  const profilePhotoOwnerId = effectiveProfile?.id ?? null;

  const handleViewOwnerAvatar = useCallback(() => {
    if (!ownerAvatarUri && !ownerAvatar.src) {
      return;
    }

    setIsAvatarModalOpen(true);

    if (!targetBrandId || !effectiveProfile?.profilePhotoViewState?.canMarkViewed) {
      return;
    }

    // The route param may be a Brand-table id, but this endpoint keys on the
    // OWNER's user id — /brands/:id accepts either, /users/:id does not, which
    // is why this logged "User not found" 404s on every avatar open. The
    // profile response's own id is always the owner.
    void ProfilePhotoViewApi.markViewed(profilePhotoOwnerId ?? targetBrandId)
      .then(applyProfilePhotoViewState)
      .catch((error) => {
        console.error('Failed to mark profile photo viewed', error);
      });
  }, [
    applyProfilePhotoViewState,
    effectiveProfile?.profilePhotoViewState,
    profilePhotoOwnerId,
    ownerAvatar.src,
    ownerAvatarUri,
    targetBrandId,
  ]);

  const handleViewVisitorAvatar = useCallback(() => {
    if (visitorAvatarUri || visitorAvatar.src) {
      setIsAvatarModalOpen(true);
    }
    if (!targetBrandId || !effectiveProfile?.profilePhotoViewState?.canMarkViewed) {
      return;
    }
    // The route param may be a Brand-table id, but this endpoint keys on the
    // OWNER's user id — /brands/:id accepts either, /users/:id does not, which
    // is why this logged "User not found" 404s on every avatar open. The
    // profile response's own id is always the owner.
    void ProfilePhotoViewApi.markViewed(profilePhotoOwnerId ?? targetBrandId)
      .then(applyProfilePhotoViewState)
      .catch((error) => {
        console.error('Failed to mark profile photo viewed', error);
      });
  }, [
    applyProfilePhotoViewState,
    effectiveProfile?.profilePhotoViewState,
    profilePhotoOwnerId,
    targetBrandId,
    visitorAvatar.src,
    visitorAvatarUri,
  ]);

  // Handle share
  const handleNativeShareProfile = useCallback(async () => {
    if (!profileShareUrl || !profileShareMessage) {
      toast.error('Profile link is not available yet.');
      return;
    }

    try {
      await Share.share({
        message: profileShareMessage,
        url: profileShareUrl,
      });
    } catch (error) {
      console.error('Error sharing:', error);
    }
  }, [profileShareMessage, profileShareUrl, toast]);

  const handleCopyProfileLink = useCallback(async () => {
    if (!profileShareUrl) {
      toast.error('Profile link is not available yet.');
      return;
    }

    await Clipboard.setStringAsync(profileShareUrl);
    toast.success('Profile link copied.');
  }, [profileShareUrl, toast]);

  const currentCollections = useMemo(() => {
    const items = visibilityFilter === 'Drafts' ? effectiveDrafts : effectiveCollections;
    const bucket = visibilityFilter === 'Drafts' ? 'DRAFT'
      : visibilityFilter === 'In Review' ? 'IN_REVIEW'
        : visibilityFilter === 'Needs Attention' ? 'FAILED' : null;
    return isOwner && bucket ? filterCatalogServerItems(items, designBackgroundTasks, bucket) : items;
  }, [designBackgroundTasks, effectiveCollections, effectiveDrafts, isOwner, visibilityFilter]);
  const visibleDesignBackgroundTasks = useMemo(() => {
    if (!isOwner || dataActiveTab !== 'Collections') return [];

    return latestCatalogTasks(designBackgroundTasks).filter((task) => {
      const bucket = resolveCatalogTaskBucket(task);
      if (visibilityFilter === 'Needs Attention') return bucket === 'FAILED';
      if (visibilityFilter === 'Drafts') return bucket === 'DRAFT';
      if (visibilityFilter === 'In Review') return bucket === 'IN_REVIEW';
      // Do not leak optimistic PROCESSING/FAILED into Public or Private.
      return false;
    });
  }, [dataActiveTab, designBackgroundTasks, isOwner, visibilityFilter]);
  // Failed publish/draft attempts must NEVER render as cards in the Public/Private
  // grid. Failed attempts stay in Needs Attention with Retry/Edit controls.
  const failedDesignTasks = useMemo(
    () =>
      visibilityFilter === 'Needs Attention'
        ? visibleDesignBackgroundTasks.filter((task) => task.status === 'failed')
        : [],
    [visibilityFilter, visibleDesignBackgroundTasks],
  );
  const renderedDesignBackgroundTasks = visibleDesignBackgroundTasks;
  const backgroundTaskCollectionCacheRef = useRef(new Map<string, {
    task: DesignEditorBackgroundTask;
    contextKey: string;
    collection: CollectionDto;
  }>());
  const backgroundTaskCollections = useMemo<CollectionDto[]>(
    () => {
      const contextKey = [
        effectiveProfile?.brandFullName,
        effectiveProfile?.username,
        effectiveProfile?.profileImage,
        effectiveProfile?.profileImageId,
        effectiveProfile?.logoImageId,
        ownerAvatarUri,
        targetBrandId,
        userId,
      ].join('|');
      const activeTaskIds = new Set(renderedDesignBackgroundTasks.map((task) => task.id));
      backgroundTaskCollectionCacheRef.current.forEach((_value, taskId) => {
        if (!activeTaskIds.has(taskId)) backgroundTaskCollectionCacheRef.current.delete(taskId);
      });

      return renderedDesignBackgroundTasks.map((task) => {
        const cached = backgroundTaskCollectionCacheRef.current.get(task.id);
        if (cached?.task === task && cached.contextKey === contextKey) {
          return cached.collection;
        }
        const collection: CollectionDto = {
          // Prefer the DESIGN id the moment the server hands one back, and fall
          // back to the local task id only before that.
          //
          // This is the card's list key. Keying it to the task id meant the key
          // CHANGED when the task retired and the real row took over — same
          // picture, new identity — so the list unmounted the card and mounted a
          // fresh one, re-resolving the image. That is the flash owners see when
          // an upload completes. Sharing the id makes the handoff a reconcile:
          // the row updates in place and nothing remounts.
          //
          // Safe against double cards because the merge below filters server
          // collections whose id matches a task's designId, so exactly one card
          // for this design exists at any moment either way.
          id: task.designId ?? task.id,
          entityType: 'DESIGN',
          title: task.title,
          description: task.error ?? task.message,
          visibility: task.visibility,
          status: task.status === 'failed' ? 'FAILED' : task.action === 'draft' ? 'DRAFT' : 'IN_REVIEW',
          publicationStatus: task.status === 'failed' ? 'FAILED' : task.action === 'draft' ? 'DRAFT' : 'IN_REVIEW',
          coverImage: task.previewUri ?? null,
          coverFileId: null,
          likesCount: 0,
          commentsCount: 0,
          itemCount: task.previewUri ? 1 : 0,
          postsCount: task.previewUri ? 1 : 0,
          minPrice: 0,
          maxPrice: 0,
          saleMinPrice: null,
          saleMaxPrice: null,
          saleStartAt: null,
          saleEndAt: null,
          brandName: effectiveProfile?.brandFullName ?? effectiveProfile?.username ?? null,
          username: effectiveProfile?.username ?? null,
          brandLogo: ownerAvatarUri ?? effectiveProfile?.profileImage ?? null,
          brandLogoFileId: effectiveProfile?.profileImageId ?? effectiveProfile?.logoImageId ?? null,
          isAvailableInStore: false,
          ownerId: userId ?? targetBrandId ?? '',
          createdAt: new Date(task.startedAt).toISOString(),
          updatedAt: new Date(task.updatedAt).toISOString(),
          clientStatus: task.status === 'failed' ? 'publish-failed' : 'publishing',
          clientStatusMessage: task.message,
          clientProgress: task.progress,
          clientTaskId: task.id,
          clientFailureReason: task.error ?? null,
        };
        backgroundTaskCollectionCacheRef.current.set(task.id, { task, contextKey, collection });
        return collection;
      });
    },
    [renderedDesignBackgroundTasks, effectiveProfile, ownerAvatarUri, targetBrandId, userId],
  );
  const currentCollectionsWithBackgroundTasks = useMemo(() => {
    if (backgroundTaskCollections.length === 0) return currentCollections;

    const taskDesignIds = new Set(
      renderedDesignBackgroundTasks
        .map((task) => task.designId)
        .filter((id): id is string => Boolean(id)),
    );

    /**
     * Collapse by card id — two tasks can resolve to ONE card.
     *
     * `backgroundTaskCollections` keys each card on `task.designId ?? task.id`,
     * and a design that failed and was retried has two tasks carrying the same
     * `designId`. Both mapped to the same card id, so the grid got a list with
     * a duplicated key and React logged on every render (the repeated
     * `CollectionsGrid.tsx:183` errors). Later entries are the newer attempt,
     * so they win: a stale "failed" card must not outrank the retry that
     * succeeded.
     */
    const byId = new Map<string, CollectionDto>();
    backgroundTaskCollections.forEach((collection) => {
      byId.set(collection.id, collection);
    });
    currentCollections.forEach((collection) => {
      if (taskDesignIds.has(collection.id)) return;
      if (byId.has(collection.id)) return;
      byId.set(collection.id, collection);
    });
    return Array.from(byId.values());
  }, [renderedDesignBackgroundTasks, backgroundTaskCollections, currentCollections]);
  const currentCollectionsRef = useRef(currentCollectionsWithBackgroundTasks);
  currentCollectionsRef.current = currentCollectionsWithBackgroundTasks;
  const savedCatalogIds = useMemo(
    () =>
      Array.from(
        new Set(
          currentCollectionsWithBackgroundTasks
            .map((collection) => collection.id)
            .filter((id): id is string => Boolean(id)),
        ),
      ).sort(),
    [currentCollectionsWithBackgroundTasks],
  );
  const savedCatalogIdsKey = savedCatalogIds.join('|');
  const savedCatalogIdsRef = useRef(savedCatalogIds);
  savedCatalogIdsRef.current = savedCatalogIds;
  const savedCatalogByIdRef = useRef(savedCatalogById);
  savedCatalogByIdRef.current = savedCatalogById;

  const statusCounts = useMemo(() => ({
    drafts: countCatalogTaskBucket(effectiveDrafts, designBackgroundTasks, 'DRAFT'),
    inReview: countCatalogTaskBucket(effectiveInReview, designBackgroundTasks, 'IN_REVIEW'),
    needsAttention: countCatalogTaskBucket(effectiveNeedsAttention, designBackgroundTasks, 'FAILED'),
  }), [designBackgroundTasks, effectiveDrafts, effectiveInReview, effectiveNeedsAttention]);

  useEffect(() => {
    // Reset via functional update returning `prev` when already empty so a
    // no-op reset never triggers a re-render (guards against update loops).
    const resetIfNeeded = () =>
      setSavedCatalogById((prev) => (Object.keys(prev).length === 0 ? prev : {}));

    if (isOwner || status !== 'authenticated') {
      resetIfNeeded();
      return;
    }

    // Read the ids from the ref: depending on the array identity re-fires this
    // effect every render while queries are loading/failing (`?? []` churn).
    const ids = savedCatalogIdsRef.current;
    if (ids.length === 0) {
      resetIfNeeded();
      return;
    }

    let cancelled = false;
    queryClient.fetchQuery({
      queryKey: queryKeys.saved.batch('COLLECTION', savedCatalogIds),
      queryFn: () => SavedItemsApi.checkBatch('COLLECTION', ids),
      staleTime: WIEZ_SAVED_STATUS_STALE_TIME_MS,
    })
      .then((result) => {
        if (cancelled) return;
        setSavedCatalogById(result);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [isOwner, queryClient, savedCatalogIdsKey, status]);

  useEffect(() => {
    const completedVisibleTasks = visibleDesignBackgroundTasks.filter((task) => task.status === 'complete');
    if (completedVisibleTasks.length === 0) return;
    const completedTaskIds = completedVisibleTasks.map((task) => task.id).sort();
    const refreshKey = `${visibilityFilter}:${completedTaskIds.join('|')}`;
    if (completedTaskRefreshKeyRef.current === refreshKey) return;
    completedTaskRefreshKeyRef.current = refreshKey;

    let cancelled = false;
    void (async () => {
      try {
        await fetchCollections(undefined, { forceRefresh: true });
        if (cancelled) return;
        completedVisibleTasks.forEach((task) => removeDesignEditorBackgroundTask(task.id));
        setDesignBackgroundTasks(readDesignEditorBackgroundTasks(userId));
      } catch {
        if (!cancelled) {
          completedTaskRefreshKeyRef.current = null;
        }
      }
    })();

    return () => {
      cancelled = true;
      if (completedTaskRefreshKeyRef.current === refreshKey) {
        completedTaskRefreshKeyRef.current = null;
      }
    };
  }, [fetchCollections, userId, visibilityFilter, visibleDesignBackgroundTasks]);

  const headerStats = useMemo<BrandHeaderStat[]>(() => {
    const backendDesigns = readMetricNumber(effectiveProfile?.designsCount) ?? readMetricNumber(effectiveProfile?.collectionsCount);
    const localDesigns = Math.max(effectiveCollections.length, currentCollectionsWithBackgroundTasks.length);
    const designsCount = backendDesigns ?? localDesigns;
    const patchesCount = readMetricNumber(effectiveProfile?.patchesCount) ?? readMetricNumber(effectiveProfile?.followersCount) ?? 0;
    const totalThreads = readMetricNumber(effectiveProfile?.totalThreads) ?? readMetricNumber(effectiveProfile?.totalLikes) ?? 0;
    const totalReviews = readMetricNumber(effectiveProfile?.totalReviews) ?? 0;
    const stats: BrandHeaderStat[] = [];

    stats.push({ value: formatCount(patchesCount), label: patchesCount === 1 ? 'Patch' : 'Patches' });

    if (Number.isFinite(designsCount)) {
      stats.push({ value: formatCount(designsCount), label: designsCount === 1 ? 'Design' : 'Designs' });
    }

    stats.push({ value: formatCount(totalThreads), label: totalThreads === 1 ? 'Thread' : 'Threads' });

    stats.push({ value: formatCount(totalReviews), label: totalReviews === 1 ? 'Review' : 'Reviews' });

    return stats.slice(0, 4);
  }, [
    effectiveCollections.length,
    currentCollectionsWithBackgroundTasks.length,
    effectiveProfile?.collectionsCount,
    effectiveProfile?.designsCount,
    effectiveProfile?.followersCount,
    effectiveProfile?.patchesCount,
    effectiveProfile?.totalLikes,
    effectiveProfile?.totalThreads,
    effectiveProfile?.totalReviews,
  ]);
  const headerContactItems = useMemo<BrandHeaderContactItem[]>(() => {
    /**
     * Two different emails, two different rules.
     *
     * The ACCOUNT email is a credential — owner-only, redacted by the API for
     * anyone else, and never shown on a scanned or shared profile. The PUBLIC
     * CONTACT email is an address the brand deliberately published from their
     * store settings; the API only sends it once they have, so if it is here it
     * is meant to be seen. A visitor previously had no way at all to reach a
     * brand from their catalog, which is what this closes.
     *
     * The owner sees the published one too, so the header shows them exactly
     * what a visitor sees.
     */
    const publicContactEmail = readContactValue(effectiveProfile?.publicContactEmail) ?? '';
    /**
     * The account email falls back to the session ONLY for the account itself.
     *
     * `contactInfo.email` is populated only when the API recognises the caller
     * as the brand owner, so anything that costs us that recognition — a
     * profile read that raced token hydration, a cache entry written while
     * signed out — returns `null` and the owner saw no email on their own
     * catalog. The signed-in user's address is the same address and is already
     * in memory, so it is the right fallback.
     *
     * But `isOwner` is the WRONG gate for it. `isOwner` is a permission
     * (`canManageCatalog`, a role check), and staff with catalog-write pass it;
     * the API's `isOwnerViewer` is an identity (`viewerId === brand.id`) and
     * staff do not. Gating on the permission would have shown a staff member
     * THEIR OWN personal address rendered as the brand's contact email.
     *
     * So this compares identities, which is the same test the server makes,
     * evaluated on the data the server already sent. No profile, no fallback —
     * an empty row is correct, a wrong one is not.
     */
    const viewerIsBrandAccount = Boolean(
      user?.id && effectiveProfile?.id && user.id === effectiveProfile.id,
    );
    const ownerAccountEmail = isOwner
      ? readContactValue(effectiveProfile?.email) ??
        (viewerIsBrandAccount ? readContactValue(user?.email) : null) ??
        ''
      : '';
    /**
     * The catalogue publishes ways to reach the BRAND, not the brand's presence
     * on other platforms.
     *
     * `socialInstagram` / `socialFacebook` / `socialTwitter` are still collected
     * and still stored — they are simply not contact rows. They were, and the
     * result was a catalogue whose only tappable "contact" sent a shopper OFF
     * ARU to Instagram: a brand that had filled in a handle but not published a
     * contact email showed a social link where the email belonged, so the one
     * row a buyer would press to ask a question left the product behind.
     *
     * Reaching a brand happens in the app — the message action in the header is
     * the route, and it keeps the conversation (and any content reference) on
     * platform. Email/phone/website stay because they are the brand's own
     * business contacts rather than a third-party profile.
     */
    const candidates: BrandHeaderContactItem[] = [
      ...(publicContactEmail ? [{ label: 'Email', value: publicContactEmail }] : []),
      ...(isOwner && !publicContactEmail
        ? [{ label: 'Email', value: ownerAccountEmail }]
        : []),
      { label: 'Phone', value: readContactValue(effectiveProfile?.phoneNumber) ?? '' },
      { label: 'Website', value: readContactValue(effectiveProfile?.socialWebsite) ?? '' },
    ];

    /**
     * A row exists only when there is something in it. No placeholders.
     *
     * "Pending" rows were here to tell an owner which fields were still unset.
     * They were the wrong instrument: each one rendered as a real contact row —
     * icon, tappable, `mailto:Pending` — so the page grew entries that looked
     * like data and did nothing when pressed. An empty field says "empty"
     * perfectly well by not being drawn, and the place to demand these fields
     * is the verification submit, where they are now required rather than
     * merely labelled.
     */
    return candidates.filter((item) => item.value.length > 0);
  }, [
    effectiveProfile?.email,
    effectiveProfile?.publicContactEmail,
    effectiveProfile?.phoneNumber,
    effectiveProfile?.socialWebsite,
    effectiveProfile?.id,
    isOwner,
    user?.email,
    user?.id,
  ]);
  const headerBadges = useMemo(
    () =>
      getBrandBadges({
        ...resolveCatalogVerificationBadges(effectiveProfile),
        isStoreOpen: effectiveProfile?.isStoreOpen,
        storeStatus: effectiveProfile?.storeStatus,
        verificationStatus: effectiveProfile?.verificationStatus,
      }),
    [
      effectiveProfile?.isStoreOpen,
      effectiveProfile?.storeStatus,
      effectiveProfile?.verificationBadgeVisible,
      effectiveProfile?.verificationStatus,
      effectiveProfile?.verified,
    ],
  );
  const profileInitialLoading = profileQuery.isLoading && !effectiveProfile && !profileRef.current;
  /*
    `isPending` (no data yet), not `isLoading` (pending AND fetching).

    A list that has not started fetching yet — waiting on the brand id, on the
    deferred-work gate, or on the persisted cache restoring — is pending but
    not fetching, so `isLoading` was false and the grid was told "nothing to
    show": with the brand header already cached above it, the Content tab sat
    blank until the first card arrived. While a brand is known and the bucket
    has no data, the grid's skeleton now holds the space instead.
  */
  const hasListTarget = Boolean(targetBrandId);
  const activeListError = visibilityFilter === 'Drafts'
    ? draftsQuery.error
    : visibilityFilter === 'Needs Attention'
      ? needsAttentionQuery.error
      : visibilityFilter === 'In Review'
        ? inReviewQuery.error
        : collectionsQuery.error;
  const listInitialLoading = hasListTarget && (visibilityFilter === 'Drafts'
    ? draftsQuery.isPending && effectiveDrafts.length === 0
    : visibilityFilter === 'Needs Attention'
      ? needsAttentionQuery.isPending && effectiveCollections.length === 0
      : visibilityFilter === 'In Review'
        ? inReviewQuery.isPending && effectiveCollections.length === 0
        : collectionsQuery.isPending && effectiveCollections.length === 0);
  /*
    Hold the pager's height floor open while the active grid is still loading.

    The floor used to be dropped the moment ANY measurement existed for a page
    — including one taken off a skeleton or an empty state. That measurement is
    real but premature: it describes the loading placeholder, not the content,
    and once recorded it sized the pager to the placeholder.
    An already-settled empty catalogue still gets no floor, which is what keeps
    the blank-scroll-space fix intact.
  */
  const activeListFetching = visibilityFilter === 'Drafts'
    ? draftsQuery.isFetching
    : visibilityFilter === 'Needs Attention'
      ? needsAttentionQuery.isFetching
      : visibilityFilter === 'In Review'
        ? inReviewQuery.isFetching
        : collectionsQuery.isFetching;
  // Warm return must never flash a skeleton. The skeleton is reserved for a
  // genuine cold load where neither the profile nor the active grid has data.
  const activeListQuery = visibilityFilter === 'Drafts' ? draftsQuery : visibilityFilter === 'Needs Attention'
    ? needsAttentionQuery : visibilityFilter === 'In Review' ? inReviewQuery : collectionsQuery;
  const listDisposition = warmReadDisposition({
    hasData: activeListQuery.data !== undefined,
    pending: listInitialLoading,
    error: activeListError,
  });
  const listDenied = isSessionReadDenied(activeListError);
  const [catalogFocused, setCatalogFocused] = useState(false);
  useFocusEffect(useCallback(() => { setCatalogFocused(true); return () => setCatalogFocused(false); }, []));
  const catalogFailure = Boolean((profileQuery.error && !profileDenied) || (activeListError && !listDenied));
  useBoundedForegroundRetry({
    enabled: catalogFocused && catalogFailure && Boolean(targetBrandId),
    scope: profileViewerScope + ':' + targetBrandId + ':' + collectionOwnerId,
    retry: () => refreshCatalogQueries(queryClient, collectionOwnerId, targetBrandId),
  });
  const hasCachedCatalogContent =
    Boolean(effectiveProfile) ||
    effectiveCollections.length > 0 ||
    effectiveDrafts.length > 0;
  const showInitialSkeleton =
    !hasCachedCatalogContent &&
    Boolean(
      targetBrandId &&
      (profileInitialLoading || listInitialLoading),
    );
  const overlayScrollPadding = standardScreenBottomPadding;
  const catalogEndInset = overlayScrollPadding + tokens.spacing.xl;
  const contentIsCapped = useMemo(
    () => !listDenied && shouldCapGridHeight(catalogCollectionsForGrid(currentCollectionsWithBackgroundTasks).length),
    [currentCollectionsWithBackgroundTasks, listDenied],
  );
  const shouldMountShopTab = mountedTabs.has('Shop') || Boolean(routeProductId);
  const shouldMountReviewsTab = mountedTabs.has('Reviews');

  useEffect(() => {
    if (!catalogInitialSurfaceMarkedRef.current) {
      catalogInitialSurfaceMarkedRef.current = true;
      if (showInitialSkeleton) {
        navPerf.mark('cache_miss', 'tabs→catalog');
        navPerf.mark('cold_skeleton_rendered', 'tabs→catalog');
      } else if (hasCachedCatalogContent) {
        navPerf.mark('cache_hit', 'tabs→catalog');
        navPerf.mark('stale_ui_rendered', 'tabs→catalog');
        navPerf.mark('cached_or_empty_state_visible', 'tabs→catalog');
      } else {
        navPerf.mark('cached_or_empty_state_visible', 'tabs→catalog');
      }
    }
    if (!showInitialSkeleton && !profileInitialLoading && !listInitialLoading) {
      navPerf.dataReady('tabs→catalog');
    }
  }, [hasCachedCatalogContent, listInitialLoading, profileInitialLoading, showInitialSkeleton]);

  useEffect(() => {
    const refreshingCachedUi = hasCachedCatalogContent && (profileQuery.isFetching || activeListFetching);
    if (refreshingCachedUi && !catalogBackgroundRefreshActiveRef.current) {
      catalogBackgroundRefreshActiveRef.current = true;
      navPerf.mark('background_refresh_started', 'tabs→catalog');
      return;
    }
    if (!refreshingCachedUi && catalogBackgroundRefreshActiveRef.current) {
      catalogBackgroundRefreshActiveRef.current = false;
      navPerf.mark('background_refresh_completed', 'tabs→catalog');
    }
  }, [activeListFetching, hasCachedCatalogContent, profileQuery.isFetching]);

  // Tab configuration — UI labels only; keys stay Collections for routing/state.
  const storeAvailability = resolveStoreTabAvailability(effectiveProfile?.storeStatus, effectiveProfile?.isStoreOpen);
  const tabs = [
    { key: 'Collections', label: isOwner ? 'My Content' : 'Content' },
    { key: 'Shop', label: 'Shop', availability: storeAvailability },
    { key: 'Reviews', label: 'Reviews' },
  ];

  const handleMessageBrand = useCallback(() => {
    if (!targetBrandId) {
      toast.error('Brand profile is not ready yet.');
      return;
    }

    if (status !== 'authenticated') {
      drillDownPush({ pathname: '/(auth)/login', params: { next: `/catalog/${targetBrandId}` } } as any);
      return;
    }

    drillDownPush({ pathname: '/messages/[threadId]', params: { threadId: 'resolve', brandId: targetBrandId } } as any);
  }, [status, targetBrandId, toast]);

  const handleShareCollection = useCallback(
    async (collectionId: string) => {
      const collection = currentCollectionsRef.current.find((item) => item.id === collectionId);
      const title = collection?.title?.trim() || 'ARU design';
      const profileUrl = profileShareUrl ?? '';
      const url = profileUrl ? `${profileUrl}${profileUrl.includes('?') ? '&' : '?'}collectionId=${encodeURIComponent(collectionId)}` : '';

      try {
        await Share.share({
          title,
          message: url ? `${title}\n${url}` : title,
          url: url || undefined,
        });
      } catch {
        toast.error('Could not share this item.');
      }
    },
    [profileShareUrl, toast],
  );

  const handleToggleSaveCollection = useCallback(
    async (collection: CollectionDto) => {
      if (isOwner) return;
      if (status !== 'authenticated') {
        drillDownPush({ pathname: '/(auth)/login', params: { next: `/catalog/${targetBrandId ?? ''}` } } as any);
        return;
      }

      const wasSaved = Boolean(savedCatalogByIdRef.current[collection.id]);
      const savedBatchQueryKey = queryKeys.saved.batch('COLLECTION', savedCatalogIdsRef.current);
      setSavedCatalogById((current) => ({ ...current, [collection.id]: !wasSaved }));
      queryClient.setQueryData<Record<string, boolean>>(savedBatchQueryKey, (current) => ({
        ...(current ?? {}),
        [collection.id]: !wasSaved,
      }));
      setSavingCatalogById((current) => ({ ...current, [collection.id]: true }));

      try {
        if (wasSaved) {
          await SavedItemsApi.unsaveCatalogTarget({
            targetType: collection.entityType === 'DESIGN' ? 'DESIGN' : 'COLLECTION',
            collectionId: collection.id,
            legacyCollectionId: collection.id,
            designId: collection.entityType === 'DESIGN' ? collection.id : undefined,
          });
          toast.success(CLIP_REMOVED_TOAST);
        } else {
          await SavedItemsApi.saveCatalogTarget({
            targetType: collection.entityType === 'DESIGN' ? 'DESIGN' : 'COLLECTION',
            collectionId: collection.id,
            legacyCollectionId: collection.id,
            designId: collection.entityType === 'DESIGN' ? collection.id : undefined,
          });
          toast.success('Saved for later.');
        }
      } catch {
        setSavedCatalogById((current) => ({ ...current, [collection.id]: wasSaved }));
        queryClient.setQueryData<Record<string, boolean>>(savedBatchQueryKey, (current) => ({
          ...(current ?? {}),
          [collection.id]: wasSaved,
        }));
        toast.error('Could not update saved items.');
      } finally {
        setSavingCatalogById((current) => {
          const next = { ...current };
          delete next[collection.id];
          return next;
        });
      }
    },
    [isOwner, queryClient, status, targetBrandId, toast],
  );

  const shareActionOptions = useMemo(
    () => [
      {
        key: 'share-profile',
        title: 'Share profile',
        description: profileShareUrl ?? undefined,
        onPress: () => void handleNativeShareProfile(),
        disabled: !profileShareUrl,
      },
      {
        key: 'copy-profile-link',
        title: 'Copy profile link',
        description: profileShareUrl ?? undefined,
        onPress: () => void handleCopyProfileLink(),
        disabled: !profileShareUrl,
      },
      {
        key: 'show-qr-code',
        title: 'Show QR code',
        description: 'Open a scannable public brand profile QR.',
        onPress: () => setBrandQrOpen(true),
        disabled: !profileQrTargetUrl,
      },
    ],
    [handleCopyProfileLink, handleNativeShareProfile, profileQrTargetUrl, profileShareUrl],
  );

  const launchComposer = useCallback(
    (opts: { source?: DesignEditorMediaSource; openPicker: boolean }) => {
      navPerf.tap('create_design');
      navPerf.mark('create_design_option_selected');

      const doLaunch = () => {
        navPerf.mark('create_design_navigation_called');
        navPerf.navigationCalled();

        if (opts.openPicker && opts.source) {
          drillDownPush({
            pathname: '/catalog/create-design/composer',
            params: { autoOpenPickerSource: opts.source, brandId: targetBrandId },
          } as any);
        } else {
          drillDownPush({
            pathname: '/catalog/create-design/composer',
            params: { blank: '1', brandId: targetBrandId },
          } as any);
        }
      };

      doLaunch();
    },
    [targetBrandId, toast],
  );

  const createMenuRef = useRef<{ open: (e?: any) => void } | null>(null);

  const handleCreatePress = useCallback((e?: any) => {
    if (canManageCatalog(user) && userEmailVerified === false) {
      toast.error('Verify your email before creating designs.');
      return;
    }
    perfMark('catalog-plus-tap');
    createMenuRef.current?.open(e);
  }, [toast, user, userEmailVerified]);

  const createDesignOptions = useMemo<FloatingMenuOption[]>(
    () => [
      {
        key: 'camera',
        icon: '📷',
        title: 'Camera',
        onPress: () => launchComposer({ source: 'camera', openPicker: true }),
      },
      {
        key: 'library',
        icon: '🖼️',
        title: 'Photo library',
        onPress: () => launchComposer({ source: 'library', openPicker: true }),
      },
      {
        key: 'draft',
        icon: '📝',
        title: 'Start draft',
        onPress: () => launchComposer({ openPicker: false }),
      },
    ],
    [launchComposer],
  );

  // The same anchored control exposes role-safe actions: owner workspace actions,
  // signed-in shopper settings plus public sharing, or public sharing only.
  const profileMenuAnchorRef = useRef<View | null>(null);
  const profileMenuRef = useRef<{ open: (e?: any) => void } | null>(null);
  const profileMenuWidth = getProfileMenuWidth(windowWidth);
  const handleOpenProfileMenu = useCallback((e?: any) => {
    profileMenuRef.current?.open(e);
  }, []);
  const profileMenuOptions = useMemo<FloatingMenuOption[]>(
    () => {
      // Emoji + separators mirror the Studio profile menu so both menus read as
      // the same control (see `StudioProfileMenu` in app/(tabs)/studio/webview.tsx).
      if (isOwner) {
        // A brand that has not finished the store wizard has no store to
        // manage, so it must not be offered one. Showing "Store" here dropped
        // the brand into a Studio dashboard for a store that does not exist,
        // behind a verification notice — the entry point promised something the
        // destination could not deliver. Offer the wizard instead, which is the
        // action actually available to them.
        //
        // `null` means the status is still unknown; keep "Studio" (a brand with
        // a live store must never be locked out by a slow or failed request)
        // and let the Studio screen itself re-check on entry.
        const storeOption: FloatingMenuOption =
          storeSetupComplete === false
            ? {
                key: 'store-setup',
                icon: '🏗️',
                title: 'Set up store',
                onPress: () => drillDownPush({ pathname: '/studio', params: { routeKey: 'essentials', from: 'catalog' } } as any),
              }
            : {
                key: 'store',
                icon: <AruIcon name="market" size={16} />,
                title: 'Studio',
                onPress: () => topLevelNavigate('/studio' as any),
              };

        return [
          { key: 'settings', icon: <AruIcon name="settings" size={16} />, title: 'Settings', onPress: () => drillDownPush('/settings' as any) },
          storeOption,
        ];
      }

      const publicActions: FloatingMenuOption[] = [
        {
          key: 'share-profile',
          icon: '↗️',
          title: 'Share profile',
          onPress: () => void handleNativeShareProfile(),
          disabled: !profileShareUrl,
        },
        {
          key: 'copy-profile-link',
          icon: '🔗',
          title: 'Copy profile link',
          onPress: () => void handleCopyProfileLink(),
          disabled: !profileShareUrl,
        },
        {
          key: 'show-qr-code',
          icon: '🔳',
          title: 'Show QR code',
          onPress: () => setBrandQrOpen(true),
          disabled: !profileQrTargetUrl,
        },
      ];

      return status === 'authenticated'
        ? [
            { key: 'settings', icon: <AruIcon name="settings" size={16} />, title: 'Settings', onPress: () => drillDownPush('/settings' as any) },
            ...publicActions,
          ]
        : publicActions;
    },
    [
      handleCopyProfileLink,
      handleNativeShareProfile,
      isOwner,
      profileQrTargetUrl,
      profileShareUrl,
      status,
      storeSetupComplete,
    ],
  );

  if (!effectiveProfile && (profileDenied || !targetBrandId || !profileQuery.isPending || profileQuery.isPaused)) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.surface }]} edges={['top']}>
        <View style={styles.emptyState}>
          <AppText variant="subtitle">Could not load this brand profile. Check your connection and try again.</AppText>
          {targetBrandId && <Button title="Retry" onPress={() => void refreshCatalogQueries(queryClient, collectionOwnerId, targetBrandId)} />}
          <Button title="Back to Runway" onPress={() => router.replace('/')} />
        </View>
      </SafeAreaView>
    );
  }

  if (!effectiveProfile || showInitialSkeleton) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.surface }]} edges={[]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <CatalogLoadingSkeleton bottomPadding={overlayScrollPadding} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.surface }]} edges={[]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
        ref={outerScrollRef}
        nestedScrollEnabled
        style={styles.scrollView}
        scrollIndicatorInsets={{ bottom: overlayScrollPadding }}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: visualActiveTab === 'Collections' && contentIsCapped ? 0 : catalogEndInset },
        ]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleOuterScroll}
        onScrollEndDrag={handleOuterScrollSettled}
        onMomentumScrollEnd={handleOuterScrollSettled}
        // Any touch on the page ends a notification's highlight.
        onTouchStart={() => {
          cancelPendingRestore();
          if (highlightedDesignId) clearHighlight();
        }}
        onContentSizeChange={(_, height) => setOuterContentHeight(height)}
        onLayout={(e: LayoutChangeEvent) => {
          setContainerWidth(e.nativeEvent.layout.width);
          setOuterViewportHeight(e.nativeEvent.layout.height);
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* Profile Header */}
        {isOwner ? (
          <OwnerCatalogMediaHeader
            profile={effectiveProfile}
            isLoading={false}
            stats={headerStats}
            contactItems={headerContactItems}
            badges={headerBadges}
            onEditProfile={() => {
              if (!targetBrandId) return;
              drillDownPush({ pathname: '/catalog/edit-profile', params: { brandId: targetBrandId } } as any);
            }}
            onCreate={handleCreatePress}
            createAnchorRef={createAnchorRef}
            onViewAvatar={handleViewOwnerAvatar}
            onShare={() => setShareActionsOpen(true)}
            onOpenMenu={handleOpenProfileMenu}
            menuAnchorRef={profileMenuAnchorRef}
            qrTargetUrl={profileQrTargetUrl}
            onOpenQr={() => setBrandQrOpen(true)}
            onBack={handleBackNavigation}
            onSearch={() => drillDownPush('/search' as any)}
            onNotifications={() => drillDownPush('/notifications' as any)}
            unreadNotificationCount={unreadNotificationCount}
          />
        ) : (
          <BrandProfileHeader
            brandName={profileDisplayName}
            username={profileUsername || undefined}
            location={profileLocation}
            description={
              effectiveProfile?.brandDescription ??
              effectiveProfile?.description ??
              null
            }
            contactItems={headerContactItems}
            tags={profileTags}
            stats={headerStats}
            badges={headerBadges}
            avatarUrl={visitorAvatarUri ?? visitorAvatar.src ?? undefined}
            avatarFileId={visitorAvatar.fileId ?? undefined}
            publicMediaScope={effectiveProfile?.id && targetBrandId ? {actorId:userId ?? 'guest',subjectId:effectiveProfile.id,workspaceId:effectiveProfile.id} : null}
            profilePhotoViewState={effectiveProfile?.profilePhotoViewState ?? null}
            bannerUrl={visitorBanner.src ?? undefined}
            bannerFileId={visitorBanner.fileId ?? undefined}
            isOwner={false}
            isLoading={false}
            isPatched={isPatched}
            patchLoading={patchLoading}
            onPatch={patchEnabled ? handlePatch : undefined}
            onViewAvatar={handleViewVisitorAvatar}
            onShare={() => setShareActionsOpen(true)}
            qrTargetUrl={profileQrTargetUrl}
            onOpenQr={() => setBrandQrOpen(true)}
            onMessage={handleMessageBrand}
            onBack={handleBackNavigation}
            onSearch={() => drillDownPush('/search' as any)}
            onOpenMenu={handleOpenProfileMenu}
            menuAnchorRef={profileMenuAnchorRef}
            onNotifications={
              status === 'authenticated' ? () => drillDownPush('/notifications' as any) : undefined
            }
            unreadNotificationCount={status === 'authenticated' ? unreadNotificationCount : undefined}
          />
        )}

        {isOwner ? (
          <View style={[styles.brandSwitcherWrap, { backgroundColor: theme.colors.surface }]}>
            <BrandSwitcherSheet />
          </View>
        ) : null}

        {isOwner ? (
          <View style={[styles.verificationNoticeWrap, { backgroundColor: theme.colors.surface }]}>
            <EmailVerificationNotice
              context="catalog"
              userId={userId}
              email={user?.email}
              emailVerified={userEmailVerified}
            />
          </View>
        ) : null}

        {/* Tabs */}
        <View
          onLayout={handleTabsLayout}
          style={[styles.tabsWrapper, { borderBottomColor: theme.colors.border, backgroundColor: theme.colors.surface }]}
        >
          <Tabs
            tabs={tabs}
            activeTab={visualActiveTab}
            onTabChange={handleMainTabChange}
            swipeProgress={tabSwipeProgress}
          />
        </View>



        <Animated.ScrollView
          ref={tabPagerRef}
          onLayout={() => setPagerLayoutScope(measurementScope)}
          horizontal
          pagingEnabled
          nestedScrollEnabled
          directionalLockEnabled
          removeClippedSubviews={false}
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={handleTabPagerScroll}
          onScrollBeginDrag={handleTabPagerBeginDrag}
          onMomentumScrollBegin={handleTabPagerMomentumBegin}
          onMomentumScrollEnd={handleTabPagerMomentumEnd}
          onScrollEndDrag={handleTabPagerScrollEndDrag}
          style={[styles.tabPager, { height: activeTabPagerHeight }]}
          contentContainerStyle={styles.tabPagerContent}
        >
          <View
            style={[
              styles.tabPage,
              {
                width: Math.max(containerWidth, 1),
                minHeight: unmeasuredPageMinHeight(`Collections:${visibilityFilter}`),
              },
            ]}
          >
            <View key={`${measurementScope}:Collections`} collapsable={false} style={styles.tabPageContent} onLayout={(event) => handleTabPageLayout(`Collections:${visibilityFilter}`, event)}>
              {isOwner ? (
                <View style={styles.catalogControls}>
                  <VisibilityFilter
                    selected={visibilityFilter}
                    onChange={handleVisibilityChange}
                    showDrafts={isOwner}
                    draftsCount={statusCounts.drafts}
                    needsAttentionCount={statusCounts.needsAttention}
                    inReviewCount={statusCounts.inReview}
                  />
                </View>
              ) : null}

              {isOwner && failedDesignTasks.length > 0 ? (
                <View style={styles.failedTaskList}>
                  {failedDesignTasks.map((task) => (
                    <View
                      key={task.id}
                      style={[
                        styles.failedTaskCard,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.danger },
                      ]}
                    >
                      <AppText variant="captionBold" tone="danger" numberOfLines={1}>
                        ! {task.action === 'draft' ? 'Draft failed' : 'Publish failed'}
                      </AppText>
                      <AppText variant="bodyBold" numberOfLines={1}>
                        {task.title}
                      </AppText>
                      <AppText variant="captionRegular" tone="muted" numberOfLines={2}>
                        {task.error ?? task.message ?? 'Something went wrong. Please try again.'}
                      </AppText>
                      <View style={styles.failedTaskActions}>
                        <Button
                          title="Retry / Edit"
                          variant="primary"
                          size="sm"
                          onPress={() => handleRetryFailedTask(task)}
                        />
                        <Button
                          title="Dismiss"
                          variant="outline"
                          size="sm"
                          onPress={() => handleDismissFailedTask(task.id)}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}

              <CollectionsGrid
                collections={listDenied ? EMPTY_COLLECTIONS : currentCollectionsWithBackgroundTasks}
                islandEndInset={catalogEndInset}
                /*
                  Hardcoded `false` here is what made a loading tab render "No
                  Content Yet" and then jolt as the first card arrived. The grid
                  already draws a skeleton for this exact case; it was just
                  never told the bucket was still loading.
                */
                isLoading={listDisposition === 'loading'}
                isOwner={isOwner}
                showDrafts={visibilityFilter === 'Drafts'}
                // The visibility filter already names the status, so its cards
                // do not repeat it — "DRAFT" on every tile of the Drafts tab.
                impliedStatus={
                  visibilityFilter === 'Drafts'
                    ? 'DRAFT'
                    : REVIEW_VISIBILITY_STATUS[visibilityFilter] ?? null
                }
                onCollectionPress={handleCollectionPress}
                onEdit={handleEditCollection}
                onDelete={handleDeleteCollection}
                onShare={handleShareCollection}
                onSave={handleToggleSaveCollection}
                onClientRetry={handleRetryFailedCollection}
                onClientDismiss={handleDismissFailedCollection}
                savedById={savedCatalogById}
                saveBusyById={savingCatalogById}
                initialRenderCount={6}
                batchRenderCount={6}
                renderKey={`Collections:${visibilityFilter}`}
                highlightedId={highlightedDesignId}
                emptyComponent={
                  listDenied || listDisposition === 'error' ? (
                    <View>
                      <AppText variant="body" tone="muted">
                        Could not load this tab. Your saved content has not been removed.
                      </AppText>
                      <Button title="Retry" onPress={() => void handleRefresh()} loading={isRefreshing} />
                    </View>
                  ) : <EmptyCollections isOwner={isOwner} visibility={visibilityFilter} />
                }
              />
            </View>
          </View>

          <View
            style={[
              styles.tabPage,
              { width: Math.max(containerWidth, 1), minHeight: unmeasuredPageMinHeight('Shop') },
            ]}
          >
            <View key={`${measurementScope}:Shop`} collapsable={false} style={styles.tabPageContent} onLayout={(isOwner && storeSetupComplete === false) || (shouldMountShopTab && containerWidth > 0 && canonicalStoreBrandId) ? event => handleTabPageLayout('Shop', event) : undefined}>
            {/*
              A brand that has not finished store setup has no store to show, so
              the Shop tab rendered an empty product grid — indistinguishable
              from "this brand sells nothing" and offering no way forward. The
              owner gets the setup call to action instead; visitors keep the
              normal (empty) shop. `storeSetupComplete` is tri-state and only
              `false` gates: unknown must never lock an owner out of their own
              shop because a status request failed.
            */}
            {isOwner && storeSetupComplete === false ? (
              <StoreSetupRequiredNotice
                emailVerified={userEmailVerified !== false}
                onStartSetup={() =>
                  drillDownPush({ pathname: '/studio', params: { routeKey: 'essentials', from: 'catalog' } } as any)
                }
              />
            ) : shouldMountShopTab && containerWidth > 0 && canonicalStoreBrandId ? (
              isOwner ? <BrandShopTab
                key={`${canonicalStoreBrandId}:${profileViewerScope}`}
                brandId={canonicalStoreBrandId}
                isOwner={isOwner}
                containerWidth={containerWidth}
                initialProductId={routeProductId ?? null}
                enabled={dataActiveTab === 'Shop' || Boolean(routeProductId)}
              /> : <VisitorShopTabs
                brandId={canonicalStoreBrandId}
                viewerScope={profileViewerScope}
                containerWidth={containerWidth}
                initialProductId={routeProductId ?? null}
                enabled={dataActiveTab === 'Shop' || Boolean(routeProductId)}
                islandEndInset={catalogEndInset}
              />
            ) : null}
            </View>
          </View>

          <View
            style={[
              styles.tabPage,
              { width: Math.max(containerWidth, 1), minHeight: unmeasuredPageMinHeight('Reviews') },
            ]}
          >
            <View key={`${measurementScope}:Reviews`} collapsable={false} style={styles.tabPageContent} onLayout={dataActiveTab === 'Reviews' && shouldMountReviewsTab && canonicalStoreBrandId ? event => handleTabPageLayout('Reviews', event) : undefined}>
            {/* Reviews stays lazy until first activation to keep catalogue shell-first. */}
            {shouldMountReviewsTab && canonicalStoreBrandId ? (
              <BrandReviewsTab key={profileViewerScope} brandId={canonicalStoreBrandId} enabled={dataActiveTab === 'Reviews'} />
            ) : (
              <View style={styles.tabContent} />
            )}
            </View>
          </View>
        </Animated.ScrollView>
      </ScrollView>

      <MobileProfileImageModal
        visible={isAvatarModalOpen}
        imageUrl={modalAvatarUri}
        onClose={() => setIsAvatarModalOpen(false)}
      />

      <AppActionSheet
        visible={shareActionsOpen}
        title="Share brand"
        subtitle={profileShareUrl ?? 'Profile link is not available yet.'}
        options={shareActionOptions}
        onClose={() => setShareActionsOpen(false)}
      />

      <CreateMenuWrapper ref={createMenuRef} anchorRef={createAnchorRef} options={createDesignOptions} clearTrigger onOpened={warmDesignEditorMetadata} />

      {/* Same width as Studio's profile menu — see `getProfileMenuWidth`. */}
      <CreateMenuWrapper
        ref={profileMenuRef}
        anchorRef={profileMenuAnchorRef}
        options={profileMenuOptions}
        width={profileMenuWidth}
      />

      <AppQrSheet
        visible={brandQrOpen}
        title={`${profileDisplayName} QR code`}
        subtitle="Scan to open this public brand profile."
        qrValue={profileQrTargetUrl}
        displayUrl={profileShareUrl}
        username={profileUsername || effectiveProfile?.username}
        shareMessage={profileShareMessage}
        onClose={() => setBrandQrOpen(false)}
      />

      <AppConfirmDialog
        visible={Boolean(draftDeleteTarget)}
        title={visibilityFilter === 'Drafts' ? 'Delete draft?' : 'Delete collection?'}
        description={`This permanently deletes "${draftDeleteTarget?.title || 'Untitled collection'}". This action cannot be reversed.`}
        confirmLabel={visibilityFilter === 'Drafts' ? 'Delete Draft' : 'Delete Collection'}
        destructive
        loading={draftDeleteBusy}
        confirmDisabled={draftDeletePhrase !== 'DELETE'}
        onCancel={() => {
          if (!draftDeleteBusy) {
            setDraftDeleteTarget(null);
            setDraftDeletePhrase('');
          }
        }}
        onConfirm={confirmDraftDelete}
      >
        <Input
          label="Type DELETE to confirm"
          value={draftDeletePhrase}
          onChangeText={setDraftDeletePhrase}
          autoCapitalize="characters"
          autoCorrect={false}
        />
      </AppConfirmDialog>


    </SafeAreaView>
  );
}

// Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬
// Styles
// Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: tokens.spacing.xl,
  },
  skeletonScrollContent: {
    paddingBottom: tokens.spacing.xl,
    gap: tokens.spacing.lg,
  },
  skeletonTabsRow: {
    flexDirection: 'row',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
  },
  skeletonCard: {
    width: '48%',
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    padding: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  skeletonCardTitle: {
    marginTop: tokens.spacing.xs,
  },
  tabsWrapper: {
    borderBottomWidth: 0,
  },
  brandSwitcherWrap: {
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.md,
    paddingBottom: tokens.spacing.xs,
  },
  verificationNoticeWrap: {
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.sm,
  },
  catalogControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  failedTaskList: {
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  failedTaskCard: {
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    padding: tokens.spacing.md,
    gap: tokens.spacing.xs,
  },
  failedTaskActions: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.xs,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 2,
    gap: 8,
  },
  // Tab content
  tabPager: {
    width: '100%',
    overflow: 'visible',
  },
  tabPagerContent: {
    alignItems: 'flex-start',
  },
  tabPage: {
    overflow: 'visible',
    alignSelf: 'flex-start',
    flexShrink: 0,
  },
  tabPageContent: {
    width: '100%',
    alignSelf: 'flex-start',
    flexShrink: 0,
  },
  tabContent: {
    paddingVertical: tokens.spacing.lg,
  },

  // Empty state
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.xl,
    paddingVertical: tokens.spacing.lg,
  },
  emptyTitle: {
    marginTop: tokens.spacing.md,
    textAlign: 'center',
  },
  emptySubtitle: {
    marginTop: tokens.spacing.sm,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: tokens.spacing.lg,
    borderRadius: tokens.radius.md,
    overflow: 'hidden',
  },
});
