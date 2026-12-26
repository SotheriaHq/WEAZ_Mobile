import React from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { selectPaymentFigures } from '@/src/features/checkout/actualPaymentBreakdown';
import { formatMoney } from '@/src/utils/money';

function Figure({ label, amount, currency }: { label: string; amount: number; currency: string }) {
  return <View style={{ flexDirection:'row', justifyContent:'space-between', gap:8 }}>
    <AppText variant="captionRegular" style={{ flex:1 }}>{label}</AppText>
    <AppText variant="bodyBold" tone="itemPrice">{formatMoney(amount,currency,{withDecimals:true}) ?? '—'}</AppText>
  </View>;
}

export function BuyerPaymentFigures({ item, wholeCheckout = false }: {
  item: Parameters<typeof selectPaymentFigures>[0];
  wholeCheckout?: boolean;
}) {
  const { amount, currency, debit, fee, refunded, underReview } = selectPaymentFigures(item);
  if (!currency) return null;
  return <View style={{ gap:4 }}>
    {typeof amount === 'number' && Number.isFinite(amount) && (
      <Figure label={fee === null ? 'Requested payment amount' : wholeCheckout ? 'Checkout total before processing fee' : 'Amount before processing fee'} amount={amount} currency={currency} />
    )}
    {refunded && <AppText variant="captionRegular" tone="muted">Fee reimbursement is shown when verified separately under the accepted policy and mandatory remedies.</AppText>}
    {fee !== null && <Figure label="Payment processing fee" amount={fee} currency={currency} />}
    {debit !== null && <Figure label={refunded ? 'Original total charged' : underReview ? 'Total debited · Under review' : 'Total charged'} amount={debit} currency={currency} />}
    {(fee === null || debit === null) && <AppText variant="captionRegular" tone="muted">{
      fee === null && debit === null ? 'Actual fee and total charged are not available.'
        : fee === null ? 'Actual processing fee is not available.' : 'Actual total charged is not available.'
    }</AppText>}
  </View>;
}
