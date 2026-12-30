import { CUSTOM_QUEUE_DISCLOSURE_VERSION, type CustomQueueDisclosure, type CustomQueueDisclosureAcceptance } from '@/src/features/checkout/customQueueDisclosure';
import type { PaymentBreakdown } from '@/src/features/checkout/actualPaymentBreakdown';
import { apiClient, type SessionRequestConfig } from '@/src/api/httpClient';

export type PaymentAttemptStatus =
  | 'PENDING'
  | 'REQUIRES_ACTION'
  | 'PROCESSING'
  | 'PAID'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export type PaymentMethodType = 'PAYSTACK';

export type PaymentChannel = 'CARD' | 'BANK_TRANSFER';

export interface ShippingAddress {
  firstName: string;
  lastName: string;
  street: string;
  apartment?: string;
  city: string;
  state: string;
  postalCode?: string;
  country: string;
  phone: string;
}

export interface CheckoutContactInfo {
  phone: string;
  email?: string;
  billingSameAsShipping?: boolean;
  billingAddress?: ShippingAddress;
  channel?: PaymentChannel;
}

export type CustomQueueDisclosureDestination = Pick<ShippingAddress,'street'|'apartment'|'city'|'state'|'postalCode'|'country'>;

export interface InitializeUnifiedCheckoutRequest {
  paymentMethod: PaymentMethodType;
  email: string;
  customerName: string;
  shippingAddress: ShippingAddress;
  contactInfo: CheckoutContactInfo;
  callbackUrl?: string;
  paymentData?: Record<string, unknown>;
  idempotencyKey?: string;
  validationSessionId?: string;
  expectedTotalMinor?: number;
  expectedCurrency?: string;
  acceptPaystackProviderFee?: boolean;
  customQueueDisclosureAcceptance?: CustomQueueDisclosureAcceptance;
}

export interface UnifiedCheckoutQuoteLine {
  lineType: 'STANDARD_ITEM' | 'CUSTOM_ORDER';
  lineId: string;
  productId: string | null;
  brandId: string | null;
  brandName: string | null;
  name: string;
  thumbnail: string | null;
  selectedSize: string | null;
  selectedColor: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** Canonical minor amounts and priority from the same custom checkout intent. */
  lineTotalMinor?: number;
  queueJumpFeeMinor?: number;
  prioritySelected?: boolean;
}

export interface UnifiedCheckoutQuote {
  currency: string;
  payable: boolean;
  items: UnifiedCheckoutQuoteLine[];
  standardSubtotal: number;
  customSubtotal: number;
  subtotal: number;
  shippingBrandCount: number;
  shippingRatePerBrand: number;
  shippingCost: number;
  discountAmount: number;
  grandTotal: number;
  grandTotalMinor: number;
  paystackCustomerFeePolicyActive?: boolean;
  paystackLocalFeeEstimate?: { orderNetMinor: number; feeMinor: number; grossMinor: number };
  exceedsCheckoutLimit: boolean;
  blockedLines: Array<{ sessionId: string; sourceTitle: string; reason: string }>;
  quotedAt: string;
  expiresAt: string;
  customQueueDisclosure?: CustomQueueDisclosure;
}

export const CHECKOUT_TOTAL_CHANGED = 'CHECKOUT_TOTAL_CHANGED';

export const APPROVED_HOSTED_PAYMENT_HOSTS: ReadonlySet<string> = new Set([
  'checkout.paystack.com',
  'standard.paystack.co',
]);

export const UNAPPROVED_PAYMENT_DESTINATION_MESSAGE =
  'This payment link could not be verified. No money was taken. Check the payment status or start again.';

export function approvedHostedPaymentUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    return null;
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.port
  ) {
    return null;
  }
  return APPROVED_HOSTED_PAYMENT_HOSTS.has(parsed.hostname.toLowerCase())
    ? parsed.toString()
    : null;
}

export interface PaymentSummary {
  items: Array<{
    name: string;
    quantity: number;
    price: number;
  }>;
  subtotal: number;
  shippingCost: number;
  discount: number;
  grandTotal: number;
  shippingName: string;
  shippingCity: string;
  shippingState: string;
}

export interface PaymentInitResult {
  /** Explicit server marker; legacy/malformed omission never grants auto hosted open. */
  reused?: boolean;
  paymentAttemptId: string;
  reference: string;
  gateway: string;
  status: PaymentAttemptStatus;
  currency: string;
  settlementCurrency: string;
  settlementAmount: number;
  exchangeRateSnapshotId?: string;
  channel?: PaymentChannel;
  providerAccessCode?: string;
  authorizationUrl?: string;
  callbackUrl?: string;
  checkoutSessionId?: string;
  summary?: PaymentSummary;
  nextAction?: {
    type: string;
    title: string;
    description: string;
    instructions: string[];
    ctaLabel?: string;
    expiresAt?: string;
  };
}

export interface PaymentVerifyResult {
  success: boolean;
  status: PaymentAttemptStatus;
  paymentAttemptId?: string;
  reference: string;
  amount: number;
  currency: string;
  paymentBreakdown?: PaymentBreakdown | null;
  providerFeeBreakdown?: { orderNetMinor: number; feeMinor: number; grossMinor: number };
  settlementCurrency: string;
  settlementAmount: number;
  exchangeRateSnapshotId?: string;
  paidAt?: string;
  channel?: string;
  gatewayResponse?: string;
  failureMessage?: string;
  orderIds?: string[];
  customOrderIds?: string[];
  checkoutSessionId?: string;
  summary?: PaymentSummary;
}

export interface PaymentAttemptSummary {
  paymentAttemptId: string;
  reference: string;
  subjectType: 'STANDARD_ORDER' | 'CUSTOM_ORDER' | 'UNIFIED_CHECKOUT';
  customOrderId?: string;
  customOrderIds?: string[];
  checkoutIntentId?: string;
  checkoutSessionId?: string;
  gateway: string;
  providerMode: 'mock' | 'live';
  paymentMethod: PaymentMethodType;
  status: PaymentAttemptStatus;
  currency: string;
  paymentBreakdown?: PaymentBreakdown | null;
  providerFeeBreakdown?: { orderNetMinor: number; feeMinor: number; grossMinor: number };
  settlementCurrency: string;
  settlementAmount: number;
  exchangeRateSnapshotId?: string;
  channel?: PaymentChannel;
  providerAccessCode?: string;
  authorizationUrl?: string;
  callbackUrl?: string;
  paymentData?: Record<string, unknown>;
  nextAction?: PaymentInitResult['nextAction'];
  canRetry: boolean;
  canSimulate: boolean;
  orderIds: string[];
  summary: PaymentSummary;
}

function extract<T>(payload: unknown): T {
  const source = payload as { data?: unknown };
  if (
    source?.data &&
    typeof source.data === 'object' &&
    'data' in (source.data as Record<string, unknown>)
  ) {
    return (source.data as { data: T }).data;
  }
  return (source?.data ?? payload) as T;
}

export function createMobileCheckoutIdempotencyKey() {
  return `mob_checkout_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface BuyerPaymentHistoryItem {
  reference: string;
  gateway: string;
  subjectType: 'STANDARD_ORDER' | 'CUSTOM_ORDER' | 'UNIFIED_CHECKOUT';
  status: string;
  state: 'CHECKING' | 'ACTION_REQUIRED' | 'CAPTURED_AWAITING_ORDER' | 'ORDER_READY' | 'FAILED' | 'CANCELLED' | 'EXPIRED' | 'REVIEW' | 'REFUNDED';
  amount: number;
  paymentBreakdown?: PaymentBreakdown | null;
  processingFee?: number;
  totalCharged?: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  orderCount: number;
}
export interface BuyerPaymentHistoryPage {
  items: BuyerPaymentHistoryItem[];
  nextCursor: string | null;
}

export const paymentApi = {
  async getBuyerPaymentStatus(reference: string, signal?: AbortSignal, config?: SessionRequestConfig): Promise<BuyerPaymentHistoryItem> {
    return extract<BuyerPaymentHistoryItem>(await apiClient.get(`/payment/attempts/${encodeURIComponent(reference)}/status`, { ...config, signal }));
  },
  async listBuyerPaymentHistory(cursor?: string, signal?: AbortSignal): Promise<BuyerPaymentHistoryPage> {
    return extract<BuyerPaymentHistoryPage>(await apiClient.get('/payment/attempts', { params: { cursor, limit: 20 }, signal }));
  },
  async savedCards() {
    return extract<import('./SubscriptionApi').SubscriptionCard[]>(
      await apiClient.get('/payment/saved-cards'),
    );
  },
  async renameCard(id: string, nickname: string) {
    await apiClient.patch(`/payment/saved-cards/${encodeURIComponent(id)}`, {
      nickname,
    });
  },
  async deleteCard(id: string) {
    await apiClient.delete(`/payment/saved-cards/${encodeURIComponent(id)}`);
  },
  async defaultCard(id: string) {
    await apiClient.post(
      `/payment/saved-cards/${encodeURIComponent(id)}/default`,
    );
  },
  async validateSavedCard(paymentData: Record<string, unknown>, config?: SessionRequestConfig) {
    return extract<{ sessionId: string }>(
      await apiClient.post('/payment/cards/validate', {
        paymentMethod: 'PAYSTACK',
        paymentData,
      },config),
    );
  },
  async initializeUnified(
    request: InitializeUnifiedCheckoutRequest,
    config?: SessionRequestConfig,
  ): Promise<PaymentInitResult> {
    const idempotencyKey =
      request.idempotencyKey ?? createMobileCheckoutIdempotencyKey();
    const response = await apiClient.post(
      '/payment/initialize-unified',
      { ...request, idempotencyKey },
      { ...config, headers: { ...config?.headers, 'Idempotency-Key': idempotencyKey } },
    );
    return extract<PaymentInitResult>(response);
  },

  async getAttempt(reference: string, config?: SessionRequestConfig): Promise<PaymentAttemptSummary> {
    const response = await apiClient.get(
      `/payment/attempts/${encodeURIComponent(reference)}`,
      config,
    );
    return extract<PaymentAttemptSummary>(response);
  },

  async verifyWithStatus(
    reference: string,
    gateway: string,
    statusHint?: string,
    config?: SessionRequestConfig,
  ): Promise<PaymentVerifyResult> {
    const response = await apiClient.post('/payment/verify', {
      reference,
      gateway,
      statusHint,
    },config);
    return extract<PaymentVerifyResult>(response);
  },

  async verifyCustomOrderByReference(
    reference: string,
    gateway: string,
    statusHint?: string,
    config?: SessionRequestConfig,
  ): Promise<PaymentVerifyResult> {
    const response = await apiClient.post('/custom-orders/payment/verify', {
      reference,
      gateway,
      statusHint,
    },config);
    const result = extract<PaymentVerifyResult & { customOrderId?: string }>(
      response,
    );
    return {
      ...result,
      customOrderIds:
        result.customOrderIds ??
        (result.customOrderId ? [result.customOrderId] : undefined),
    };
  },

  async quoteUnified(shippingState: string, signal?: AbortSignal, config?:SessionRequestConfig, customQueueDisclosureDestination?: CustomQueueDisclosureDestination): Promise<UnifiedCheckoutQuote> {
    const response = await apiClient.post(
      '/payment/quote-unified',
      { shippingState, customQueueDisclosureVersion: CUSTOM_QUEUE_DISCLOSURE_VERSION, ...(customQueueDisclosureDestination ? {customQueueDisclosureDestination} : {}) },
      signal || config ? {...config,signal} : undefined,
    );
    return extract<UnifiedCheckoutQuote>(response);
  },
};

export default paymentApi;
