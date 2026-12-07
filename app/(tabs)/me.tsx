import { useScopedMediaPicker } from '@/src/hooks/useScopedMediaPicker';
import { useOrderQueueRefresh } from '@/src/features/orders/useOrderQueueRefresh';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';

import EmailVerificationNotice from '@/components/auth/EmailVerificationNotice';
import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import type { AruIconLookupName } from '@/src/icons/aruIconRegistry';
import { BrandHeader } from '@/components/ui/BrandHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ComputedSizeChip } from '@/components/sizing/ComputedSize';
import { UnifiedProductCard } from '@/components/commerce/UnifiedProductCard';
import { BackLink } from '@/components/ui/InlineNavLink';
import { Input } from '@/components/ui/Input';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { Skeleton } from '@/components/ui/Skeleton';
import { StableImage } from '@/components/ui/StableImage';
import { OrderListRow } from '@/components/orders/OrderListRow';
import ProfileImageModal from '@/components/profile/ProfileImageModal';
import { ProfileApi, type ComputedSizeFitProfile, type PatchedBrand, type SavedItem, type SizeFitProfile, type UserProfile } from '@/src/api/ProfileApi';
import { BuyerOrdersApi, type BuyerOrderSummary } from '@/src/api/BuyerOrdersApi';
import { ProfilePhotoViewApi } from '@/src/api/ProfilePhotoViewApi';
import {
  useDataUsable,
  useFirstMeaningfulRender,
  useScreenArrival,
  useSkeletonTiming,
} from '@/src/perf/usePerfStages';
import { readWarmScreenState, subscribeWarmScreenState } from '@/src/state/screenWarmState';
import {
  fetchShopperProfileWarmState,
  shopperProfileWarmStateKey,
} from '@/src/profile/shopperProfileWarmup';
import { persistScreenState } from '@/src/state/persistentScreenCache';
import { trackMobileEvent } from '@/src/analytics/mobileAnalytics';
import { useAuth, type AuthUser } from '@/src/auth/AuthContext';
import { drainPendingEmailVerification } from '@/src/auth/pendingEmailVerification';
import { useFrameBatchedItems } from '@/src/hooks/useFrameBatchedItems';
import { useDeferredScreenWork } from '@/src/hooks/useDeferredScreenWork';
import { resolveComputedSizeState } from '@/src/features/sizing/computedSize';
import { useResolvedImageUri } from '@/src/hooks/useResolvedImageUri';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { createUnviewedProfilePhotoViewState } from '@/src/types/profilePhoto';
import { resolveIdentity } from '@/src/utils/identity';
import { profileDevWarn } from '@/src/features/feed/utils/feedDiagnostics';
import { useScreenChrome } from '@/src/system/ScreenChrome';
import { routeForDesignTarget, routeForStoreCollectionTarget } from '@/src/utils/mobileRouting';
import { navPerf } from '@/src/utils/navPerf';
import { drillDownPush, topLevelNavigate } from '@/src/utils/mobileNavigation';
import { compressPickedImage } from '@/src/utils/imageCompression';
import {
  refreshUnreadNotificationCount,
  useUnreadNotificationCount,
} from '@/src/realtime/notifications';
import {
  MOBILE_UPLOAD_POLICIES,
  getMobileUploadValidationMessage,
  assertValidPickedUploadAsset,
} from '@/src/utils/uploadValidation';
import { formatMoney } from '@/src/utils/money';
import { CLIPS_TAB_LABEL } from '@/src/constants/clipping';
import {
  applyOrderSummaryUpdate,
  getOrderRevision,
  subscribeOrderChanges,
} from '@/src/features/orders/orderRevision';
import { getClipRevision } from '@/src/features/clipping/clipRevision';

type ProfileTab = 'Saved' | 'Patches' | 'Orders';

type ProfileState = {
  profile: UserProfile | null;
  sizeFit: SizeFitProfile | null;
  computedSizeFit: ComputedSizeFitProfile | null;
  saved: SavedItem[];
  patches: PatchedBrand[];
  orders: BuyerOrderSummary[];
};

const PROFILE_LOGIN_ROUTE = { pathname: '/(auth)/login', params: { next: '/(tabs)/me' } } as const;

const PROFILE_TABS: ProfileTab[] = ['Saved', 'Patches', 'Orders'];
const PROFILE_INITIAL_SECTION_ITEMS = 6;
const PROFILE_SECTION_BATCH_ITEMS = 8;
const PROFILE_ORDERS_PREVIEW_LIMIT = 6;
const PROFILE_ORDERS_SEARCH_THRESHOLD = 5;
const SAVED_CARD_GAP = tokens.spacing.md;

const getSavedLooksCountBucket = (count: number) => {
  if (count <= 0) return '0';
  if (count <= 2) return '1-2';
  if (count <= 9) return '3-9';
  return '10+';
};

const getProfileTabLabel = (tab: ProfileTab) => (tab === 'Saved' ? CLIPS_TAB_LABEL : tab);

const getProfileStatLabel = (tab: ProfileTab) =>
  tab === 'Saved' ? 'Clipped' : tab;

function createEmptyProfileState(): ProfileState {
  return {
    profile: null,
    sizeFit: null,
    computedSizeFit: null,
    saved: [],
    patches: [],
    orders: [],
  };
}

function buildFallbackProfile(user: AuthUser | null): UserProfile | null {
  if (!user?.id) return null;
  const identity = resolveIdentity(user);

  return {
    id: user.id,
    username: user.username?.trim() ?? '',
    firstName: user.firstName?.trim() ?? '',
    lastName: user.lastName?.trim() ?? '',
    email: user.email ?? null,
    themePreference: user.themePreference,
    profileImage: identity.avatarSrc,
    profileImageId: identity.avatarFileId,
    profileImageFile:
      identity.avatarSrc || identity.avatarFileId
        ? {
            id: identity.avatarFileId,
            s3Url: identity.avatarSrc,
            url: identity.avatarSrc,
          }
        : null,
    bannerImage: user.bannerImage ?? null,
    address: null,
    location: null,
    profileVisibility: 'UNLOCKED',
    showUsername: true,
    showLocation: true,
    profilePhotoUpdatedAt: user.profilePhotoUpdatedAt ?? null,
    profilePhotoViewState: null,
    isEmailVerified: typeof user.isEmailVerified === 'boolean' ? user.isEmailVerified : false,
    createdAt: user.updatedAt ?? null,
  };
}

function getHttpStatus(error: unknown): number | null {
  const status = Number((error as any)?.response?.status ?? 0);
  return Number.isFinite(status) && status > 0 ? status : null;
}

function isNotFoundError(error: unknown): boolean {
  return getHttpStatus(error) === 404;
}

function EmptyState({
  icon,
  emoji,
  title,
  body,
  cta,
  onPress,
}: {
  icon?: React.ReactNode;
  emoji?: string;
  title: string;
  body: string;
  cta: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Card padding="md" style={[styles.emptyCard, { backgroundColor: theme.colors.surfaceAlt }]}>
      {icon ?? (emoji ? <AppText variant="display">{emoji}</AppText> : null)}
      <AppText variant="subtitle">{title}</AppText>
      <AppText variant="body" tone="muted" style={styles.emptyBody}>
        {body}
      </AppText>
      <Button title={cta} size="sm" onPress={onPress} fullWidth />
    </Card>
  );
}

function ProfileSkeleton({ bottomPadding }: { bottomPadding: number }) {
  return (
    <View style={[styles.skeletonWrap, { paddingBottom: bottomPadding }]}>
      <View style={styles.skeletonHeader}>
        <Skeleton width={80} height={80} borderRadius={tokens.radius.xl} />
        <View style={styles.skeletonHeaderText}>
          <Skeleton width="60%" height={20} borderRadius={6} />
          <Skeleton width="40%" height={16} borderRadius={4} />
        </View>
      </View>
      <View style={styles.skeletonStats}>
        <Skeleton width={60} height={40} borderRadius={8} />
        <Skeleton width={60} height={40} borderRadius={8} />
        <Skeleton width={60} height={40} borderRadius={8} />
      </View>
      <View style={styles.skeletonTabs}>
        <Skeleton width="30%" height={32} borderRadius={16} />
        <Skeleton width="30%" height={32} borderRadius={16} />
        <Skeleton width="30%" height={32} borderRadius={16} />
      </View>
      <View style={styles.skeletonList}>
        {Array.from({ length: 5 }).map((_, i) => (
          <View key={i} style={styles.skeletonItem}>
            <Skeleton width={50} height={50} borderRadius={tokens.radius.lg} />
            <View style={styles.skeletonItemText}>
              <Skeleton width="70%" height={16} borderRadius={4} />
              <Skeleton width="50%" height={14} borderRadius={4} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function ProfileSectionSkeleton() {
  return (
    <View style={styles.skeletonList} accessibilityLabel="Loading recent orders">
      {Array.from({ length: 3 }).map((_, index) => (
        <View key={index} style={styles.skeletonItem}>
          <Skeleton width={50} height={50} borderRadius={tokens.radius.lg} />
          <View style={styles.skeletonItemText}>
            <Skeleton width="70%" height={16} borderRadius={tokens.radius.sm} />
            <Skeleton width="46%" height={14} borderRadius={tokens.radius.sm} />
          </View>
        </View>
      ))}
    </View>
  );
}

function ProfileAction({
  emoji,
  icon,
  label,
  accent,
  onPress,
}: {
  emoji: string;
  icon?: AruIconLookupName;
  label: string;
  accent: 'primary' | 'success' | 'warning' | 'neutral';
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const accentColor =
    accent === 'neutral' ? theme.colors.controlSurfaceActive : theme.colors[accent];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.actionCard,
        { backgroundColor: pressed ? theme.colors.surfaceAlt : 'transparent' },
      ]}
    >
      <View style={[styles.actionIcon, { backgroundColor: accentColor }]}>
        {icon ? (
          <AruIcon name={icon} size={17} theme={accent === 'neutral' ? undefined : 'dark'} />
        ) : (
          <AppText variant="captionBold">{emoji}</AppText>
        )}
      </View>
      <AppText variant="captionBold" numberOfLines={2} style={styles.actionLabel}>{label}</AppText>
    </Pressable>
  );
}


function SavedDesignCard({ item, width }: { item: SavedItem; width: number }) {
  const destinationId =
    item.targetType === 'DESIGN'
      ? item.designId ?? item.targetId
      : item.targetType === 'PRODUCT'
        ? item.productId ?? item.targetId
        : item.targetType === 'COLLECTION_MEDIA'
          ? item.collectionId ?? item.targetId
          : item.collectionId ?? item.targetId;
  const onPress = () => {
    navPerf.tap('wishlist→product');
    navPerf.navigationCalled();
    if (item.targetType === 'PRODUCT') {
      drillDownPush({ pathname: '/products/[productId]', params: { productId: destinationId } } as any);
      return;
    }
    if (item.targetType === 'COLLECTION') {
      drillDownPush(routeForStoreCollectionTarget(destinationId) as any);
      return;
    }
    drillDownPush(
      routeForDesignTarget(destinationId, {
        coverImage: item.thumbnail ?? null,
      }) as any,
    );
  };
  return (
    <UnifiedProductCard
      width={width}
      title={item.title}
      priceLabel={typeof item.price === 'number' ? formatMoney(item.price) : null}
      mediaSrc={item.thumbnail ?? null}
      analyticsSourceScreen="profile_saved"
      onPress={onPress}
    />
  );
}

function PatchRow({ brand }: { brand: PatchedBrand }) {
  const { theme } = useTheme();
  const identity = resolveIdentity(brand);
  const avatarUri = useResolvedImageUri({
    src: identity.avatarSrc ?? undefined,
    fileId: identity.avatarFileId ?? undefined,
    enabled: Boolean(identity.avatarSrc || identity.avatarFileId),
  });

  return (
    <Pressable
      onPress={() =>
        drillDownPush({
          pathname: '/catalog/[brandId]',
          params: { brandId: brand.id },
        } as any)
      }
      style={({ pressed }) => [styles.listCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }, pressed ? styles.pressed : null]}
    >
      {avatarUri ? (
        <StableImage uri={avatarUri} containerStyle={styles.rowAvatar} imageStyle={styles.rowAvatar} />
      ) : (
        <View style={[styles.rowAvatar, { backgroundColor: theme.colors.primarySoft }]}>
          <AppText variant="captionBold" tone="primary">{identity.initials}</AppText>
        </View>
      )}
      <View style={styles.listCopy}>
        <AppText variant="bodyBold" numberOfLines={1}>{identity.displayName}</AppText>
        <AppText variant="captionRegular" tone="muted" numberOfLines={1}>
          {identity.locationLabel || identity.handle || 'Patched brand'}
        </AppText>
      </View>
    </Pressable>
  );
}


export default function BuyerProfileScreen() {
  const { theme } = useTheme();
  const { standardScreenBottomPadding } = useScreenChrome();
  const deferredWorkReady = useDeferredScreenWork();
  const contentBottomPadding = standardScreenBottomPadding;
  const { status, sessionSettled, user, updateUser, validateToken, signOut } = useAuth();
  const toast = useToast();
  const params = useLocalSearchParams<{ tab?: string | string[] }>();
  const requestedTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const warmProfileStateKey = user?.id ? shopperProfileWarmStateKey(user.id) : null;
  const initialWarmProfileState = warmProfileStateKey ? readWarmScreenState<ProfileState>(warmProfileStateKey) : null;

  const [state, setState] = useState<ProfileState>(() => initialWarmProfileState ?? createEmptyProfileState());
  const [loading, setLoading] = useState(() => !initialWarmProfileState);
  const [ordersLoading, setOrdersLoading] = useState(() => !initialWarmProfileState);
  const [orderKind, setOrderKind] = useState<'all' | 'STANDARD' | 'CUSTOM'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTab>('Saved');
  const hasWarmProfileSnapshotRef = useRef(Boolean(initialWarmProfileState));
  const unreadNotificationCount = useUnreadNotificationCount();
  const { width: windowWidth } = useWindowDimensions();
  const savedCardWidth = Math.floor(
    (windowWidth - tokens.spacing.lg * 2 - SAVED_CARD_GAP) / 2,
  );

  useEffect(() => {
    navPerf.screenMounted('tabs→me');
    navPerf.firstVisibleUi('tabs→me');
    if (initialWarmProfileState) {
      navPerf.mark('cache_hit', 'tabs→me');
      navPerf.mark('stale_ui_rendered', 'tabs→me');
    } else {
      navPerf.mark('cache_miss', 'tabs→me');
      if (status === 'loading') navPerf.mark('cold_skeleton_rendered', 'tabs→me');
    }
  }, []);

  React.useLayoutEffect(() => {
    navPerf.shellVisible('tabs→me');
  }, []);

  useScreenArrival('tabs→me');
  useFirstMeaningfulRender(Boolean(state.profile), 'me:profile');
  useDataUsable(Boolean(state.profile), 'me:profile');
  useSkeletonTiming(loading, 'me:profile');
  const savedLooksOpenedTrackedRef = useRef(false);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const loadRequestIdRef = useRef(0);
  const lastProfileLoadAtRef = useRef(0);
  const lastUserIdRef = useRef<string | null>(null);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (!warmProfileStateKey || !state.profile) return;
    persistScreenState(warmProfileStateKey, state);
  }, [state, warmProfileStateKey]);

  const fallbackProfile = useMemo(() => buildFallbackProfile(user), [user]);
  const fallbackProfileRef = useRef(fallbackProfile);
  fallbackProfileRef.current = fallbackProfile;
  const profileRecord = state.profile ?? fallbackProfile;
  const profileIdentity = useMemo(() => resolveIdentity(profileRecord), [profileRecord]);
  const shopperEmail = user?.email?.trim() || profileRecord?.email?.trim() || null;
  const shopperAddress = useMemo(() => {
    const parts = [
      profileRecord?.city?.trim(),
      profileRecord?.state?.trim(),
      profileRecord?.country?.trim(),
    ].filter(Boolean);
    if (parts.length > 0) return parts.join(', ');
    return (
      profileRecord?.location?.trim() ||
      profileIdentity.locationLabel ||
      profileRecord?.address?.trim() ||
      null
    );
  }, [profileIdentity.locationLabel, profileRecord]);
  const profileCounts = useMemo(
    () => ({
      saved: state.saved.length,
      patches: state.patches.length,
      orders: state.orders.length,
    }),
    [state.orders.length, state.patches.length, state.saved.length],
  );
  const visibleSavedItems = useFrameBatchedItems(state.saved, {
    enabled: activeTab === 'Saved',
    initialCount: PROFILE_INITIAL_SECTION_ITEMS,
    batchCount: PROFILE_SECTION_BATCH_ITEMS,
    resetKey: `Saved:${state.saved.length}:${state.saved[0]?.id ?? ''}:${state.saved[state.saved.length - 1]?.id ?? ''}`,
  });
  const visiblePatchItems = useFrameBatchedItems(state.patches, {
    enabled: activeTab === 'Patches',
    initialCount: PROFILE_INITIAL_SECTION_ITEMS,
    batchCount: PROFILE_SECTION_BATCH_ITEMS,
    resetKey: `Patches:${state.patches.length}:${state.patches[0]?.id ?? ''}:${state.patches[state.patches.length - 1]?.id ?? ''}`,
  });
  const orderMatches = useMemo(() => {
    const query = orderSearch.trim().toLowerCase();
    return state.orders.filter((order) => {
      if (orderKind !== 'all' && order.kind !== orderKind) return false;
      if (!query) return true;
      return [order.title, order.brandName, order.status, order.sourceLabel, order.id]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [orderKind, orderSearch, state.orders]);

  const visibleOrderItems = useFrameBatchedItems(orderMatches, {
    enabled: activeTab === 'Orders',
    initialCount: PROFILE_INITIAL_SECTION_ITEMS,
    batchCount: PROFILE_SECTION_BATCH_ITEMS,
    resetKey: `Orders:${orderKind}:${orderSearch}:${orderMatches.length}:${orderMatches[0]?.id ?? ''}:${orderMatches[orderMatches.length - 1]?.id ?? ''}`,
  });

  const orderKindTabs = useMemo(
    () => [
      { key: 'all' as const, label: 'All' },
      { key: 'STANDARD' as const, label: 'Standard' },
      { key: 'CUSTOM' as const, label: 'Custom' },
    ],
    [],
  );

  const profileTabItems = useMemo(
    () => PROFILE_TABS.map((tab) => ({ key: tab, label: getProfileTabLabel(tab) })),
    [],
  );

  useEffect(() => {
    if (status !== 'authenticated' || activeTab !== 'Saved' || savedLooksOpenedTrackedRef.current) return;
    savedLooksOpenedTrackedRef.current = true;
    trackMobileEvent('saved_looks_opened', {
      sourceScreen: 'profile',
      savedCountBucket: getSavedLooksCountBucket(state.saved.length),
    });
  }, [activeTab, state.saved.length, status]);

  useEffect(() => {
    loadRequestIdRef.current += 1;
    lastProfileLoadAtRef.current = 0;

    if (status === 'authenticated' && user?.id) {
      if (lastUserIdRef.current !== user.id) {
        lastUserIdRef.current = user.id;
        const cachedState = warmProfileStateKey ? readWarmScreenState<ProfileState>(warmProfileStateKey) : null;
        setState(cachedState ?? createEmptyProfileState());
        setError(null);
        setLoading(!cachedState);
        setRefreshing(false);
        hasWarmProfileSnapshotRef.current = Boolean(cachedState);
      }
      return;
    }

    lastUserIdRef.current = null;
    setState(createEmptyProfileState());
    setError(null);
    setLoading(false);
    setRefreshing(false);
    hasWarmProfileSnapshotRef.current = false;
  }, [status, user?.id, warmProfileStateKey]);

  useEffect(() => {
    if (!warmProfileStateKey) return undefined;

    return subscribeWarmScreenState(warmProfileStateKey, () => {
      if (hasWarmProfileSnapshotRef.current) return;
      const snapshot = readWarmScreenState<ProfileState>(warmProfileStateKey);
      if (!snapshot?.profile) return;

      hasWarmProfileSnapshotRef.current = true;
      setState(snapshot);
      setLoading(false);
      setOrdersLoading(false);
      setError(null);
    });
  }, [warmProfileStateKey]);


  useEffect(() => {
    if (!requestedTab) return;
    const normalized = requestedTab.trim().toLowerCase();
    if (normalized === 'patches') setActiveTab('Patches');
    if (normalized === 'orders') {
      setActiveTab('Orders');
      return;
    }
    if (normalized === 'saved') setActiveTab('Saved');
  }, [requestedTab]);

  const load = useCallback(async (options?: { silent?: boolean; force?: boolean }) => {
    const silent = options?.silent ?? false;
    if (status !== 'authenticated' || !user?.id) {
      setLoading(false);
      setOrdersLoading(false);
      setRefreshing(false);
      setState(createEmptyProfileState());
      return;
    }

    const now = Date.now();
    if (!options?.force && now - lastProfileLoadAtRef.current < 15_000) {
      setLoading(false);
      setOrdersLoading(false);
      setRefreshing(false);
      return;
    }
    lastProfileLoadAtRef.current = now;

    const requestId = ++loadRequestIdRef.current;
    if (!silent && !hasWarmProfileSnapshotRef.current) {
      setLoading(true);
    }
    setOrdersLoading(true);
    setError(null);
    try {
      if (!options?.force && !stateRef.current.profile) {
        const warmSnapshot = await fetchShopperProfileWarmState(user.id);
        if (requestId !== loadRequestIdRef.current) return;

        if (warmSnapshot) {
          setState(warmSnapshot);
          hasWarmProfileSnapshotRef.current = true;
          if (warmProfileStateKey) persistScreenState(warmProfileStateKey, warmSnapshot);
          setError(null);
          return;
        }
      }

      const [profileResult, sizeFitResult, computedSizeFitResult, savedResult, patchesResult, ordersResult] = await Promise.allSettled([
        ProfileApi.getMe(),
        ProfileApi.getSizeFit(),
        ProfileApi.getComputedSizeFit(),
        ProfileApi.getSaved(),
        ProfileApi.getPatches(user.id),
        BuyerOrdersApi.list({ limit: PROFILE_ORDERS_PREVIEW_LIMIT }),
      ]);

      if (requestId !== loadRequestIdRef.current) return;

      const previousState = stateRef.current;
      const nextProfile =
        profileResult.status === 'fulfilled' && profileResult.value
          ? profileResult.value
          : previousState.profile ?? fallbackProfileRef.current;
      const nextSizeFit = sizeFitResult.status === 'fulfilled' ? sizeFitResult.value : previousState.sizeFit;
      const nextComputedSizeFit =
        computedSizeFitResult.status === 'fulfilled' ? computedSizeFitResult.value : previousState.computedSizeFit;
      const nextSaved = savedResult.status === 'fulfilled' ? savedResult.value : previousState.saved;
      const nextPatches = patchesResult.status === 'fulfilled' ? patchesResult.value : previousState.patches;
      const nextOrders = ordersResult.status === 'fulfilled' ? ordersResult.value : previousState.orders;
      const profileFailed = profileResult.status === 'rejected' && !isNotFoundError(profileResult.reason);
      const optionalFailures = [
        { section: 'size-fit', endpoint: '/users/me/size-fit', result: sizeFitResult },
        { section: 'size-fit-computed', endpoint: '/users/me/size-fit/computed', result: computedSizeFitResult },
        { section: 'saved', endpoint: '/saved/me', result: savedResult },
        { section: 'patches', endpoint: `/users/${user.id}/patches`, result: patchesResult },
        { section: 'orders', endpoint: '/store/orders + /custom-orders', result: ordersResult },
      ].filter((entry) => entry.result.status === 'rejected');

      optionalFailures.forEach((entry) => {
        const reason = entry.result.status === 'rejected' ? entry.result.reason : null;
        profileDevWarn('section-load-failed', {
          section: entry.section,
          endpoint: entry.endpoint,
          status: reason?.response?.status ?? reason?.status ?? null,
        });
      });

      setState({
        profile: nextProfile,
        sizeFit: nextSizeFit,
        computedSizeFit: nextComputedSizeFit,
        saved: nextSaved,
        patches: nextPatches,
        orders: nextOrders,
      });
      hasWarmProfileSnapshotRef.current = true;

      if (warmProfileStateKey) {
        persistScreenState(warmProfileStateKey, {
          profile: nextProfile,
          sizeFit: nextSizeFit,
          computedSizeFit: nextComputedSizeFit,
          saved: nextSaved,
          patches: nextPatches,
          orders: nextOrders,
        });
      }

      if (profileFailed) {
        setError('Profile could not refresh right now.');
      } else {
        setError(null);
      }
    } catch (nextError) {
      if (requestId !== loadRequestIdRef.current) return;
      setState((current) => ({
        ...current,
        profile: fallbackProfileRef.current,
      }));
      hasWarmProfileSnapshotRef.current = true;
      setError(nextError instanceof Error ? nextError.message : 'Unable to load your profile.');
    } finally {
      if (requestId === loadRequestIdRef.current) {
        if (!silent) {
          setLoading(false);
        }
        setOrdersLoading(false);
        setRefreshing(false);
      }
    }
    // Primitives only — see `fallbackProfileRef` above.
  }, [status, user?.id, warmProfileStateKey]);

  useOrderQueueRefresh(() => { void load({ silent: true, force: true }); }, status === 'authenticated' && activeTab === 'Orders', user?.id);

  useEffect(() => {
    navPerf.mark('background_refresh_started', 'tabs→me');
    void load().finally(() => {
      navPerf.mark('background_refresh_completed', 'tabs→me');
    });
  }, [load]);

  const refreshSizeFit = useCallback(async () => {
    try {
      const [nextSizeFit, nextComputed] = await Promise.all([
        ProfileApi.getSizeFit(),
        ProfileApi.getComputedSizeFit().catch(() => null),
      ]);
      setState((current) => ({
        ...current,
        sizeFit: nextSizeFit ?? current.sizeFit,
        computedSizeFit: nextComputed ?? current.computedSizeFit,
      }));
    } catch {
      // Keep what is on screen.
    }
  }, []);

  const hasFocusedOnceRef = useRef(false);
  const lastClipRevisionRef = useRef(getClipRevision());
  const lastOrderRevisionRef = useRef(getOrderRevision());
  useEffect(() => {
    return subscribeOrderChanges((change) => {
      lastOrderRevisionRef.current = getOrderRevision();
      const summary = change.summary;
      if (!summary) { void load({ force: true }); return; }

      setState((current) => ({
        ...current,
        orders: applyOrderSummaryUpdate(current.orders, summary),
      }));
    });
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      if (!deferredWorkReady) return undefined;
      void refreshUnreadNotificationCount({
        authenticated: status === 'authenticated',
        forceRefresh: true,
      });
      if (hasFocusedOnceRef.current && status === 'authenticated') {
        void refreshSizeFit();
      }

      if (status === 'authenticated' && lastClipRevisionRef.current !== getClipRevision()) {
        lastClipRevisionRef.current = getClipRevision();
        void load({ silent: true, force: true });
      }

      if (status === 'authenticated' && lastOrderRevisionRef.current !== getOrderRevision()) {
        lastOrderRevisionRef.current = getOrderRevision();
        void load({ silent: true, force: true });
      }

      hasFocusedOnceRef.current = true;
      return undefined;
    }, [deferredWorkReady, load, refreshSizeFit, status]),
  );

  useEffect(() => {
    if (status === 'authenticated' && !loading) {
      navPerf.mark('cached_or_empty_state_visible', 'tabs→me');
      navPerf.dataReady('tabs→me');
    }
  }, [loading, status]);

  const avatarUri = useResolvedImageUri({
    src: profileIdentity.avatarSrc ?? undefined,
    fileId: profileIdentity.avatarFileId ?? undefined,
    enabled: Boolean(profileIdentity.avatarSrc || profileIdentity.avatarFileId),
  });

  const handleViewAvatar = useCallback(() => {
    if (!avatarUri && !profileIdentity.avatarSrc && !profileIdentity.avatarFileId) return;
    setIsAvatarModalOpen(true);

    const currentState = profileRecord?.profilePhotoViewState;
    if (!profileRecord?.id || !currentState?.canMarkViewed) return;

    void ProfilePhotoViewApi.markViewed(profileRecord.id)
      .then((nextState) => {
        setState((current) => {
          const nextProfile = current.profile ?? profileRecord;
          if (!nextProfile) return current;

          return {
            ...current,
            profile: {
              ...nextProfile,
              profilePhotoUpdatedAt: nextState.profilePhotoUpdatedAt,
              profilePhotoViewState: nextState,
            },
          };
        });
      })
      .catch((markError) => {
        console.error('Failed to mark profile photo viewed', markError);
      });
  }, [
    avatarUri,
    profileIdentity.avatarFileId,
    profileIdentity.avatarSrc,
    profileRecord,
  ]);

  const handleOpenNotifications = useCallback(() => {
    drillDownPush('/notifications' as any);
  }, []);

  const handleOpenSettings = useCallback(() => {
    drillDownPush('/settings' as any);
  }, []);

  const emailUnverified = user?.isEmailVerified === false;
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    lastProfileLoadAtRef.current = 0;
    await Promise.all([
      (async () => {
        const outcome = emailUnverified
          ? await drainPendingEmailVerification().catch(() => null)
          : null;
        await validateToken({ forceRefresh: true });
        if (outcome?.status === 'verified') {
          updateUser({ isEmailVerified: true }, 'tabs/me');
          toast.success('Email verified.');
        }
      })(),
      load({ silent: true, force: true }),
      refreshUnreadNotificationCount({ authenticated: true, forceRefresh: true }),
    ]);
  }, [emailUnverified, load, toast, updateUser, validateToken]);

  const { pick: pickScoped } = useScopedMediaPicker({ actorId: user?.id, flowId: 'me-avatar', subjectId: user?.id });

  const handlePickAvatar = useCallback(async () => {
    if (!profileRecord) return;
    const result = await pickScoped({ source: 'library', options: {
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      quality: 1,
      allowsEditing: true,
      aspect: [1, 1],
      base64: false,
    } });

    if (result.status !== 'success' || !result.assets[0]) return;

    const raw = result.assets[0];
    let asset = { uri: raw.uri, fileName: raw.fileName, mimeType: raw.mimeType ?? 'image/jpeg' };
    try {
      const compressed = await compressPickedImage(
        raw.uri, raw.width ?? 0, raw.height ?? 0, raw.fileName, 'profileImage', { mimeType: raw.mimeType, fileSize: raw.fileSize },
      );
      asset = { uri: compressed.uri, fileName: compressed.fileName, mimeType: compressed.mimeType };
    } catch {
      // compression failed — validate original (enforces the actual upload limit)
    }

    if (!result.isCurrent()) return;

    try {
      assertValidPickedUploadAsset(
        { uri: asset.uri, fileName: asset.fileName, mimeType: asset.mimeType },
        MOBILE_UPLOAD_POLICIES.profileImage,
      );
    } catch (validationError) {
      toast.error(getMobileUploadValidationMessage(validationError));
      return;
    }

    const formData = new FormData();
    formData.append('file', {
      uri: asset.uri,
      type: asset.mimeType,
      name: asset.fileName ?? `profile-${Date.now()}.jpg`,
    } as any);

    try {
      const uploaded = await ProfileApi.uploadProfileImage(formData);
      if (!result.isCurrent()) return;
      if (!uploaded) {
        toast.error('Failed to upload photo.');
        return;
      }
      const nextProfilePhotoUpdatedAt = new Date().toISOString();
      const nextProfilePhotoViewState = createUnviewedProfilePhotoViewState(
        profileRecord.id,
        nextProfilePhotoUpdatedAt,
      );
      updateUser({
        profileImage: uploaded.url,
        profileImageId: uploaded.id,
        profileImageFile: { id: uploaded.id, url: uploaded.url, s3Url: uploaded.url },
        profilePhotoUpdatedAt: nextProfilePhotoUpdatedAt,
      }, 'tabs/me');
      setState((current) => {
        const nextProfile = current.profile ?? profileRecord;
        if (!nextProfile) return current;

        return {
          ...current,
          profile: {
            ...nextProfile,
            profileImage: uploaded.url,
            profileImageId: uploaded.id,
            profileImageFile: { id: uploaded.id, url: uploaded.url, s3Url: uploaded.url },
            profilePhotoUpdatedAt: nextProfilePhotoUpdatedAt,
            profilePhotoViewState: nextProfilePhotoViewState,
          },
        };
      });
      toast.success('Profile photo updated.');
    } catch {
      if (!result.isCurrent()) return;
      toast.error('Failed to upload photo.');
    }
  }, [profileRecord, toast, updateUser, pickScoped]);

  const handleOpenFittings = useCallback(() => {
    drillDownPush('/fittings' as never);
  }, []);

  const computedSizeState = useMemo(
    () => resolveComputedSizeState(state.computedSizeFit),
    [state.computedSizeFit],
  );

  const handleSignOut = useCallback(() => {
    Alert.alert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          void signOut();
          router.replace('/(tabs)' as any);
        },
      },
    ]);
  }, [signOut]);

  if (status === 'loading' || (status === 'authenticated' && !sessionSettled)) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <BrandHeader />
        <ProfileSkeleton bottomPadding={contentBottomPadding} />
      </SafeAreaView>
    );
  }

  if (status !== 'authenticated') {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <View style={styles.loadingState}>
          <AruIcon name="me" size={44} />
          <AppText variant="subtitle">You&apos;re browsing as a guest</AppText>
          <AppText variant="body" tone="muted" style={styles.emptyBody}>
            Keep exploring the Runway freely. Sign in whenever you want to save looks, patch brands,
            and track orders.
          </AppText>
          <View style={styles.guestActions}>
            <Button
              title="Sign in"
              onPress={() => drillDownPush(PROFILE_LOGIN_ROUTE as any)}
              fullWidth
            />
            <Button
              title="Create an account"
              variant="secondary"
              onPress={() => drillDownPush({ pathname: '/(auth)/signup', params: { next: '/(tabs)/me' } } as any)}
              fullWidth
            />
            {/* "Create an account" is the decision on this screen, so it is
                the only button. Leaving is a link. */}
            <BackLink
              label="Runway"
              onPress={() => router.replace('/' as any)}
              style={styles.signedOutBackLink}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInset={{ bottom: standardScreenBottomPadding }}
        scrollIndicatorInsets={{ bottom: standardScreenBottomPadding }}
        contentContainerStyle={[styles.content, { paddingBottom: contentBottomPadding }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={theme.colors.primary} />}
      >
        <View style={styles.headerActionsRow}>
          <Pressable
            onPress={handleOpenNotifications}
            accessibilityRole="button"
            accessibilityLabel="Open notifications"
            style={({ pressed }) => [styles.headerActionButton, pressed && styles.pressed]}
          >
            <AppText variant="body">🔔</AppText>
            {unreadNotificationCount > 0 ? (
              <View style={[styles.notificationBadge, { backgroundColor: theme.colors.danger }]}>
                <AppText variant="badgeLabel" tone="inverse">
                  {unreadNotificationCount > 99 ? '99+' : String(unreadNotificationCount)}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        </View>

        {/*
          A row, not a centred column.

          The hero was a 92pt avatar centred on a full-width screen with centred
          name and handle beneath it — roughly two thirds of a phone's width left
          empty on either side of the photo, and the one number a shopper opens
          this screen for ("what size am I") reduced to a caption at the bottom
          of the stack. Laying it out as a row puts the identity beside the
          photo where the space already was, and gives the computed size a real
          slot on the right instead of a footnote.
        */}
        {/*
          No card around the identity.

          Wrapping it in an elevated panel gave the top of the screen a filled
          slab that the rest of the page did not share, so the profile read as a
          widget sitting on the app rather than as the top of it. The counts
          below still need their dividing rules, but the identity itself sits
          directly on the screen's own background — nothing behind it.
        */}
        <View style={styles.heroCard}>
          <View style={styles.hero}>
            <View style={styles.avatarWrap}>
            <Pressable onPress={handleViewAvatar} style={({ pressed }) => [pressed ? styles.pressed : null]}>
              {avatarUri ? (
                <StableImage uri={avatarUri} containerStyle={styles.heroAvatar} imageStyle={styles.heroAvatar} />
              ) : (
                <View style={[styles.heroAvatar, { backgroundColor: theme.colors.primarySoft }]}>
                  <AppText variant="title" tone="primary">{profileIdentity.initials}</AppText>
                </View>
              )}
            </Pressable>
            <Pressable
              onPress={handlePickAvatar}
              style={({ pressed }) => [
                styles.avatarBadge,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: pressed ? theme.colors.primary : theme.colors.border,
                },
                pressed ? styles.pressed : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Edit profile photo"
            >
              <AppText variant="captionBold">📷</AppText>
            </Pressable>
          </View>

          <View style={styles.identityBlock}>
            <AppText variant="title" numberOfLines={2}>{profileIdentity.displayName}</AppText>
            {profileIdentity.handle ? (
              <AppText variant="body" tone="primary" numberOfLines={1} style={styles.profileHandle}>
                {profileIdentity.handle}
              </AppText>
            ) : null}
            {/*
              Plain lines, the way a brand's header shows its location — no box.
              Each was a bordered tag, which made two facts about the person
              look like two buttons. One line each, never wrapped: a long
              address or email shrinks to fit (down to 80%) instead of breaking
              onto a second line and pushing the actions down.
            */}
            {(shopperEmail || shopperAddress) ? (
              <View style={styles.identityMetaStack}>
                {shopperAddress ? (
                  <View style={styles.identityMetaRow}>
                    <AruIcon name="location" size={14} />
                    <AppText
                      variant="small"
                      tone="secondary"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      style={[styles.identityMetaLine, styles.identityMetaFlex]}
                    >
                      {shopperAddress}
                    </AppText>
                  </View>
                ) : null}
                {shopperEmail ? (
                  <View style={styles.identityMetaRow}>
                    <AruIcon name="inbox" size={14} />
                    <AppText
                      variant="small"
                      tone="muted"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      style={[styles.identityMetaLine, styles.identityMetaFlex]}
                    >
                      {shopperEmail}
                    </AppText>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {/*
            The ONLY sizing readout on this screen, by product decision.

            Raw measurement values used to sit under the name as a chip row, and
            a "My fittings" card further down repeated the completeness bar, the
            problem count and a second copy of the size. A profile answers "what
            size am I"; the numbers that produce that answer, their completeness
            and their problems all belong on `/fittings`, which is the screen
            that can act on them. Everything below is reachable in one tap from
            the 📏 tile in the action row.

            Renders only when there IS a size (or when a saved measurement is
            blocking one). The reason there is not one — an unpublished size
            chart is an ARU setup step, missing points are the shopper's —
            belongs on `/fittings` too.
          */}
            <ComputedSizeChip state={computedSizeState} onPress={handleOpenFittings} />
          </View>

          {/*
            The three counts, inside the identity card rather than only on the
            tab rail.

            A profile's first job is to say how much there IS of you here, and
            the rail answers that only for the tab you are already looking at.
            Divided cells rather than three floating numbers: the rules are what
            stop them reading as one run-on figure.
          */}
          <View style={[styles.statDivider, { backgroundColor: theme.colors.border }]} />
          <View style={styles.statRow}>
            {PROFILE_TABS.map((tab, index) => (
              <Pressable
                key={tab}
                onPress={() => setActiveTab(tab)}
                accessibilityRole="button"
                accessibilityLabel={`${profileCounts[tab.toLowerCase() as keyof typeof profileCounts]} ${tab}`}
                style={({ pressed }) => [
                  styles.statCell,
                  index > 0
                    ? { borderLeftWidth: 2, borderLeftColor: theme.colors.border }
                    : null,
                  pressed ? styles.pressed : null,
                ]}
              >
                <AppText variant="h2" numberOfLines={1}>
                  {profileCounts[tab.toLowerCase() as keyof typeof profileCounts]}
                </AppText>
                <AppText variant="statLabel" tone="muted" numberOfLines={1}>
                  {getProfileStatLabel(tab).toUpperCase()}
                </AppText>
              </Pressable>
            ))}
          </View>
        </View>

        <EmailVerificationNotice
          context="profile"
          userId={user?.id}
          email={user?.email}
          emailVerified={user?.isEmailVerified}
        />

        {/*
          All five on one row.
          
          They used to be 3 + 2, which left a ragged half-empty second row and
          made the two orphans (Reviews, Settings) read as a different, lesser
          group than the three above them. Five equal columns is one group of
          five, which is what it is. Each tile is `flex: 1, minWidth: 0` so they
          divide the width evenly at any screen size, and the label wraps to two
          lines rather than truncating on the narrowest handsets.
        */}
        <View style={styles.actionRow}>
          <ProfileAction emoji="✏️" label="Edit info" accent="primary" onPress={() => drillDownPush('/(tabs)/me-edit' as any)} />
          <ProfileAction emoji="📏" icon="charts" label="My fittings" accent="success" onPress={handleOpenFittings} />
          <ProfileAction emoji="📦" icon="orders" label="Orders" accent="primary" onPress={() => setActiveTab('Orders')} />
          <ProfileAction emoji="⭐" icon="reviews" label="Reviews" accent="warning" onPress={() => drillDownPush('/reviews' as any)} />
          <ProfileAction emoji="⚙️" icon="settings" label="Settings" accent="neutral" onPress={handleOpenSettings} />
        </View>

        {/*
          The second counts row used to sit here — Clips / Patched / Recent,
          repeating the three numbers already shown beside the avatar and then
          repeating their names a third time on the tab rail directly below.
          Three statements of the same fact in one screenful. The counts belong
          next to the identity they describe, so that is the only place they
          are now.
        */}

        {error ? (
          <View style={[styles.inlineNotice, { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border }]}>
            <View style={styles.inlineNoticeCopy}>
              <AppText variant="captionRegular" tone="muted">
                {error}
              </AppText>
            </View>
            <Button title="Retry" size="sm" variant="outline" onPress={() => void load()} />
          </View>
        ) : null}

        {/* One rule that travels to the tab you picked — see SegmentedTabs. */}
        <SegmentedTabs items={profileTabItems} value={activeTab} onChange={setActiveTab} />

        {activeTab === 'Saved' ? (
          state.saved.length === 0 ? (
            <EmptyState
              icon={<AruIcon name="clip" size={44} active />}
              title="Nothing clipped yet"
              body="Clip a piece you want to come back to and it waits for you here."
              cta="Browse Runway"
              onPress={() => topLevelNavigate('/(tabs)' as any)}
            />
          ) : (
            <View style={styles.savedGrid}>
              {visibleSavedItems.map((item) => (
                <SavedDesignCard key={item.id} item={item} width={savedCardWidth} />
              ))}
            </View>
          )
        ) : null}

        {activeTab === 'Patches' ? (
          state.patches.length === 0 ? (
            <EmptyState
              emoji="🪡"
              title="No patched brands yet"
              body="Patch the brands you want to keep close and their latest drops will stay within reach."
              cta="Discover brands"
              onPress={() => topLevelNavigate('/(tabs)/discover' as any)}
            />
          ) : (
            <View style={styles.listStack}>
              {visiblePatchItems.map((brand) => (
                <PatchRow key={brand.id} brand={brand} />
              ))}
            </View>
          )
        ) : null}

        {activeTab === 'Orders' ? (
          ordersLoading && state.orders.length === 0 ? (
            <ProfileSectionSkeleton />
          ) : state.orders.length === 0 ? (
            <View style={[styles.ordersPreviewState, { backgroundColor: theme.colors.surfaceAlt }]}>
              <AppText variant="bodyBold">No orders yet</AppText>
              <AppText variant="captionRegular" tone="muted" style={styles.centerText}>
                Standard and custom orders will appear here.
              </AppText>
              <Button title="Open market" size="sm" variant="secondary" onPress={() => topLevelNavigate('/(tabs)/discover' as any)} />
            </View>
          ) : (
            <>
              <SegmentedTabs items={orderKindTabs} value={orderKind} onChange={setOrderKind} />

              {/* Search earns its place once sorting alone stops narrowing the
                  list — below that it is a control asking to be ignored. */}
              {state.orders.length >= PROFILE_ORDERS_SEARCH_THRESHOLD ? (
                <Input
                  label="Search orders"
                  hideLabel
                  placeholder="Search orders, brands or status"
                  value={orderSearch}
                  onChangeText={setOrderSearch}
                  autoCorrect={false}
                  returnKeyType="search"
                  containerStyle={styles.ordersSearch}
                />
              ) : null}

              {/* The FILTERED length, not the batched slice: the batcher's
                  first frame is a slice of the matches, not a verdict on them. */}
              {orderMatches.length === 0 ? (
                <View style={[styles.ordersPreviewState, { backgroundColor: theme.colors.surfaceAlt }]}>
                  <AppText variant="bodyBold">No orders match</AppText>
                  <AppText variant="captionRegular" tone="muted" style={styles.centerText}>
                    {orderSearch.trim()
                      ? `Nothing here matches “${orderSearch.trim()}”.`
                      : 'Nothing of this kind yet.'}
                  </AppText>
                </View>
              ) : (
                <View style={styles.ordersList}>
                  {visibleOrderItems.map((order, index) => (
                    <OrderListRow
                      key={order.id}
                      order={order}
                      last={index === visibleOrderItems.length - 1}
                      variant="card"
                      onPress={() =>
                        topLevelNavigate({
                          pathname: '/orders/[orderId]',
                          params: { orderId: order.id },
                        } as any)
                      }
                    />
                  ))}
                </View>
              )}

              {/* The full history is the destination this tab previews, so the
                  control that opens it is the primary action here, not a
                  hairline outline sitting under the last row. */}
              {/* No count in this label. This tab fetches a PREVIEW
                  (PROFILE_ORDERS_PREVIEW_LIMIT), so the number here would be 6
                  for a shopper with forty orders — an invitation to view all
                  of them that understates how many there are. */}
              <Button
                title="View all orders"
                variant="primary"
                onPress={() => drillDownPush('/orders' as any)}
              />
            </>
          )
        ) : null}
      </ScrollView>

      <ProfileImageModal
        visible={isAvatarModalOpen}
        imageUrl={avatarUri ?? profileIdentity.avatarSrc ?? null}
        onClose={() => setIsAvatarModalOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  signedOutBackLink: {
    alignSelf: 'center',
  },
  root: {
    flex: 1,
  },
  content: {
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.sm,
  },
  headerActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingTop: tokens.spacing.xs,
  },
  headerActionButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notificationBadge: {
    position: 'absolute',
    top: 1,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.xl,
  },
  guestActions: {
    alignSelf: 'stretch',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.md,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
  },
  heroCard: {
    gap: tokens.spacing.lg,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.lg,
  },
  statDivider: {
    height: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
  },
  statRow: {
    flexDirection: 'row',
    alignSelf: 'stretch',
  },
  statCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 2,
    paddingVertical: tokens.spacing.xs,
  },
  avatarWrap: {
    position: 'relative',
  },
  heroAvatar: {
    width: 92,
    height: 92,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityBlock: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spacing.xs,
  },
  centerText: {
    textAlign: 'center',
  },
  profileHandle: {
    fontStyle: 'italic',
  },
  identityMetaStack: {
    gap: tokens.spacing.xs,
    marginTop: tokens.spacing.xs,
  },
  identityMetaLine: {
    alignSelf: 'stretch',
  },
  identityMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  identityMetaFlex: {
    flex: 1,
    minWidth: 0,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.xs,
  },
  actionCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 72,
    borderRadius: tokens.radius.lg,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.xs,
    paddingVertical: tokens.spacing.sm,
  },
  actionIcon: {
    minWidth: 30,
    height: 30,
    paddingHorizontal: tokens.spacing.xs,
    borderRadius: tokens.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    textAlign: 'center',
  },
  errorCard: {
    gap: tokens.spacing.xs,
    borderWidth: 2,
  },
  savedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SAVED_CARD_GAP,
  },
  listStack: {
    gap: tokens.spacing.xs,
  },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    padding: tokens.spacing.sm,
  },
  rowAvatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  listCopy: {
    flex: 1,
    gap: tokens.spacing.xs,
    minWidth: 0,
  },
  ordersPreviewState: {
    minHeight: 112,
    borderRadius: tokens.radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
    padding: tokens.spacing.md,
  },
  emptyCard: {
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  emptyBody: {
    textAlign: 'center',
  },
  inlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
  },
  inlineNoticeCopy: {
    flex: 1,
    minWidth: 0,
  },
  ordersList: {
    marginTop: tokens.spacing.xs,
    gap: tokens.spacing.sm,
  },
  ordersSearch: {
    marginTop: tokens.spacing.xs,
  },
  pressed: {
    opacity: 0.82,
  },
  skeletonWrap: {
    flex: 1,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  skeletonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  skeletonHeaderText: {
    flex: 1,
    gap: tokens.spacing.sm,
  },
  skeletonStats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    gap: tokens.spacing.sm,
  },
  skeletonTabs: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
  },
  skeletonList: {
    gap: tokens.spacing.md,
  },
  skeletonItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  skeletonItemText: {
    flex: 1,
    gap: tokens.spacing.xs,
  },
});
