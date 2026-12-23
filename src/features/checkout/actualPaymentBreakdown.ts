export type PaymentBreakdown = {
  scope: 'PAYMENT';
  currency: string;
  transactionNetMinor: number;
  processingFeeMinor: number | null;
  totalDebitedMinor: number | null;
  differenceMinor: number | null;
  evidence: 'VERIFIED' | 'REVIEW' | 'UNAVAILABLE';
};

type PaymentFiguresSource = {
  amount?: number;
  currency?: string;
  state?: string;
  status?: string;
  paymentBreakdown?: PaymentBreakdown | null;
};

const isMinor = (amount: unknown): amount is number =>
  typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0;

export function selectPaymentFigures(item: PaymentFiguresSource) {
  const data = item.paymentBreakdown;
  const valid = data?.scope === 'PAYMENT' && data.currency === 'NGN' && isMinor(data.transactionNetMinor);
  const visible = valid && (data.evidence === 'VERIFIED' || data.evidence === 'REVIEW');
  const debit = visible && isMinor(data.totalDebitedMinor) ? data.totalDebitedMinor : null;
  const fee = visible && data.evidence === 'VERIFIED' && isMinor(data.processingFeeMinor)
    ? data.processingFeeMinor : null;
  return {
    amount: valid ? data.transactionNetMinor / 100 : item.amount,
    currency: valid ? data.currency : item.currency,
    debit: debit === null ? null : debit / 100,
    fee: fee === null ? null : fee / 100,
    underReview: data?.evidence === 'REVIEW' || item.state === 'REVIEW',
    refunded: item.state === 'REFUNDED' || item.status === 'REFUNDED',
  };
}
