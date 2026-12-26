import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppBackButton } from '@/components/ui/AppBackButton';
import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import DeleteReviewConfirmSheet from '@/components/reviews/DeleteReviewConfirmSheet';
import ReviewCard from '@/components/reviews/ReviewCard';
import ReviewFormSheet from '@/components/reviews/ReviewFormSheet';
import { targetLabel } from '@/components/reviews/reviewDisplay';
import reviewApi, { type ReviewDto, type ReviewTargetType, type UpdateReviewPayload } from '@/src/api/ReviewApi';
import { useAuth } from '@/src/auth/AuthContext';
import { useCachedQuery, cachePolicies } from '@/src/cache';
import { queryKeys } from '@/src/query/queryKeys';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { MuseLoader } from '@/components/ui/MuseLoader';

type ReviewFilter = 'ALL' | 'EDITABLE' | 'EXPIRED' | ReviewTargetType;

const FILTERS: Array<{ key: ReviewFilter; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'EDITABLE', label: 'Editable' },
  { key: 'EXPIRED', label: 'Expired' },
  { key: 'PRODUCT', label: 'Products' },
  { key: 'BRAND', label: 'Brands' },
  { key: 'COLLECTION', label: 'Collections' },
  { key: 'DESIGN', label: 'Runway' },
  { key: 'CUSTOM_ORDER', label: 'Custom' },
];

function targetName(review: ReviewDto) {
  return (
    review.target?.name ||
    review.productId ||
    review.collectionId ||
    review.legacyCollectionId ||
    review.designId ||
    review.customOrderId ||
    review.brandId ||
    'Verified purchase'
  );
}

function MyReviewRow({
  review,
  currentUserId,
  onEdit,
  onDelete,
}: {
  review: ReviewDto;
  currentUserId: string | null;
  onEdit: (review: ReviewDto) => void;
  onDelete: (review: ReviewDto) => void;
}) {
  const { theme } = useTheme();

  return (
    <View style={styles.reviewWrap}>
      <View style={[styles.contextRow, { backgroundColor: theme.colors.surfaceAlt, borderColor: theme.colors.border }]}>
        <View style={styles.contextCopy}>
          <AppText variant="captionBold" tone="muted">
            {targetLabel(review.targetType).toUpperCase()}
          </AppText>
          <AppText variant="bodyBold" numberOfLines={1}>
            {targetName(review)}
          </AppText>
        </View>
        <View style={[styles.windowPill, { backgroundColor: review.canEdit ? theme.colors.primarySoft : theme.colors.surface, borderColor: theme.colors.border }]}>
          <AppText variant="captionBold" tone={review.canEdit ? 'primary' : 'muted'}>
            {review.canEdit ? 'Editable' : 'Edit expired'}
          </AppText>
        </View>
      </View>
      <ReviewCard review={review} currentUserId={currentUserId} onEdit={onEdit} onDelete={onDelete} />
    </View>
  );
}

export default function MyReviewsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { status, user } = useAuth();
  const currentUserId = user?.id ?? null;
  const [filter, setFilter] = useState<ReviewFilter>('ALL');
  const [editingReview, setEditingReview] = useState<ReviewDto | null>(null);
  const [deleteReview, setDeleteReview] = useState<ReviewDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Browse-first policy: no mount redirect to /(auth)/login. Signed-out renders
  // the guest branch in `content` below with a sign-in button instead.

  // Cache-first: the reviews list paints from cache on re-entry, then revalidates.
  const reviewsQuery = useCachedQuery<ReviewDto[]>({
    key: queryKeys.reviews.mine(currentUserId),
    fetcher: () => reviewApi.getMyReviews({ limit: 50 }, currentUserId).then((response) => response.items),
    policy: cachePolicies.defaultQuery,
    enabled: status === 'authenticated',
  });
  const reviews = reviewsQuery.data ?? [];
  const loading = reviewsQuery.isLoading;
  const refreshing = reviewsQuery.isRefreshing;
  const error = reviewsQuery.error
    ? reviewsQuery.error.message || 'Unable to load your reviews.'
    : null;
  const refetchReviews = reviewsQuery.refetch;
  const mutateReviews = reviewsQuery.mutate;
  const load = useCallback(() => {
    void refetchReviews({ forceRefresh: true });
  }, [refetchReviews]);

  const filteredReviews = useMemo(() => {
    const sorted = [...reviews].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    if (filter === 'ALL') return sorted;
    if (filter === 'EDITABLE') return sorted.filter((review) => review.canEdit);
    if (filter === 'EXPIRED') return sorted.filter((review) => !review.canEdit && review.status !== 'DELETED');
    return sorted.filter((review) => review.targetType === filter);
  }, [filter, reviews]);

  const handleRefresh = useCallback(() => {
    void load();
  }, [load]);

  const handleEdit = async (payload: UpdateReviewPayload) => {
    if (!editingReview) return;
    const updated = await reviewApi.updateReview(editingReview.id, payload);
    mutateReviews((current) => (current ?? []).map((item) => (item.id === updated.id ? updated : item)));
    setEditingReview(null);
    toast.success('Review updated');
  };

  const handleDelete = async () => {
    if (!deleteReview) return;
    setDeleting(true);
    try {
      await reviewApi.deleteReview(deleteReview.id);
      mutateReviews((current) => (current ?? []).filter((item) => item.id !== deleteReview.id));
      toast.success('Review deleted');
      setDeleteReview(null);
    } catch (nextError) {
      toast.error('Unable to delete review. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const content = (() => {
    if (status === 'unauthenticated') {
      return (
        <Card padding="lg" style={styles.stateCard}>
          <AppText variant="subtitle">Sign in to see your reviews</AppText>
          <AppText variant="body" tone="muted" style={styles.centerText}>
            Reviews you leave on completed orders live here.
          </AppText>
          <Button title="Find a completed order to review" variant="secondary" onPress={() => drillDownPush('/orders' as any)} />
          <Button
            title="Sign in"
            onPress={() => drillDownPush({ pathname: '/(auth)/login', params: { next: '/reviews' } } as any)}
            fullWidth
          />
        </Card>
      );
    }

    if (status === 'loading' || loading) {
      return (
        <View style={styles.centerState}>
          <MuseLoader size={20} />
          <AppText variant="body" tone="muted">Loading your reviews...</AppText>
        </View>
      );
    }

    if (error) {
      return (
        <Card padding="lg" style={styles.stateCard}>
          <AppText variant="subtitle">Reviews are unavailable</AppText>
          <AppText variant="body" tone="muted" style={styles.centerText}>{error}</AppText>
          <Button title="Retry" onPress={() => void load()} fullWidth />
        </Card>
      );
    }

    if (filteredReviews.length === 0) {
      return (
        <Card padding="lg" style={styles.stateCard}>
          <AppText variant="subtitle">No reviews match this view.</AppText>
          <AppText variant="body" tone="muted" style={styles.centerText}>
            Completed-order reviews you submit will appear here.
          </AppText>
          <Button title="View orders" variant="secondary" onPress={() => drillDownPush('/orders' as any)} fullWidth />
        </Card>
      );
    }

    return (
      <FlatList
        showsVerticalScrollIndicator={false}
        data={filteredReviews}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <MyReviewRow
            review={item}
            currentUserId={currentUserId}
            onEdit={setEditingReview}
            onDelete={setDeleteReview}
          />
        )}
        contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom, tokens.spacing.lg) + 24 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={theme.colors.primary} />}
      />
    );
  })();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.bg }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
        <AppBackButton fallbackHref="/(tabs)/me" />
        <View style={styles.headerCopy}>
          <AppText variant="title">My Reviews</AppText>
          <AppText variant="captionRegular" tone="muted">
            Edit is limited to the original 24-hour window. Delete stays available anytime.
          </AppText>
        </View>
      </View>

      <View style={[styles.filterRail, { borderBottomColor: theme.colors.border }]}>
        <FlatList
          horizontal
          data={FILTERS}
          keyExtractor={(item) => item.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterContent}
          renderItem={({ item }) => {
            const selected = filter === item.key;
            return (
              <Pressable
                onPress={() => setFilter(item.key)}
                style={({ pressed }) => [
                  styles.filterChip,
                  {
                    backgroundColor: 'transparent',
                    borderColor: 'transparent',
                  },
                  pressed ? styles.pressed : null,
                ]}
              >
                <LiquidGlassFill glassRole={selected ? 'brand' : 'control'} inset={2} borderRadius={tokens.radius.full} />
                <AppText variant="captionBold" tone={selected ? 'inverse' : 'secondary'}>
                  {item.label}
                </AppText>
              </Pressable>
            );
          }}
        />
      </View>

      {content}

      <ReviewFormSheet
        visible={Boolean(editingReview)}
        mode="edit"
        review={editingReview}
        onClose={() => setEditingReview(null)}
        onSubmit={(payload) => handleEdit(payload as UpdateReviewPayload)}
      />
      <DeleteReviewConfirmSheet
        visible={Boolean(deleteReview)}
        loading={deleting}
        onCancel={() => setDeleteReview(null)}
        onConfirm={handleDelete}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
    borderBottomWidth: 0,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  filterRail: {
    borderBottomWidth: 2,
  },
  filterContent: {
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
  },
  filterChip: {
    overflow: 'hidden',
    borderWidth: 2,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
  },
  listContent: {
    gap: tokens.spacing.md,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.lg,
  },
  reviewWrap: {
    gap: tokens.spacing.sm,
  },
  contextRow: {
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  contextCopy: {
    flex: 1,
    minWidth: 0,
  },
  windowPill: {
    borderWidth: 2,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 2,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.md,
    padding: tokens.spacing.xl,
  },
  stateCard: {
    margin: tokens.spacing.lg,
    alignItems: 'center',
    gap: tokens.spacing.md,
  },
  centerText: {
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.75,
  },
});
