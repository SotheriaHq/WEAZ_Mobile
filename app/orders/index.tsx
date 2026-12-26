import { useLocalSearchParams } from 'expo-router';
import { Header } from '@/components/ui/Header';
import { useOrderQueueRefresh } from '@/src/features/orders/useOrderQueueRefresh';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { drillDownPush, topLevelNavigate } from '@/src/utils/mobileNavigation';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppBackButton } from '@/components/ui/AppBackButton';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ErrorScreenState, ScreenState } from '@/components/ui/ScreenState';
import { Skeleton } from '@/components/ui/Skeleton';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { OrderListRow } from '@/components/orders/OrderListRow';
import ReviewFormSheet from '@/components/reviews/ReviewFormSheet';
import ReviewPromptCard from '@/components/reviews/ReviewPromptCard';
import { BuyerOrdersApi, type BuyerOrderSummary } from '@/src/api/BuyerOrdersApi';
import reviewApi, { type ReviewPromptDto, type SubmitReviewPayload } from '@/src/api/ReviewApi';
import { useAuth } from '@/src/auth/AuthContext';
import { useCachedQuery, cachePolicies } from '@/src/cache';
import { queryClient } from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';
import {
  applyOrderSummaryUpdate,
  subscribeOrderChanges,
} from '@/src/features/orders/orderRevision';
import { prefetchDetailOnPress, prefetchQuery } from '@/src/prefetch/navPrefetch';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { MuseLoader } from '@/components/ui/MuseLoader';

/**
 * Two INDEPENDENT axes, and the screen used to confuse them.
 *
 * `status` is where an order is in its life; `kind` is what sort of order it
 * is. The header carried the status axis twice — a row of count pills and a
 * row of chips, both writing `statusFilter`, both looking like controls, so a
 * press on one silently changed the other. Now the counts ARE the status
 * control (a number is a better label for a filter than a word alone), and the
 * tab rail carries the kind, which nothing offered before.
 */
type StatusFilter = 'all' | 'pending' | 'held' | 'active' | 'completed' | 'cancelled';
type KindFilter = 'all' | 'STANDARD' | 'CUSTOM';
type OrdersSection = 'orders' | 'reviews';

const KIND_FILTERS: Array<{ key: KindFilter; label: string }> = [
  { key: 'all', label: 'All orders' },
  { key: 'STANDARD', label: 'Standard' },
  { key: 'CUSTOM', label: 'Custom' },
];

function isPendingOrder(order: BuyerOrderSummary) {
  if (order.queue?.lane) return order.queue.lane === 'PENDING' || order.queue.lane === 'UP_NEXT';
  const status = order.status.toUpperCase();
  const paymentStatus = order.paymentStatus.toUpperCase();
  return paymentStatus !== 'PAID' || status.includes('PENDING') || status.includes('AWAIT') || status.includes('DRAFT');
}

function isActiveOrder(order: BuyerOrderSummary) {
  if (order.queue?.lane) return order.queue.lane === 'ACTIVE' || order.queue.lane === 'IN_DELIVERY';
  const status = order.status.toUpperCase();
  return status.includes('PROCESS') || status.includes('SHIPP') || status.includes('TRANSIT') || status.includes('READY') || status.includes('ACCEPT');
}

function isCompletedOrder(order: BuyerOrderSummary) {
  const status = order.status.toUpperCase();
  return status.includes('COMPLET') || status.includes('DELIVERED');
}

function isCancelledOrder(order: BuyerOrderSummary) {
  if (order.queue?.lane === 'TERMINAL' && order.queue.canResubmit) return true;
  const status = order.status.toUpperCase();
  return status.includes('DISPUT') || status.includes('CANCEL') || status.includes('REJECT') || status.includes('REFUND');
}

function matchesStatusFilter(order: BuyerOrderSummary, filter: StatusFilter) {
  if (filter === 'all') return true;
  if (filter === 'pending') return isPendingOrder(order);
  if (filter === 'held') return isPendingOrder(order) && order.paymentStatus === 'PAID';
  if (filter === 'active') return isActiveOrder(order);
  if (filter === 'completed') return isCompletedOrder(order);
  return isCancelledOrder(order);
}

function matchesKindFilter(order: BuyerOrderSummary, filter: KindFilter) {
  return filter === 'all' || order.kind === filter;
}

function matchesSearch(order: BuyerOrderSummary, query: string) {
  if (!query.trim()) return true;
  const haystack = [order.id, order.title, order.brandName, order.status, order.sourceLabel].join(' ').toLowerCase();
  return haystack.includes(query.trim().toLowerCase());
}

// Shaped like the row it stands in for, so the list does not re-flow when the
// real orders arrive.
function OrderSkeleton() {
  const { theme } = useTheme();
  return (
    <View style={[styles.skeletonRow, { borderBottomColor: theme.colors.border }]}>
      <Skeleton width={52} height={66} borderRadius={tokens.radius.sm} />
      <View style={styles.skeletonCopy}>
        <Skeleton width="70%" height={18} borderRadius={6} />
        <Skeleton width="45%" height={14} borderRadius={6} />
        <Skeleton width="35%" height={12} borderRadius={6} />
      </View>
    </View>
  );
}

/**
 * Two different nothings.
 *
 * An empty history is a fact and shopping is the useful next step. A filter
 * that matched nothing is not — telling a shopper with forty orders that they
 * have none, and offering to send them to the market, is the screen arguing
 * with the counts directly above it.
 */
function EmptyState({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  if (filtered) {
    return (
      <ScreenState
        kind="empty"
        icon={<AruIcon name="search" size={38} />}
        title="No orders match"
        message="Nothing in your history matches these filters."
        actionLabel="Clear filters"
        onAction={onClear}
      />
    );
  }

  // No "Retry" here: an empty order history is a fact, not a failure, and
  // offering to retry it implies the list might be wrong.
  return (
    <ScreenState
      kind="empty"
      icon={<AruIcon name="orders" size={38} />}
      title="No orders yet"
      message="Your standard and custom purchase history will appear here."
      actionLabel="Browse the market"
      onAction={() => topLevelNavigate({ pathname: '/(tabs)/discover' } as any)}
    />
  );
}

function OrdersLoadingState() {
  return (
    <View style={styles.skeletonList}>
      {Array.from({ length: 4 }).map((_, index) => (
        <OrderSkeleton key={`order-skeleton-${index}`} />
      ))}
    </View>
  );
}

export default function OrdersScreen() {
  const { theme } = useTheme();
  const toast = useToast();
  const { status, user } = useAuth();
  const insets = useSafeAreaInsets();
  const { kind, status: statusParam } = useLocalSearchParams<{ kind?: string; status?: string }>();
  const completedKind: KindFilter | null = statusParam === 'completed'
    ? kind === 'custom' ? 'CUSTOM' : kind === 'standard' ? 'STANDARD' : null
    : null;
  const [section, setSection] = useState<OrdersSection>('orders');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(completedKind ? 'completed' : 'all');
  const [kindFilter, setKindFilter] = useState<KindFilter>(completedKind ?? 'all');
  useEffect(() => {
    if (!completedKind) return;
    setSection('orders');
    setKindFilter(completedKind);
    setStatusFilter('completed');
    setSearch('');
  }, [completedKind]);
  const [reviewPrompts, setReviewPrompts] = useState<ReviewPromptDto[]>([]);
  const [reviewOwner, setReviewOwner] = useState<string | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState(false);
  const reviewRequest = useRef(0);
  const sessionOwner = status === 'authenticated' ? user?.id ?? null : null;
  const sessionOwnerRef = useRef(sessionOwner);
  sessionOwnerRef.current = sessionOwner;
  const visibleReviewPrompts = reviewOwner === sessionOwner && sessionOwner !== null ? reviewPrompts : [];
  const reviewCount = reviewOwner === sessionOwner && sessionOwner !== null && !reviewError ? reviewPrompts.length : null;
  const [activeReviewPrompt, setActiveReviewPrompt] = useState<ReviewPromptDto | null>(null);
  const [skippingPromptId, setSkippingPromptId] = useState<string | null>(null);

  // Cache-first: render the last known orders immediately, revalidate in the
  // background. Skeleton only shows on a true cold load (no cached data).
  const ordersQuery = useCachedQuery<BuyerOrderSummary[]>({
    key: queryKeys.orders.list(user?.id),
    fetcher: () => BuyerOrdersApi.list({ page: 1 }),
    policy: cachePolicies.defaultQuery,
    enabled: status === 'authenticated',
  });
  const [additionalItems, setAdditionalItems] = useState<BuyerOrderSummary[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [moreAvailable, setMoreAvailable] = useState(true);
  const pageRef = useRef(1);
  const pageGeneration = useRef(0);
  const pagingBusy = useRef(false);
  useEffect(() => {
    pageGeneration.current += 1;
    pageRef.current = 1;
    pagingBusy.current = false;
    setAdditionalItems([]); setLoadingMore(false); setPageError(null);
    setMoreAvailable((ordersQuery.data?.length ?? 0) >= 50);
  }, [ordersQuery.data, user?.id]);
  useEffect(() => () => { pageGeneration.current += 1; }, []);
  const items = useMemo(() => {
    const byId = new Map<string, BuyerOrderSummary>();
    for (const row of [...(ordersQuery.data ?? []), ...additionalItems]) byId.set(`${row.kind}:${row.id}`, row);
    return [...byId.values()].sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  }, [ordersQuery.data, additionalItems]);
  const loadMore = async () => {
    if (pagingBusy.current || !moreAvailable || ordersQuery.isRefreshing) return;
    pagingBusy.current = true; setLoadingMore(true); setPageError(null);
    const generation = pageGeneration.current;
    try {
      const next = await BuyerOrdersApi.list({ page: pageRef.current + 1 });
      if (generation !== pageGeneration.current) return;
      pageRef.current += 1;
      setAdditionalItems((current) => [...current, ...next]);
      setMoreAvailable(next.length >= 50);
    } catch { if (generation === pageGeneration.current) setPageError('Unable to load older orders. Try again.'); }
    finally { if (generation === pageGeneration.current) { pagingBusy.current = false; setLoadingMore(false); } }
  };
  const loading = ordersQuery.isLoading;
  const refreshing = ordersQuery.isRefreshing;
  const error = ordersQuery.error
    ? ordersQuery.error.message || 'Unable to load orders right now.'
    : null;
  const refetchOrders = ordersQuery.refetch;
  const load = useCallback(() => {
    void refetchOrders({ forceRefresh: true });
  }, [refetchOrders]);
  useOrderQueueRefresh(load, status === 'authenticated', user?.id);

  // A mutation returns the newly resolved schedule. Patch the mounted history
  // directly, rather than making an approved extension wait for a route change
  // or the list query's next refetch before the day count becomes truthful.
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id) return undefined;

    return subscribeOrderChanges((change) => {
      const summary = change.summary;
      if (!summary) { void refetchOrders({ forceRefresh: true }); return; }
      setAdditionalItems((current) => applyOrderSummaryUpdate(current, summary));
      queryClient.setQueryData<BuyerOrderSummary[]>(
        queryKeys.orders.list(user.id),
        (current) => (current ? applyOrderSummaryUpdate(current, summary) : current),
      );
    });
  }, [status, user?.id, refetchOrders]);

  // Phase 5 scroll-proximity: warm the detail query for on-screen orders so a
  // tap opens instantly. Bounded by the prefetch budget (query lane) + dedupe.
  const handleViewableOrders = useRef(
    ({ viewableItems }: { viewableItems: Array<{ item: BuyerOrderSummary }> }) => {
      viewableItems.forEach(({ item }) => {
        prefetchQuery({
          key: queryKeys.orders.detail(item.id),
          fetcher: () => BuyerOrdersApi.getById(item.id),
          policy: cachePolicies.defaultQuery,
          priority: 'near',
        });
      });
    },
  ).current;
  const orderViewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;

  const loadReviewPrompts = useCallback(async () => {
    if (!sessionOwner) return;
    const generation = ++reviewRequest.current;
    setReviewLoading(true);
    setReviewError(false);
    try {
      const prompts = await reviewApi.listReviewPrompts();
      if (generation !== reviewRequest.current || sessionOwnerRef.current !== sessionOwner) return;
      setReviewPrompts(prompts);
      setReviewOwner(sessionOwner);
    } catch (nextError) {
      if (generation !== reviewRequest.current || sessionOwnerRef.current !== sessionOwner) return;
      setReviewError(true);
      const responseStatus = (nextError as { status?: number })?.status;
      if (responseStatus !== 401 && responseStatus !== 403) {
        toast.error('Could not load review prompts.');
      }
    } finally {
      if (generation === reviewRequest.current && sessionOwnerRef.current === sessionOwner) setReviewLoading(false);
    }
  }, [sessionOwner, toast]);

  useEffect(() => {
    setSection('orders');
    setReviewOwner(null);
    setReviewPrompts([]);
    setActiveReviewPrompt(null);
    setSkippingPromptId(null);
    setReviewError(false);
    setReviewLoading(false);
  }, [sessionOwner]);

  useEffect(() => {
    void loadReviewPrompts();
    return () => { reviewRequest.current += 1; };
  }, [loadReviewPrompts]);

  const submitPromptReview = useCallback(async (payload: SubmitReviewPayload) => {
    const saved = await reviewApi.submitReview(payload);
    if (sessionOwnerRef.current !== sessionOwner) return;
    reviewRequest.current += 1;
    setReviewLoading(false);
    setReviewPrompts((current) => current.filter((prompt) => prompt.id !== payload.promptId));
    setActiveReviewPrompt(null);
    toast.success(saved.status === 'PENDING_MODERATION' ? 'Review submitted for moderation.' : 'Review submitted.');
    void loadReviewPrompts();
  }, [sessionOwner, toast, loadReviewPrompts]);

  const skipPrompt = useCallback(async (prompt: ReviewPromptDto) => {
    setSkippingPromptId(prompt.id);
    try {
      await reviewApi.skipReviewPrompt(prompt.id);
      if (sessionOwnerRef.current !== sessionOwner) return;
      reviewRequest.current += 1;
      setReviewLoading(false);
      setReviewPrompts((current) => current.filter((item) => item.id !== prompt.id));
      toast.success('Review prompt skipped.');
      void loadReviewPrompts();
    } catch (nextError) {
      if (sessionOwnerRef.current === sessionOwner) toast.error('Could not skip review prompt. Please try again.');
    } finally {
      if (sessionOwnerRef.current === sessionOwner) setSkippingPromptId(null);
    }
  }, [sessionOwner, toast, loadReviewPrompts]);

  const filteredItems = useMemo(
    () =>
      items.filter((item) => {
        if (!matchesKindFilter(item, kindFilter)) return false;
        if (!matchesStatusFilter(item, statusFilter)) return false;
        return matchesSearch(item, search);
      }),
    [items, kindFilter, search, statusFilter],
  );

  // The counts describe whichever kind is on screen — showing "3 active" over a
  // list filtered to Custom, when two of those three are standard orders, is a
  // number that contradicts the rows underneath it.
  const kindScopedItems = useMemo(
    () => items.filter((item) => matchesKindFilter(item, kindFilter)),
    [items, kindFilter],
  );

  const statItems = useMemo(
    () => [
      { key: 'all' as const, label: 'Loaded', value: kindScopedItems.length, tint: 'primary' as const },
      {
        key: 'pending' as const,
        label: 'Waiting',
        value: kindScopedItems.filter(isPendingOrder).length,
        tint: 'warning' as const,
      },
      { key: 'held' as const, label: 'Held', value: kindScopedItems.filter((item) => isPendingOrder(item) && item.paymentStatus === 'PAID').length, tint: 'warning' as const },
      {
        key: 'active' as const,
        label: 'Active',
        value: kindScopedItems.filter(isActiveOrder).length,
        tint: 'primary' as const,
      },
      {
        key: 'completed' as const,
        label: 'Done',
        value: kindScopedItems.filter(isCompletedOrder).length,
        tint: 'success' as const,
      },
      {
        key: 'cancelled' as const,
        label: 'Cancelled',
        value: kindScopedItems.filter(isCancelledOrder).length,
        tint: 'danger' as const,
      },
    ],
    [kindScopedItems],
  );

  const kindTabs = useMemo(
    () =>
      KIND_FILTERS.map((option) => ({
        key: option.key,
        label: option.label,
        count: option.key === 'all' ? items.length : items.filter((item) => item.kind === option.key).length,
      })),
    [items],
  );

  if (status !== 'authenticated') {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
        <Header wrapText title="My Orders" subtitle="Sign in to view your orders" left={<AppBackButton fallbackHref="/(tabs)/me" />} />
        <View style={styles.unauthenticatedWrap}>
          <Card padding="lg" style={styles.emptyCard}>
            <AppText variant="subtitle">Sign in required</AppText>
            <AppText variant="body" tone="muted" style={styles.centerText}>
              Open your buyer order history after you sign in.
            </AppText>
            <Button title="Sign in" onPress={() => drillDownPush('/(auth)/login' as any)} />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <Header wrapText title="My Orders" subtitle="Standard and custom order history" left={<AppBackButton fallbackHref="/(tabs)/me" />} />

      <SegmentedTabs<OrdersSection>
        items={[{ key: 'orders', label: 'Orders' }, { key: 'reviews', label: 'Reviews', count: reviewCount }]}
        value={section}
        onChange={setSection}
        style={styles.sectionTabs}
      />
      {section === 'reviews' ? (
        <FlatList
          key="reviews"
          style={styles.list}
          data={visibleReviewPrompts}
          keyExtractor={(prompt) => prompt.id}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={5}
          renderItem={({ item: prompt }) => (
            <ReviewPromptCard
              prompt={prompt}
              onReview={setActiveReviewPrompt}
              onSkip={(item) => void skipPrompt(item)}
              skipping={skippingPromptId === prompt.id}
            />
          )}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
          refreshControl={
            <RefreshControl refreshing={reviewLoading} onRefresh={() => void loadReviewPrompts()} tintColor={theme.colors.primary} />
          }
          ListHeaderComponent={
            <View style={styles.headerStack}>
              <AppText variant="bodyBold">Reviews waiting for you</AppText>
              <AppText variant="captionRegular" tone="muted">
                These prompts are optional and only appear after completed purchases.
              </AppText>
              {reviewError && visibleReviewPrompts.length > 0 ? (
                <AppText variant="captionRegular" tone="muted">Could not refresh reviews. Pull down to try again.</AppText>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            reviewError ? (
              <ScreenState kind="server" title="Unable to load reviews" message="Please try again." actionLabel="Retry" onAction={() => void loadReviewPrompts()} />
            ) : reviewLoading || reviewOwner !== sessionOwner ? <MuseLoader /> : (
              <ScreenState kind="empty" title="No reviews waiting" message="Optional review prompts appear after completed purchases." />
            )
          }
        />
      ) : (
      <>
        <View testID="buyer-order-filter-rail" style={styles.filterRail}>
            <Button title="Payment history and status" variant="secondary" onPress={() => drillDownPush({ pathname: '/payment-history' } as never)} />
            {/* Counts ARE the status filter. A number reads faster than a word,
                and a second control saying the same thing is a second control to
                keep in sync. Square, divided by hairlines, one band. */}
            <View style={[styles.statBand, { backgroundColor: theme.colors.surfaceCard, ...tokens.elevation.sm }]}>
              {statItems.map((stat, index) => {
                const selected = statusFilter === stat.key;
                // The cap is a View and takes the colour; the numeral takes the
                // matching AppText tone.
                const capColor =
                  stat.tint === 'success'
                    ? theme.colors.success
                    : stat.tint === 'danger'
                      ? theme.colors.danger
                      : stat.tint === 'warning'
                        ? theme.colors.warning
                        : theme.colors.primary;
                return (
                  <Pressable
                    key={stat.key}
                    onPress={() => setStatusFilter(stat.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${stat.label}, ${stat.value}`}
                    style={({ pressed }) => [
                      styles.statCell,
                      index > 0 ? { borderLeftWidth: 2, borderLeftColor: theme.colors.border } : null,
                      selected ? { backgroundColor: theme.colors.surfaceAlt } : null,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    {/* The selected cell is capped by its own tint, so the band
                        shows which slice of the history is on screen. */}
                    <View style={[styles.statCap, { backgroundColor: selected ? capColor : 'transparent' }]} />
                    <AppText variant="h2" tone={stat.value > 0 ? stat.tint : 'muted'} numberOfLines={1}>
                      {stat.value}
                    </AppText>
                    <AppText variant="statLabel" tone={selected ? 'default' : 'muted'} numberOfLines={1}>
                      {stat.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>

            <SegmentedTabs
              items={kindTabs}
              value={kindFilter}
              onChange={setKindFilter}
              style={styles.kindTabs}
            />

            <Input label="Search orders" hideLabel placeholder="Search orders, brands, or IDs" value={search} onChangeText={setSearch} />
        </View>
      <FlatList
        key="orders"
        testID="buyer-order-results"
        style={styles.list}
        showsVerticalScrollIndicator={false}
        data={filteredItems}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <OrderListRow
            order={item}
            last={index === filteredItems.length - 1}
            onPressIn={() =>
              prefetchDetailOnPress({
                href: { pathname: '/orders/[orderId]', params: { orderId: item.id } },
                hero: { src: item.thumbnail },
              })
            }
            onPress={() =>
              drillDownPush({ pathname: '/orders/[orderId]', params: { orderId: item.id } } as any)
            }
          />
        )}
        onViewableItemsChanged={handleViewableOrders}
        viewabilityConfig={orderViewabilityConfig}
        // No separator view: each row draws its own rule, so the last one can
        // leave it off rather than ending the list on a line to nowhere.
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void load();
              void loadReviewPrompts();
            }}
            tintColor={theme.colors.primary}
          />
        }
        ListEmptyComponent={
          loading ? (
            <OrdersLoadingState />
          ) : error ? (
            // Classified from the raw error so an offline device is told it is
            // offline, rather than "could not load orders".
            <ErrorScreenState
              error={ordersQuery.error}
              message={error}
              onRetry={() => void load()}
            />
          ) : (
            <EmptyState
              filtered={items.length > 0}
              onClear={() => {
                setStatusFilter('all');
                setKindFilter('all');
                setSearch('');
              }}
            />
          )
        }
        ListFooterComponent={
          <View style={styles.footerLoading}>
            {pageError ? <AppText variant="body" tone="danger">{pageError}</AppText> : null}
            {moreAvailable ? <Button title={loadingMore ? 'Loading older orders...' : 'Load older orders'} disabled={loadingMore || refreshing} variant="secondary" onPress={() => void loadMore()} /> : null}
          </View>
        }
      />
      </>
      )}
      <ReviewFormSheet
        visible={Boolean(activeReviewPrompt) && reviewOwner === sessionOwner && sessionOwner !== null}
        mode="create"
        prompt={reviewOwner === sessionOwner ? activeReviewPrompt : null}
        onClose={() => setActiveReviewPrompt(null)}
        onSubmit={(payload) => submitPromptReview(payload as SubmitReviewPayload)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
    borderBottomWidth: 0,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  content: {
    padding: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  headerStack: {
    gap: tokens.spacing.md,
  },
  filterRail: {
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.md,
    flexShrink: 0,
  },
  sectionTabs: {
    marginHorizontal: tokens.spacing.md,
  },
  list: {
    flex: 1,
  },
  /**
   * A BAND, not a row of cards. Five counts that belong to one history read as
   * one object divided into parts; five rounded pills read as five things.
   * Square corners and shared hairlines are what make the difference.
   */
  statBand: {
    flexDirection: 'row',
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
  },
  statCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: tokens.spacing.md,
    paddingBottom: tokens.spacing.sm,
    gap: 2,
  },
  /** The 2px rule along the top edge of the selected cell. */
  statCap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
  },
  kindTabs: {
    marginHorizontal: -tokens.spacing.md,
    paddingHorizontal: tokens.spacing.md,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingVertical: tokens.spacing.md,
    borderBottomWidth: 2,
  },
  skeletonCopy: {
    flex: 1,
    minWidth: 0,
    gap: tokens.spacing.xs,
  },
  skeletonList: {
    marginTop: tokens.spacing.xs,
  },
  emptyCard: {
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  emptyHint: {
    borderRadius: tokens.radius.lg,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
  },
  centerText: {
    textAlign: 'center',
  },
  errorCard: {
    gap: tokens.spacing.md,
  },
  footerLoading: {
    paddingVertical: tokens.spacing.md,
    alignItems: 'center',
  },
  unauthenticatedWrap: {
    flex: 1,
    padding: tokens.spacing.md,
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.995 }],
  },
});
