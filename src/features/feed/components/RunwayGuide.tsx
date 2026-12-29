import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { getApiEnvironmentKey } from '@/src/api/httpClient';
import { claimRunwayGuide } from '@/src/api/RunwayGuideApi';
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
    if(key && actorId && !seenThisSession.has(key)) void (async () => {
      const localSeen = await AsyncStorage.getItem(key).then(value => value === 'seen').catch(() => false);
      if (!active || current.current !== key || seenThisSession.has(key)) return;
      if (actorId === 'guest') {
        seenThisSession.add(key);
        if (!localSeen) {
          setShown(key);
          void AsyncStorage.setItem(key,'seen').catch(()=>undefined);
        }
        return;
      }
      const result = await claimRunwayGuide(actorId);
      if (!active || current.current !== key || !result || seenThisSession.has(key)) return;
      seenThisSession.add(key);
      void AsyncStorage.setItem(key,'seen').catch(()=>undefined);
      // An existing local actor marker is migrated without replay. Guests
      // never mark a signed-in account.
      if (result.claimed && !localSeen) setShown(key);
    })();
    return ()=>{active=false; focused.current=false; setHasFocus(false); setShown(null);};
  },[key,actorId]));
  const dismiss=useCallback(()=>{
    if(!key || current.current !== key || !focused.current) return;
    seenThisSession.add(key);
    setShown(null);
    void AsyncStorage.setItem(key,'seen').catch(()=>undefined);
  },[key]);
  return { visible:!!key && shown===key && hasFocus, focused:hasFocus, dismiss };
}
const guideSteps = [
  {title:'Explore looks',description:'Swipe up or down for looks and left or right for angles. Tap a look for details.'},
  {title:'Join the conversation',description:'Open Comments to read or add your thoughts.'},
  {title:'Connect with a brand',description:'Tap a look for details, then choose Message Brand when available.'},
] as const;

type GuideRect = { x:number; y:number; width:number; height:number };
export function guideTargetRect(step:number,target:GuideRect,root:GuideRect):GuideRect|null {
  if(target.width<=0 || target.height<=0 || root.width<=0 || root.height<=0) return null;
  const insetX=step===0?target.width*.15:-4;
  const insetY=step===0?target.height*.2:-4;
  const left=Math.max(0,target.x-root.x+insetX);
  const top=Math.max(0,target.y-root.y+insetY);
  const right=Math.min(root.width,target.x-root.x+target.width-insetX);
  const bottom=Math.min(root.height,target.y-root.y+target.height-insetY);
  return right>left && bottom>top?{x:left,y:top,width:right-left,height:bottom-top}:null;
}

type RunwayGuideProps = {
  onDismiss:()=>void;
  targetForStep:(step:number)=>View|null;
  targetRevision:string;
};

export function RunwayGuide({onDismiss,targetForStep,targetRevision}:RunwayGuideProps) {
  const {theme}=useTheme();
  const {width,height}=useWindowDimensions();
  const [step,setStep]=useState(0);
  const wrapper=useRef<View>(null);
  const [spot,setSpot]=useState<GuideRect|null>(null);
  const [layout,setLayout]=useState({width:0,height:0});
  useEffect(()=>{
    const back=BackHandler.addEventListener('hardwareBackPress',()=>{onDismiss();return true;});
    return ()=>back.remove();
  },[onDismiss]);
  useEffect(()=>{
    let alive=true;
    setSpot(null);
    const frame=requestAnimationFrame(()=>{
      const target=targetForStep(step);
      if(!target || !wrapper.current) return;
      wrapper.current.measureInWindow((rootX,rootY)=>{
        target.measureInWindow((x,y,w,h)=>{
          if(!alive) return;
          setSpot(guideTargetRect(step,{x,y,width:w,height:h},{x:rootX,y:rootY,width:layout.width,height:layout.height}));
        });
      });
    });
    return ()=>{alive=false;cancelAnimationFrame(frame);};
  },[step,targetForStep,targetRevision,width,height,layout.width,layout.height]);
  const current=guideSteps[step];
  const below=spot ? layout.height-(spot.y+spot.height)>spot.y : true;
  const bottom=below ? 100 : undefined;
  const top=below ? undefined : 80;
  const dim={backgroundColor:'rgba(0,0,0,.38)'};
  return <View ref={wrapper} collapsable={false} pointerEvents="box-none" style={styles.overlay}
    onLayout={({nativeEvent})=>setLayout(previous=>{
      const {width:w,height:h}=nativeEvent.layout;
      return previous.width===w && previous.height===h ? previous : {width:w,height:h};
    })}>
    {spot ? <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.shade,dim,{top:0,left:0,right:0,height:spot.y}]}/>
      <View style={[styles.shade,dim,{top:spot.y,left:0,width:spot.x,height:spot.height}]}/>
      <View style={[styles.shade,dim,{top:spot.y,left:spot.x+spot.width,right:0,height:spot.height}]}/>
      <View style={[styles.shade,dim,{top:spot.y+spot.height,left:0,right:0,bottom:0}]}/>
      <View style={[styles.spot,{left:spot.x,top:spot.y,width:spot.width,height:spot.height,borderColor:theme.colors.textPrimary}]}/>
    </View>:null}
    <View accessibilityLiveRegion="polite" style={[styles.panel,{top,bottom,backgroundColor:theme.colors.runwayStage}]}>
      <AppText variant="captionBold">{step+1}/3 · {current.title}</AppText>
      <AppText variant="captionRegular">{current.description}</AppText>
      <View style={styles.footer}>
        {step>0 ? <QuickPressable onPress={()=>setStep(v=>v-1)} accessibilityRole="button" accessibilityLabel="Previous Runway guide step" style={styles.dismiss}>
          <AppText variant="captionBold">Back</AppText>
        </QuickPressable>:null}
        <QuickPressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Skip Runway guide" style={styles.dismiss}>
          <AppText variant="captionBold">Skip</AppText>
        </QuickPressable>
        <QuickPressable onPress={()=>step===guideSteps.length-1?onDismiss():setStep(v=>v+1)} accessibilityRole="button" accessibilityLabel={step===guideSteps.length-1?'Done with Runway guide':'Next Runway guide step'} style={styles.dismiss}>
          <AppText variant="captionBold" style={{color:theme.colors.link}}>{step===guideSteps.length-1?'Done':'Next'}</AppText>
        </QuickPressable>
      </View>
    </View>
  </View>;
}
const styles=StyleSheet.create({
  overlay:{position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:80},
  shade:{position:'absolute'},
  spot:{position:'absolute',borderWidth:2,borderRadius:12},
  panel:{position:'absolute',left:16,right:16,paddingHorizontal:14,paddingVertical:12,borderRadius:14,gap:5,elevation:8,shadowOpacity:.2,shadowRadius:12},
  footer:{flexDirection:'row',flexWrap:'wrap',justifyContent:'flex-end',gap:12},
  dismiss:{minHeight:44,minWidth:44,justifyContent:'center',alignItems:'center'},
});
