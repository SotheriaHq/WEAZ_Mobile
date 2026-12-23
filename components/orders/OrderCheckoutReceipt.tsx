import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Card } from '@/components/ui/Card';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { paymentApi, type BuyerPaymentHistoryItem } from '@/src/api/PaymentApi';
import { useAuth } from '@/src/auth/AuthContext';
import { BuyerPaymentFigures } from '@/components/orders/BuyerPaymentFigures';

function Receipt({reference}:{reference:string}) {
  const [state,setState] = useState<{data:BuyerPaymentHistoryItem|null;loading:boolean;error:boolean}>({data:null,loading:true,error:false});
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
  if(!matching&&!state.loading&&!state.error)return null;
  return <Card padding="lg">
    <View style={{gap:8}}>
      <AppText variant="bodyBold">Checkout payment receipt</AppText>
      {state.loading&&<AppText variant="captionRegular" accessibilityLiveRegion="polite">Checking payment breakdown…</AppText>}
      {state.error&&<><AppText tone="danger">Payment breakdown unavailable.</AppText><Button title="Retry" variant="secondary" onPress={()=>setRetry(value=>value+1)}/></>}
      {matching&&<>
        <BuyerPaymentFigures item={matching} wholeCheckout/>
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
