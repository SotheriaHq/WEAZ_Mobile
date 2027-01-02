const assert = require('node:assert/strict');
const path = require('node:path');
const React = require('react');
const {act, create} = require('react-test-renderer');
const {createScriptRequire} = require('./helpers/mobile-script-require');
global.IS_REACT_ACT_ENVIRONMENT = true;

const root = path.resolve(__dirname, '..');
const offsets = new WeakMap(), finalOffsets = [], timings = [], analytics = [], rafs = [];
const frame = callback => { rafs.push(callback); return rafs.length; };
const valueFor = ref => { if (!offsets.has(ref)) offsets.set(ref, {value:0}); return offsets.get(ref); };
const scrollTo = (ref, x, y, animated) => {
  assert.equal(y, 0); assert.equal(animated, false);
  valueFor(ref).value = x; finalOffsets.push(x);
};
const ScrollView = React.forwardRef(function FixtureScrollView(props, ref) {
  React.useImperativeHandle(ref, () => ({scrollTo: ({x,y,animated}) => scrollTo(ref,x,y,animated)}), [ref]);
  return React.createElement('ScrollView', props, props.children);
});
function pan() {
  const handlers = {};
  const gesture = {handlers};
  for (const key of ['enabled','maxPointers','manualActivation','onTouchesDown','onTouchesMove','onStart','onUpdate','onEnd','onFinalize']) {
    gesture[key] = argument => { handlers[key] = argument; return gesture; };
  }
  return gesture;
}
const fixture = createScriptRequire({repoRoot:root, globals:{__DEV__:false,requestAnimationFrame:frame}, mocks:{
  react:React,
  'react-native':{
    Animated:{View:'AnimatedView'}, Pressable:'Pressable', ScrollView, View:'View',
    StyleSheet:{create:x=>x,absoluteFill:{position:'absolute',top:0,left:0,right:0,bottom:0}},
    useWindowDimensions:()=>({width:320,height:700}),
    AccessibilityInfo:{}, Platform:{OS:'android'},
  },
  'react-native-gesture-handler':{Gesture:{Pan:pan},GestureDetector:'GestureDetector'},
  'react-native-reanimated':{
    useAnimatedRef:()=>React.useRef(null), useScrollOffset:valueFor,
    useSharedValue:initial=>React.useRef({value:initial}).current,
    useAnimatedReaction:()=>{}, cancelAnimation:()=>{}, Easing:{out:()=>'cubic',cubic:'cubic'},
    runOnJS:fn=>fn,runOnUI:fn=>fn,scrollTo,
    withTiming:(target,config,done)=>{timings.push({target,config,done});return target;},
  },
  '@/src/theme/ThemeProvider':{useTheme:()=>({theme:{colors:{runwayStage:'#222',textInverse:'#fff'}}})},
  '@/src/hooks/useResolvedImageUri':{isUsableImageHttpUrl:()=>false,prefetchResolvedImageAsset:async()=>{}},
  '@/src/features/feed/media/feedImageSourcePolicy':{resolveFeedImagePrefetchTarget:()=>({src:null})},
  '@/src/features/feed/media/mediaCache':{prefetchFeedImage:async()=>false},
  '@/src/analytics/mobileAnalytics':{trackMobileEvent:(event,payload)=>analytics.push({event,payload})},
  '@/src/features/feed/utils/feedDiagnostics':{feedMediaDevLog:()=>{},scrollDevLog:()=>{}},
  '@/src/features/feed/components/FeedMediaSlide':{FeedMediaSlide:'FeedMediaSlide'},
}});
const {FeedMediaCarousel} = fixture('@/src/features/feed/components/FeedMediaCarousel');
const {runwaySnapDuration} = fixture('@/src/features/feed/utils/runwayPagerPhysics');
const media = prefix => Array.from({length:6},(_,i)=>({id:prefix+'-'+i,collectionId:prefix,url:'https://example.invalid/'+prefix+'-'+i+'.jpg'}));
const changed = [];
const onActiveIndexChange = index => changed.push(index);
const props = {collectionId:'first',mediaItems:media('first'),pageHeight:700,isActive:true,nativePagingFallback:false,reduceMotion:true,onActiveIndexChange};
const flushFrames = async () => { await act(async()=>{while(rafs.length)rafs.shift()();}); };
const finishTimings = async () => { await act(async()=>{while(timings.length)timings.shift().done(true);}); };
let mounted;
function buttons() { return mounted.root.findAllByType('Pressable'); }
function selected() { return buttons().map((x,index)=>x.props.accessibilityState.selected?index:-1).filter(x=>x>=0); }
function gesture() { return mounted.root.findByType('GestureDetector').props.gesture.handlers; }
async function tap(index) { await act(async()=>buttons()[index].props.onPress()); }
const last = () => finalOffsets.at(-1);
(async()=>{
  await act(async()=>{mounted=create(React.createElement(FeedMediaCarousel,props));});
  await flushFrames();
  assert.deepEqual(selected(),[0]);
  assert.equal(finalOffsets.length,0,'newly windowed default angle never performs a redundant mount scroll');
  const beforeCurrentTap=finalOffsets.length;await tap(0);await finishTimings();assert.equal(finalOffsets.length,beforeCurrentTap);
  let targets=buttons();assert.equal(targets.length,6);
  assert.equal(targets.every(x=>x.props.accessibilityRole==='button'&&x.props.accessible===true),true);
  assert.deepEqual(targets.map(x=>x.props.accessibilityLabel),Array.from({length:6},(_,i)=>'View image '+(i+1)+' of 6'));
  assert.equal(targets.every(x=>x.props.style.width===44&&x.props.style.height===44),true);
  assert.ok(targets.reduce((sum,x)=>sum+x.props.style.width,0)<=320,'six disjoint targets fit narrow 320pt row');
  const row = mounted.root.findByType('AnimatedView');
  assert.equal(row.props.pointerEvents,'box-none'); assert.equal(row.props.style.bottom,95);
  assert.equal(row.props.style.flexDirection,'row');
  const oldCallbacks=changed.length, oldEvents=analytics.length;
  await tap(2);
  assert.equal(timings.length,1);
  assert.equal(timings[0].config.duration,runwaySnapDuration(640,0,320,true));
  await finishTimings();
  assert.deepEqual(selected(),[2]);assert.equal(last(),640);
  assert.equal(changed.length,oldCallbacks+1);assert.equal(changed.at(-1),2);
  assert.equal(analytics.length,oldEvents,'dot is not misreported as a physical swipe');
  assert.equal(buttons()[2].findByType('View').props.style[1].width,18);
  assert.equal(buttons()[0].findByType('View').props.style[1].width,6);
  await tap(0);await finishTimings();assert.deepEqual(selected(),[0]);assert.equal(last(),0);
  // Same exact angle/offset by direct tap and actual mounted swipe gesture callbacks.
  await tap(1);await finishTimings();assert.deepEqual(selected(),[1]);const direct=last();
  await tap(0);await finishTimings();assert.equal(last(),0);
  let swipe=gesture();
  await act(async()=>{
    swipe.onStart({translationX:0,translationY:0});
    swipe.onUpdate({translationX:-240,translationY:0});
    swipe.onEnd({translationX:-240,translationY:0,velocityX:-700,velocityY:0},true);
  });
  await finishTimings();
  assert.deepEqual(selected(),[1]);assert.equal(last(),direct);assert.equal(last(),320);
  assert.equal(analytics.at(-1).event,'media_angle_swiped');
  // A stale old rendered dot must not select another collection's media.
  const stalePress=buttons()[4].props.onPress;
  await act(async()=>mounted.update(React.createElement(FeedMediaCarousel,{...props,collectionId:'second',mediaItems:media('second')})));
  await flushFrames();assert.deepEqual(selected(),[0]);
  const afterReset=finalOffsets.length, afterResetChanges=changed.length;
  await act(async()=>stalePress());await finishTimings();
  assert.equal(finalOffsets.length,afterReset);assert.equal(changed.length,afterResetChanges);
  // Even a direct navigation already settling is fenced when the media identity changes.
  await tap(5);assert.equal(timings.length,1);
  const thirdProps={...props,collectionId:'third',mediaItems:media('third')};
  await act(async()=>mounted.update(React.createElement(FeedMediaCarousel,thirdProps)));
  await flushFrames();assert.deepEqual(selected(),[0]);
  const afterThirdReset=finalOffsets.length, afterThirdChanges=changed.length;
  await finishTimings();
  assert.equal(finalOffsets.length,afterThirdReset);assert.equal(changed.length,afterThirdChanges);
  assert.deepEqual(selected(),[0]);
  // Active lifecycle is distinct even for the exact same media identity: stale
  // previous active handler and pending movement cannot commit after deactivation.
  const earlierActivePress=buttons()[4].props.onPress;
  await tap(2);assert.equal(timings.length,1);
  await act(async()=>mounted.update(React.createElement(FeedMediaCarousel,{...thirdProps,isActive:false})));
  assert.deepEqual(selected(),[0]);assert.equal(last(),0);
  const afterInactiveRestore=finalOffsets.length, afterInactiveChanges=changed.length;
  await act(async()=>earlierActivePress());await finishTimings();
  assert.equal(finalOffsets.length,afterInactiveRestore);assert.equal(changed.length,afterInactiveChanges);
  assert.deepEqual(selected(),[0]);
  await act(async()=>mounted.update(React.createElement(FeedMediaCarousel,thirdProps)));
  assert.equal(last(),0);assert.deepEqual(selected(),[0]);
  const afterReactivate=finalOffsets.length, afterReactivateChanges=changed.length;
  await act(async()=>earlierActivePress());await finishTimings();
  assert.equal(finalOffsets.length,afterReactivate);assert.equal(changed.length,afterReactivateChanges);
  await tap(1);await finishTimings();assert.deepEqual(selected(),[1]);assert.equal(last(),320);
  // Inactive page controls are inaccessible/disabled, and native paging fallback retains direct selection.
  const fallbackProps={...thirdProps,nativePagingFallback:true};
  await act(async()=>mounted.update(React.createElement(FeedMediaCarousel,{...fallbackProps,isActive:false})));
  assert.ok(buttons().every(x=>x.props.disabled&&x.props.accessible===false));
  const inactiveOffset=finalOffsets.length;await tap(4);await finishTimings();assert.equal(finalOffsets.length,inactiveOffset);
  await act(async()=>mounted.update(React.createElement(FeedMediaCarousel,fallbackProps)));
  await tap(3);await finishTimings();assert.deepEqual(selected(),[3]);assert.equal(last(),960);
  await act(async()=>mounted.unmount());
  console.log('PASS mounted native Runway dot navigator: 44pt disjoint narrow targets, selected state, reduced-motion timing, same swipe offset, stale identity and inactive/accessibility fallback');
})().catch(error=>{console.error(error);process.exitCode=1;});
