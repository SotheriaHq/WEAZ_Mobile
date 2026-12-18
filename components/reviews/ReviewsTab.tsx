import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import DeleteReviewConfirmSheet from '@/components/reviews/DeleteReviewConfirmSheet';
import ReviewCard from '@/components/reviews/ReviewCard';
import ReviewFormSheet from '@/components/reviews/ReviewFormSheet';
import ReviewSummary from '@/components/reviews/ReviewSummary';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { ReviewDto, ReviewListDto, ReviewSummaryDto, UpdateReviewPayload } from '@/src/api/ReviewApi';
import reviewApi from '@/src/api/ReviewApi';
import { useAuth } from '@/src/auth/AuthContext';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { WIEZ_QUERY_STALE_TIME_MS } from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';
import { isSessionReadDenied, warmReadDisposition } from '@/src/query/warmReadPolicy';
import { MuseLoader } from '@/components/ui/MuseLoader';

const emptySummary: ReviewSummaryDto = {
  averageRating: 0,
  reviewCount: 0,
  ratingBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  satisfactionDistribution: {
    NONE: 0,
    ANGRY: 0,
    SAD: 0,
    OKAY: 0,
    HAPPY: 0,
    EXCITED: 0,
  },
};

type Props = {
  brandId?: string | null;
  productId?: string | null;
  compact?: boolean;
  enabled?: boolean;
};

export default function ReviewsTab({ brandId, productId, compact = false, enabled = true }: Props) {
  const { theme } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const currentUserId = user?.id ?? null;
  const reviewLimit = compact ? 3 : 20;
  const reviewQueryKey = useMemo(
    () =>
      productId
        ? queryKeys.reviews.product(productId, { limit: reviewLimit, viewerId: currentUserId })
        : queryKeys.reviews.brand(brandId, { limit: reviewLimit, viewerId: currentUserId }),
    [brandId, compact, currentUserId, productId, reviewLimit],
  );
  const reviewsQuery = useQuery({
    queryKey: reviewQueryKey,
    queryFn: () => productId
      ? reviewApi.getProductReviews(productId, { limit: reviewLimit }, currentUserId)
      : reviewApi.getBrandReviews(brandId as string, { limit: reviewLimit }, currentUserId),
    enabled: enabled && Boolean(brandId || productId),
    staleTime: WIEZ_QUERY_STALE_TIME_MS,
    retry: (count, error) => !isSessionReadDenied(error) && count < 1,
  });
  const disposition = warmReadDisposition({
    hasData: reviewsQuery.data !== undefined,
    pending: reviewsQuery.isPending && enabled && Boolean(brandId || productId),
    error: reviewsQuery.error,
  });
  const featureDisabled = isSessionReadDenied(reviewsQuery.error);
  const items = featureDisabled ? [] : reviewsQuery.data?.items ?? [];
  const summary = featureDisabled ? emptySummary : reviewsQuery.data?.summary ?? emptySummary;
  const error = disposition === 'error'
    ? (reviewsQuery.error instanceof Error ? reviewsQuery.error.message : 'Unable to load reviews.')
    : null;
  const [editingReview, setEditingReview] = useState<ReviewDto | null>(null);
  const [deleteReview, setDeleteReview] = useState<ReviewDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const sortedItems = useMemo(
    () => [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [items],
  );

  const handleEdit = async (payload: UpdateReviewPayload) => {
    if (!editingReview) return;
    const updated = await reviewApi.updateReview(editingReview.id, payload);
    queryClient.setQueryData<ReviewListDto>(reviewQueryKey, (current) =>
      current
        ? {
            ...current,
            items: current.items.map((item) => (item.id === updated.id ? updated : item)),
          }
        : current,
    );
    setEditingReview(null);
    toast.success('Review updated');
  };

  const handleDelete = async () => {
    if (!deleteReview) return;
    setDeleting(true);
    try {
      await reviewApi.deleteReview(deleteReview.id);
      queryClient.setQueryData<ReviewListDto>(reviewQueryKey, (current) =>
        current
          ? {
              ...current,
              items: current.items.filter((item) => item.id !== deleteReview.id),
              summary: {
                ...current.summary,
                reviewCount: Math.max(0, current.summary.reviewCount - 1),
              },
            }
          : current,
      );
      toast.success('Review deleted');
      setDeleteReview(null);
    } catch (nextError) {
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to delete review');
    } finally {
      setDeleting(false);
    }
  };

  if (featureDisabled) {
    return null;
  }

  if (disposition === 'loading') {
    return (
      <View style={[styles.loading, compact ? styles.compactWrap : styles.wrap]}>
        <MuseLoader size={20} />
        <AppText variant="body" tone="muted">Loading reviews...</AppText>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.empty, compact ? styles.compactWrap : styles.wrap]}>
        <AppText variant="subtitle">Reviews are unavailable</AppText>
        <AppText variant="body" tone="muted" style={styles.centerText}>{error}</AppText>
        <Button title="Retry" onPress={() => void reviewsQuery.refetch()} />
      </View>
    );
  }

  return (
    <View style={[styles.wrap, compact ? styles.compactWrap : null]}>
      <ReviewSummary summary={summary} />

      {sortedItems.length === 0 ? (
        <View style={styles.empty}>
          <AppText variant="subtitle">No verified reviews yet.</AppText>
          <AppText variant="body" tone="muted" style={styles.centerText}>
            Buyer feedback will appear here after completed orders are reviewed.
          </AppText>
        </View>
      ) : (
        <View style={styles.list}>
          {sortedItems.map((review) => (
            <ReviewCard
              key={review.id}
              review={review}
              currentUserId={currentUserId}
              onEdit={setEditingReview}
              onDelete={setDeleteReview}
            />
          ))}
        </View>
      )}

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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.lg,
    paddingBottom: 80,
    gap: tokens.spacing.md,
  },
  compactWrap: {
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
  },
  list: {
    gap: tokens.spacing.md,
  },
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 180,
  },
  empty: {
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
  },
  centerText: {
    textAlign: 'center',
  },
});
