import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/src/theme/ThemeProvider';
import { MEASUREMENT_GUIDES, type MeasurementGuideItem } from '@/src/data/measurementGuideData';
import type { LengthUnitPreference } from '@/src/data/sizeCharts';
import { guidePanelHeight, guideRegionsPointMatches } from '@/src/features/sizing/guideWorkspaceLayout';
import { GUIDE_MEASUREMENT_MARKS, GuideMeasurementFigure, type GuideBodyView } from './GuideMeasurementFigure';

const REGIONS = [
  ['ALL','All points'], ['UPPER','Upper body'], ['MID','Mid-body / torso'], ['ARMS','Arms & sleeves'],
  ['LOWER_BODY','Lower body'], ['LENGTH','Garment lengths'], ['GENERAL','General'], ['ACCESSORIES','Accessories'],
] as const;
type Region = typeof REGIONS[number][0];
const MID = new Set(['WAIST','STOMACH','UPPER_HIP','UNDERBUST']);
const regionFor = (p: MeasurementGuideItem): Region => p.category === 'UPPER_BODY' ? (MID.has(p.key) ? 'MID' : 'UPPER') : p.category;
const regionLabel = (region: Region) => REGIONS.find(([key]) => key === region)?.[1] ?? region;
const listPoints = (region: Region, query: string) => MEASUREMENT_GUIDES.filter(p => (region === 'ALL' || regionFor(p) === region) && guideRegionsPointMatches(p, query))
  .sort((a,b) => REGIONS.findIndex(([key]) => key === regionFor(a)) - REGIONS.findIndex(([key]) => key === regionFor(b)));
const SPRING = { damping:24, stiffness:230, mass:0.85, overshootClamping:true, reduceMotion:ReduceMotion.System } as const;

interface MeasurementGuideWorkspaceProps {
  unit: LengthUnitPreference;
  onUnitChange: (unit: LengthUnitPreference) => void;
}

export function MeasurementGuideWorkspace({ unit, onUnitChange }: MeasurementGuideWorkspaceProps) {
  const { theme } = useTheme();
  const [region, setRegion] = useState<Region>('ALL');
  const [query, setQuery] = useState('');
  const [activeKey, setActiveKey] = useState('CHEST_BUST');
  const [view, setView] = useState<GuideBodyView>('front');
  const [pane, setPane] = useState<'finder'|'guide'>('finder');
  const [expanded, setExpanded] = useState(false);
  const [available, setAvailable] = useState(0);
  const pointList = useRef<ScrollView>(null);
  const instructionScroll = useRef<ScrollView>(null);
  const points = useMemo(() => listPoints(region,query), [region,query]);
  const active = MEASUREMENT_GUIDES.find(p => p.key === activeKey) ?? MEASUREMENT_GUIDES[0];
  const mark = GUIDE_MEASUREMENT_MARKS[active.key];
  const low = guidePanelHeight(available,false);
  const high = guidePanelHeight(available,true);
  const height = useSharedValue(0);
  const startHeight = useSharedValue(0);
  const dragging = useSharedValue(false);
  const commitExpanded = useCallback((value:boolean) => setExpanded(value), []);
  useEffect(() => {
    height.value = withSpring(expanded ? high : low, SPRING);
  }, [expanded, high, low, height]);
  const gesture = useMemo(() => Gesture.Pan().activeOffsetY([-8,8]).failOffsetX([-12,12]).maxPointers(1)
    .onStart(() => { dragging.value=true;cancelAnimation(height);startHeight.value=height.value; })
    .onUpdate(({translationY}) => { height.value=Math.max(low,Math.min(high,startHeight.value-translationY)); })
    .onEnd(({velocityY}) => {
      const target=velocityY < -400 ? true : velocityY > 400 ? false : height.value >= (low+high)/2;
      height.value=withSpring(target ? high : low,SPRING);
      runOnJS(commitExpanded)(target);
    })
    .onFinalize((_event,success) => { if(!success&&dragging.value)height.value=withSpring(expanded?high:low,SPRING);dragging.value=false; }),[commitExpanded,dragging,expanded,height,high,low,startHeight]);
  const animatedPanel=useAnimatedStyle(() => ({height:height.value}));
  const selectPoint=(point:MeasurementGuideItem) => {
    setActiveKey(point.key);setView(GUIDE_MEASUREMENT_MARKS[point.key]?.v??'front');
    instructionScroll.current?.scrollTo({y:0,animated:false});
  };
  const selectRegion=(value:Region) => {
    setRegion(value);setQuery('');
    const next=listPoints(value,'');if(next.length&&!next.some(p=>p.key===activeKey)) selectPoint(next[0]);
    pointList.current?.scrollTo({y:0,animated:false});
  };
  const search=(value:string) => {
    setRegion('ALL');setQuery(value);
    const matches=listPoints('ALL',value);if(matches.length&&!matches.some(p=>p.key===activeKey))selectPoint(matches[0]);
    pointList.current?.scrollTo({y:0,animated:false});
  };
  return (
    <View style={styles.root} onLayout={event=>{const next=event.nativeEvent.layout.height;setAvailable(current=>Math.abs(current-next)>1?next:current)}}>
      <View style={[styles.stage,{backgroundColor:theme.colors.bg}]}>
        <View style={styles.diagramHeading}>
          <AppText variant="smallBold">{view[0].toUpperCase()+view.slice(1)} body</AppText>
          <View style={[styles.segment,{backgroundColor:theme.colors.surface}]}>
            {(['front','side','back'] as const).map(v=><Pressable key={v} accessibilityRole="button" accessibilityState={{selected:view===v}} onPress={()=>setView(v)} style={[styles.segmentButton,view===v&&{backgroundColor:theme.colors.primarySoft}]}><AppText variant="smallBold" tone={view===v?'primary':'secondary'}>{v[0].toUpperCase()+v.slice(1)}</AppText></Pressable>)}
          </View>
        </View>
        <View style={styles.bodyDiagram}><GuideMeasurementFigure label={active.label} pointKey={active.key} view={view}/></View>
        <View style={[styles.caption,{backgroundColor:theme.colors.surface}]}>
          <AppText variant="smallBold" tone="primary" numberOfLines={2}>{active.label}</AppText>
          {mark && (view!==mark.v || mark.note) ? <AppText variant="caption" tone="muted" numberOfLines={2}>{view!==mark.v?`Tape guide shown in ${mark.v} view`:mark.note}</AppText>:null}
        </View>
      </View>
      <Animated.View style={[styles.panel,{backgroundColor:theme.colors.surface},animatedPanel]}>
        <GestureDetector gesture={gesture}>
          <View collapsable={false}>
            <Pressable accessibilityRole="button" accessibilityState={{expanded}} accessibilityLabel={expanded?'Collapse measurement sheet':'Expand measurement sheet'} onPress={()=>setExpanded(value=>!value)} style={styles.handle}>
              <View style={[styles.grab,{backgroundColor:theme.colors.textMuted}]}/><AppText variant="caption" tone="muted">{expanded?'Collapse sheet':'Expand sheet'}</AppText>
            </Pressable>
          </View>
        </GestureDetector>
        <View style={[styles.segment,styles.tabs,{backgroundColor:theme.colors.bg}]}>
          {(['finder','guide'] as const).map(v=><Pressable key={v} accessibilityRole="tab" accessibilityState={{selected:pane===v}} onPress={()=>setPane(v)} style={[styles.segmentButton,styles.tab,pane===v&&{backgroundColor:theme.colors.primarySoft}]}><AppText variant="smallBold" tone={pane===v?'primary':'secondary'}>{v==='finder'?'Find point':'Instructions'}</AppText></Pressable>)}
        </View>
        {pane==='finder'?
          <View style={styles.finder}>
            <TextInput accessibilityLabel="Search measurement points" placeholder="Search measurement points" placeholderTextColor={theme.colors.textMuted} value={query} onChangeText={search} style={[styles.search,{backgroundColor:theme.colors.bg,color:theme.colors.text,borderColor:theme.colors.border}]} returnKeyType="search" autoCorrect={false}/>
            <View style={styles.regionBar}>
              <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator contentContainerStyle={styles.chips} nestedScrollEnabled>
                {REGIONS.map(([key,label])=><Pressable key={key} accessibilityRole="button" accessibilityState={{selected:region===key}} onPress={()=>selectRegion(key)} style={[styles.chip,{backgroundColor:region===key?theme.colors.primarySoft:theme.colors.bg}]}><AppText variant="smallBold" tone={region===key?'primary':'secondary'}>{label}</AppText></Pressable>)}
              </ScrollView>
            </View>
            <View style={styles.listTitle}><AppText variant="captionBold" tone="muted">Measurement points</AppText><AppText variant="captionBold" tone="primary">{points.length} of {MEASUREMENT_GUIDES.length}</AppText></View>
            <ScrollView ref={pointList} style={styles.scroll} contentContainerStyle={styles.listContent} nestedScrollEnabled showsVerticalScrollIndicator keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" accessibilityLabel="Measurement points list">
              {!points.length?<AppText variant="body" tone="muted">No matching point. Try another word.</AppText>:points.map((p,index)=>{
                const group=regionFor(p);const showGroup=region==='ALL'&&(index===0||group!==regionFor(points[index-1]));
                return <View key={p.key}>{showGroup&&<AppText variant="captionBold" tone="muted" style={styles.group}>{regionLabel(group)}</AppText>}
                  <Pressable accessibilityRole="button" accessibilityState={{selected:active.key===p.key}} onPress={()=>selectPoint(p)} style={[styles.point,active.key===p.key&&{backgroundColor:theme.colors.primarySoft}]}><AppText variant="body" tone={active.key===p.key?'primary':'secondary'} style={styles.pointText}>{p.label}</AppText>{active.key===p.key&&<AppText variant="smallBold" tone="primary">✓</AppText>}</Pressable>
                </View>;
              })}
            </ScrollView>
          </View>:
          <View style={styles.guide}>
            <View style={styles.guideHeader}><AppText variant="captionBold" tone="primary">{regionLabel(regionFor(active))}</AppText><AppText variant="subtitle">{active.label}</AppText>
              <View style={[styles.range,{backgroundColor:theme.colors.bg}]}><AppText variant="captionBold" tone="primary">{unit==='CM'?`${active.minCm} – ${active.maxCm} cm`:`${active.minInches} – ${active.maxInches} in`}</AppText>
                <View style={styles.segment}>{(['CM','IN'] as const).map(u=><Pressable key={u} accessibilityRole="button" accessibilityState={{selected:unit===u}} onPress={()=>onUnitChange(u)} style={[styles.segmentButton,unit===u&&{backgroundColor:theme.colors.primarySoft}]}><AppText variant="smallBold" tone={unit===u?'primary':'secondary'}>{u.toLowerCase()}</AppText></Pressable>)}</View>
              </View></View>
            <ScrollView ref={instructionScroll} style={styles.scroll} contentContainerStyle={styles.instructions} nestedScrollEnabled showsVerticalScrollIndicator keyboardShouldPersistTaps="handled" accessibilityLabel="Complete measurement instructions">
              <AppText variant="captionBold" tone="muted">What to measure</AppText><AppText variant="bodyReadable">{active.summary}</AppText>
              <AppText variant="captionBold" tone="muted">How to measure</AppText>
              {active.howToMeasure.map((step,index)=><View key={step} style={[styles.step,{backgroundColor:theme.colors.bg}]}><AppText variant="smallBold" tone="primary">{index+1}</AppText><AppText variant="bodyReadable" style={styles.pointText}>{step}</AppText></View>)}
              <View style={[styles.tip,{backgroundColor:theme.colors.bg}]}><AppText variant="captionBold">Tailor’s tip</AppText><AppText variant="bodyReadable">{active.proTip}</AppText></View>
              <View style={[styles.tip,{backgroundColor:theme.colors.bg}]}><AppText variant="captionBold">Common mistake</AppText><AppText variant="bodyReadable">{active.commonMistake}</AppText></View>
            </ScrollView>
          </View>}
      </Animated.View>
    </View>
  );
}
const styles = StyleSheet.create({
  root:{flex:1,minHeight:0},
  stage:{flex:1,minHeight:0,paddingHorizontal:8,paddingBottom:4},
  diagramHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6},
  segment:{flexDirection:'row',alignItems:'center',borderRadius:10,padding:2,gap:2},
  segmentButton:{borderRadius:8,minHeight:38,justifyContent:'center',alignItems:'center',paddingHorizontal:9},
  bodyDiagram:{flex:1,minHeight:0,width:'100%',alignItems:'center',justifyContent:'center'},
  caption:{alignItems:'center',justifyContent:'center',padding:3,borderRadius:8},
  panel:{minHeight:0,overflow:'hidden',borderTopLeftRadius:18,borderTopRightRadius:18,paddingHorizontal:8},
  handle:{minHeight:34,justifyContent:'center',alignItems:'center',flexDirection:'row',gap:8},
  grab:{width:32,height:4,borderRadius:99,opacity:0.5},
  tabs:{marginBottom:4},
  tab:{flex:1,minHeight:38},
  finder:{flex:1,minHeight:0,gap:3},
  search:{height:40,borderRadius:10,borderWidth:1,paddingHorizontal:10,fontSize:16},
  regionBar:{height:41},
  chips:{alignItems:'center',gap:4,paddingBottom:3},
  chip:{borderRadius:99,paddingHorizontal:10,minHeight:35,justifyContent:'center'},
  listTitle:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  scroll:{flex:1,minHeight:0},
  listContent:{paddingBottom:8,gap:2},
  group:{paddingVertical:5,paddingHorizontal:4},
  point:{minHeight:42,borderRadius:8,paddingHorizontal:8,paddingVertical:6,flexDirection:'row',alignItems:'center',gap:8},
  pointText:{flex:1},
  guide:{flex:1,minHeight:0},
  guideHeader:{gap:3,paddingHorizontal:3,paddingBottom:5},
  range:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:8,borderRadius:8},
  instructions:{paddingVertical:6,paddingBottom:12,gap:8},
  step:{flexDirection:'row',alignItems:'flex-start',gap:7,padding:8,borderRadius:8},
  tip:{padding:8,borderRadius:8,gap:4},
});
