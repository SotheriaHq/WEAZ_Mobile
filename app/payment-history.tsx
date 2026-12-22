import React, { useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useFocusEffect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppBackButton } from '@/components/ui/AppBackButton';
import { paymentApi, type BuyerPaymentHistoryItem } from '@/src/api/PaymentApi';
import { useAuth } from '@/src/auth/AuthContext';
import { PAYMENT_REVIEW_GUIDANCE } from '@/src/features/checkout/paymentReviewPresentation';

const labels: Record<BuyerPaymentHistoryItem['state'], string> = {
  CHECKING: 'Payment processing', ACTION_REQUIRED: 'Awaiting payment confirmation',
  CAPTURED_AWAITING_ORDER: 'Payment confirmed; order processing', ORDER_READY: 'Payment confirmed; order ready',
  FAILED: 'Payment attempt unsuccessful', CANCELLED: 'Payment attempt cancelled', EXPIRED: 'Payment attempt expired',
  REVIEW: 'Payment under review', REFUNDED: 'Refund processed',
};
function History() {
  const [items, setItems] = useState<BuyerPaymentHistoryItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const read = useCallback(async (next?: string) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true); setError(false);
    try {
      const data = await paymentApi.listBuyerPaymentHistory(next, controller.signal);
      if (controller.signal.aborted) return;
      setItems(previous => next ? [...previous, ...data.items.filter(row => !previous.some(old => old.reference === row.reference))] : data.items);
      setCursor(data.nextCursor);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => {
    void read();
    return () => requestRef.current?.abort();
  }, [read]));
  return <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
    <AppText variant="h2">Payment history</AppText>
    <AppText variant="body" tone="muted">Find each checkout payment even before an order exists. Do not pay again while it is processing or under review.</AppText>
    <Button title="Refresh" variant="secondary" disabled={loading} onPress={() => void read()} />
    {loading && <AppText variant="body" accessibilityLiveRegion="polite">Checking payment history…</AppText>}
    {error && <><AppText variant="body" tone="danger">Payment history could not be loaded.</AppText><Button title="Retry" onPress={() => void read()} /></>}
    {!loading && !error && !items.length && <AppText variant="body">No payment attempts yet.</AppText>}
    {items.map(item => <Card key={item.reference} style={{ gap: 8, padding: 12 }}>
      <AppText variant="bodyBold">{labels[item.state] ?? 'Payment status unavailable'}</AppText>
      <AppText>{new Intl.NumberFormat(undefined, { style: 'currency', currency: item.currency }).format(item.amount)}</AppText>
      <AppText tone="muted" variant="captionRegular">Reference: {item.reference}</AppText>
      <AppText tone="muted" variant="captionRegular">{new Date(item.createdAt).toLocaleString()}</AppText>
      {item.state === 'REVIEW' && <AppText variant="body" tone="muted">{PAYMENT_REVIEW_GUIDANCE}</AppText>}
      {item.orderCount > 0 && <AppText>{item.orderCount} committed order(s)</AppText>}
      <Button title="View payment status" variant="secondary" onPress={() => router.push({ pathname: '/payment', params: { reference: item.reference, gateway: item.gateway, statusOnly: '1' } } as never)} />
    </Card>)}
    {cursor && <Button title="Load more" variant="secondary" disabled={loading} onPress={() => void read(cursor)} />}
  </ScrollView>;
}

export default function PaymentHistoryScreen() {
  const { status, user } = useAuth();
  return <SafeAreaView style={{ flex: 1 }}>
    <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><AppBackButton fallbackHref="/orders" /></View>
    {status === 'authenticated' && user?.id ? <History key={user.id} /> : <View style={{ padding: 16, gap: 12 }}>
      <AppText>{status === 'loading' ? 'Checking sign-in…' : 'Sign in to see your payment history'}</AppText>
      {status !== 'loading' && <Button title="Sign in" onPress={() => router.push({ pathname:'/(auth)/login', params:{ next:'/payment-history' } } as never)} />}
    </View>}
  </SafeAreaView>;
}
