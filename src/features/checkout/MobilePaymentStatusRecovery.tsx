import { BuyerPaymentFigures } from '@/components/orders/BuyerPaymentFigures';
import React, { useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui/AppText';
import { AppBackButton } from '@/components/ui/AppBackButton';
import { Button } from '@/components/ui/Button';
import { paymentApi, type BuyerPaymentHistoryItem } from '@/src/api/PaymentApi';
import { useAuth } from '@/src/auth/AuthContext';
import { dismissToSource } from '@/src/utils/mobileNavigation';
import { getApiSessionScope } from '@/src/api/httpClient';
import { clearPendingMobileCheckout } from './mobileCheckoutPending';
import { PAYMENT_REVIEW_GUIDANCE } from './paymentReviewPresentation';

function Recovery({ reference, actorId, apiScope, onBackToHistory, onOpenOrders }: {reference:string;actorId:string;apiScope:number;onBackToHistory:()=>void;onOpenOrders:()=>void}) {
  const [item, setItem] = useState<BuyerPaymentHistoryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [refreshFeedback, setRefreshFeedback] = useState<string | null>(null);
  const active = useRef(false);
  const readRequest = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const sameActor=()=>active.current&&getApiSessionScope()===apiScope;
  const read = useCallback(async (manual = false) => {
    if(!sameActor()) return;
    readRequest.current?.abort();
    const controller = new AbortController();
    readRequest.current = controller;
    setLoading(true); setError(false); setRefreshFeedback(null);
    try {
      const result = await paymentApi.getBuyerPaymentStatus(reference, controller.signal,{_authScope:apiScope});
      if (!controller.signal.aborted && sameActor()) {
        if(result.reference!==reference){setItem(null);setError(true);return;}
        const terminalFailure=['FAILED','CANCELLED','EXPIRED'].includes(result.state) && result.status===result.state && result.orderCount===0;
        const terminalPaid=result.state==='ORDER_READY'&&result.status==='PAID'&&result.orderCount>0;
        if(terminalFailure||terminalPaid) await clearPendingMobileCheckout(actorId,{reference});
        if(controller.signal.aborted||!sameActor())return;
        setItem(result);
        setLastCheckedAt(Date.now());
        if (manual) setRefreshFeedback(result.state === 'REVIEW' ? 'Still under review. We’ll notify you when the status changes.' : 'Latest payment status checked.');
      }
    } catch {
      if (!controller.signal.aborted && sameActor()) setError(true);
    } finally {
      if (!controller.signal.aborted && active.current) setLoading(false);
    }
  }, [reference,actorId,apiScope]);
  useFocusEffect(useCallback(() => {
    active.current = true; void read();
    return () => { active.current = false; readRequest.current?.abort(); };
  }, [read]));
  const verify = async () => {
    if (!sameActor() || !item || item.reference!==reference || busy.current || ['REVIEW','REFUNDED','ORDER_READY'].includes(item.state)) return;
    busy.current = true; setLoading(true);
    try {
      if (item.subjectType === 'CUSTOM_ORDER') await paymentApi.verifyCustomOrderByReference(reference, item.gateway,undefined,{_authScope:apiScope});
      else await paymentApi.verifyWithStatus(reference, item.gateway,undefined,{_authScope:apiScope});
    } catch { /* Network failure is not a failed payment. Read authoritative status below. */ }
    finally { busy.current = false; if (sameActor()) await read(); }
  };
  const labels: Record<BuyerPaymentHistoryItem['state'], string> = {
    CHECKING:'Payment processing', ACTION_REQUIRED:'Awaiting payment confirmation', CAPTURED_AWAITING_ORDER:'Payment confirmed; order processing',
    ORDER_READY:'Payment confirmed; order ready', FAILED:'Payment attempt unsuccessful', CANCELLED:'Payment attempt cancelled',
    EXPIRED:'Payment attempt expired', REVIEW:'Payment under review', REFUNDED:'Refund processed',
  };
  return <ScrollView contentContainerStyle={{ padding:16, gap:12 }}>
    <AppText variant="h2">{item ? labels[item.state] ?? 'Payment status unavailable' : 'Payment status'}</AppText>
    {loading && <AppText variant="body" accessibilityLiveRegion="polite">Checking latest payment status…</AppText>}
    {error && <AppText variant="body" tone="danger">Payment status could not be loaded. Sign in with the account that paid or try again.</AppText>}
    {item && <>
      <AppText variant="captionRegular" tone="muted">Reference: {item.reference}</AppText>
      <BuyerPaymentFigures item={item} />
      {item.state === 'REVIEW' && <AppText variant="bodyBold">{PAYMENT_REVIEW_GUIDANCE} {item.orderCount === 0 ? 'No order has been created yet.' : 'Your order is separate from this review.'}</AppText>}
      {item.state === 'CAPTURED_AWAITING_ORDER' && <AppText variant="body">Payment is confirmed but the order has not been finalized. Do not pay again.</AppText>}
      {item.state === 'CHECKING' && <AppText variant="body">Do not pay again while confirmation is pending.</AppText>}
      {item.state === 'REFUNDED' && <AppText variant="body">Your refund has been processed. Bank credit may take additional time.</AppText>}
      {item.orderCount > 0 && <AppText variant="body">{item.orderCount} committed order(s)</AppText>}
      <AppText variant="captionRegular" tone="muted">Last updated: {new Date(item.updatedAt).toLocaleString()}</AppText>
      {lastCheckedAt !== null && <AppText variant="captionRegular" tone="muted">Last checked: {new Date(lastCheckedAt).toLocaleString()}</AppText>}
    </>}
    {refreshFeedback && !loading && <AppText accessibilityLiveRegion="polite" variant="bodyBold">{refreshFeedback}</AppText>}
    <Button title="Back to payment history" onPress={onBackToHistory} />
    <Button title="Refresh status" variant="secondary" disabled={loading} onPress={() => void read(true)} />
    {item && !['REVIEW','REFUNDED','ORDER_READY'].includes(item.state) && <Button title="Verify again" disabled={loading} onPress={() => void verify()} />}
    {item && item.orderCount > 0 && <Button title="Open my orders" variant="secondary" onPress={onOpenOrders} />}
  </ScrollView>;
}
export default function MobilePaymentStatusRecovery() {
  const { status, user } = useAuth();
  const apiScope=getApiSessionScope();
  const params = useLocalSearchParams<{ reference?: string; historyOrigin?: string }>();
  // The only alternate return destination is the known Orders payment tab,
  // never an arbitrary URL. Its existing stack entry keeps order filters warm.
  const fromOrders=params.historyOrigin==='orders';
  const onBackToHistory=useCallback(()=>{
    if(fromOrders) dismissToSource({pathname:'/orders',params:{section:'payments'}} as never);
    else router.replace('/payment-history' as never);
  },[fromOrders]);
  const onOpenOrders=useCallback(()=>{
    if(fromOrders) dismissToSource({pathname:'/orders',params:{section:'orders'}} as never);
    else router.replace('/orders' as never);
  },[fromOrders]);
  const routeReference = typeof params.reference === 'string' ? params.reference : '';
  const actorId=status==='authenticated'?user?.id??null:null;
  const routeScope=useRef({actorId,apiScope,reference:routeReference,blockedReference:''});
  const old=routeScope.current;
  if(old.actorId!==actorId||old.apiScope!==apiScope){
    routeScope.current={actorId,apiScope,reference:routeReference,blockedReference:old.actorId?old.reference:old.blockedReference};
  }else if(old.reference!==routeReference){
    routeScope.current={...old,reference:routeReference,blockedReference:old.blockedReference===routeReference?old.blockedReference:''};
  }
  const reference=routeScope.current.blockedReference===routeReference?'':routeReference;
  return <SafeAreaView style={{ flex:1 }}>
    <View style={{ padding:8 }}><AppBackButton fallbackHref="/payment-history" onPress={fromOrders?onBackToHistory:undefined} /></View>
    {status === 'authenticated' && user?.id && reference ? <Recovery key={user.id+':'+apiScope+':'+reference} reference={reference} actorId={user.id} apiScope={apiScope} onBackToHistory={onBackToHistory} onOpenOrders={onOpenOrders} /> : <View style={{ padding:16, gap:12 }}>
      <AppText variant="body">{status === 'loading' ? 'Checking sign-in…' : status === 'authenticated' ? 'Payment reference unavailable' : 'Sign in to check your payment'}</AppText>
      {status === 'authenticated' ? <Button title="Payment history" onPress={onBackToHistory} /> : status !== 'loading' && <Button title="Sign in" onPress={() => router.push({ pathname:'/(auth)/login', params:{ next:'/payment?' + new URLSearchParams({ reference, statusOnly:'1', ...(fromOrders?{historyOrigin:'orders'}:{}) }).toString() } } as never)} />}
    </View>}
  </SafeAreaView>;
}
