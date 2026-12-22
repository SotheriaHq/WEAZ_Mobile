import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { BuyerOrdersApi, type BuyerCustomPaymentAttempt } from '@/src/api/BuyerOrdersApi';
import { formatMoney } from '@/src/utils/money';
import { tokens } from '@/src/styles/tokens';

function paymentLabel(attempt: BuyerCustomPaymentAttempt) {
  if (attempt.underReview) return 'Payment under review';
  switch (attempt.status) {
    case 'PAID': return 'Payment confirmed';
    case 'FAILED': return 'Payment unsuccessful';
    case 'CANCELLED': return 'Payment cancelled';
    case 'EXPIRED': return 'Payment expired';
    case 'REQUIRES_ACTION': return 'Awaiting confirmation';
    default: return 'Payment processing';
  }
}

function Figure({ label, amount, currency }: { label: string; amount: number; currency: string }) {
  return <View style={{ flexDirection: 'row', gap: tokens.spacing.sm, justifyContent: 'space-between' }}>
    <AppText variant="captionRegular" style={{ flex: 1 }}>{label}</AppText>
    <AppText variant="bodyBold" tone="itemPrice">{formatMoney(amount, currency, { withDecimals: true }) ?? '—'}</AppText>
  </View>;
}

export function CustomOrderPaymentHistory({ orderId }: { orderId: string }) {
  const [state, setState] = useState<{ orderId: string; attempts: BuyerCustomPaymentAttempt[] | null; loading: boolean; error: boolean }>({ orderId, attempts: null, loading: true, error: false });
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState(previous => ({ orderId, attempts: previous.orderId === orderId ? previous.attempts : null, loading: true, error: false }));
    void BuyerOrdersApi.listCustomPaymentAttempts(orderId, controller.signal).then(attempts => {
      if (!controller.signal.aborted) setState({ orderId, attempts, loading: false, error: false });
    }).catch(() => {
      if (!controller.signal.aborted) setState(previous => ({ ...previous, loading: false, error: true }));
    });
    return () => controller.abort();
  }, [orderId, refresh]);

  const attempts = state.orderId === orderId ? state.attempts : null;
  const loading = state.orderId !== orderId || state.loading;
  return <Card padding="lg">
    <View style={{ gap: tokens.spacing.sm }}>
      <AppText variant="bodyBold">Payment attempts</AppText>
      {loading && <AppText variant="captionRegular" tone="muted" accessibilityLiveRegion="polite">Checking payment attempts…</AppText>}
      {state.orderId === orderId && state.error && <><AppText variant="captionRegular" tone="danger">Payment attempts could not be loaded.</AppText><Button title="Retry" variant="secondary" onPress={() => setRefresh(value => value + 1)} /></>}
      {!loading && !state.error && attempts?.length === 0 && <AppText variant="captionRegular" tone="muted">No payment attempts yet.</AppText>}
      {attempts?.map(attempt => <View key={attempt.id} style={{ gap: tokens.spacing.xs, paddingVertical: tokens.spacing.sm }}>
        <AppText variant="bodyBold">{paymentLabel(attempt)}</AppText>
        <AppText variant="captionRegular" tone="muted">{attempt.reference}</AppText>
        <Figure label={attempt.scope === 'CHECKOUT' ? 'Checkout total before processing fee' : 'Payment amount'} amount={attempt.amount} currency={attempt.currency} />
        {typeof attempt.processingFee === 'number' && typeof attempt.totalCharged === 'number' && <>
          <Figure label="Payment processing fee" amount={attempt.processingFee} currency={attempt.currency} />
          <Figure label="Total charged" amount={attempt.totalCharged} currency={attempt.currency} />
        </>}
        {attempt.scope === 'CHECKOUT' && <AppText variant="captionRegular" tone="muted">These figures cover the entire checkout, including any other orders paid together.</AppText>}
        {attempt.underReview && <AppText>We’re confirming your payment. You don’t need to do anything right now. We’ll notify you when the status changes. Please don’t pay again.</AppText>}
      </View>)}
    </View>
  </Card>;
}
