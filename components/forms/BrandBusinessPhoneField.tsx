import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { PhoneNumberField } from '@/components/forms/PhoneNumberField';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { ThemedSwitch } from '@/components/ui/ThemedSwitch';
import { brandApi } from '@/src/api/BrandApi';
import { getApiSessionScope } from '@/src/api/httpClient';
import { normalizePhoneToE164 } from '@/src/utils/phoneNumber';
import { tokens } from '@/src/styles/tokens';

export function BrandBusinessPhoneField({brandId,savedNumber,savedPublic}:{brandId:string;savedNumber:string|null;savedPublic:boolean}) {
  const [number,setNumber]=useState(savedNumber ?? '');
  const [isPublic,setPublic]=useState(Boolean(savedNumber && savedPublic));
  const [confirmed,setConfirmed]=useState({number:savedNumber ?? '',isPublic:Boolean(savedNumber && savedPublic)});
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [retry,setRetry]=useState(0);
  const [message,setMessage]=useState('');
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  useEffect(()=>{
    const controller=new AbortController();
    const scope=getApiSessionScope();
    setLoaded(false);setMessage('');
    void brandApi.getOwnerBusinessContactPhone(brandId,{signal:controller.signal,_authScope:scope}).then(actual=>{
      if(controller.signal.aborted || scope!==getApiSessionScope()) return;
      if(!actual || !(actual.businessContactPhone===null || typeof actual.businessContactPhone==='string') || typeof actual.businessContactPhonePublic!=='boolean') throw Error('Invalid owner contact');
      const numberValue=actual.businessContactPhone ?? '';
      const visibility=Boolean(numberValue && actual.businessContactPhonePublic);
      setNumber(numberValue);setPublic(visibility);setConfirmed({number:numberValue,isPublic:visibility});setLoaded(true);
    }).catch(()=>{if(!controller.signal.aborted && scope===getApiSessionScope()) setMessage('Business contact unavailable.');});
    return ()=>controller.abort();
  },[brandId,retry]);
  const canonical=number ? normalizePhoneToE164(number) : null;
  const valid=!number || canonical===number;
  const dirty=number!==confirmed.number || isPublic!==confirmed.isPublic;
  async function save() {
    if(!loaded || pending.current || !valid || !dirty) return;
    const controller=new AbortController();pending.current=controller;
    const scope=getApiSessionScope();setBusy(true);setMessage('');
    const payload={businessContactPhone:canonical,businessContactPhonePublic:Boolean(canonical && isPublic)};
    try {
      const actual=await brandApi.updateBusinessContactPhone(brandId,payload,{signal:controller.signal,_authScope:scope});
      if(controller.signal.aborted || scope!==getApiSessionScope()) return;
      if(actual.businessContactPhone!==payload.businessContactPhone || actual.businessContactPhonePublic!==payload.businessContactPhonePublic) throw Error('Unconfirmed business contact');
      setConfirmed({number:actual.businessContactPhone ?? '',isPublic:actual.businessContactPhonePublic});setMessage('Business contact saved.');
    } catch {
      if(!controller.signal.aborted && scope===getApiSessionScope()) setMessage('Business contact could not be confirmed. Reload before sharing.');
    } finally {if(pending.current===controller){pending.current=null;setBusy(false);}}
  }
  if(!loaded) return <View><AppText variant="caption">{message || 'Loading business contact…'}</AppText>{message ? <Button title="Try again" onPress={()=>setRetry(v=>v+1)}/> : null}</View>;
  return <View style={{gap:tokens.spacing.sm}}>
    <AppText variant="captionBold">Business phone (optional)</AppText>
    <PhoneNumberField label="Business phone (optional)" value={number} variant="underline" disabled={busy}
      onChange={next=>{if(next!==number){setNumber(next);setPublic(false);setMessage('');}}}
      helperText="Separate from your private sign-in phone." testID="brand-business-phone" />
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
      <AppText variant="body">Show number publicly</AppText><ThemedSwitch accessibilityLabel="Show business number publicly" value={isPublic} onValueChange={setPublic} disabled={busy || !number || !valid}/>
    </View>
    <AppText variant="caption" tone="muted">Only turn this on if you want visitors to see this number. A new number starts private.</AppText>
    <Button title={busy?'Saving…':'Save business contact'} disabled={busy || !valid || !dirty} onPress={()=>void save()}/>
    {message ? <AppText variant="caption" accessibilityLiveRegion="polite">{message}</AppText> : null}
  </View>;
}
