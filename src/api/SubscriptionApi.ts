import type { PaymentBreakdown } from '@/src/features/checkout/actualPaymentBreakdown';
import { apiClient } from './httpClient';
import { LEGAL_PAGE_VERSION } from '@/src/legal/legalDocuments';
import { assertSubscriptionQuoteFresh, timeSubscriptionQuote, type SubscriptionQuoteClock } from './subscriptionQuote';

export type Subscription = {
  id?: string;
  tierKey: string;
  status: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  lockedMonthlyPriceNgn: number;
  cancelAtPeriodEnd: boolean;
  pendingTierKey?: string | null;
  pendingMonthlyPriceNgn?: number | null;
  recoveryUntil?: string | null;
  savedPaymentMethodId?: string | null;
};
export type SubscriptionTier = {
  tierKey: string;
  label: string;
  monthlyPriceNgn: number;
  maxActive: number | null;
  maxInDelivery: number | null;
  queueJumpAllowed: boolean;
};
export type SubscriptionCard = {
  id: string;
  nickname?: string | null;
  brand?: string | null;
  last4: string;
  expMonth?: string;
  expYear?: string;
  reusable: boolean;
  isDefault?: boolean;
};
export type SubscriptionPreview = SubscriptionQuoteClock & {
  amountNgn: number;
  effectiveAt: string;
  periodEnd: string;
  kind: string;
};
export type SubscriptionPayment = {
  reference?: string;
  authorizationUrl?: string;
  amountNgn: number;
  status?: string;
  action: string;
};
export type SubscriptionHistoryItem = Partial<Subscription> & {
  id: string;
  createdAt: string;
  amountNgn?: number;
  paymentBreakdown?: PaymentBreakdown | null;
  currency?: string;
  reference?: string;
  periodStart?: string;
  periodEnd?: string;
  cancelRequestedAt?: string | null;
};
export type UpgradeNotice = { title: string; message: string; tierKey: string };
const root = (brandId: string) => `/brands/${brandId}/subscription`;
function unwrap<T>(data: unknown): T {
  return (
    data && typeof data === 'object' && 'data' in data ? data.data : data
  ) as T;
}
async function get<T>(url: string, params?: Record<string, unknown>) {
  return unwrap<T>((await apiClient.get(url, { params })).data);
}
async function post<T>(url: string, body: unknown = {}) {
  return unwrap<T>((await apiClient.post(url, body)).data);
}
export const SubscriptionApi = {
  get: (id: string) =>
    get<{
      subscription: Subscription | null;
      tiers: SubscriptionTier[];
      invoices: Array<{
        id: string;
        reference: string;
        status: string;
        amountNgn: number;
        paymentBreakdown?: PaymentBreakdown | null;
        authorizationUrl?: string;
      }>;
      /** The server's clock when this was read. */
      serverNow?: string;
    }>(root(id)),
  preview: async (id: string, tierKey: string) => {
    const started = performance.now();
    const quote = await post<SubscriptionPreview>(`${root(id)}/preview`, { tierKey });
    return timeSubscriptionQuote(quote, id, started);
  },
  checkout: async (
    id: string,
    tierKey: string,
    quote: SubscriptionPreview,
    callbackUrl: string,
    savedCardId?: string,
    /** The Payment Policy version the owner just agreed to, as the server names it. */
    legalVersion: string = LEGAL_PAGE_VERSION,
  ) => {
    assertSubscriptionQuoteFresh(quote, id);
    return post<SubscriptionPayment>(`${root(id)}/checkout`, {
      quoteId: quote.quoteId,
      tierKey,
      expectedAmountNgn: quote.amountNgn,
      callbackUrl,
      savedCardId,
      recurringConsent: true,
      legalVersion,
    });
  },
  cancel: (id: string) => post(`${root(id)}/cancel-renewal`),
  verify: (id: string, reference: string) =>
    post<{ status: string }>(`${root(id)}/verify`, { reference }),
  history: (id: string, kind: 'BILLING' | 'SUBSCRIPTIONS', cursor?: string) =>
    get<{ items: SubscriptionHistoryItem[]; nextCursor: string | null }>(
      `${root(id)}/history`,
      { kind, cursor },
    ),
  cards: (id: string) => get<SubscriptionCard[]>(`${root(id)}/payment-methods`),
  changeCard: (
    id: string,
    savedCardId: string,
    legalVersion: string = LEGAL_PAGE_VERSION,
  ) =>
    post(`${root(id)}/payment-method`, {
      savedCardId,
      recurringConsent: true,
      legalVersion,
    }),
  renameCard: (id: string, nickname: string) =>
    apiClient.patch(`/payment/saved-cards/${id}`, { nickname }),
  deleteCard: (id: string) => apiClient.delete(`/payment/saved-cards/${id}`),
  defaultCard: (id: string) => post(`/payment/saved-cards/${id}/default`),
  claimNotice: (id: string) =>
    post<{ notice: UpgradeNotice | null }>(`${root(id)}/notice`),
  dismissNotice: (id: string) => post(`${root(id)}/notice/dismiss`),
};
