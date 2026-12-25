import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import DeleteReviewConfirmSheet from '@/components/reviews/DeleteReviewConfirmSheet';
import ReviewCard from '@/components/reviews/ReviewCard';
import ReviewFormSheet from '@/components/reviews/ReviewFormSheet';
import ReviewSummary from '@/components/reviews/ReviewSummary';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { ReviewDto, UpdateReviewPayload } from '@/src/api/ReviewApi';
import reviewApi, { isPublicReviewReadDenied } from '@/src/api/ReviewApi';
import { useAuth } from '@/src/auth/AuthContext';
import { tokens } from '@/src/styles/tokens';
import { useToast } from '@/src/toast/ToastContext';
import { WIEZ_QUERY_STALE_TIME_MS } from '@/src/query/queryClient';
import { queryKeys } from '@/src/query/queryKeys';
import { warmReadDisposition } from '@/src/query/warmReadPolicy';
import { MuseLoader } from '@/components/ui/MuseLoader';

type Props = {
  brandId?: string | null;
  productId?: string | null;
  designId?: string | null;
  compact?: boolean;
  enabled?: boolean;
};

export default function ReviewsTab({ brandId, productId, designId, compact = false, enabled = true }: Props) {
  const toast = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const currentUserId = user?.id ?? null;
  const reviewLimit = compact ? 3 : 20;
  const reviewQueryKey = useMemo(
    () =>
      productId
        ? queryKeys.reviews.product(productId, { limit: reviewLimit, viewerId: currentUserId })
        : designId
          ? queryKeys.reviews.design(designId, { limit: reviewLimit, viewerId: currentUserId })
          : queryKeys.reviews.brand(brandId, { limit: reviewLimit, viewerId: currentUserId }),
    [brandId, designId, currentUserId, productId, reviewLimit],
  );
  const reviewsQuery = useQuery({
    queryKey: reviewQueryKey,
    queryFn: () => productId
      ? reviewApi.getProductReviews(productId, { limit: reviewLimit }, currentUserId)
      : designId ? reviewApi.getDesignReviews(designId, { limit: reviewLimit }, currentUserId)
        : reviewApi.getBrandReviews(brandId as string, { limit: reviewLimit }, currentUserId),
    enabled: enabled && Boolean(brandId || productId || designId),
    refetchOnMount: true,
    staleTime: WIEZ_QUERY_STALE_TIME_MS,
    retry: (count, error) => !isPublicReviewReadDenied(error) && count < 1,
  });
  const disposition = warmReadDisposition({
    hasData: reviewsQuery.data !== undefined,
    pending: reviewsQuery.isPending && enabled && Boolean(brandId || productId || designId),
    error: reviewsQuery.error,
  });
  const featureDisabled = isPublicReviewReadDenied(reviewsQuery.error);
  const items = featureDisabled ? [] : reviewsQuery.data?.items ?? [];
  const summary = featureDisabled ? null : reviewsQuery.data?.summary ?? null;
  const error = disposition === 'error' ? 'Unable to load review information. Try again shortly.' : null;
  const [editingReview, setEditingReview] = useState<ReviewDto | null>(null);
  const [deleteReview, setDeleteReview] = useState<ReviewDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [refreshingAfterMutation, setRefreshingAfterMutation] = useState(false);
  const [mutationRefreshFailed, setMutationRefreshFailed] = useState(false);

  const sortedItems = useMemo(
    () => [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [items],
  );

  const refreshAfterMutation = async () => {
    setRefreshingAfterMutation(true);
    setMutationRefreshFailed(false);
    try {
      await queryClient.invalidateQueries({ queryKey: ['reviews'], refetchType: 'none' });
      const result = await reviewsQuery.refetch({ throwOnError: true });
      if (result.isError || !result.data) setMutationRefreshFailed(true);
    } catch { setMutationRefreshFailed(true); }
    finally { setRefreshingAfterMutation(false); }
  };

  const handleEdit = async (payload: UpdateReviewPayload) => {
    if (!editingReview) return;
    await reviewApi.updateReview(editingReview.id, payload);
    setEditingReview(null);
    // The mutation may send a previously approved review into moderation. Do
    // not project that private result or manufacture aggregate totals locally.
    void refreshAfterMutation();
    toast.success('Review updated');
  };

  const handleDelete = async () => {
    if (!deleteReview) return;
    setDeleting(true);
    try {
      await reviewApi.deleteReview(deleteReview.id);
      void refreshAfterMutation();
      toast.success('Review deleted');
      setDeleteReview(null);
    } catch (nextError) {
      toast.error(nextError instanceof Error ? nextError.message : 'Unable to delete review');
    } finally {
      setDeleting(false);
    }
  };

  if (!enabled || !(brandId || productId || designId)) return null;
  if (featureDisabled) {
    return (
      <View style={[styles.wrap,compact ? styles.compactWrap : null,styles.empty]} accessibilityRole="alert">
        <AppText variant="subtitle">Reviews are unavailable</AppText>
        <AppText variant="body" tone="muted" style={styles.centerText}>Review information cannot be displayed right now.</AppText>
      </View>
    );
  }

  if (disposition === 'loading' || refreshingAfterMutation || (!summary && !error && !mutationRefreshFailed)) {
    return (
      <View style={[styles.loading, compact ? styles.compactWrap : styles.wrap]}>
        <MuseLoader size={20} />
        <AppText variant="body" tone="muted">Loading reviews...</AppText>
      </View>
    );
  }

  if (error || mutationRefreshFailed || !summary) {
    return (
      <View style={[styles.empty, compact ? styles.compactWrap : styles.wrap]}>
        <AppText variant="subtitle">Reviews are unavailable</AppText>
        <AppText variant="body" tone="muted" style={styles.centerText}>{error ?? 'The latest review data could not be confirmed.'}</AppText>
        <Button title="Retry" onPress={() => { if (mutationRefreshFailed) void refreshAfterMutation(); else void reviewsQuery.refetch(); }} />
      </View>
    );
  }

  return (
    <View style={[styles.wrap, compact ? styles.compactWrap : null]}>
      {reviewsQuery.isError ? <View><AppText variant="caption" tone="muted">Showing previously loaded reviews.</AppText><Button title="Refresh reviews" variant="secondary" onPress={() => void reviewsQuery.refetch()} /></View> : null}
      <ReviewSummary summary={summary} />

      {sortedItems.length === 0 ? (
        <View style={styles.empty}>
          <AppText variant="subtitle">No published reviews yet.</AppText>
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
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacing.sm,
  },
  centerText: {
    textAlign: 'center',
  },
});
