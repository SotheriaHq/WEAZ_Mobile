import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/src/theme/ThemeProvider';
import { tokens } from '@/src/styles/tokens';
import type { BrandQueueSummary } from '@/src/api/CustomOrderQueueApi';
import type { CustomQueueDisclosureLine, CustomQueueDisclosureTerms } from '@/src/features/checkout/customQueueDisclosure';

type DisplayTerms=Pick<CustomQueueDisclosureTerms,'waitingDays'|'retainOpensHoursBeforeExpiry'|'retainClosesHoursBeforeExpiry'|'cancellationVatWithheld'|'garmentDeductionPercent'|'jumpDeductionPercent'|'deliveryRefundedInFull'|'paidPriorityPercent'|'maxConsecutivePriorityPromotions'>;
const composerTerms:DisplayTerms={waitingDays:42,retainOpensHoursBeforeExpiry:48,retainClosesHoursBeforeExpiry:12,cancellationVatWithheld:true,garmentDeductionPercent:10,jumpDeductionPercent:10,deliveryRefundedInFull:true,paidPriorityPercent:20,maxConsecutivePriorityPromotions:2};
const validCount=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;

export function checkoutQueueAdvisory(line:Pick<CustomQueueDisclosureLine,'advisory'|'waitingCount'>,sameBrandRequestCount=1){
  if(line.advisory==='CAPACITY_AVAILABLE_NOW')return 'Capacity appears available now; immediate activation is possible, not guaranteed.';
  return line.waitingCount>0
    ? `Waiting expected. The brand has ${line.waitingCount} ${line.waitingCount===1?'order':'orders'} waiting. Your queue position is not guaranteed.`
    : sameBrandRequestCount>1?'Waiting expected: insufficient production slots for all requests. One or more may wait; activation is not guaranteed.':'Waiting expected: no available production slot. Activation is not guaranteed.';
}
export function composerQueueAdvisory(summary:BrandQueueSummary|null){
  if(summary&&validCount(summary.counts?.PENDING)&&validCount(summary.counts?.UP_NEXT)){
    const count=summary.counts.PENDING+summary.counts.UP_NEXT;
    if(validCount(count)&&count>0)return `${count} ${count===1?'order is':'orders are'} currently waiting. Confirm current availability at checkout.`;
  }
  return 'Confirm current queue availability at checkout.';
}
export function composerPriorityAvailability(summary:BrandQueueSummary|null){
  return summary?.jumpAvailable===true?'available':summary?.jumpAvailable===false?'unavailable':'unknown';
}
export function buyerQueueOpenCount(summary:BrandQueueSummary|null){
  if(!summary)return null;
  const count=summary.buyerOpenOrderCount===undefined?summary.openOrderCount:summary.buyerOpenOrderCount;
  return validCount(count)?count:null;
}

export function CustomQueueTerms({terms=composerTerms,enabled=true}:{terms?:DisplayTerms;enabled?:boolean}){
  const [open,setOpen]=useState(false);
  const {theme}=useTheme();
  const close=()=>setOpen(false);
  const stages=[{title:'Pending',description:'Waiting for an available production slot.'},{title:'Up Next',description:'Next eligible for production. Paid priority cannot jump ahead of Up Next.'},{title:'Active',description:'Production and delivery timing begin here.'}];
  useEffect(()=>{if(!enabled)setOpen(false);},[enabled]);
  return <View style={styles.stack}>
    <AppText variant="bodyBold">Payment is captured at checkout and held in escrow while waiting.</AppText>
    <AppText variant="captionRegular">Production and delivery timing begin only when the order becomes Active. Current capacity is advisory; activation, queue position and delivery dates are not guaranteed.</AppText>
    <AppText variant="bodyBold">Waiting expires after {terms.waitingDays} days. One retain is available {terms.retainOpensHoursBeforeExpiry}–{terms.retainClosesHoursBeforeExpiry} hours before expiry.</AppText>
    <AppText variant="bodyBold">Before Active: {terms.cancellationVatWithheld?'recorded VAT is withheld; ':''}{terms.garmentDeductionPercent}% of garment subtotal and {terms.jumpDeductionPercent}% of any priority fee are retained. {terms.deliveryRefundedInFull?'Delivery is refunded in full, regardless of who cancels. ':''}Mandatory consumer rights still apply.</AppText>
    <AppText variant="bodyBold">Paid queue jump is optional ({terms.paidPriorityPercent}% of garment subtotal) and cannot jump Up Next. At most {terms.maxConsecutivePriorityPromotions} priority orders activate consecutively before an ordinary eligible order.</AppText>
    <AppText variant="bodyBold">If you cancel your order, the payment processing fee is not refunded. Company-caused or stuck-payment cases follow a separate policy.</AppText>
    <Pressable accessibilityRole="button" accessibilityLabel="Read more about custom-order waiting terms" accessibilityState={{expanded:enabled&&open}} onPress={()=>setOpen(true)} style={styles.readMore}>
      <AppText variant="bodyBold">Read more — How the queue works</AppText>
    </Pressable>
    <AppText variant="bodyBold">Payment processing fee is shown before payment.</AppText>
    <AppBottomSheet visible={enabled&&open} title="How the queue works" showCloseButton closeButtonStyle="icon" onClose={close} scrollable>
      <View style={styles.stack}>
        <AppText variant="body" tone="muted">These are possible stages, not a guaranteed queue position.</AppText>
        <View accessibilityLabel="Possible stages: Pending, Up Next, Active" style={styles.timeline}>
          {stages.map((stage,index)=><View key={stage.title} style={styles.step}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.stepRail}>
              <View style={[styles.stepNumber,{borderColor:theme.colors.text,backgroundColor:theme.colors.surface}]}><AppText variant="captionBold">{index+1}</AppText></View>
              {index<stages.length-1?<View style={[styles.rail,{backgroundColor:theme.colors.border}]} />:null}
            </View>
            <View style={styles.stepCopy}>
              <AppText variant="bodyBold">{stage.title}</AppText>
              <AppText variant="body" tone="muted">{stage.description}</AppText>
            </View>
          </View>)}
        </View>
        <View style={[styles.directActive,{backgroundColor:theme.colors.surfaceAlt}]}>
          <AppText variant="bodyBold">If capacity is available, an order may enter Active directly. This is not guaranteed.</AppText>
        </View>
        <View style={[styles.section,{borderColor:theme.colors.border}]}>
          <AppText variant="subtitle">Queue expiry &amp; priority</AppText>
          <AppText variant="body">Pending and Up Next expire after {terms.waitingDays} days. One retain can be requested {terms.retainOpensHoursBeforeExpiry}–{terms.retainClosesHoursBeforeExpiry} hours before expiry and extends waiting by 42 days.</AppText>
          <AppText variant="body">Paid priority: optional, {terms.paidPriorityPercent}% of the garment subtotal when available. It cannot jump Up Next. At most {terms.maxConsecutivePriorityPromotions} priority orders activate consecutively before an ordinary eligible order. Priority is not a delivery promise.</AppText>
        </View>
        <View style={[styles.section,{borderColor:theme.colors.border}]}>
          <AppText variant="subtitle">Before Active: cancellation</AppText>
          <AppText variant="body">{terms.cancellationVatWithheld?'Recorded VAT is withheld. ':''}{terms.garmentDeductionPercent}% of garment subtotal and {terms.jumpDeductionPercent}% of any paid priority fee are retained. {terms.deliveryRefundedInFull?'Delivery is refunded 100%. ':''}Mandatory consumer rights still apply.</AppText>
          <AppText variant="body">If you choose to cancel, your payment processing fee is not refunded. Company-caused or stuck-payment cases follow a separate policy.</AppText>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close queue information" onPress={close} style={[styles.closeButton,{backgroundColor:theme.colors.text}]}>
          <AppText variant="bodyBold" tone="inverse">Close</AppText>
        </Pressable>
      </View>
    </AppBottomSheet>
  </View>;
}
const styles=StyleSheet.create({
  stack:{gap:tokens.spacing.sm,minWidth:0},
  readMore:{minHeight:44,alignSelf:'flex-start',justifyContent:'center'},
  timeline:{minWidth:0},step:{flexDirection:'row',minWidth:0,gap:tokens.spacing.sm},
  stepRail:{width:28,alignItems:'center'},stepNumber:{width:28,height:28,borderWidth:2,borderRadius:14,alignItems:'center',justifyContent:'center'},
  rail:{width:1,flex:1},stepCopy:{flex:1,minWidth:0,paddingBottom:tokens.spacing.md,gap:tokens.spacing.xs},
  directActive:{padding:tokens.spacing.sm,borderRadius:tokens.radius.sm},
  section:{borderTopWidth:2,paddingTop:tokens.spacing.md,gap:tokens.spacing.xs},
  closeButton:{minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:tokens.radius.sm,marginTop:tokens.spacing.sm},
});
