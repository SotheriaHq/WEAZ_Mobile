import { SavedPaymentMethods } from '@/components/payments/SavedPaymentMethods';
import { CustomOrderPriceBreakdown } from '@/components/orders/CustomOrderPriceBreakdown';
import { useScopedStandardCart } from '@/src/features/bagging/useScopedStandardCart';
import { MobileStoreApi, type CustomBagState } from '@/src/api/StoreApi';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack } from 'expo-router';

import { drillDownPush } from '@/src/utils/mobileNavigation';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { DeliveryAddressBook } from '@/components/delivery/DeliveryAddressBook';
import { Button } from '@/components/ui/Button';
import { CurrencyChargeNote } from '@/components/currency/PriceEstimateText';
import { Card } from '@/components/ui/Card';
import {
  CHECKOUT_TOTAL_CHANGED,
  approvedHostedPaymentUrl,
  createMobileCheckoutIdempotencyKey,
  paymentApi,
  type PaymentChannel,
  type ShippingAddress,
  type CustomQueueDisclosureDestination,
  type UnifiedCheckoutQuote,
} from '@/src/api/PaymentApi';
import { currencySymbol, formatMoney } from '@/src/utils/money';
import { isHostedPaymentAction } from '@/src/features/checkout/paymentLaunchAuthority';
import { parseCustomQueueDisclosure, customQueueAcceptanceKey, customQueueAcceptance, customQueueBlocksPayment, exactQueueMajorToMinor, queueMinorToMajor, queueCurrencyDecimals, CUSTOM_QUEUE_DISCLOSURE_REQUOTE_REQUIRED } from '@/src/features/checkout/customQueueDisclosure';
import type { SavedDeliveryAddress } from '@/src/api/ProfileApi';
import { displayNameOf } from '@/src/features/delivery/deliveryAddressBook';
import { useAuth } from '@/src/auth/AuthContext';
import { getApiSessionScope } from '@/src/api/httpClient';
import { queryClient } from '@/src/query/queryClient';
import { useBagCount } from '@/src/features/bagging/BagCountContext';
import {
  clearPendingMobileCheckout,
  isReusableCheckoutIntent,
  loadPendingMobileCheckout,
  savePendingMobileCheckout,
  type PendingMobileCheckout,
  PendingCheckoutStorageError,
  PendingCheckoutIntentChangedError,
} from '@/src/features/checkout/mobileCheckoutPending';
import {
  getMobileCheckoutUnavailableMessage,
  isMobileCheckoutEnabled,
} from '@/src/features/checkout/mobileCheckoutGate';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { useToast } from '@/src/toast/ToastContext';
import { navPerf } from '@/src/utils/navPerf';
import {
  getRequiredLegalAcceptances,
  LEGAL_PAYMENT_DOCUMENT_KEYS,
  type LegalAcceptancePayload,
} from '@/src/api/LegalApi';
import {
  isEmptyPhone,
  isValidPhone,
  normalizePhoneToE164,
} from '@/src/utils/phoneNumber';

type CheckoutForm = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  street: string;
  apartment: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
};

const emptyForm = (user: ReturnType<typeof useAuth>['user']): CheckoutForm => ({
  firstName: user?.firstName ?? '',
  lastName: user?.lastName ?? '',
  email: user?.email ?? '',
  phone: user?.phoneNumber ?? '',
  street: '',
  apartment: '',
  city: user?.brandCity ?? '',
  state: user?.brandState ?? '',
  postalCode: '',
  country: user?.brandCountry ?? 'Nigeria',
});

const trimForm = (form: CheckoutForm): CheckoutForm =>
  Object.fromEntries(
    Object.entries(form).map(([key, value]) => [key, value.trim()]),
  ) as CheckoutForm;

function toShippingAddress(form: CheckoutForm): ShippingAddress {
  return {
    firstName: form.firstName,
    lastName: form.lastName,
    street: form.street,
    ...(form.apartment ? { apartment: form.apartment } : {}),
    city: form.city,
    state: form.state,
    ...(form.postalCode ? { postalCode: form.postalCode } : {}),
    country: form.country,
    phone: normalizePhoneToE164(form.phone) ?? form.phone.trim(),
  };
}

type QuoteState = {
  key: string | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  quote: UnifiedCheckoutQuote | null;
};

function formatTotal(amount: number, currency: string) {
  return (
    formatMoney(amount, currency, { withDecimals: !Number.isInteger(amount) }) ??
    `${currency} ${amount}`
  );
}

function formatQueueMinor(minor:number,currency:string) {
  const major=queueMinorToMajor(minor,currency);
  const decimals=Number.isInteger(major)?0:queueCurrencyDecimals(currency);
  return currencySymbol(currency)+major.toLocaleString('en-NG',{minimumFractionDigits:decimals,maximumFractionDigits:decimals});
}
function errorResponse(error: unknown) {
  return (error as { response?: { status?: number; data?: Record<string, unknown> } })
    ?.response;
}

function missingRequiredFields(form: CheckoutForm): string[] {
  const missing = [
    ['firstName', form.firstName],
    ['lastName', form.lastName],
    ['email', form.email],
    ['street', form.street],
    ['city', form.city],
    ['state', form.state],
    ['country', form.country],
  ]
    .filter(([, value]) => !String(value ?? '').trim())
    .map(([key]) => String(key));

  if (isEmptyPhone(form.phone) || !isValidPhone(form.phone)) {
    missing.push('phone');
  }

  return missing;
}

// Process-local nonce prevents an old persisted intent from silently becoming reusable after restart.
const checkoutProcessFence = createMobileCheckoutIdempotencyKey();
type CheckoutActorScope = { actorId: string | null; generation: number; apiScope:number };
const checkoutIntentFence = (scope:CheckoutActorScope) => `${checkoutProcessFence}:${scope.apiScope}`;
export function MobileCheckoutScreen() {
  const auth = useAuth();
  const actorId = auth.status === 'authenticated' ? auth.user?.id ?? null : null;
  const apiScope=getApiSessionScope();
  const currentActorScope = useRef<CheckoutActorScope>({actorId,generation:0,apiScope});
  if (currentActorScope.current.actorId !== actorId||currentActorScope.current.apiScope!==apiScope)
    currentActorScope.current={actorId,generation:currentActorScope.current.generation+1,apiScope};
  const actorScope=currentActorScope.current;
  return <MobileCheckoutActorScreen key={actorScope.generation} actorScope={actorScope} currentActorScope={currentActorScope}/>;
}

function MobileCheckoutActorScreen({actorScope,currentActorScope}:{actorScope:CheckoutActorScope;currentActorScope:React.MutableRefObject<CheckoutActorScope>}) {
  const { theme } = useTheme();
  const toast = useToast();
  const auth = useAuth();
  const { count, refreshGlobalBagCount } = useBagCount();
  const [form, setForm] = useState<CheckoutForm>(() => emptyForm(auth.user));
  const [savedCardId, setSavedCardId] = useState('');
  const [saveNewCard, setSaveNewCard] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [paymentPolicyAccepted, setPaymentPolicyAccepted] = useState(false);
  const [paymentLegalAcceptances, setPaymentLegalAcceptances] = useState<
    LegalAcceptancePayload[]
  >([]);
  const [channel, setChannel] = useState<PaymentChannel>('CARD');
  const [quoteState, setQuoteState] = useState<QuoteState>({
    key: null,
    status: 'idle',
    quote: null,
  });
  const [quoteVersion, setQuoteVersion] = useState(0);
  const [acceptedFeeQuoteKey, setAcceptedFeeQuoteKey] = useState<string | null>(null);
  const [feeConsentError, setFeeConsentError] = useState<string | null>(null);
  const [acceptedQueueKey, setAcceptedQueueKey] = useState<string | null>(null);
  const [queueConsentError, setQueueConsentError] = useState<string | null>(null);
  const [, setDisclosureClock] = useState(0);
  const [resumable, setResumable] = useState<PendingMobileCheckout | null>(null);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const legalRequestEpoch = useRef(0);
  // Raw authority exists only in this mounted screen, never persisted. Every
  // transition (including A→B→A) permanently retires the previous opaque token.
  const authorityBindingRef=useRef<{key:string;token:string}|null>(null);
  const sameOwnerScope=()=>currentActorScope.current===actorScope&&getApiSessionScope()===actorScope.apiScope&&Boolean(actorScope.actorId);
  const sameActor = () => mountedRef.current && sameOwnerScope();
  useEffect(() => { mountedRef.current=true; return () => { mountedRef.current=false; legalRequestEpoch.current+=1; }; }, []);

  const hasBagItems = count.combinedCount > 0;
  const fullName = useMemo(
    () => [form.firstName, form.lastName].filter(Boolean).join(' ').trim(),
    [form.firstName, form.lastName],
  );

  /*
    Delivery comes from the shared address book — the same one web and the
    custom-order sheet use. It replaced a nine-field form that silently copied
    the FIRST saved address in, with no way to choose another, edit it, or add a
    new one, plus its own copy of the country/state/city pickers. The chosen
    address becomes the checkout details below.
  */
  const [bagSnapshot,setBagSnapshot]=useState<{key:string|null;bag:CustomBagState|null;error:string|null}>({key:null,bag:null,error:null});
  const [bagVersion, setBagVersion] = useState(0);
  const bagKey=actorScope.actorId?JSON.stringify([actorScope.generation,actorScope.actorId,bagVersion]):null;
  const customBag=bagSnapshot.key===bagKey?bagSnapshot.bag:null;
  const bagError=bagSnapshot.key===bagKey?bagSnapshot.error:null;
  const standardCart = useScopedStandardCart(auth.status === 'authenticated', bagVersion);
  const standardCartReady = standardCart.canCheckout;
  const standardCartCurrent = standardCart.current;
  useEffect(() => {
    if (!bagKey) { setBagSnapshot({key:null,bag:null,error:null}); return; }
    let active = true;
    setBagSnapshot({key:bagKey,bag:null,error:null});
    void MobileStoreApi.listCustomBag({_authScope:actorScope.apiScope})
      .then((bag) => {
        if (active&&sameActor()) setBagSnapshot({key:bagKey,bag,error:null});
      })
      .catch(() => {
        if (active&&sameActor()) setBagSnapshot({key:bagKey,bag:null,error:'Unable to load custom request prices. Refresh your bag before paying.'});
      });
    return () => {
      active = false;
    };
  }, [bagKey]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    null,
  );
  const [addressEditing, setAddressEditing] = useState(false);
  const addressDefaults = useMemo(
    () => ({
      customerName: [auth.user?.firstName, auth.user?.lastName]
        .filter(Boolean)
        .join(' ')
        .trim(),
      contactEmail: auth.user?.email?.trim() ?? '',
      phone: auth.user?.phoneNumber?.trim() ?? '',
    }),
    [
      auth.user?.email,
      auth.user?.firstName,
      auth.user?.lastName,
      auth.user?.phoneNumber,
    ],
  );

  const shippingState = form.state.trim();
  const queueDestination = useMemo<CustomQueueDisclosureDestination|undefined>(()=>{
    const street=String(form.street??'').trim(), apartment=String(form.apartment??'').trim();
    const city=String(form.city??'').trim(), country=String(form.country??'').trim(), postalCode=String(form.postalCode??'').trim();
    if(!street||!city||!shippingState||!country)return undefined;
    return {street,...(apartment?{apartment}:{}),city,state:shippingState,...(postalCode?{postalCode}:{}),country};
  },[form.street,form.apartment,form.city,shippingState,form.postalCode,form.country]);
  const quoteKey=actorScope.actorId&&shippingState&&hasBagItems&&standardCartReady
    ?JSON.stringify([actorScope.generation,actorScope.actorId,bagVersion,count.combinedCount,selectedAddressId,shippingState,queueDestination,quoteVersion]):null;
  useEffect(() => {
    if (!quoteKey) { setQuoteState({key:null,status:'idle',quote:null}); return; }
    const controller = new AbortController();
    setQuoteState({key:quoteKey,status:'loading',quote:null});
    void paymentApi
      .quoteUnified(shippingState, controller.signal,{_authScope:actorScope.apiScope},queueDestination)
      .then((quote) => {
        if (!controller.signal.aborted&&sameActor()) setQuoteState({key:quoteKey,status:'ready',quote});
      })
      .catch(() => {
        if (!controller.signal.aborted&&sameActor()) setQuoteState({key:quoteKey,status:'error',quote:null});
      });
    return () => {
      controller.abort();
    };
  }, [quoteKey, shippingState, queueDestination]);

  useEffect(() => {
    const userId = auth.user?.id;
    if (auth.status !== 'authenticated' || !userId) {
      setResumable(null);
      return;
    }
    let active = true;
    setResumable(null);
    loadPendingMobileCheckout(userId)
      .then((pending) => {
        if (active&&sameActor()) setResumable(pending && !isReusableCheckoutIntent(pending,userId,checkoutIntentFence(actorScope),authorityBindingRef.current?.token??'') ? pending : null);
      })
      .catch(() => {
        if (active&&sameActor()) setResumable(null);
      });
    return () => {
      active = false;
    };
  }, [auth.status, auth.user?.id]);

  const quoteViewStatus=quoteState.key===quoteKey?quoteState.status:(quoteKey?'loading':'idle');
  const quote = quoteViewStatus === 'ready' ? quoteState.quote : null;
  const bankTransferAvailable = quote?.currency === 'NGN';
  const effectiveChannel: PaymentChannel =
    channel === 'BANK_TRANSFER' && bankTransferAvailable ? 'BANK_TRANSFER' : 'CARD';
  const usesSavedCard = effectiveChannel === 'CARD' && Boolean(savedCardId);
  const feeQuoteKey = quote?.payable ? JSON.stringify([
    auth.user?.id, bagVersion, count.combinedCount, selectedAddressId, shippingState,
    quote.currency, quote.grandTotalMinor, quote.quotedAt, quote.expiresAt, quote.paystackCustomerFeePolicyActive,
    quote.paystackLocalFeeEstimate?.feeMinor, quote.paystackLocalFeeEstimate?.grossMinor,
    quote.items.map(line => [line.lineId, line.quantity, line.lineTotal]), effectiveChannel, savedCardId,
  ]) : null;
  const acceptedProviderFee = feeQuoteKey !== null && acceptedFeeQuoteKey === feeQuoteKey;
  useEffect(() => {
    setAcceptedFeeQuoteKey(current => current === feeQuoteKey ? current : null);
    setFeeConsentError(null);
  }, [feeQuoteKey]);
  const expectedCustomLines=customBag?.items.map(item=>({
    lineId:item.sessionId,currency:item.currency,
    lineTotalMinor:exactQueueMajorToMinor(item.priceSummary?.grandTotal,item.currency),
    jumpFeeMinor:exactQueueMajorToMinor(item.priceSummary?.queueJumpFee??0,item.currency),
  }));
  const queueDisclosure = parseCustomQueueDisclosure(quote, expectedCustomLines);
  const queueContext = [actorScope.generation,auth.user?.id, bagVersion, count.combinedCount, selectedAddressId, shippingState, queueDestination, expectedCustomLines,
    quote?.items.map(line => [line.lineId, line.brandId, line.quantity, line.lineTotal])];
  const queueQuoteKey = customQueueAcceptanceKey(queueDisclosure, queueContext);
  const queueAcceptance = customQueueAcceptance(queueDisclosure, acceptedQueueKey, queueQuoteKey);
  const queueAccepted = Boolean(queueAcceptance);
  const queuePolicyMatches = queueDisclosure.kind !== 'available' || paymentLegalAcceptances.some(item => item.documentKey === 'PAYMENT_POLICY' && item.version === queueDisclosure.offer.paymentPolicyVersion);
  const disclosureExpiry = queueDisclosure.kind === 'available' ? queueDisclosure.offer.expiresAt : null;
  useEffect(() => {
    setAcceptedQueueKey(current => current === queueQuoteKey ? current : null);
    setQueueConsentError(null);
  }, [queueQuoteKey]);
  useEffect(() => {
    if (!disclosureExpiry) return;
    const timer = setTimeout(() => setDisclosureClock(value => value + 1), Math.max(1, Date.parse(disclosureExpiry) - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [disclosureExpiry]);
  const refreshQueueQuote = useCallback(() => {
    if(!sameActor()) return;
    const epoch=++legalRequestEpoch.current;
    setAcceptedQueueKey(null);
    setAcceptedFeeQuoteKey(null);
    setQueueConsentError(null);
    setPaymentPolicyAccepted(false);
    setPaymentLegalAcceptances([]);
    setQuoteVersion(value => value + 1);
    void getRequiredLegalAcceptances(LEGAL_PAYMENT_DOCUMENT_KEYS, { forceRefresh: true })
      .then(value=>{if(sameActor()&&legalRequestEpoch.current===epoch)setPaymentLegalAcceptances(value);})
      .catch(()=>{if(sameActor()&&legalRequestEpoch.current===epoch)setPaymentLegalAcceptances([]);});
  }, [actorScope,currentActorScope]);
  const feeEstimate = quote?.paystackLocalFeeEstimate;
  const validFeeEstimate = quote?.currency === 'NGN' && feeEstimate && feeEstimate.orderNetMinor === quote.grandTotalMinor && feeEstimate.grossMinor === feeEstimate.orderNetMinor + feeEstimate.feeMinor && [feeEstimate.grossMinor, feeEstimate.orderNetMinor, feeEstimate.feeMinor].every(Number.isSafeInteger) && feeEstimate.feeMinor >= 0;

  const handleSelectAddress = useCallback(
    (address: SavedDeliveryAddress | null) => {
      setSelectedAddressId(address?.id ?? null);
      if (!address) {
        setForm(emptyForm(auth.user));
        return;
      }
      const name = displayNameOf(address);
      const [first = '', ...rest] = name.split(' ');
      setForm({
        firstName: address.firstName || first,
        lastName: address.lastName || rest.join(' '),
        // A saved address may predate contact fields; the account fills gaps.
        email: address.contactEmail || auth.user?.email || '',
        phone: address.phone || auth.user?.phoneNumber || '',
        street: address.street,
        apartment: address.apartment,
        city: address.city,
        state: address.state,
        postalCode: address.postalCode,
        country: address.country || 'Nigeria',
      });
    },
    [auth.user],
  );

  // Dev-only nav timing for bag→checkout. The checkout shell + form render at
  // mount; data is ready once the required legal acceptances load settles.
  useEffect(() => {
    navPerf.screenMounted('bag→checkout');
    navPerf.firstVisibleUi('bag→checkout');
  }, []);

  useEffect(() => {
    let active = true;
    const epoch=++legalRequestEpoch.current;
    void getRequiredLegalAcceptances(LEGAL_PAYMENT_DOCUMENT_KEYS)
      .then((acceptances) => {
        if (active&&sameActor()&&legalRequestEpoch.current===epoch) setPaymentLegalAcceptances(acceptances);
      })
      .catch(() => {
        if (active&&sameActor()&&legalRequestEpoch.current===epoch) setPaymentLegalAcceptances([]);
      })
      .finally(() => {
        if (active&&sameActor()&&legalRequestEpoch.current===epoch) navPerf.dataReady('bag→checkout');
      });
    return () => {
      active = false;
    };
  }, []);

  const checkoutAuthorityKey=JSON.stringify([actorScope.generation,actorScope.actorId,quoteKey,feeQuoteKey,acceptedFeeQuoteKey,
    queueQuoteKey,acceptedQueueKey,queuePolicyMatches,paymentPolicyAccepted,paymentLegalAcceptances,
    form,selectedAddressId,addressEditing,effectiveChannel,savedCardId,saveNewCard,expectedCustomLines]);
  if(!authorityBindingRef.current||authorityBindingRef.current.key!==checkoutAuthorityKey) authorityBindingRef.current={key:checkoutAuthorityKey,token:createMobileCheckoutIdempotencyKey()};
  const intentFingerprint=authorityBindingRef.current.token;
  const liveCheckoutRef=useRef({key:checkoutAuthorityKey,quote,expectedCustomLines,queueContext,acceptedQueueKey,queuePolicyMatches,acceptedProviderFee});
  liveCheckoutRef.current={key:checkoutAuthorityKey,quote,expectedCustomLines,queueContext,acceptedQueueKey,queuePolicyMatches,acceptedProviderFee};
  const beginCheckout = useCallback(async () => {
    if(!mountedRef.current||currentActorScope.current!==actorScope||getApiSessionScope()!==actorScope.apiScope)return;
    if (!isMobileCheckoutEnabled()) {
      toast.info(getMobileCheckoutUnavailableMessage());
      return;
    }
    if (auth.status !== 'authenticated' || !auth.user) {
      toast.info('Sign in before checkout.');
      drillDownPush('/(tabs)/me' as never);
      return;
    }

    if (!standardCartReady || !standardCartCurrent()) {
      toast.error('Stock changed or your bag could not be confirmed. Return to your bag before paying.');
      return;
    }
    if (
      !customBag ||
      bagError ||
      customBag.items.some(
        (item) => item.isPriceLockExpired || !item.priceSummary,
      )
    ) {
      toast.error(
        bagError ||
          'Refresh your bag and renew any expired custom request prices before paying.',
      );
      return;
    }
    const trimmed = trimForm(form);
    if (addressEditing) {
      toast.error('Save the address you are editing first.');
      return;
    }
    const missing = missingRequiredFields(trimmed);
    if (!selectedAddressId || missing.length > 0) {
      // The book validates on save, so a gap here means an older saved address
      // is missing something. Editing it is the fix.
      toast.error(
        selectedAddressId
          ? 'This address is missing details. Tap Edit on it to complete it.'
          : 'Choose or add a delivery address.',
      );
      return;
    }
    if (!paymentPolicyAccepted) {
      toast.error('Accept the Payment Policy before checkout.');
      return;
    }
    if (paymentLegalAcceptances.length === 0) {
      toast.error('Payment Policy version is unavailable. Try again.');
      return;
    }

    if (!quote) {
      setQuoteVersion((value) => value + 1);
      toast.error('We are confirming your total. Try again in a moment.');
      return;
    }
    if (!quote.payable) {
      toast.error(
        quote.exceedsCheckoutLimit
          ? 'The maximum checkout total, including shipping, is NGN 5,000,000.'
          : 'Your bag has no payable items.',
      );
      return;
    }
    if (quote.paystackCustomerFeePolicyActive && usesSavedCard) { toast.error('Choose a new card or hosted bank transfer to review the final processing fee before payment.'); return; }
    const freshQueue = parseCustomQueueDisclosure(quote, expectedCustomLines);
    const freshQueueKey = customQueueAcceptanceKey(freshQueue, queueContext);
    const freshQueueAcceptance = customQueueAcceptance(freshQueue, acceptedQueueKey, freshQueueKey);
    if (customQueueBlocksPayment(freshQueue, Boolean(freshQueueAcceptance)) || !queuePolicyMatches) {
      if(freshQueue.kind!=='available' || !queuePolicyMatches) refreshQueueQuote();
      setQueueConsentError(freshQueue.kind === 'available' && queuePolicyMatches
        ? 'Confirm the custom-order waiting terms before continuing.'
        : 'Current waiting terms could not be confirmed. Refresh checkout and review them again.');
      return;
    }
    if (!acceptedProviderFee) { setFeeConsentError('Confirm the payment processing fee before continuing.'); return; }
    if (submittingRef.current) return;
    submittingRef.current = true;
    const authorityKey=checkoutAuthorityKey;
    const stillCurrent=()=>{
      const live=liveCheckoutRef.current;
      if(!sameActor()||live.key!==authorityKey||authorityBindingRef.current?.token!==intentFingerprint||!live.quote||!live.quote.payable||Date.parse(live.quote.expiresAt)<=Date.now()||
        !live.acceptedProviderFee||!live.queuePolicyMatches||!standardCartCurrent()) return false;
      const currentQueue=parseCustomQueueDisclosure(live.quote,live.expectedCustomLines);
      const currentKey=customQueueAcceptanceKey(currentQueue,live.queueContext);
      const currentAcceptance=customQueueAcceptance(currentQueue,live.acceptedQueueKey,currentKey);
      return !customQueueBlocksPayment(currentQueue,Boolean(currentAcceptance))&&
        JSON.stringify(currentAcceptance)===JSON.stringify(freshQueueAcceptance);
    };
    const stopStale=()=>{submittingRef.current=false;if(sameActor())setSubmitting(false);};
    if(!stillCurrent()){stopStale();return;}

    const userId = auth.user.id;
    const storageMessage =
      'ARU could not check your last checkout on this device. Close and reopen the app, then try again. You will not be charged twice.';
    let storedIntent: PendingMobileCheckout | null;
    try {
      storedIntent = await loadPendingMobileCheckout(userId);
      if(!stillCurrent()){stopStale();return;}
    } catch {
      if(!stillCurrent()){stopStale();return;}
      submittingRef.current = false;
      setMessage(storageMessage);
      toast.error(storageMessage);
      return;
    }
    const sessionFence=checkoutIntentFence(actorScope);
    const reuseIntent = isReusableCheckoutIntent(storedIntent, userId, sessionFence, intentFingerprint);
    if(storedIntent && !reuseIntent){
      submittingRef.current=false; setSubmitting(false); setResumable(storedIntent);
      const recoveryMessage='A previous checkout may already be admitted. Check Payment History before starting another payment.';
      setMessage(recoveryMessage);toast.error(recoveryMessage);
      if(storedIntent.reference) router.replace({pathname:'/payment',params:{reference:storedIntent.reference,gateway:storedIntent.gateway??'PAYSTACK',statusOnly:'1'}} as never);
      return;
    }
    const idempotencyKey =
      reuseIntent && storedIntent?.idempotencyKey
        ? storedIntent.idempotencyKey
        : createMobileCheckoutIdempotencyKey();
    setSubmitting(true);
    setMessage('Initializing secure checkout from your saved bag...');
    try {
      if(!stillCurrent()){stopStale();return;}
      await savePendingMobileCheckout({
        phase: 'SUBMITTING',
        reference: null,
        gateway: null,
        checkoutSessionId: null,
        idempotencyKey,
        sessionFence,
        intentFingerprint,
        userId,
        startedAt:
          reuseIntent && storedIntent ? storedIntent.startedAt : new Date().toISOString(),
      },stillCurrent);
      if(!stillCurrent()){stopStale();return;}
    } catch {
      if(!stillCurrent()){stopStale();return;}
      submittingRef.current = false;
      setSubmitting(false);
      setMessage(storageMessage);
      toast.error(storageMessage);
      return;
    }
    let result: Awaited<ReturnType<typeof paymentApi.initializeUnified>>;
    try {
      const shippingAddress = toShippingAddress(trimmed);
      const paymentData = {
        phone: normalizePhoneToE164(trimmed.phone) ?? trimmed.phone,
        email: trimmed.email,
        consentAccepted: paymentPolicyAccepted,
        legalAcceptances: paymentLegalAcceptances,
        billingSameAsShipping: true,
        channel: effectiveChannel,
        useSavedCard: usesSavedCard,
        savedCardId: usesSavedCard ? savedCardId : undefined,
        saveNewCard: effectiveChannel === 'CARD' && !usesSavedCard && saveNewCard,
        saveNewCardConsent: effectiveChannel === 'CARD' && !usesSavedCard && saveNewCard,
      };
      if(!stillCurrent()){stopStale();return;}
      const validation = usesSavedCard
        ? await paymentApi.validateSavedCard(paymentData,{_authScope:actorScope.apiScope})
        : undefined;
      if(!stillCurrent()){stopStale();return;}
      result = await paymentApi.initializeUnified({
        paymentMethod: 'PAYSTACK',
        email: trimmed.email,
        customerName: fullName || `${trimmed.firstName} ${trimmed.lastName}`,
        shippingAddress,
        contactInfo: {
          phone: normalizePhoneToE164(trimmed.phone) ?? trimmed.phone,
          email: trimmed.email,
          billingSameAsShipping: true,
          channel: effectiveChannel,
        },
        paymentData,
        validationSessionId: validation?.sessionId,
        idempotencyKey,
        expectedTotalMinor: quote.grandTotalMinor,
        expectedCurrency: quote.currency,
        acceptPaystackProviderFee: acceptedProviderFee,
        ...(freshQueueAcceptance ? { customQueueDisclosureAcceptance: freshQueueAcceptance } : {}),
      },{_authScope:actorScope.apiScope});
    } catch (error) {
      if(!stillCurrent()){stopStale();return;}
      submittingRef.current = false;
      setSubmitting(false);
      const response = errorResponse(error);
      const status = Number(response?.status ?? 0);
      if (!response || status >= 500 || status === 408 || status === 425 || status === 429) {
        const offlineMessage =
          'ARU could not confirm this checkout yet. Tap again to continue the same checkout. You will not be charged twice.';
        setMessage(offlineMessage);
        toast.error(offlineMessage);
        return;
      }
      await clearPendingMobileCheckout(userId,{idempotencyKey});
      if(!stillCurrent()){stopStale();return;}
      if (status === 409 && response.data?.code === CUSTOM_QUEUE_DISCLOSURE_REQUOTE_REQUIRED) {
        refreshQueueQuote();
        const changed = 'Your custom-order waiting terms changed. Review the updated quote and confirm again.';
        setMessage(changed);
        toast.error(changed);
        return;
      }
      if (response.data?.code === CHECKOUT_TOTAL_CHANGED) {
        setAcceptedQueueKey(null);
        setAcceptedFeeQuoteKey(null);
        setFeeConsentError(null);
        setQuoteVersion((value) => value + 1);
        const changedTotal = Number(response.data.grandTotal);
        const changedMessage = Number.isFinite(changedTotal)
          ? `Your total changed to ${formatTotal(changedTotal, String(response.data.currency ?? quote.currency))}. Review it and confirm again.`
          : 'Your total changed. Review it and confirm again.';
        setMessage(changedMessage);
        toast.error(changedMessage);
        return;
      }
      const responseMessage =
        typeof response.data?.message === 'string' ? response.data.message : null;
      const nextMessage =
        responseMessage ||
        'Unable to initialize checkout. Review your bag and try again.';
      setMessage(nextMessage);
      toast.error(nextMessage);
      return;
    }
    // A successful initialization is already an admitted payment attempt.
    // Quote expiry or a same-account form change must not lose its reference.
    // Save a matching admitted receipt for its original encrypted actor/intent only.
    // SecureStore generation and exact prior record guard prevent resurrection after sign-out.
    let receiptSaved=false;
    try {
      await savePendingMobileCheckout({
        phase: 'SUBMITTED',
        reference: result.reference,
        gateway: result.gateway,
        checkoutSessionId: result.checkoutSessionId ?? null,
        idempotencyKey,
        sessionFence,
        intentFingerprint,
        userId,
        startedAt: new Date().toISOString(),
      });
      receiptSaved=true;
    } catch (error) {
      if(!sameActor()){stopStale();return;}
      if(error instanceof PendingCheckoutIntentChangedError){
        stopStale();
        if(sameActor())setMessage('A newer checkout is in progress. Check Payment History for the previous attempt.');
        return;
      }
      if (!(error instanceof PendingCheckoutStorageError)) throw error;
    }
    if(!sameActor()){stopStale();return;}
    const hostedAction = result.nextAction?.type==='INLINE_POPUP' || result.nextAction?.type==='REDIRECT';
    const mayOpenCurrentAttempt = receiptSaved && !reuseIntent && result.reused===false && hostedAction && isHostedPaymentAction(result.status) && Boolean(approvedHostedPaymentUrl(result.authorizationUrl)) && stillCurrent();
    submittingRef.current = false;
    setSubmitting(false);
    queryClient.invalidateQueries({ queryKey: ['store'] });
    refreshGlobalBagCount({ forceRefresh: true }).catch(() => undefined);
    router.replace({
      pathname: '/payment',
      params: {
        reference: result.reference,
        gateway: result.gateway,
        ...(mayOpenCurrentAttempt ? {open:'1'} : {statusOnly:'1'}),
      },
    } as never);
  }, [
    acceptedProviderFee,
    acceptedQueueKey,
    checkoutAuthorityKey,
    intentFingerprint,
    expectedCustomLines,
    actorScope,
    currentActorScope,
    queueContext,
    queuePolicyMatches,
    refreshQueueQuote,
    standardCartReady,
    standardCartCurrent,
    quote,
    effectiveChannel,
    usesSavedCard,
    auth.status,
    auth.user,
    form,
    fullName,
    paymentLegalAcceptances,
    paymentPolicyAccepted,
    refreshGlobalBagCount,
    toast,
    customBag,
    bagError,
    addressEditing,
    selectedAddressId,
    savedCardId,
    saveNewCard,
  ]);

  if (!isMobileCheckoutEnabled()) {
    return (
      <>
        <Stack.Screen options={{ title: 'Checkout' }} />
        <SafeAreaView
          style={[styles.safeArea, { backgroundColor: theme.colors.bg }]}
        >
          <View style={styles.center}>
            <Card style={styles.card}>
              <AppText variant="title" style={styles.centerText}>
                Checkout unavailable
              </AppText>
              <AppText variant="body" tone="muted" style={styles.centerText}>
                {getMobileCheckoutUnavailableMessage()}
              </AppText>
              <Button
                title="Continue browsing"
                onPress={() => router.replace('/(tabs)' as never)}
              />
            </Card>
          </View>
        </SafeAreaView>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Checkout' }} />
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: theme.colors.bg }]}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <AppText variant="title">Secure checkout</AppText>
            <AppText variant="body" tone="muted">
              ARU recalculates the amount from your saved bag and verifies
              payment with the backend before any order is marked paid.
            </AppText>
          </View>

          <Card style={styles.card}>
            <View style={styles.row}>
              <AppText variant="bodyBold">Bag items</AppText>
              <AppText variant="bodyBold">
                {String(count.combinedCount)}
              </AppText>
            </View>
            <AppText variant="caption" tone="muted">
              Standard items and custom requests share one checkout. Custom
              payments are captured now and held until the order becomes Active.
            </AppText>
            <Button
              title="Refresh bag"
              variant="secondary"
              onPress={() => {
                setBagVersion((value) => value + 1);
                void refreshGlobalBagCount({ forceRefresh: true });
              }}
            />
          </Card>

          {resumable ? (
            <Card style={styles.card}>
              <AppText variant="subtitle">Payment in progress</AppText>
              <AppText variant="body" tone="muted">
                A checkout you started is still being confirmed. Check it before paying again.
              </AppText>
              <Button
                title="Check payment status"
                variant="secondary"
                onPress={() => {
                  if(!sameActor()) return;
                  router.replace((resumable.reference ? {
                    pathname: '/payment', params: {reference:resumable.reference,gateway:resumable.gateway??'PAYSTACK',statusOnly:'1'},
                  } : '/payment-history') as never);
                }}
              />
            </Card>
          ) : null}

          {standardCart.blocked || standardCart.error ? (
            <Card style={styles.card}>
              <AppText variant="body" tone="danger" accessibilityRole="alert">{standardCart.blocked ? 'Stock changed for items in your bag. Adjust their quantities before checkout.' : standardCart.error}</AppText>
              <Button title="Refresh bag" variant="secondary" onPress={() => setBagVersion(value => value+1)} />
            </Card>
          ) : null}
          {bagError ? (
            <AppText variant="body" tone="danger">
              {bagError}
            </AppText>
          ) : null}
          {customBag?.items.map((item) => (
            <Card key={item.sessionId} style={styles.card}>
              <AppText variant="subtitle">
                {item.sourceTitle || 'Custom request'}
              </AppText>
              {item.priceSummary ? (
                <CustomOrderPriceBreakdown
                  summary={item.priceSummary}
                  currency={item.currency}
                />
              ) : (
                <AppText variant="body" tone="warning">
                  Price breakdown unavailable. Refresh before paying.
                </AppText>
              )}
              {item.isPriceLockExpired ? (
                <AppText variant="body" tone="danger">
                  Price hold expired. Return to your bag to renew this price.
                </AppText>
              ) : null}
            </Card>
          ))}


          <DeliveryAddressBook
            title="Delivery details"
            subtitle="Choose where this order goes, or add another address."
            selectedId={selectedAddressId}
            onSelect={handleSelectAddress}
            defaults={addressDefaults}
            onEditingChange={setAddressEditing}
          />

          <Card style={styles.card}>
            <AppText variant="subtitle">Order total</AppText>
            {quote ? (
              <>
                {quote.standardSubtotal > 0 ? (
                  <View style={styles.row}>
                    <AppText variant="body">Store items</AppText>
                    <AppText variant="bodyBold" tone="itemPrice">{formatTotal(quote.standardSubtotal, quote.currency)}</AppText>
                  </View>
                ) : null}
                {quote.customSubtotal > 0 ? (
                  <View style={styles.row}>
                    <AppText variant="body">Custom requests</AppText>
                    <AppText variant="bodyBold" tone="itemPrice">{formatTotal(quote.customSubtotal, quote.currency)}</AppText>
                  </View>
                ) : null}
                <View style={styles.row}>
                  <AppText variant="body">
                    {quote.shippingBrandCount > 1
                      ? `Shipping · ${quote.shippingBrandCount} brands`
                      : 'Shipping'}
                  </AppText>
                  <AppText variant="bodyBold" tone="itemPrice">{formatTotal(quote.shippingCost, quote.currency)}</AppText>
                </View>
                {quote.discountAmount > 0 ? (
                  <View style={styles.row}>
                    <AppText variant="body">Discount</AppText>
                    <AppText variant="bodyBold" tone="success">-{formatTotal(quote.discountAmount, quote.currency)}</AppText>
                  </View>
                ) : null}
                <View style={styles.row}>
                  <AppText variant="bodyRegular">Order total</AppText>
                  <AppText variant="subtitle" tone="itemPrice" testID="mobile-checkout-total">
                    {formatTotal(quote.grandTotal, quote.currency)}
                  </AppText>
                </View>
                {validFeeEstimate && feeEstimate ? <>
                  <View style={styles.row}><AppText variant="bodyRegular">Estimated payment processing fee</AppText><AppText variant="bodyBold" tone="itemPrice">{formatTotal(feeEstimate.feeMinor / 100, quote.currency)}</AppText></View>
                  <View style={styles.row}><AppText variant="bodyRegular">Estimated total</AppText><AppText variant="h2" tone="itemPrice">{formatTotal(feeEstimate.grossMinor / 100, quote.currency)}</AppText></View>
                </> : <AppText variant="caption" tone="muted">Payment processing fee: confirmed by the payment provider.</AppText>}
                <AppText variant="caption" tone="muted">Standard local Nigerian rate: 1.5% + ₦100, capped at ₦2,000 (₦100 waived below ₦2,500). Fees vary by payment method. Confirm the final charge in the secure payment window.</AppText>
              </>
            ) : quoteViewStatus === 'error' ? (
              <>
                <AppText variant="body" tone="danger">
                  We could not confirm your total.
                </AppText>
                <Button
                  title="Try again"
                  variant="secondary"
                  onPress={() => setQuoteVersion((value) => value + 1)}
                />
              </>
            ) : (
              <AppText variant="body" tone="muted" accessibilityLiveRegion="polite">
                {shippingState
                  ? 'Confirming your total...'
                  : 'Choose a delivery address to see your total.'}
              </AppText>
            )}
          </Card>

          {queueDisclosure.kind === 'available' ? (
            <Card style={styles.card}>
              <AppText variant="subtitle">Custom-order waiting terms</AppText>
              <AppText variant="caption" tone="muted">Payment is captured when you place the order and held in escrow while waiting. Production and delivery timing begin only when the order becomes Active. Current capacity is advisory; activation, queue position and delivery dates are not guaranteed.</AppText>
              {queueDisclosure.offer.lines.map(line => {
                const item = quote?.items.find(entry => entry.lineId === line.lineId);
                return <View key={line.lineId} style={styles.queueLine}>
                  <AppText variant="bodyBold">{line.brandName ?? item?.brandName ?? 'Brand'} · {item?.name ?? 'Custom request'}</AppText>
                  <AppText variant="captionRegular">{line.advisory === 'CAPACITY_AVAILABLE_NOW' ? 'Capacity appears available now; activation is not guaranteed.' : 'Waiting expected before activation.'}</AppText>
                  <AppText variant="caption" tone="muted">{line.waitingCount} currently waiting{line.protectedUpNext ? ' · Up Next is protected' : ''}. {line.prioritySelected ? 'Paid priority selected.' : line.priorityAvailable ? 'Paid priority is available but not selected.' : 'Paid priority is not available.'}</AppText>
                  <AppText variant="bodyBold" tone="itemPrice">Priority fee: {formatQueueMinor(line.jumpFeeMinor, line.currency)}</AppText>
                  <AppText variant="bodyBold" tone="itemPrice">Custom request: {formatQueueMinor(line.lineTotalMinor, line.currency)}</AppText>
                </View>;
              })}
              <AppText variant="captionRegular">Waiting orders expire after {queueDisclosure.offer.terms.waitingDays} days. One retain is available from {queueDisclosure.offer.terms.retainOpensHoursBeforeExpiry} to {queueDisclosure.offer.terms.retainClosesHoursBeforeExpiry} hours before expiry.</AppText>
              <AppText variant="captionRegular">Before Active, the quoted cancellation terms deduct {queueDisclosure.offer.terms.garmentDeductionPercent}% of the garment subtotal and {queueDisclosure.offer.terms.jumpDeductionPercent}% of any jump fee. {queueDisclosure.offer.terms.cancellationVatWithheld ? 'Recorded VAT is withheld. ' : ''}{queueDisclosure.offer.terms.deliveryRefundedInFull ? 'Delivery is refunded in full. ' : ''}Mandatory consumer rights still apply.</AppText>
              <AppText variant="captionRegular">Paid queue jump is optional. If you cancel your order, the payment processing fee is not refunded. Company-caused or stuck-payment cases follow a separate policy.</AppText>
              <AppText variant="captionRegular">Paid priority does not displace Up Next; its quoted rate is {queueDisclosure.offer.terms.paidPriorityPercent}% of garment subtotal. At most {queueDisclosure.offer.terms.maxConsecutivePriorityPromotions} priority orders activate consecutively before an ordinary eligible order.</AppText>
              <Pressable
                onPress={() => { setAcceptedQueueKey(queueAccepted ? null : queueQuoteKey); setQueueConsentError(null); }}
                accessibilityRole="checkbox" accessibilityLabel="Accept custom-order waiting terms"
                accessibilityState={{ checked: queueAccepted, disabled: submitting || !queueQuoteKey || !queuePolicyMatches }}
                disabled={submitting || !queueQuoteKey || !queuePolicyMatches}
                style={[styles.consentRow, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt }]}
              >
                <View style={[styles.checkbox, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}><AppText variant="captionBold" tone={queueAccepted ? 'primary' : 'muted'}>{queueAccepted ? 'OK' : ''}</AppText></View>
                <View style={styles.consentCopy}><AppText variant="smallBold">I understand the current custom-order queue conditions and accept these payment terms.</AppText><AppText variant="caption" tone="muted">Only this exact quote is accepted.</AppText></View>
              </Pressable>
              {!queuePolicyMatches ? <Button title="Refresh current terms" variant="secondary" onPress={refreshQueueQuote} /> : null}
            </Card>
          ) : queueDisclosure.kind === 'invalid' || queueDisclosure.kind === 'unavailable' ? (
            <Card style={styles.card}>
              <AppText variant="subtitle">Custom-order waiting terms unavailable</AppText>
              <AppText variant="caption" tone="muted">We could not confirm current queue availability. Refresh checkout to review the latest waiting terms before paying. No position or delivery date is guaranteed.</AppText>
              <Button title="Refresh current terms" variant="secondary" onPress={refreshQueueQuote} />
            </Card>
          ) : null}
          {queueConsentError ? <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">{queueConsentError}</AppText> : null}

          <Card style={styles.card}>
            <AppText variant="subtitle">Payment</AppText>
            <View style={styles.channelRow} accessibilityRole="radiogroup">
              {(['CARD', 'BANK_TRANSFER'] as const).map((option) => {
                const disabled = option === 'BANK_TRANSFER' && !bankTransferAvailable;
                const selected = effectiveChannel === option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, disabled }}
                    disabled={disabled}
                    onPress={() => {
                      setChannel(option);
                      setSaveNewCard(false);
                      setPaymentPolicyAccepted(false);
                    }}
                    style={[
                      styles.channelOption,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surface,
                        opacity: disabled ? 0.5 : 1,
                      },
                    ]}
                  >
                    <AppText variant="bodyBold">
                      {option === 'CARD' ? 'Card' : 'Bank transfer'}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            {effectiveChannel === 'BANK_TRANSFER' ? (
              <AppText variant="body" tone="muted">
                The secure Paystack page shows the account, exact amount and expiry. Pay only that amount before it expires. ARU confirms the transfer with Paystack; it can take a few minutes.
              </AppText>
            ) : null}
            <AppText variant="body" tone="muted">
              Card checkout opens in the secure provider page. Returning to ARU
              only triggers backend verification; it never marks payment as
              complete locally.
            </AppText>
            <CurrencyChargeNote />
            {effectiveChannel === 'CARD' ? (
              <SavedPaymentMethods
                key={auth.user?.id || 'guest'}
                selected={savedCardId}
                onSelect={(id) => {
                  setSavedCardId(id);
                  setSaveNewCard(false);
                  setPaymentPolicyAccepted(false);
                }}
              />
            ) : null}
            {effectiveChannel === 'CARD' && !savedCardId ? (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: saveNewCard }}
                onPress={() => setSaveNewCard((value) => !value)}
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <AppText>
                  {saveNewCard ? '☑' : '☐'} Save this card for future payments
                </AppText>
              </Pressable>
            ) : null}
            {message ? (
              <AppText
                variant="caption"
                tone={message.includes('Unable') ? 'danger' : 'muted'}
              >
                {message}
              </AppText>
            ) : null}
            <Pressable
              onPress={() => setPaymentPolicyAccepted((current) => !current)}
              accessibilityRole="checkbox"
              accessibilityLabel="Accept Payment Policy"
              accessibilityState={{ checked: paymentPolicyAccepted }}
              style={({ pressed }) => [
                styles.consentRow,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceAlt,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface,
                  },
                ]}
              >
                <AppText
                  variant="captionBold"
                  tone={paymentPolicyAccepted ? 'primary' : 'muted'}
                >
                  {paymentPolicyAccepted ? 'OK' : ''}
                </AppText>
              </View>
              <View style={styles.consentCopy}>
                <AppText variant="smallBold">Payment Policy</AppText>
                <AppText variant="caption" tone="muted">
                  I confirm these details are correct and payment may require
                  provider verification before fulfillment.
                </AppText>
              </View>
            </Pressable>
            <Pressable
              onPress={() => drillDownPush('/legal/payment-policy' as never)}
              accessibilityRole="button"
              accessibilityLabel="View Payment Policy"
            >
              <AppText variant="captionBold" tone="primary">
                View Payment Policy
              </AppText>
            </Pressable>
            {quote?.paystackCustomerFeePolicyActive && usesSavedCard ? <AppText variant="caption" tone="muted">Choose a new card or hosted bank transfer to review the final processing fee before payment.</AppText> : null}
            <Pressable
              onPress={() => { setAcceptedFeeQuoteKey(acceptedProviderFee ? null : feeQuoteKey); setFeeConsentError(null); }}
              accessibilityRole="checkbox"
              accessibilityLabel="Accept payment processing fee"
              accessibilityState={{ checked: acceptedProviderFee, disabled: !feeQuoteKey || submitting }}
              disabled={!feeQuoteKey || submitting}
              style={[styles.consentRow, {borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt}]}
            >
              <View style={[styles.checkbox, {borderColor: theme.colors.border, backgroundColor: theme.colors.surface}]}>
                <AppText variant="captionBold" tone={acceptedProviderFee ? 'primary' : 'muted'}>{acceptedProviderFee ? 'OK' : ''}</AppText>
              </View>
              <View style={styles.consentCopy}><AppText variant="smallBold">Payment processing fee</AppText><AppText variant="caption" tone="muted">I understand the processing fee is added to my order total and can vary by payment method.</AppText></View>
            </Pressable>
            {feeConsentError ? <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">{feeConsentError}</AppText> : null}
            {!feeQuoteKey ? <AppText variant="caption" tone="muted">Confirming your total before you can accept the processing fee.</AppText> : null}
            <Button
              title={submitting ? 'Initializing...' : 'Continue to secure payment'}
              variant="brand"
              loading={submitting}
              disabled={
                !hasBagItems ||
                Boolean(resumable) ||
                !standardCartReady ||
                !quote ||
                submitting ||
                !paymentPolicyAccepted ||
                !acceptedProviderFee ||
                customQueueBlocksPayment(queueDisclosure, queueAccepted) ||
                !queuePolicyMatches ||
                addressEditing ||
                !customBag ||
                Boolean(bagError) ||
                customBag.items.some(
                  (item) => item.isPriceLockExpired || !item.priceSummary,
                )
              }
              onPress={() => {
                void beginCheckout();
              }}
              testID="mobile-checkout-submit"
            />
            {!hasBagItems ? (
              <AppText variant="caption" tone="muted">
                Your bag is empty. Add an item before starting checkout.
              </AppText>
            ) : null}
          </Card>
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

export default MobileCheckoutScreen;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    gap: tokens.spacing.lg,
    padding: tokens.spacing.lg,
    paddingBottom: tokens.spacing.xl2,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    padding: tokens.spacing.lg,
  },
  header: {
    gap: tokens.spacing.sm,
  },
  card: {
    gap: tokens.spacing.md,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: tokens.spacing.md,
  },
  channelRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  channelOption: {
    flex: 1,
    minHeight: 48,
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.spacing.sm,
  },
  consentRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.md,
    borderWidth: 2,
    borderRadius: tokens.radius.lg,
    padding: tokens.spacing.md,
  },
  checkbox: {
    width: 28,
    height: 28,
    borderWidth: 2,
    borderRadius: tokens.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  queueLine: { minWidth: 0, gap: tokens.spacing.xs },
  consentCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  fieldGrid: {
    gap: tokens.spacing.md,
  },
  centerText: {
    textAlign: 'center',
  },
});
