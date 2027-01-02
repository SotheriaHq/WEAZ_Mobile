const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ts=require('typescript'),React=require('react'),Renderer=require('react-test-renderer');
const root=path.join(__dirname,'..');
const compile=relative=>ts.transpileModule(fs.readFileSync(path.join(root,relative),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
const load=(relative,imports={})=>{const module={exports:{}};vm.runInNewContext(compile(relative),{module,exports:module.exports,Date,console,setTimeout,clearTimeout,require:name=>{if(name in imports)return imports[name];throw Error(name);}});return module.exports;};
const warm=load('src/features/feed/utils/runwayWarmRefresh.ts');
const physics=load('src/features/feed/utils/runwayPagerPhysics.ts');
const row=(n,revision='old')=>({id:'media-'+n,collectionId:'design-'+n,revision});
const old=Array.from({length:117},(_,i)=>row(i));
const active=old[90];
const fresh=[row(90,'fresh'),row(91,'fresh'),row(200,'fresh'),row(201,'fresh')];
const merged=warm.planWarmRunwayRefresh(old,fresh,90,active.collectionId,'RESTORED');
assert.equal(merged.kind,'merge');assert.equal(merged.index,90);
assert.equal(merged.items[90].revision,'fresh');assert.equal(merged.items[91].revision,'fresh');
assert.deepEqual(Array.from(merged.items.slice(0,117),r=>r.collectionId),old.map(r=>r.collectionId));
assert.equal(merged.items[117].collectionId,'design-200');
const bounded=warm.planWarmRunwayRefresh(old,[row(2,'fresh'),...Array.from({length:20},(_,i)=>row(300+i))],2,'design-2','RESTORED');
assert.equal(bounded.items.length,old.length,'background refresh never grows a long retained list');
assert.equal(bounded.useFreshCursor,false,'discarded fresh tail must not advance the live list cursor');
const missing=warm.planWarmRunwayRefresh(old,[row(89,'fresh'),row(200,'fresh')],90,'design-90','UNAVAILABLE');
assert.equal(missing.kind,'replace');assert(missing.anchorUnavailable);assert(!missing.items.some(r=>r.collectionId==='design-90'));
assert.equal(missing.items[missing.index].collectionId,'design-89');
const unknown=warm.planWarmRunwayRefresh(old,[row(200)],90,'design-90',undefined);
assert.equal(unknown.kind,'hold');assert.equal(unknown.index,90);
const moved=warm.planWarmRunwayRefresh(old,[row(200)],91,'design-90','UNAVAILABLE');
assert.equal(moved.kind,'hold');assert.equal(moved.invalidatedId,'design-90');assert.equal(moved.index,91);
const pull=warm.planWarmRunwayRefresh(old,[row(201)],90,null,undefined,true);
assert.equal(pull.kind,'replace');assert.equal(pull.index,0);
const known=new Map();warm.rememberRunwayEligibility(known,[active],100);
assert.equal(warm.currentRunwayEligibility(known,active.collectionId,100+warm.RUNWAY_LIVE_ELIGIBILITY_MS-1),true);
assert.equal(warm.currentRunwayEligibility(known,active.collectionId,100+warm.RUNWAY_LIVE_ELIGIBILITY_MS),false);
warm.pruneRunwayEligibility(known,missing.items);assert.equal(known.has(active.collectionId),false);
known.clear();assert.equal(warm.currentRunwayEligibility(known,'design-90',100),false,'scope/logout removes live eligibility');
// A deterministic one-shot expiry, without an unrelated React render.
let fakeNow=100,scheduled=null,delay=-1,expiredIds=[],expiryRenders=0;
warm.rememberRunwayEligibility(known,[active],fakeNow);
const dispose=warm.scheduleRunwayEligibilityExpiry(known,ids=>{expiredIds=Array.from(ids);expiryRenders++;},()=>fakeNow,(cb,ms)=>{scheduled=cb;delay=ms;return 1;},()=>{});
assert.equal(delay,warm.RUNWAY_LIVE_ELIGIBILITY_MS);fakeNow+=delay;
assert.equal(warm.currentRunwayEligibility(known,active.collectionId,fakeNow),false,'action guard denies exact expired receipt before timer callback');
scheduled();assert.deepEqual(expiredIds,[active.collectionId]);assert.equal(expiryRenders,1);
assert.equal(known.has(active.collectionId),false,'expired mounted slot can render neutral without an unrelated update');
warm.rememberRunwayEligibility(known,[row(90,'fresh')],fakeNow);
assert.equal(warm.currentRunwayEligibility(known,active.collectionId,fakeNow),true,'actual fresh payload revalidates');dispose();
// Fresh process with old legacy geometry after conditional durable consume.
// No cold open can request the consumed anchor, even after an empty response
// and process death before the metadata cache is rewritten.
assert.equal(warm.chooseRunwayRequestAnchor({pull:false,bootstrap:true,checkpointAnchor:'design-90',activeAnchor:'legacy-design'}),'design-90');
for(let reopen=0;reopen<2;reopen++){
  assert.equal(warm.chooseRunwayRequestAnchor({pull:false,bootstrap:true,checkpointAnchor:null,activeAnchor:'design-90'}),null);
  const empty=warm.planWarmRunwayRefresh([],[],0,null,undefined);
  assert.equal(empty.kind,'replace');assert.equal(empty.items.length,0);
}
assert.equal(warm.chooseRunwayRequestAnchor({pull:false,bootstrap:false,checkpointAnchor:null,activeAnchor:'design-90'}),'design-90');
assert.equal(warm.chooseRunwayRequestAnchor({pull:true,bootstrap:false,checkpointAnchor:'design-90',activeAnchor:'design-90'}),null);
const retryFence=warm.createRunwayActiveRetryFence();
assert.equal(retryFence.claim(active,false,true),'queued');
assert.equal(retryFence.take(active,false,true),false);
assert.equal(retryFence.take(active,false,false),true);
assert.equal(retryFence.claim(active,false,false),'none','network failure on same inert receipt cannot loop');
assert.equal(retryFence.take(active,false,false),false);
const newer=row(90,'fresh');
assert.equal(retryFence.claim(newer,true,false),'none');
assert.equal(retryFence.claim(newer,false,false),'start','later expiry of genuinely fresh receipt gets one focused revalidation');
assert.equal(retryFence.claim(newer,false,false),'none');
retryFence.reset();assert.equal(retryFence.claim(active,false,true),'queued');assert.equal(retryFence.take(newer,false,false),false,'changed active row discards old pending');
assert.equal(retryFence.claim(newer,false,false),'start');assert.equal(retryFence.claim(active,false,false),'none','A→B→A cannot re-auto the exact failed A receipt');
retryFence.reset();assert.equal(retryFence.claim(active,false,false,false),'none','hidden or background must not claim');assert.equal(retryFence.claim(active,false,true,true),'queued');assert.equal(retryFence.take(active,false,false,false),false,'hidden cannot consume queued request');assert.equal(retryFence.take(active,false,false,true),true,'actual foreground resumes queued request');
assert.equal(warm.shouldShowRunwayGlobalError('network',true,117),false);
assert.equal(warm.shouldShowRunwayGlobalError('network',false,117),true);
assert.equal(warm.canUseRunwayPagination('scope',null,'scope','legacy-cursor',true),false);
assert.equal(warm.canUseRunwayPagination('scope','scope','scope','fresh-cursor',true),true);
assert.equal(warm.canUseRunwayPagination('scope','scope','oldscope','fresh-cursor',true),false);
const key=warm.runwayMotionIdentity('viewer-scope',700,0);
assert.equal(warm.runwayMotionIdentity('viewer-scope',700,0),key);
assert.notEqual(warm.runwayMotionIdentity('other-scope',700,0),key);
assert.notEqual(warm.runwayMotionIdentity('viewer-scope',720,0),key);
assert.notEqual(warm.runwayMotionIdentity('viewer-scope',700,1),key,'explicit replacement fences old callbacks');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
async function mounted(){
  // Actual vertical/horizontal shared prefetch admission uses the same scoped
  // cache key as display, at most two speculative loads, and no stale queue.
  let epoch=1,env='sit',calls=[];
  const {prefetchFeedImage}=load('src/features/feed/media/mediaCache.ts',{
    '@/src/api/httpClient':{getApiEnvironmentKey:()=>env},
    '@/src/utils/mediaUrlSession':{getMediaSessionEpoch:()=>epoch},
    '@/src/hooks/useResolvedImageUri':{isUsableImageHttpUrl:()=>true,prefetchResolvedImageAsset:args=>new Promise(resolve=>calls.push({args,resolve}))},
    '@/src/features/feed/utils/feedDiagnostics':{prefetchDevLog:()=>{}},
  });
  const media=n=>({src:'https://example.invalid/'+n,cacheKey:'tier-'+n,fileId:'file-'+n});
  const a=prefetchFeedImage(media(1)),b=prefetchFeedImage(media(2));
  assert.equal(calls.length,2);
  assert.equal(await prefetchFeedImage(media(3)),false,'busy speculative budget does not enqueue');
  assert.equal(await prefetchFeedImage(media(1)),false,'same tier and scope deduplicated');
  assert.equal(calls[0].args.cacheKey,JSON.stringify([JSON.stringify([epoch,env]),'tier-1']));
  assert.equal(calls.every(({args})=>args.allowSignedFallback===false),true,'the shared prefetch never authorizes private URL signing');
  calls[0].resolve(true);calls[1].resolve(true);await Promise.all([a,b]);
  assert.equal(await prefetchFeedImage(media(1)),false,'fresh completed key is reused');
  epoch=2;
  const c=prefetchFeedImage(media(1));assert.equal(calls.length,3,'new actor epoch has a distinct prefetch');
  calls[2].resolve(true);await c;

  // The production RunwayFeedScreen uses this actual mounted authority hook.
  // No source-text-only pass: observe rendered placeholder and real captured
  // onPress closures across a same-ID replacement, expiry, and scope change.
  const {useRunwayReceiptAuthority,useRunwayBootstrap}=load('src/features/feed/hooks/useRunwayReceiptAuthority.ts',{'react':React,'../utils/runwayWarmRefresh':warm});
  // Actual screen bootstrap hook: no hidden/unready/stale request, one
  // focused bootstrap per exact scope despite changed callbacks or focus.
  const scopeA={},scopeB={};let bootstrapCalls=0,actualLive=false,actualScope=scopeA;
  function BootstrapHost({scope=scopeA,ready=true,route=true,app=true,callbackVersion=0}){
    useRunwayBootstrap({scope,ready,foreground:route&&app,current:()=>actualLive&&actualScope===scope,start:()=>{void callbackVersion;bootstrapCalls++;}});
    return null;
  }
  let bootstrapTree;
  await Renderer.act(async()=>{bootstrapTree=Renderer.create(React.createElement(BootstrapHost,{ready:false,route:false,app:false}));});
  assert.equal(bootstrapCalls,0);
  actualLive=true;
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{ready:false})));
  assert.equal(bootstrapCalls,0,'checkpoint/auth not ready');
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{route:false})));
  assert.equal(bootstrapCalls,0,'navigation blur cannot fetch');
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{app:false})));
  assert.equal(bootstrapCalls,0,'background cannot fetch');
  actualLive=false;
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{})));
  assert.equal(bootstrapCalls,0,'live focus/actor gate checked before request');
  actualLive=true;
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{callbackVersion:1})));
  assert.equal(bootstrapCalls,1,'one actual first bootstrap');
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{route:false,callbackVersion:2})));
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{app:false,callbackVersion:3})));
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{callbackVersion:4})));
  assert.equal(bootstrapCalls,1,'blur/refocus/callback changes never duplicate bootstrap');
  actualScope=scopeB;
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{scope:scopeB,route:false})));
  assert.equal(bootstrapCalls,1,'new scope hidden still no fetch');
  await Renderer.act(async()=>bootstrapTree.update(React.createElement(BootstrapHost,{scope:scopeB})));
  assert.equal(bootstrapCalls,2,'new current scope independently bootstraps once');
  await Renderer.act(async()=>bootstrapTree.unmount());
  let rows=[row(90,'old')],map=new Map(),scope='actor-A:env-A',clock=1000,timerCallback=null,actionCount=0,expiredCount=0;
  const timers={clock:()=>clock,schedule:(fn)=>{timerCallback=fn;return 1;},cancel:()=>{}};
  const getRows=()=>rows;
  const scoped=scopeKey=>()=>scope===scopeKey;
  let current=scoped(scope);
  const expired=ids=>{expiredCount+=ids.length;};
  function ReceiptHost({revision=0}){
    const {canAct}=useRunwayReceiptAuthority({current,getRows,known:map,ready:true,committedRows:rows,committedRevision:revision,onExpired:expired,timers});
    const receipt=rows[0];
    return React.createElement('ReceiptCell',{testID:canAct(receipt)?'live':'inert',onPress:()=>{if(canAct(receipt))actionCount++;}});
  }
  warm.rememberRunwayEligibility(map,rows,clock);
  let receiptTree;
  await Renderer.act(async()=>{receiptTree=Renderer.create(React.createElement(ReceiptHost,{}));});
  const oldPress=receiptTree.root.findByType('ReceiptCell').props.onPress;
  oldPress();assert.equal(actionCount,1);
  rows=[row(90,'fresh')];warm.rememberRunwayEligibility(map,rows,clock);
  await Renderer.act(async()=>receiptTree.update(React.createElement(ReceiptHost,{revision:1})));
  oldPress();assert.equal(actionCount,1,'same-ID old mounted action receipt denied');
  const freshPress=receiptTree.root.findByType('ReceiptCell').props.onPress;
  freshPress();assert.equal(actionCount,2);
  clock+=warm.RUNWAY_LIVE_ELIGIBILITY_MS;freshPress();assert.equal(actionCount,2,'expired action blocked before timer render');
  await Renderer.act(async()=>timerCallback());
  assert.equal(receiptTree.root.findByType('ReceiptCell').props.testID,'inert');assert.equal(expiredCount,1);
  rows=[row(90,'new')];warm.rememberRunwayEligibility(map,rows,clock);
  await Renderer.act(async()=>receiptTree.update(React.createElement(ReceiptHost,{revision:2})));
  assert.equal(receiptTree.root.findByType('ReceiptCell').props.testID,'live');
  const previousScopePress=receiptTree.root.findByType('ReceiptCell').props.onPress;
  scope='actor-A:env-B';current=scoped(scope);
  previousScopePress();assert.equal(actionCount,2,'old environment callback denied before new render');
  await Renderer.act(async()=>receiptTree.unmount());
  const {RunwayFeedList}=load('src/features/feed/components/RunwayFeedList.tsx',{
    react:React,'react-native':{FlatList:'FlatList',Animated:{createAnimatedComponent:x=>x}},
    '@/src/perf/commitCost':{useCommitCost:()=>{}},
  });
  let tree;
  const makeEntries=items=>items.map((item,realIndex)=>({item,realIndex,listKey:item.collectionId,isGhost:false}));
  await Renderer.act(async()=>{tree=Renderer.create(React.createElement(RunwayFeedList,{data:makeEntries(old),resumeIndex:90}));});
  assert.equal(tree.root.findByType('FlatList').props.initialScrollIndex,90);
  await Renderer.act(async()=>tree.update(React.createElement(RunwayFeedList,{data:makeEntries(merged.items),resumeIndex:91})));
  assert.equal(tree.root.findByType('FlatList').props.initialScrollIndex,90,'same mounted list never reissues its launch anchor on settle/append');
  await Renderer.act(async()=>tree.unmount());
  // A real mounted effect uses the same one-receipt retry fence; focus/AppState
  // are discrete inputs, never an interval. Hidden rows do not start transport.
  let requestCount=0;
  function RetryHost({receipt=active,nav=true,app=true,busy=false}){
    const fence=React.useMemo(()=>warm.createRunwayActiveRetryFence(),[]);
    React.useEffect(()=>{
      const foreground=nav&&app;
      if(fence.take(receipt,false,busy,foreground)||fence.claim(receipt,false,busy,foreground)==='start')requestCount++;
    },[receipt,nav,app,busy,fence]);
    return null;
  }
  await Renderer.act(async()=>{tree=Renderer.create(React.createElement(RetryHost,{nav:false,app:true}));});
  assert.equal(requestCount,0);
  await Renderer.act(async()=>tree.update(React.createElement(RetryHost,{nav:true,app:false})));
  assert.equal(requestCount,0);
  await Renderer.act(async()=>tree.update(React.createElement(RetryHost,{nav:true,app:true,busy:true})));
  assert.equal(requestCount,0);
  await Renderer.act(async()=>tree.update(React.createElement(RetryHost,{nav:true,app:false,busy:false})));
  assert.equal(requestCount,0,'background does not consume retry');
  await Renderer.act(async()=>tree.update(React.createElement(RetryHost,{nav:true,app:true,busy:false})));
  assert.equal(requestCount,1);
  const other=row(91);
  await Renderer.act(async()=>tree.update(React.createElement(RetryHost,{receipt:other})));
  assert.equal(requestCount,2);
  await Renderer.act(async()=>tree.update(React.createElement(RetryHost,{receipt:active})));
  assert.equal(requestCount,2,'A→B→A exact receipt not repeated');
  await Renderer.act(async()=>tree.unmount());
  // Run the production branch decision with the actual mounted list. An error
  // on a committed inert receipt keeps the same FlatList instance and its
  // mount-only initial index, plus inline retry instead of a global screen.
  function WarmHost({error=null,committed=true,resumeIndex=90}){
    if(warm.shouldShowRunwayGlobalError(error,committed,old.length))return React.createElement('GlobalError');
    return React.createElement(RunwayFeedList,{key:'same-feed',data:makeEntries(old),resumeIndex,renderItem:()=>React.createElement('InlineRetry',{accessibilityRole:'button'})});
  }
  await Renderer.act(async()=>{tree=Renderer.create(React.createElement(WarmHost,{}));});
  const originalList=tree.root.findByType('FlatList');
  await Renderer.act(async()=>tree.update(React.createElement(WarmHost,{error:'network',resumeIndex:91})));
  const retainedList=tree.root.findByType('FlatList');
  assert.equal(retainedList,originalList,'warm error keeps mounted list instance');
  assert.equal(retainedList.props.initialScrollIndex,90,'warm error does not restart list geometry');
  assert.equal(retainedList.props.renderItem().type,'InlineRetry');
  await Renderer.act(async()=>tree.update(React.createElement(WarmHost,{error:'network',committed:false})));
  assert.equal(tree.root.findByType('GlobalError').type,'GlobalError');
  await Renderer.act(async()=>tree.unmount());
  // Actual hook mounted with discrete UI-thread stand-ins. This tests
  // cancellation/identity/settlement, not frame performance on Android.
  let canceled=0,scrolls=0,finish=null,gesture=null,started=0,settled=0,lastSettle=null,deferJs=false;
  const jsQueue=[];
  const scrollRef={current:{}},activityRef={current:null};
  const shared=value=>React.useRef({value}).current;
  const gestureFactory=()=>{const g={};for(const name of ['enabled','maxPointers','manualActivation'])g[name]=()=>g;
    for(const name of ['onTouchesDown','onTouchesMove','onStart','onUpdate','onEnd','onFinalize'])g[name]=fn=>{g[name+'Fn']=fn;return g;};return g;};
  const {useRunwayPagerGesture}=load('src/features/feed/hooks/useRunwayPagerGesture.ts',{
    react:React,'react-native':{AccessibilityInfo:{},Platform:{OS:'android'}},
    'react-native-gesture-handler':{Gesture:{Pan:gestureFactory}},
    'react-native-reanimated':{cancelAnimation:()=>canceled++,Easing:{out:x=>x,cubic:'cubic'},runOnJS:fn=>(...args)=>{if(deferJs)jsQueue.push(()=>fn(...args));else fn(...args);},runOnUI:fn=>fn,scrollTo:()=>scrolls++,useAnimatedReaction:()=>{},useScrollOffset:()=>shared(0),useSharedValue:shared,withTiming:(target,options,cb)=>{finish=cb;return target;}},
    '@/src/features/feed/utils/runwayPagerPhysics':physics,
  });
  function Harness({scope='viewer-scope',height=700,count=117,epoch=0}){
    gesture=useRunwayPagerGesture({axis:'vertical',scrollRef,pageSize:height,count,identity:warm.runwayMotionIdentity(scope,height,epoch),enabled:true,reduceMotion:false,activityRef,onStart:()=>started++,onSettled:result=>{settled++;lastSettle=result}});
    return null;
  }
  await Renderer.act(async()=>{tree=Renderer.create(React.createElement(Harness,{}));});
  gesture.onStartFn({translationY:0});gesture.onUpdateFn({translationY:-400});
  assert.equal(activityRef.current(),true,'UI drag is visible before any async structural paint');
  const during=canceled;
  await Renderer.act(async()=>tree.update(React.createElement(Harness,{count:119})));
  assert.equal(canceled,during,'same scope tail append cannot cancel actual mounted gesture');
  gesture.onEndFn({translationY:-400,velocityY:-200},true);
  assert.equal(activityRef.current(),true,'snap animation remains active until settled callback');
  const firstFinish=finish;
  await Renderer.act(async()=>tree.update(React.createElement(Harness,{count:119})));
  assert.equal(canceled,during,'payload-only re-render cannot cancel snap');
  firstFinish(true);
  assert.equal(settled,1);assert.equal(activityRef.current(),false);assert.equal(scrolls,1);
  gesture.onStartFn({translationY:0});gesture.onUpdateFn({translationY:-400});gesture.onEndFn({translationY:-400,velocityY:-200},true);
  const obsolete=finish,prior=canceled;
  await Renderer.act(async()=>tree.update(React.createElement(Harness,{height:720,count:119})));
  assert(canceled>prior,'real changed geometry invalidates previous snap');
  obsolete(true);assert.equal(settled,1);assert.equal(scrolls,1);
  gesture.onStartFn({translationY:0});gesture.onUpdateFn({translationY:-400});gesture.onEndFn({translationY:-400,velocityY:-200},true);
  const stale=finish;
  await Renderer.act(async()=>tree.update(React.createElement(Harness,{scope:'other-scope',height:720,count:119})));
  stale(true);assert.equal(settled,1);assert.equal(scrolls,1,'old viewer/scope callback cannot scroll');
  // Native completion queued on JS before an immediately newer gesture: the
  // old ticket must never persist a page or clear the new motion state.
  deferJs=true;
  gesture.onStartFn({translationY:0});gesture.onUpdateFn({translationY:-400});gesture.onEndFn({translationY:-400,velocityY:-200},true);
  finish(true); // queues obsolete settle while JS is busy
  gesture.onStartFn({translationY:0});gesture.onUpdateFn({translationY:-400});
  for(const work of jsQueue.splice(0))work();
  assert.equal(settled,1,'obsolete already-completed native ticket cannot settle into newer drag');
  assert.equal(activityRef.current(),true);
  gesture.onEndFn({translationY:-400,velocityY:-2500},true);finish(true);
  for(const work of jsQueue.splice(0))work();
  assert.equal(settled,2);assert.equal(lastSettle.index,2,'actual mounted vertical release targets two contiguous pages');
  assert.equal(activityRef.current(),false);
  deferJs=false;
  await Renderer.act(async()=>tree.unmount());assert.equal(activityRef.current,null);
  console.log('Runway warm refresh: stable deep anchor, bounded append, actual mounted list/gesture, scope invalidation and no stale eligibility');
}
mounted().catch(error=>{console.error(error);process.exit(1);});
