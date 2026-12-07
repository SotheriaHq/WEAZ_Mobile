
import type { BuyerOrderSummary } from '@/src/api/BuyerOrdersApi';

let revision = 0;
const listeners = new Set<(change: OrderChange) => void>();

export type OrderChange = {
  summary?: BuyerOrderSummary;
};

export const markOrdersChanged = (change: OrderChange = {}): void => {
  revision += 1;
  listeners.forEach((listener) => listener(change));
};

export const getOrderRevision = (): number => revision;

export function applyOrderSummaryUpdate(
  orders: BuyerOrderSummary[],
  summary: BuyerOrderSummary,
): BuyerOrderSummary[] {
  return orders.map((order) => {
    if (order.id !== summary.id) return order;
    const currentRevision = order.queue?.orderRevision;
    const nextRevision = summary.queue?.orderRevision;
    if (currentRevision != null && (nextRevision == null || nextRevision < currentRevision)) return order;
    return summary;
  });
}

export function subscribeOrderChanges(listener: (change: OrderChange) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let expiryRefreshPending = false;
export function requestQueueExpiryRefresh(): void {
  if (expiryRefreshPending) return;
  expiryRefreshPending = true;
  Promise.resolve().then(() => {
    expiryRefreshPending = false;
    markOrdersChanged();
  });
}
