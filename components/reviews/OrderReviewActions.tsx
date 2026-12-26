import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import reviewApi, { type ReviewEligibilityTargetDto, type ReviewEligibilityDto, type UpdateReviewPayload } from '@/src/api/ReviewApi';
import ReviewFormSheet from './ReviewFormSheet';
import { targetLabel } from './reviewDisplay';

type OrderScope = { orderId: string; customOrderId?: never } | { customOrderId: string; orderId?: never };

export function OrderReviewActions({ scope }: { scope: OrderScope }) {
  const { orderId, customOrderId } = scope;
  const [result, setResult] = useState<ReviewEligibilityDto | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [target, setTarget] = useState<ReviewEligibilityTargetDto | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let live = true;
    setResult(null);
    setError(false);
    setTarget(null);
    void reviewApi.getReviewEligibility(orderId ? { orderId } : { customOrderId }).then((data) => {
      if (!live) return;
      if (!Array.isArray(data?.targets) || (orderId ? data.orderId !== orderId : data.customOrderId !== customOrderId)) {
        setError(true);
        return;
      }
      setResult(data);
    }, () => { if (live) setError(true); });
    return () => { live = false; };
  }, [orderId, customOrderId, attempt]);

  const actions = result?.targets.filter((row) => row.eligible === true && (orderId ? row.orderId === orderId : row.customOrderId === customOrderId)) ?? [];
  const submit = async (payload: UpdateReviewPayload) => {
    if (!target || result?.captureEnabled !== true || !payload.rating) throw new Error('Review submission is unavailable.');
    const { targetType, orderItemId, productId, collectionId, legacyCollectionId, designId, brandId } = target;
    await reviewApi.submitReview({ ...payload, rating: payload.rating, satisfaction: payload.satisfaction ?? 'NONE', targetType, orderId, orderItemId, customOrderId, productId, collectionId, legacyCollectionId, designId, brandId });
    setTarget(null);
    setSubmitted(true);
    setResult(null);
    setAttempt((value) => value + 1);
  };

  return <View style={{ gap: 8 }} accessibilityLabel="Review this order">
    <AppText variant="cardTitle">Review this order</AppText>
    {submitted ? <AppText accessibilityLiveRegion="polite" variant="small">Review submitted.</AppText> : null}
    {error ? <View style={{ gap: 6 }}><AppText variant="small">Could not check review eligibility.</AppText><Button title="Retry" variant="secondary" onPress={() => setAttempt((value) => value + 1)} /></View>
      : !result ? <AppText variant="small">Checking review eligibility…</AppText>
      : result.captureEnabled !== true ? <AppText variant="small">Review submission is currently unavailable.</AppText>
      : actions.length === 0 ? <AppText variant="small">There are no remaining eligible reviews for this order.</AppText>
      : actions.map((row, index) => <Button key={row.targetType + ':' + (row.orderItemId ?? row.customOrderId ?? row.brandId ?? index)} variant="secondary" title={'Review ' + targetLabel(row.targetType) + (actions.filter((item) => item.targetType === row.targetType).length > 1 ? ' ' + (actions.filter((item) => item.targetType === row.targetType).indexOf(row) + 1) : '')} onPress={() => setTarget(row)} />)}
    <ReviewFormSheet visible={Boolean(target)} mode="create" onClose={() => setTarget(null)} onSubmit={submit} />
  </View>;
}
