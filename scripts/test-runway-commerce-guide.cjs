const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),React=require('react');
const {act,create}=require('react-test-renderer');
const {createScriptRequire}=require('./helpers/mobile-script-require');
global.IS_REACT_ACT_ENVIRONMENT=true;
global.requestAnimationFrame=callback=>setTimeout(callback,0);
global.cancelAnimationFrame=clearTimeout;
let hardwareBack;
const root=path.resolve(__dirname,'..');
let environment='sit',values=new Map(),pending=[],defer=false;
const accountClaims = new Set();
const claimCalls = [];
const claimRunwayGuide = async actor => { claimCalls.push(actor); const claimed = !accountClaims.has(actor); accountClaims.add(actor); return { seen:true, claimed }; };
const storage={getItem:key=>defer?new Promise(resolve=>pending.push({key,resolve})):Promise.resolve(values.get(key)??null),setItem:async(key,value)=>{values.set(key,value)}};
const fixture=createScriptRequire({repoRoot:root,globals:{requestAnimationFrame:global.requestAnimationFrame,cancelAnimationFrame:global.cancelAnimationFrame},mocks:{
 react:React,'expo-router':{useFocusEffect:effect=>React.useEffect(effect,[effect])},
 '@react-native-async-storage/async-storage':{__esModule:true,default:storage},
 'react-native':{View:'View',StyleSheet:{create:x=>x,absoluteFillObject:{position:'absolute',top:0,left:0,right:0,bottom:0},absoluteFill:{position:'absolute'}},useWindowDimensions:()=>({width:360,height:700}),BackHandler:{addEventListener:(_event,callback)=>{hardwareBack=callback;return {remove:()=>{hardwareBack=null;}}}}},
 '@/src/api/httpClient':{getApiEnvironmentKey:()=>environment},
 '@/src/api/RunwayGuideApi':{claimRunwayGuide},
 '@/src/theme/ThemeProvider':{useTheme:()=>({theme:{colors:{runwayStage:'#fff',primary:'#8000ff'}}})},
 '@/components/ui/AppText':{AppText:'Text'},'@/components/ui/QuickPressable':{QuickPressable:'Pressable'},
}});
const {buildRunwayMessageTarget,runwayPairedAction}=fixture('@/src/features/feed/utils/runwayCommerceActions');
const {useRunwayGuide,runwayGuideKey,guideTargetRect,RunwayGuide}=fixture('@/src/features/feed/components/RunwayGuide');
const buyer={id:'buyer',type:'REGULAR',role:'User',username:'buyer'};
const item={collectionId:'design-1',collectionTitle:'Silk dress',brandId:'brand-id',username:'seller',viewerState:{canBag:true}};
const asPlain=x=>JSON.parse(JSON.stringify(x));
assert.deepEqual(asPlain(runwayPairedAction(buyer,'authenticated',item,true)),{bag:true,message:true});
assert.deepEqual(asPlain(runwayPairedAction(buyer,'authenticated',item,false)),{bag:false,message:false});
assert.deepEqual(asPlain(runwayPairedAction(null,'unauthenticated',item,true)),{bag:false,message:true});
assert.deepEqual(asPlain(runwayPairedAction({...buyer,role:'Admin'},'authenticated',item,true)),{bag:false,message:false});
assert.deepEqual(asPlain(runwayPairedAction({...buyer,username:'seller'},'authenticated',item,true)),{bag:false,message:false});
assert.deepEqual(asPlain(runwayPairedAction({...buyer,type:'BRAND',activeBrandId:'brand-id'},'authenticated',item,true)),{bag:false,message:false});
assert.equal(buildRunwayMessageTarget(buyer,'authenticated',{...item,brandId:''}),null);
assert.deepEqual(asPlain(buildRunwayMessageTarget(buyer,'authenticated',item)),{pathname:'/messages/[threadId]',params:{threadId:'resolve',brandId:'brand-id',refKind:'DESIGN',refId:'design-1',refTitle:'Silk dress'}});
const rootRect={x:10,y:20,width:360,height:700};
assert.deepEqual(asPlain(guideTargetRect(0,rootRect,rootRect)),{x:54,y:140,width:252,height:420});
assert.deepEqual(asPlain(guideTargetRect(1,{x:330,y:650,width:40,height:50},rootRect)),{x:316,y:626,width:44,height:58});
assert.equal(guideTargetRect(2,{x:400,y:200,width:40,height:40},rootRect),null);
let state;function Host({actor}){ state=useRunwayGuide(actor);return null; }
(async()=>{
 let screen;await act(async()=>{screen=create(React.createElement(Host,{actor:'buyer'}))});
 assert.equal(state.visible,true);await act(async()=>state.dismiss());assert.equal(state.visible,false);assert.equal(values.get(runwayGuideKey('sit','buyer')),'seen');
 assert.equal(state.replay,undefined,'guide is not manually replayable');
 await act(async()=>screen.update(React.createElement(Host,{actor:'guest'})));assert.equal(state.visible,true);
 await act(async()=>state.dismiss());assert.equal(values.get(runwayGuideKey('sit','guest')),'seen');
 await act(async()=>screen.update(React.createElement(Host,{actor:'actor-b'})));assert.equal(state.visible,true);
 await act(async()=>state.dismiss());assert.equal(values.get(runwayGuideKey('sit','actor-b')),'seen');
 await act(async()=>screen.update(React.createElement(Host,{actor:'buyer'})));assert.equal(state.visible,false);
 defer=true;await act(async()=>screen.update(React.createElement(Host,{actor:'actor-c'})));assert.equal(state.visible,false);
 await act(async()=>screen.update(React.createElement(Host,{actor:null})));await act(async()=>pending[0].resolve(null));assert.equal(state.visible,false,'stale actor read cannot open guide');
 await act(async()=>screen.unmount());defer=false;assert.notEqual(runwayGuideKey('sit','buyer'),runwayGuideKey('test','buyer'));
 await act(async()=>{screen=create(React.createElement(Host,{actor:'guest'}))});
 assert.equal(state.visible,false,'guest guide stays dismissed on revisits');
 assert.equal(claimCalls.includes('guest'),false,'guest does not contact the account API');
 await act(async()=>screen.unmount());
 accountClaims.add('other-device');
 await act(async()=>{screen=create(React.createElement(Host,{actor:'other-device'}))});
 assert.equal(state.visible,false,'account guide claimed on another device is not repeated');
 await act(async()=>screen.unmount());
 values.set(runwayGuideKey('sit','legacy-local'),'seen');
 await act(async()=>{screen=create(React.createElement(Host,{actor:'legacy-local'}))});
 assert.equal(state.visible,false,'legacy actor marker is migrated silently'); assert(accountClaims.has('legacy-local'));
 await act(async()=>screen.unmount());
 let closed=0, overlay;
 await act(async()=>{overlay=create(React.createElement(RunwayGuide,{onDismiss:()=>{closed++},targetRevision:'test',targetForStep:()=>null}));});
 const control=label=>overlay.root.findByProps({accessibilityLabel:label});
 assert.equal(overlay.root.findByProps({pointerEvents:'box-none'}).props.style.position,'absolute');
 await act(async()=>control('Next Runway guide step').props.onPress());
 assert(overlay.root.findAll(node=>Array.isArray(node.props.children) && node.props.children.join('')==='2/3 · Join the conversation').length>0);
 await act(async()=>control('Next Runway guide step').props.onPress());
 assert(overlay.root.findAll(node=>Array.isArray(node.props.children) && node.props.children.join('')==='3/3 · Connect with a brand').length>0);
 await act(async()=>control('Previous Runway guide step').props.onPress());
 assert(overlay.root.findAll(node=>Array.isArray(node.props.children) && node.props.children.join('')==='2/3 · Join the conversation').length>0);
 await act(async()=>{assert.equal(hardwareBack(),true)});
 assert.equal(closed,1);
 await act(async()=>overlay.unmount());
 assert.equal(hardwareBack,null);

 const screenSource=fs.readFileSync(path.join(root,'src/features/feed/components/RunwayFeedScreen.tsx'),'utf8');
 assert.match(screenSource,/canBag && !pairedBag/);assert.match(screenSource,/active && !ordersOff/);assert.match(screenSource,/!reduceMotion && active/);assert.match(screenSource,/pairedBagButton: \{ flex:3/);assert.match(screenSource,/pairedMessageButton: \{ flex:2/);
 assert.match(screenSource,/onOpenComments=\{openCommentsSheet\}/);
 assert.match(screenSource,/targetForStep=\{guideTarget\}/);
 assert.doesNotMatch(screenSource,/guide\.replay|accessibilityLabel="Runway guide"/);
 assert.match(screenSource,/guideCommentRef=\{guide.visible&&isCommercePageActive/);
 const guideSource=fs.readFileSync(path.join(root,'src/features/feed/components/RunwayGuide.tsx'),'utf8');
 assert.match(guideSource,/overlay:\{position:"absolute",top:0,left:0,right:0,bottom:0/);
 assert.match(guideSource,/measureInWindow/);
 const slide=fs.readFileSync(path.join(root,'src/features/feed/components/FeedMediaSlide.tsx'),'utf8');
 assert.match(slide,/viewportWidth-8/);assert.match(slide,/viewportHeight-8/);assert.match(slide,/mediaFrame: \{ borderRadius:10/);
 console.log('PASS scoped guide dismissal/guest persistence/stale actor, message role/self exact route, paired bag pulse and contained media geometry');
})().catch(error=>{console.error(error);process.exitCode=1});
