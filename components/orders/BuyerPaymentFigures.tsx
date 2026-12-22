import React from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import type { BuyerPaymentHistoryItem } from '@/src/api/PaymentApi';
import { formatMoney } from '@/src/utils/money';

function Figure({ label, amount, currency }: { label: string; amount: number; currency: string }) {
  return <View style={{ flexDirection:'row', justifyContent:'space-between', gap:8 }}>
    <AppText variant="captionRegular" style={{ flex:1 }}>{label}</AppText>
    <AppText variant="bodyBold" tone="itemPrice">{formatMoney(amount,currency,{withDecimals:true}) ?? '—'}</AppText>
  </View>;
}

export function BuyerPaymentFigures({ item }: { item: BuyerPaymentHistoryItem }) {
  const proven = typeof item.processingFee === 'number' && typeof item.totalCharged === 'number';
  return <View style={{ gap:4 }}>
    <Figure label={proven ? 'Amount before processing fee' : 'Requested payment amount'} amount={item.amount} currency={item.currency} />
    {proven && <>
      <Figure label="Payment processing fee" amount={item.processingFee!} currency={item.currency} />
      <Figure label={item.state === 'REFUNDED' ? 'Original total charged' : 'Total charged'} amount={item.totalCharged!} currency={item.currency} />
    </>}
  </View>;
}
