const NON_WAITING_STATUSES = new Set([
  // Authoritative active/issue lifecycle wins over contradictory stale queue metadata.
  'IN_PRODUCTION', 'DISPUTED', 'DELIVERY_ISSUE_REPORTED',
  'READY_FOR_DISPATCH', 'IN_TRANSIT', 'DELIVERED_PENDING_BUYER_CONFIRMATION', 'COMPLETED', 'CLOSED',
  'REFUND_IN_PROGRESS', 'CANCELLED_BY_BUYER_PRE_ACCEPTANCE', 'REJECTED_BY_BRAND',
  'CANCELLED', 'CANCELLED_BY_BRAND', 'CANCELLED_BY_ADMIN', 'EXPIRED', 'REFUNDED',
]);

/** Queue placement does not start the production or delivery clock. */
export function isWaitingCustomOrder(status?: string | null, paymentStatus?: string | null, lane?: string | null) {
  return paymentStatus !== 'REFUNDED' && !NON_WAITING_STATUSES.has(status ?? '') &&
    (lane === 'PENDING' || lane === 'UP_NEXT' || (!lane && status === 'QUEUED'));
}

export function buyerCustomLifecycle(
  status?: string | null,
  paymentStatus?: string | null,
  lane?: string | null,
) {
  if (paymentStatus === 'REFUNDED') return { label: 'Refunded', description: 'The payment for this custom order has been refunded.', productionComplete: false };
  switch (status) {
    case 'READY_FOR_DISPATCH': return { label: 'Ready for dispatch', description: 'The brand has finished preparing the order. It has not been dispatched yet.', productionComplete: true };
    case 'IN_TRANSIT': return { label: 'In transit', description: 'The order has been dispatched and is on its way to you.', productionComplete: true };
    case 'DELIVERED_PENDING_BUYER_CONFIRMATION': return { label: 'Delivered, awaiting your confirmation', description: 'The brand marked it delivered. Confirm delivery only after you receive it.', productionComplete: true };
    case 'COMPLETED': return { label: 'Completed', description: 'Delivery is confirmed and the order is complete.', productionComplete: true };
    case 'CLOSED': return { label: 'Closed', description: 'This order is closed. Check its activity and payment status for details.', productionComplete: false };
    case 'REFUND_IN_PROGRESS': return { label: 'Refund in progress', description: 'A refund is being processed. Check the refund status for the latest update.', productionComplete: false };
    case 'CANCELLED_BY_BUYER_PRE_ACCEPTANCE': return { label: 'Cancelled', description: 'This order was cancelled. Check the payment section for any refund.', productionComplete: false };
    case 'REJECTED_BY_BRAND': return { label: 'Declined by the brand', description: 'The brand did not accept this order. Check the payment section for any refund.', productionComplete: false };
    case 'DISPUTED':
    case 'DELIVERY_ISSUE_REPORTED': return { label: 'Issue under review', description: 'Check the issue updates for the next step.', productionComplete: false };
    default:
      if (isWaitingCustomOrder(status, paymentStatus, lane)) return {
        label: lane === 'UP_NEXT' ? 'Up Next' : lane === 'PENDING' ? 'Pending' : 'Queued',
        description: paymentStatus === 'PAID'
          ? 'Payment received. Production and delivery timing begin when your order becomes Active.'
          : 'This order is waiting. Production and delivery timing begin when it becomes Active.',
        productionComplete: false,
      };
      return lane === 'HELD' || lane === 'ON_HOLD'
        ? { label: 'On hold', description: 'The order is on hold. Check the order updates for next steps.', productionComplete: false }
        : null;
  }
}

export async function confirmCustomDeliveryAndContinue(orderId: string, request: () => Promise<{ id: string; status: string }>, onCompleted: (destination: { pathname: '/orders'; params: { kind: 'custom'; status: 'completed' } }) => void) {
  const confirmed = await request();
  if (confirmed?.id !== orderId || confirmed.status !== 'COMPLETED') {
    throw new Error('Delivery confirmation was not verified.');
  }
  onCompleted({ pathname: '/orders', params: { kind: 'custom', status: 'completed' } });
}

export function completedStandardDeliveryDestination(
  orderId: string,
  updated: { id: string; status: string; buyerConfirmedDeliveryAt?: string | null },
) {
  if (updated.id !== orderId || updated.status !== 'DELIVERED' || !updated.buyerConfirmedDeliveryAt) {
    throw new Error('Delivery confirmation was not verified.');
  }
  return { pathname: '/orders', params: { kind: 'standard', status: 'completed' } } as const;
}
