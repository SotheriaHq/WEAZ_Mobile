import { apiClient, getApiSecurityIdentity, getApiSessionScope, type SessionRequestConfig } from '@/src/api/httpClient';

export type DeliveryProblem = 'NON_DELIVERY' | 'DAMAGE';
export type DeliveryReportSession = SessionRequestConfig & { _securityIdentity: string };
export type DeliveryReviewState = { id: string; buyerId: string; status: string; paymentStatus: string;
  buyerConfirmedDeliveryAt: string | null; hasActiveOrderDispute: boolean };
export type DeliveryReportReceipt = { reviewPending: true; disputeId: string;
  messagePosted: true | null; finalReleaseAlreadyRecorded: boolean | null };

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const unwrap = (value: unknown) => { const object = record(value); return record(object?.data ?? value); };

export function isDeliveryReportSessionCurrent(buyerId: string, session: DeliveryReportSession): boolean {
  return Boolean(buyerId && session._securityIdentity.startsWith(`${buyerId}:`) &&
    session._authScope === getApiSessionScope() && session._securityIdentity === getApiSecurityIdentity());
}

export async function readDeliveryReview(orderId: string, buyerId: string, session: DeliveryReportSession): Promise<DeliveryReviewState | null> {
  if (!isDeliveryReportSessionCurrent(buyerId, session)) return null;
  const response = await apiClient.get(`/store/orders/${encodeURIComponent(orderId)}`, session);
  if (!isDeliveryReportSessionCurrent(buyerId, session)) return null;
  const state = unwrap(response.data);
  if (!state || state.id !== orderId || state.buyerId !== buyerId || typeof state.status !== 'string' ||
      typeof state.paymentStatus !== 'string' || typeof state.hasActiveOrderDispute !== 'boolean' ||
      (state.buyerConfirmedDeliveryAt !== null && typeof state.buyerConfirmedDeliveryAt !== 'string')) return null;
  return { id: orderId, buyerId, status: state.status, paymentStatus: state.paymentStatus,
    buyerConfirmedDeliveryAt: state.buyerConfirmedDeliveryAt, hasActiveOrderDispute: state.hasActiveOrderDispute };
}

export async function submitDeliveryProblem(orderId: string, buyerId: string, deliveryProblem: DeliveryProblem,
  description: string, session: DeliveryReportSession): Promise<DeliveryReportReceipt | null> {
  const detail = description.trim();
  if (!isDeliveryReportSessionCurrent(buyerId, session) || !['NON_DELIVERY', 'DAMAGE'].includes(deliveryProblem) ||
      detail.length < 10 || detail.length > 2000) return null;
  const response = await apiClient.post(`/orders/${encodeURIComponent(orderId)}/messages/disputes`,
    { deliveryProblem, description: detail }, session);
  if (!isDeliveryReportSessionCurrent(buyerId, session)) return null;
  const result = unwrap(response.data);
  if (!result || result.reviewPending !== true || typeof result.disputeId !== 'string' || !result.disputeId.trim() ||
      (result.messagePosted !== true && result.messagePosted !== null) ||
      (typeof result.finalReleaseAlreadyRecorded !== 'boolean' && result.finalReleaseAlreadyRecorded !== null)) return null;
  return { reviewPending: true, disputeId: result.disputeId, messagePosted: result.messagePosted,
    finalReleaseAlreadyRecorded: result.finalReleaseAlreadyRecorded };
}
