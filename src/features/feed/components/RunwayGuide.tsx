import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { getApiEnvironmentKey } from '@/src/api/httpClient';
import { useTheme } from '@/src/theme/ThemeProvider';
import { AppText } from '@/components/ui/AppText';
import { QuickPressable } from '@/components/ui/QuickPressable';

export const runwayGuideKey = (environment:string, actor:string) => `runway-guide:v1:${encodeURIComponent(environment)}:${encodeURIComponent(actor)}`;
const seenThisSession = new Set<string>();
export function useRunwayGuide(actorId:string | null) {
  const key = actorId ? runwayGuideKey(getApiEnvironmentKey(),actorId) : null;
  const focused = useRef(false);
  const [hasFocus,setHasFocus]=useState(false);
  const current = useRef(key); current.current=key;
  const [shown,setShown]=useState<string|null>(null);
  useFocusEffect(useCallback(()=>{
    focused.current=true;setHasFocus(true);
    let active=true;
    if(key && !seenThisSession.has(key)) void AsyncStorage.getItem(key).then(value=>{
      if (!active || current.current!==key) return;
      if (value==='seen') seenThisSession.add(key);
      else if(!seenThisSession.has(key)) setShown(key);
    }).catch(()=>{ if(active && current.current===key && !seenThisSession.has(key)) setShown(key); });
    return ()=>{active=false; focused.current=false; setHasFocus(false); setShown(null);};
  },[key]));
  const dismiss=useCallback(()=>{
    if(!key || current.current !== key || !focused.current) return;
    seenThisSession.add(key);
    setShown(null);
    void AsyncStorage.setItem(key,'seen').catch(()=>undefined);
  },[key]);
  const replay=useCallback(()=>{
    if(key && current.current===key && focused.current) setShown(key);
  },[key]);
  return { visible:!!key && shown===key && hasFocus, focused:hasFocus, dismiss, replay };
}
export function RunwayGuide({onDismiss}:{onDismiss:()=>void}) {
  const {theme}=useTheme();
  return <View pointerEvents="box-none" style={[styles.panel,{backgroundColor:theme.colors.runwayStage}]}>
    <AppText variant="captionBold">Explore Runway</AppText>
    <AppText variant="captionRegular">Swipe up or down for looks, left or right for angles. Tap a look for details. Open Comments or Message Brand.</AppText>
    <View style={styles.footer}>
      <QuickPressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Skip Runway guide" style={styles.dismiss}>
        <AppText variant="captionBold">Skip</AppText>
      </QuickPressable>
      <QuickPressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Done with Runway guide" style={styles.dismiss}>
        <AppText variant="captionBold" style={{color:theme.colors.primary}}>Got it</AppText>
      </QuickPressable>
    </View>
  </View>;
}
const styles=StyleSheet.create({
  panel:{marginHorizontal:12,marginTop:4,paddingHorizontal:10,paddingVertical:7,borderRadius:10,gap:3},
  footer:{flexDirection:'row',justifyContent:'flex-end',gap:12},
  dismiss:{minHeight:32,minWidth:44,justifyContent:'center',alignItems:'center'},
});
