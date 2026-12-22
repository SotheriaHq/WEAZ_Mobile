export function isHostedPaymentAction(status: string | null | undefined): boolean {
  return status === 'PENDING' || status === 'REQUIRES_ACTION';
}

export function canLaunchHostedPayment(status: string | null | undefined, historyState: string | null | undefined, historyStatus: string | null | undefined, statusOnly: boolean): boolean {
  return !statusOnly && isHostedPaymentAction(status) && isHostedPaymentAction(historyStatus) && (historyState === 'CHECKING' || historyState === 'ACTION_REQUIRED');
}
