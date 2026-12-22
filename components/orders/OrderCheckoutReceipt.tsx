import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Card } from '@/components/ui/Card';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { paymentApi, type BuyerPaymentHistoryItem } from '@/src/api/PaymentApi';
import { useAuth } from '@/src/auth/AuthContext';
import { formatMoney } from '@/src/utils/money';

type CheckoutAmounts = BuyerPaymentHistoryItem & { processingFee?: number; totalCharged?: number };
function Figure({label,amount,currency}:{label:string;amount:number;currency:string}) {
  return <View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}>
    <AppText variant="captionRegular" style={{flex:1}}>{label}</AppText>
    <AppText variant="bodyBold" tone="itemPrice">{formatMoney(amount,currency,{withDecimals:true}) ?? '—'}</AppText>
  </View>;
}
function Receipt({reference}:{reference:string}) {
  const [state,setState] = useState<{data:CheckoutAmounts|null;loading:boolean;error:boolean}>({data:null,loading:true,error:false});
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const ctrl=new AbortController();
    setState(previous=>({...previous,loading:true,error:false}));
    void paymentApi.getBuyerPaymentStatus(reference,ctrl.signal).then(data=>{
      if(!ctrl.signal.aborted)setState({data,loading:false,error:false});
    }).catch(()=>{
      if(!ctrl.signal.aborted)setState(previous=>({...previous,loading:false,error:true}));
    });
    return ()=>ctrl.abort();
  },[reference,retry]);
  const matching=state.data?.reference===reference ? state.data : null;
  const proven=typeof matching?.processingFee==='number' && typeof matching.totalCharged==='number';
  if(!proven&&!state.loading&&!state.error)return null;
  return <Card padding="lg">
    <View style={{gap:8}}>
      <AppText variant="bodyBold">Checkout payment receipt</AppText>
      {state.loading&&<AppText variant="captionRegular" accessibilityLiveRegion="polite">Checking payment breakdown…</AppText>}
      {state.error&&<><AppText tone="danger">Payment breakdown unavailable.</AppText><Button title="Retry" variant="secondary" onPress={()=>setRetry(value=>value+1)}/></>}
      {proven&&matching&&<>
        <Figure label="Checkout total before processing fee" amount={matching.amount} currency={matching.currency}/>
        <Figure label="Payment processing fee" amount={matching.processingFee!} currency={matching.currency}/>
        <Figure label={matching.state==='REFUNDED'?'Original total charged':'Total charged'} amount={matching.totalCharged!} currency={matching.currency}/>
        <AppText variant="captionRegular" tone="muted">These figures apply to the whole checkout, not just this order. They may include other orders paid together.</AppText>
      </>}
      <Button title="View payment status" variant="secondary" onPress={()=>router.push({pathname:'/payment',params:{reference,gateway:matching?.gateway||'PAYSTACK',statusOnly:'1'}} as never)}/>
    </View>
  </Card>;
}
export function OrderCheckoutReceipt({reference}:{reference?:string|null}) {
  const {status,user}=useAuth();
  return status==='authenticated'&&user?.id&&reference?<Receipt key={user.id+':'+reference} reference={reference}/>:null;
}
