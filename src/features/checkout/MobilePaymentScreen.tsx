import { BuyerPaymentFigures } from '@/components/orders/BuyerPaymentFigures';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canLaunchHostedPayment, isHostedPaymentAction } from './paymentLaunchAuthority';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  UNAPPROVED_PAYMENT_DESTINATION_MESSAGE,
  approvedHostedPaymentUrl,
  paymentApi,
  type PaymentAttemptStatus,
  type PaymentAttemptSummary,
  type PaymentVerifyResult,
} from '@/src/api/PaymentApi';
import { useAuth } from '@/src/auth/AuthContext';
import { getApiSessionScope } from '@/src/api/httpClient';
import { useBagCount } from '@/src/features/bagging/BagCountContext';
import {
  clearPendingMobileCheckout,
  loadPendingMobileCheckout,
} from '@/src/features/checkout/mobileCheckoutPending';
import { queryClient } from '@/src/query/queryClient';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';

type ScreenState = 'loading' | 'ready' | 'opening' | 'verifying' | 'resolved' | 'missing';

const terminalStatuses = new Set<PaymentAttemptStatus>([
  'PAID',
  'FAILED',
  'CANCELLED',
  'EXPIRED',
]);

const AUTO_VERIFY_INTERVAL_MS = 10_000;
const AUTO_VERIFY_MAX_ATTEMPTS = 18;

function firstParam(value: string | string[] | undefined) {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

function statusTone(status?: PaymentAttemptStatus): 'success' | 'danger' | 'warning' | 'muted' {
  if (status === 'PAID') return 'success';
  if (status === 'FAILED' || status === 'CANCELLED' || status === 'EXPIRED') return 'danger';
  if (status === 'PROCESSING' || status === 'PENDING' || status === 'REQUIRES_ACTION') return 'warning';
  return 'muted';
}

function statusCopy(status?: PaymentAttemptStatus) {
  switch (status) {
    case 'PAID':
      return 'Payment confirmed. Open Orders to check order readiness and receipts.';
    case 'FAILED':
      return 'Payment attempt unsuccessful. Check its status before paying again.';
    case 'CANCELLED':
      return 'Payment attempt cancelled. Check its status before paying again.';
    case 'EXPIRED':
      return 'Payment attempt expired. Check its status before paying again.';
    case 'PROCESSING':
    case 'PENDING':
      return 'Payment is still pending. ARU will keep checking with the backend.';
    case 'REQUIRES_ACTION':
      return 'Complete the secure provider step, then return here for backend verification.';
    default:
      return 'ARU is checking the latest backend payment state.';
  }
}

type PaymentActorScope={actorId:string|null;generation:number;allowRouteReference:boolean;apiScope:number};
export function MobilePaymentScreen() {
  const {status,user}=useAuth();
  const actorId=status==='authenticated'?user?.id??null:null;
  const apiScope=getApiSessionScope();
  const actorRef=useRef<PaymentActorScope>({actorId,generation:0,allowRouteReference:true,apiScope});
  if(actorRef.current.actorId!==actorId||actorRef.current.apiScope!==apiScope) {
    const previous=actorRef.current;
    actorRef.current={actorId,generation:previous.generation+1,allowRouteReference:previous.allowRouteReference&&previous.actorId===null,apiScope};
  }
  const actorScope=actorRef.current;
  return <MobilePaymentActorScreen key={actorScope.generation} actorScope={actorScope} actorRef={actorRef}/>;
}
function MobilePaymentActorScreen({actorScope,actorRef}:{actorScope:PaymentActorScope;actorRef:React.MutableRefObject<PaymentActorScope>}) {
  const { theme } = useTheme();
  const toast = useToast();
  const { status: authStatus, user } = useAuth();
  const userId = user?.id ?? null;
  const { refreshGlobalBagCount } = useBagCount();
  const params = useLocalSearchParams<{
    reference?: string;
    gateway?: string;
    status?: string;
    open?: string;
    statusOnly?: string;
  }>();
  const [recoveryOnly,setRecoveryOnly] = useState(false);
  const [reference, setReference] = useState(() => actorScope.allowRouteReference ? firstParam(params.reference) : '');
  const [gateway, setGateway] = useState(() => firstParam(params.gateway) || 'PAYSTACK');
  const [state, setState] = useState<ScreenState>('loading');
  const [attempt, setAttempt] = useState<PaymentAttemptSummary | null>(null);
  const [verifyResult, setVerifyResult] = useState<PaymentVerifyResult | null>(null);
  const [message, setMessage] = useState('Loading payment attempt...');
  const openedRef = useRef(false);
  const verifyingRef = useRef(false);
  const openingRef = useRef(false);
  const [autoVerifyAttempts, setAutoVerifyAttempts] = useState(0);
  const mountedRef=useRef(true);
  const sameActor=()=>mountedRef.current&&actorRef.current===actorScope&&getApiSessionScope()===actorScope.apiScope&&Boolean(actorScope.actorId);
  useEffect(()=>{mountedRef.current=true;return()=>{mountedRef.current=false;};},[]);

  const resolvedStatus =
    verifyResult?.status ?? attempt?.status ?? undefined;
  const approvedProviderUrl = approvedHostedPaymentUrl(attempt?.authorizationUrl);
  const statusOnly = recoveryOnly || firstParam(params.statusOnly) === '1';
  const canOpenProvider = Boolean(approvedProviderUrl) && !statusOnly && isHostedPaymentAction(resolvedStatus) && authStatus === 'authenticated';
  const shouldAutoOpen = actorScope.allowRouteReference && firstParam(params.open) === '1' && !statusOnly;

  const redirectIfRecovery = useCallback(async (normalizedReference: string) => {
    if(!sameActor())return true;
    try {
      const safe = await paymentApi.getBuyerPaymentStatus(normalizedReference,undefined,{_authScope:actorScope.apiScope});
      if(!sameActor())return true;
      if (safe && ['REVIEW','REFUNDED','CAPTURED_AWAITING_ORDER'].includes(safe.state)) {
        router.replace({ pathname:'/payment', params: { reference: normalizedReference, gateway: safe.gateway, statusOnly:'1' } } as never);
        return true;
      }
    } catch { /* Status endpoint may be temporarily unavailable; retain existing verification path. */ }
    return !sameActor();
  }, [actorScope,actorRef]);
  const loadAttempt = useCallback(
    async (nextReference = reference) => {
      if(!sameActor())return null;
      const normalizedReference = nextReference.trim();
      if (!normalizedReference) {
        const pending = await loadPendingMobileCheckout(userId).catch(() => null);
        if(!sameActor())return null;
        if (pending?.reference) {
          setRecoveryOnly(true);setReference(pending.reference);setGateway(pending.gateway||'PAYSTACK');
          router.replace({pathname:'/payment',params:{reference:pending.reference,gateway:pending.gateway||'PAYSTACK',statusOnly:'1'}} as never);
          return null;
        }
        setState('missing');
        setMessage(
          pending?.phase === 'SUBMITTING'
            ? 'ARU could not confirm your previous checkout. Check Payment History before paying again.'
            : 'ARU could not find a payment reference to verify.',
        );
        return null;
      }

      setState((current) => (current === 'opening' ? current : 'loading'));
      try {
        if (await redirectIfRecovery(normalizedReference)||!sameActor()) return null;
        const summary = await paymentApi.getAttempt(normalizedReference,{_authScope:actorScope.apiScope});
        if(!sameActor())return null;
        setAttempt(summary);
        setGateway(summary.gateway || gateway || 'PAYSTACK');
        setState('ready');
        setMessage(statusCopy(summary.status));
        return summary;
      } catch (error) {
        if(!sameActor())return null;
        const responseMessage =
          (error as { response?: { data?: { message?: string } } })?.response?.data
            ?.message;
        setState('missing');
        setMessage(responseMessage || 'Unable to load payment attempt.');
        return null;
      }
    },
    [gateway, reference, userId, redirectIfRecovery,actorScope,actorRef],
  );

  const refreshLifecycleState = useCallback(async () => {
    if(!sameActor())return;
    queryClient.invalidateQueries({ queryKey: ['store'] });
    queryClient.invalidateQueries({ queryKey: ['saved'] });
    await refreshGlobalBagCount({ forceRefresh: true });
  }, [refreshGlobalBagCount,actorScope,actorRef]);

  const verifyAttempt = useCallback(
    async (statusHint?: string) => {
      const normalizedReference = reference.trim();
      const normalizedGateway = (gateway || attempt?.gateway || 'PAYSTACK').trim();
      if (!sameActor() || !normalizedReference || !normalizedGateway || verifyingRef.current) {
        return null;
      }

      verifyingRef.current = true;
      setState('verifying');
      setMessage('Verifying latest backend payment status...');
      try {
        if (await redirectIfRecovery(normalizedReference)||!sameActor()) return null;
        const verifyCustomOrder = () => {
          if(!sameActor())throw Error('Payment actor changed');
          return paymentApi.verifyCustomOrderByReference(
            normalizedReference,
            normalizedGateway,
            statusHint,
            {_authScope:actorScope.apiScope},
          );
        };
        const result =
          attempt?.subjectType === 'CUSTOM_ORDER'
            ? await verifyCustomOrder()
            : await paymentApi
                .verifyWithStatus(normalizedReference, normalizedGateway, statusHint,{_authScope:actorScope.apiScope})
                .catch((error: unknown) => {
                  const code = (
                    error as { response?: { data?: { code?: string } } }
                  )?.response?.data?.code;
                  if (sameActor()&&code === 'PAYMENT_SUBJECT_CUSTOM_ORDER') return verifyCustomOrder();
                  throw error;
                });
        if(!sameActor()||await redirectIfRecovery(normalizedReference)||!sameActor()) return null;
        setVerifyResult(result);
        const summary = await paymentApi.getAttempt(normalizedReference,{_authScope:actorScope.apiScope}).catch(() => null);
        if(!sameActor())return null;
        if (summary) {
          setAttempt(summary);
        }
        const finalStatus = result.status ?? summary?.status;
        setMessage(statusCopy(finalStatus));
        setState('resolved');

        if (finalStatus === 'PAID') {
          if ((summary?.subjectType ?? attempt?.subjectType) === 'UNIFIED_CHECKOUT' && !(result.orderIds?.length || result.customOrderIds?.length || summary?.orderIds?.length || summary?.customOrderIds?.length)) {
            router.replace({ pathname:'/payment', params:{ reference:normalizedReference, gateway:normalizedGateway, statusOnly:'1' } } as never);
            return result;
          }
          await clearPendingMobileCheckout(userId, { reference: normalizedReference });
          if(!sameActor())return null;
          await refreshLifecycleState();
          if(!sameActor())return null;
          toast.success('Payment verified.');
        } else if (terminalStatuses.has(finalStatus as PaymentAttemptStatus)) {
          await refreshLifecycleState();
        }
        return result;
      } catch (error) {
        if(!sameActor())return null;
        const responseMessage =
          (error as { response?: { data?: { message?: string } } })?.response?.data
            ?.message;
        setMessage(responseMessage || 'Unable to verify payment right now.');
        setState('ready');
        return null;
      } finally {
        verifyingRef.current = false;
      }
    },
    [attempt?.gateway, attempt?.subjectType, gateway, reference, userId, refreshLifecycleState, toast, redirectIfRecovery,actorScope,actorRef],
  );

  const openProviderCheckout = useCallback(async () => {
    if (!sameActor() || openingRef.current || authStatus !== 'authenticated' || statusOnly || !isHostedPaymentAction(resolvedStatus)) return;
    openingRef.current = true;
    try {
      const summary = attempt ?? (await loadAttempt());
      if(!sameActor())return;
      if (!summary || summary.reference !== reference || !summary.authorizationUrl?.trim()) {
        setMessage('This payment attempt does not have a secure provider URL. Check its status before continuing.');
        return;
      }
      const safe = await paymentApi.getBuyerPaymentStatus(reference,undefined,{_authScope:actorScope.apiScope});
      if(!sameActor())return;
      if (safe.reference !== reference || !canLaunchHostedPayment(summary.status, safe.state, safe.status, statusOnly)) {
        router.replace({ pathname:'/payment', params:{ reference, gateway:safe.gateway || gateway, statusOnly:'1' } } as never);
        return;
      }
      const authorizationUrl = approvedHostedPaymentUrl(summary.authorizationUrl);
      if (!authorizationUrl) {
        setMessage(UNAPPROVED_PAYMENT_DESTINATION_MESSAGE);
        return;
      }
      setState('opening');
      setMessage('Opening secure provider checkout...');
      await WebBrowser.openBrowserAsync(authorizationUrl);
      if(!sameActor())return;
      setMessage('Secure checkout closed. Verifying latest backend status...');
      await verifyAttempt();
    } catch {
      if(!sameActor())return;
      setMessage('Unable to confirm or open this payment. Check the latest payment status before continuing.');
      setState('ready');
    } finally {
      openingRef.current = false;
    }
  }, [attempt, authStatus, gateway, loadAttempt, reference, resolvedStatus, statusOnly, verifyAttempt,actorScope,actorRef]);

  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      setState('missing');
      setMessage('Sign in before verifying payment.');
      return;
    }
    if (authStatus === 'loading') {
      return;
    }
    void loadAttempt();
  }, [authStatus, loadAttempt]);

  useEffect(() => {
    if (!shouldAutoOpen || openedRef.current || !canOpenProvider) {
      return;
    }
    openedRef.current = true;
    void openProviderCheckout();
  }, [canOpenProvider, openProviderCheckout, shouldAutoOpen]);

  const awaitingProvider =
    resolvedStatus === 'PROCESSING' || resolvedStatus === 'PENDING';
  useEffect(() => {
    if (
      !awaitingProvider ||
      canOpenProvider ||
      state === 'verifying' ||
      state === 'opening' ||
      autoVerifyAttempts >= AUTO_VERIFY_MAX_ATTEMPTS
    ) {
      return;
    }
    const timer = setTimeout(() => {
      setAutoVerifyAttempts((current) => current + 1);
      void verifyAttempt();
    }, AUTO_VERIFY_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [autoVerifyAttempts, awaitingProvider, canOpenProvider, state, verifyAttempt]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (
        nextState === 'active' &&
        reference &&
        attempt &&
        !terminalStatuses.has(resolvedStatus ?? attempt.status)
      ) {
        void verifyAttempt();
      }
    });
    return () => subscription.remove();
  }, [attempt, reference, resolvedStatus, verifyAttempt]);

  const amountLabel = useMemo(() => {
    const amount = attempt?.summary?.grandTotal ?? verifyResult?.amount ?? null;
    const currency = attempt?.currency ?? verifyResult?.currency ?? 'NGN';
    if (amount == null) {
      return null;
    }
    return `${currency} ${Number(amount).toLocaleString()}`;
  }, [attempt?.currency, attempt?.summary?.grandTotal, verifyResult?.amount, verifyResult?.currency]);

  return (
    <>
      <Stack.Screen options={{ title: 'Payment' }} />
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.colors.bg }]}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Card style={styles.card}>
            <AppText variant="title">Payment verification</AppText>
            <AppText variant="body" tone="muted">
              ARU verifies this payment against the backend and provider before updating any order state.
            </AppText>
            {reference ? (
              <AppText variant="caption" tone="muted">
                Reference: {reference}
              </AppText>
            ) : null}
            {resolvedStatus === 'PAID' && (verifyResult ?? attempt) ? (
              <BuyerPaymentFigures item={{
                amount: verifyResult?.amount ?? attempt?.summary?.grandTotal,
                currency: verifyResult?.currency ?? attempt?.currency,
                paymentBreakdown: verifyResult?.paymentBreakdown ?? attempt?.paymentBreakdown,
                status: resolvedStatus,
              }} wholeCheckout={attempt?.subjectType === 'UNIFIED_CHECKOUT'} />
            ) : amountLabel ? (
              <AppText variant="subtitle">Order total: {amountLabel}</AppText>
            ) : null}
            <AppText variant="bodyBold" tone={statusTone(resolvedStatus)}>
              {resolvedStatus ?? state.toUpperCase()}
            </AppText>
            <AppText variant="body" tone="muted">
              {message}
            </AppText>
            {awaitingProvider && !canOpenProvider ? (
              <AppText variant="caption" tone="muted" accessibilityLiveRegion="polite">
                {autoVerifyAttempts < AUTO_VERIFY_MAX_ATTEMPTS
                  ? `ARU checks again automatically (${autoVerifyAttempts} of ${AUTO_VERIFY_MAX_ATTEMPTS}). Do not pay again.`
                  : 'Still waiting on your bank. ARU will notify you when it is confirmed. You can close this screen.'}
              </AppText>
            ) : null}
          </Card>

          {resolvedStatus === 'REQUIRES_ACTION' && attempt?.nextAction?.type ? (
            <Card style={styles.card}>
              <AppText variant="subtitle">{attempt.nextAction.title}</AppText>
              <AppText variant="body">{attempt.nextAction.description}</AppText>
              {(attempt.nextAction.instructions ?? []).map((instruction) => (
                <AppText key={instruction} variant="body" tone="muted">
                  {`• ${instruction}`}
                </AppText>
              ))}
            </Card>
          ) : null}

          {resolvedStatus === 'PAID' && (verifyResult?.customOrderIds?.length || attempt?.customOrderIds?.length || attempt?.customOrderId) ? <Card style={styles.card}>
            <AppText variant="subtitle">Custom order capture receipt</AppText>
            <AppText variant="body">Your payment is captured. ARU holds waiting-order funds until Active. Queue admission, cancellation and refunds remain visible in Orders; verification does not mean work has started.</AppText>
            {(verifyResult?.customOrderIds ?? attempt?.customOrderIds ?? (attempt?.customOrderId ? [attempt.customOrderId] : [])).map((id) => <Button key={id} title="View custom order and receipt" variant="secondary" onPress={() => router.replace({ pathname: '/orders/[orderId]', params: { orderId: id, kind: 'CUSTOM' } } as never)} />)}
          </Card> : null}
          <Card style={styles.card}>
            <AppText variant="subtitle">Next step</AppText>
            {canOpenProvider ? (
              <Button
                title={state === 'opening' ? 'Opening...' : 'Open secure payment'}
                variant="brand"
                loading={state === 'opening'}
                disabled={state === 'opening' || state === 'verifying'}
                onPress={() => {
                  void openProviderCheckout();
                }}
                testID="mobile-payment-open-provider"
              />
            ) : null}
            {resolvedStatus === 'PAID' ? <Button title="View payment status" variant="secondary" onPress={() => router.replace({pathname:'/payment',params:{reference,gateway,statusOnly:'1'}} as never)}/> : <Button
              title={state === 'verifying' ? 'Verifying...' : 'Verify payment status'}
              variant="secondary"
              loading={state === 'verifying'}
              disabled={!reference || state === 'verifying'}
              onPress={() => {
                void verifyAttempt();
              }}
              testID="mobile-payment-verify"
            />}
            <View style={styles.actions}>
              <Button
                title={statusOnly || resolvedStatus === 'PAID' ? 'Payment history' : 'Back to checkout'}
                variant="secondary"
                onPress={() => router.replace((statusOnly || resolvedStatus === 'PAID' ? '/payment-history' : '/checkout') as never)}
              />
              <Button
                title="View orders"
                variant="secondary"
                onPress={() => router.replace('/orders' as never)}
              />
            </View>
          </Card>
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

export default MobilePaymentScreen;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    gap: tokens.spacing.lg,
    padding: tokens.spacing.lg,
    paddingBottom: tokens.spacing.xl2,
  },
  card: {
    gap: tokens.spacing.md,
  },
  actions: {
    gap: tokens.spacing.sm,
  },
});
