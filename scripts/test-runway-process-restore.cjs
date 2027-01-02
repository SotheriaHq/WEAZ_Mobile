/* Cold process-recreation and static splash fallback, no device claims. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const Renderer = require('react-test-renderer');
const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const compile = relative => ts.transpileModule(read(relative), { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
  jsx: ts.JsxEmit.React, esModuleInterop: true,
}}).outputText;
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const item = n => ({
  id: id(n + 1000), collectionId: id(n), collectionTitle: 'Public design ' + n,
  entityType: 'DESIGN', brandId: id(999), tags: [],
  viewerState: { isPatched: true, canBag: true, privateMeasurement: 'NEVER_DISK' },
  primaryMedia: { id: id(n+2000), fileId: 'PRIVATE_FILE_ID', status: 'READY',
    displayUrl: 'https://public-media.example/object?sig=CAPABILITY', width: 960, height: 1280 },
  media: { fileId: 'PRIVATE_FILE_ID', url: 'https://example.test/object?token=CAPABILITY' },
  arbitraryPrivateField: 'NEVER_DISK',
});
const disk = new Map();
const storage = {
  getAllKeys: async () => [...disk.keys()],
  getItem: async key => disk.get(key) ?? null,
  setItem: async (key, value) => { disk.set(key, value); },
  removeItem: async key => { disk.delete(key); },
  multiRemove: async keys => { for (const key of keys) disk.delete(key); },
};
function processInstance(environment = 'sit') {
  const modules = new Map();
  function load(relative) {
    if (modules.has(relative)) return modules.get(relative).exports;
    const module = { exports: {} }; modules.set(relative, module);
    vm.runInNewContext(compile(relative), {
      module, exports: module.exports, URL, Date, console, __DEV__: false,
      require: request => {
        if (request === '@react-native-async-storage/async-storage') return {__esModule:true,default:storage};
        if (request === '@/src/api/httpClient') return {getApiEnvironmentKey:()=>environment,getApiSecurityIdentity:()=>null};
        if (request === '@/src/api/MarketApi') return {getMarketFeed: async()=>{throw Error('No live API in unit test');}};
        if (request === '@/src/features/feed/utils/feedDiagnostics') return {feedDevLog:()=>{},feedDevWarn:()=>{}};
        if (request.startsWith('@/src/')) return load(request.slice(2)+'.ts');
        throw Error(request);
      },
    });
    return module.exports;
  }
  return {
    api:load('src/features/feed/api/feedApi.ts'),
    keys:load('src/features/feed/utils/feedKeys.ts'),
    resume:load('src/features/feed/utils/runwayResume.ts'),
  };
}
async function cacheChecks() {
  const first=processInstance();
  const identity=first.keys.buildFeedCacheIdentity({tag:'discover',userId:'actor-a'});
  const many=Array.from({length:117},(_,i)=>({...item(i+1),description:'x'.repeat(5000)}));
  await first.api.writeCachedMarketFeed(identity,{items:many,nextCursor:'SECRET_CURSOR',hasNextPage:true});
  await first.api.persistRunwayPosition(identity,{items:many,nextCursor:'SECRET_CURSOR',hasNextPage:true},id(4));
  const raw=disk.get('wiez.public.feed.v4');
  assert(raw && raw.length<12000,'oversized feed still retains a bounded resume');
  for(const privateValue of ['CAPABILITY','PRIVATE_FILE_ID','NEVER_DISK','SECRET_CURSOR','viewerState','displayUrl']) assert(!raw.includes(privateValue),privateValue);
  // Fresh module graph, same persisted storage: no in-process state carried over.
  const cold=processInstance();
  assert.equal(cold.api.readMemoryCachedMarketFeed(identity),null);
  const restored=await cold.api.readCachedMarketFeed(identity);
  assert.equal(restored.source,'persisted');
  assert.equal(restored.snapshot.items.length,0,'signed media metadata never becomes a READY row');
  assert.equal(restored.snapshot.nextCursor,null);
  assert.equal(restored.snapshot.hasNextPage,false);
  assert.equal(restored.snapshot.resume.anchorCollectionId,id(4));
  assert.equal(cold.resume.resolveRunwayResumeIndex([item(9),item(4),item(2)],restored.snapshot.resume),1);
  assert.equal(cold.resume.resolveRunwayResumeIndex([item(99),item(3),item(5)],restored.snapshot.resume),1);
  assert.equal(cold.resume.resolveRunwayResumeIndex([item(99)],restored.snapshot.resume),0);
  assert.equal(await cold.api.readCachedMarketFeed(cold.keys.buildFeedCacheIdentity({tag:'discover',userId:'actor-b'})),null);
  assert.equal(await cold.api.readCachedMarketFeed(cold.keys.buildFeedCacheIdentity({tag:'explore',userId:'actor-a'})),null);
  const otherEnv=processInstance('production-test');
  assert.equal(await otherEnv.api.readCachedMarketFeed(otherEnv.keys.buildFeedCacheIdentity({tag:'discover',userId:'actor-a'})),null);
  assert.equal(cold.resume.parseRunwayResume({anchorCollectionId:id(4),rows:[{collectionId:id(4),title:'x'.repeat(121)}]}),null);
  const expired=JSON.parse(raw);expired.entries[0].savedAt=Date.now()-25*3600*1000;
  disk.set('wiez.public.feed.v4',JSON.stringify(expired));
  assert.equal(await processInstance().api.readCachedMarketFeed(identity),null);
  disk.set('wiez.public.feed.v4',raw);
  const stale=JSON.parse(raw);stale.entries[0].value.version=2;
  disk.set('wiez.public.feed.v4',JSON.stringify(stale));
  assert.equal(await processInstance().api.readCachedMarketFeed(identity),null);
  disk.set('wiez.public.feed.v4',raw);
  const logout=processInstance();
  const pending=logout.api.readCachedMarketFeed(identity);
  await logout.api.clearCachedMarketFeed();
  assert.equal(await pending,null,'generation fence blocks in-flight restore after logout');
  assert.equal(await processInstance().api.readCachedMarketFeed(identity),null);
}
function settleFenceChecks() {
  const {createRunwaySettleFence,projectRunwayResume,resolveRunwayResumeIndex}=processInstance().resume;
  const oldRows=[item(1),item(2),item(3)], freshRows=[item(3),item(1),item(2)];
  const scope={}, otherScope={};
  const old={scope,key:'same-feed',rows:oldRows,height:700,serial:1};
  const fresh={scope,key:'same-feed',rows:freshRows,height:700,serial:2};
  const foreign={scope:otherScope,key:'different-feed',rows:freshRows,height:700,serial:3};
  const fence=createRunwaySettleFence(true);
  fence.activate(old);
  const zero=projectRunwayResume(oldRows,id(1));
  assert.equal(resolveRunwayResumeIndex(oldRows,zero),0);
  assert.equal(fence.mayScheduleSettledWork(),false,'index-zero restoration suppresses analytics');
  assert.equal(fence.settle(old,true,true,oldRows,false),true,'automatic native settle is permitted but not a gesture');
  assert.equal(fence.mayScheduleSettledWork(),false,'automatic mount settle cannot replay a view/swipe');
  fence.activate(fresh);
  let writes=0;
  const callback=(receipt,rows,live=true,painted=true,realGesture=true)=>{
    if(!fence.settle(receipt,live,painted,rows,realGesture))return;
    writes++; // matches screen: state/offset/analytics writes only after acceptance
  };
  callback(old,oldRows);
  callback(fresh,oldRows); // new receipt with stale painted array
  callback(fresh,freshRows,false);
  callback(fresh,freshRows,true,false);
  assert.equal(writes,0,'old scope/list/row/paint callbacks perform no writes');
  assert.equal(fence.mayScheduleSettledWork(),false,'stale callbacks cannot clear restored analytics suppression');
  const ticket=fence.correction(scope,freshRows,1);
  assert.equal(fence.canCorrect(ticket,fresh,true,true,freshRows,1,false),true);
  assert.equal(fence.canCorrect(ticket,fresh,true,true,freshRows,0,false),false);
  assert.equal(fence.begin(fresh,true,true,freshRows),true);
  assert.equal(fence.canCorrect(ticket,fresh,true,true,freshRows,1,true),false,'gesture blocks old pending correction');
  callback(fresh,freshRows);
  assert.equal(writes,1);
  assert.equal(fence.mayScheduleSettledWork(),true,'only a genuine accepted settle resumes analytics');
  assert.equal(fence.canCorrect(ticket,fresh,true,true,freshRows,1,false),false,'old target cannot teleport after new gesture settles');
  const after=fence.correction(scope,freshRows,2);
  assert.equal(fence.canCorrect(after,fresh,true,true,freshRows,2,false),true,'fresh post-settle correction can use its own anchor');
  fence.activate(foreign);
  assert.equal(fence.canCorrect(after,foreign,true,true,freshRows,2,false),false,'scope switch cancels pending correction');
  fence.deactivate(foreign);
  callback(foreign,freshRows);
  assert.equal(writes,1,'unmounted callback performs no writes');
}
async function mountedRunwayChecks() {
  const memory=processInstance();
  const identity=memory.keys.buildFeedCacheIdentity({tag:'discover',userId:'deep-actor'});
  const many=Array.from({length:117},(_,i)=>item(i+1));
  await memory.api.writeCachedMarketFeed(identity,{items:many,nextCursor:'cursor',hasNextPage:true});
  await memory.api.persistRunwayPosition(identity,{items:many,nextCursor:'cursor',hasNextPage:true},id(91));
  const window=memory.api.readMemoryCachedMarketFeed(identity).snapshot;
  const index=memory.resume.resolveRunwayResumeIndex(window.items,window.resume);
  assert.equal(index,10,'old index90 is rebased to its anchor inside the trimmed window');
  assert.equal(window.items[index].collectionId,id(91));
  assert.equal(window.items.length,30);
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const module={exports:{}};
  vm.runInNewContext(compile('src/features/feed/components/RunwayFeedList.tsx'),{
    module,exports:module.exports,
    require:request=>{
      if(request==='react')return React;
      if(request==='react-native')return {FlatList:'FlatList',Animated:{createAnimatedComponent:x=>x}};
      if(request==='@/src/perf/commitCost')return {useCommitCost:()=>{}};
      throw Error(request);
    },
  });
  const {RunwayFeedList}=module.exports;
  const entries=items=>items.map((item,realIndex)=>({item,realIndex,listKey:item.collectionId,isGhost:false}));
  let tree,gestures=0;
  const onMomentumScrollEnd=()=>gestures++;
  // Actual list mount at old deep index, then process-local remount from the
  // real bounded memory snapshot. No initial restoration is a gesture.
  await Renderer.act(async()=>{tree=Renderer.create(React.createElement(RunwayFeedList,{data:entries(many),resumeIndex:90,onMomentumScrollEnd}));});
  assert.equal(tree.root.findByType('FlatList').props.initialScrollIndex,90);
  await Renderer.act(async()=>tree.unmount());
  await Renderer.act(async()=>{tree=Renderer.create(React.createElement(RunwayFeedList,{data:entries(window.items),resumeIndex:index,onMomentumScrollEnd}));});
  assert.equal(tree.root.findByType('FlatList').props.initialScrollIndex,10);
  assert.equal(tree.root.findByType('FlatList').props.data[10].item.collectionId,id(91));
  assert.equal(gestures,0);
  await Renderer.act(async()=>tree.unmount());
  await memory.api.clearCachedMarketFeed();
}
async function splashChecks() {
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const module={exports:{}};
  const geometry={exports:{}};
  vm.runInNewContext(compile('src/brand/startupWordmarkGeometry.ts'),{module:geometry,exports:geometry.exports});
  let reduced=false, visible=0, hideCalls=0, recoverCalls=0, timingCalls=0;
  let nextId=0;
  const timers=new Map(),frames=new Map();
  const clocks={
    setTimeout:(callback,delay)=>{const id=++nextId;timers.set(id,{callback,delay});return id;},
    clearTimeout:id=>timers.delete(id),
    requestAnimationFrame:callback=>{const id=++nextId;frames.set(id,callback);return id;},
    cancelAnimationFrame:id=>frames.delete(id),
  };
  const tickFrame=async()=>{const pending=[...frames.values()];frames.clear();await Renderer.act(async()=>pending.forEach(callback=>callback()));};
  const names=['Circle','ClipPath','Defs','FeGaussianBlur','Filter','G','LinearGradient','Mask','Path','Rect','Stop'];
  const svg={__esModule:true,default:'Svg',...Object.fromEntries(names.map(x=>[x,x]))};
  const reanimated={__esModule:true,default:{createAnimatedComponent:x=>x,View:'AnimatedView'},Extrapolation:{CLAMP:'clamp'},
    interpolate:()=>0,useAnimatedProps:fn=>fn(),useAnimatedStyle:fn=>fn(),useReducedMotion:()=>reduced,
    useSharedValue:value=>React.useRef({value}).current,cancelAnimation:()=>{},runOnJS:fn=>fn,
    withRepeat:value=>value,withTiming:value=>{if(value===1)timingCalls++;return 0;}}; // deliberately stalled native trace
  vm.runInNewContext(compile('src/brand/StartupWordmark.tsx'),{
    module,exports:module.exports,...clocks,
    require:request=>{
      if(request==='react')return React;
      if(request==='react-native')return {Image:'Image',View:'View',Text:'Text',StyleSheet:{create:x=>x},useWindowDimensions:()=>({width:360})};
      if(request==='react-native-svg')return svg;
      if(request==='react-native-reanimated')return reanimated;
      if(request==='expo-status-bar')return {StatusBar:'StatusBar'};
      if(request==='./startupWordmarkGeometry')return geometry.exports;
      if(request.endsWith('.png'))return 1;
      throw Error(request);
    },
  });
  for(const mode of [false,true]) {
    reduced=mode;
    let tree, resolveHide;
    const props={hideNative:()=>{hideCalls++;return new Promise(resolve=>{resolveHide=resolve;});},
      recoverNativeHide:()=>recoverCalls++,onTraceComplete:()=>visible++,loading:true};
    await Renderer.act(async()=>{tree=Renderer.create(React.createElement(module.exports.StartupWordmark,props));});
    assert.equal(tree.root.findAllByProps({testID:'startup-static-wordmark'}).length,mode?1:0);
    assert.equal(tree.root.findAllByProps({testID:'startup-attribution'}).length,mode?1:0);
    assert.equal(tree.root.findAllByProps({testID:'startup-ink-seed'}).length,mode?0:1);
    const layout=tree.root.findByProps({testID:'startup-wordmark'}).props.onLayout;
    await Renderer.act(async()=>layout());
    assert.equal(hideCalls,mode?2:1);assert.equal(timingCalls,mode?1:0);
    await Renderer.act(async()=>resolveHide());
    await tickFrame();await tickFrame();
    if(mode) {
      assert.equal(tree.root.findAllByProps({testID:'startup-ink-seed'}).length,0);
      assert.equal(timingCalls,1,'reduced motion does not start trace');
    } else {
      assert.equal(tree.root.findAllByProps({testID:'startup-static-wordmark'}).length,0,'no full mark obscures actual trace');
      assert.equal(timingCalls,1);assert.equal(visible,0);
      const watchdog=[...timers].find(([,timer])=>timer.delay===module.exports.STARTUP_TRACE_WATCHDOG_MS);
      assert.ok(watchdog,'bounded watchdog for stalled animation callback');
      timers.delete(watchdog[0]);await Renderer.act(async()=>watchdog[1].callback());
    }
    assert.equal(visible,mode?1:0);
    for(let pass=0;pass<2;pass++){const queued=[...frames.values()];frames.clear();await Renderer.act(async()=>queued.forEach(cb=>cb()));}
    const hold=[...timers].find(([,timer])=>timer.delay===module.exports.STARTUP_ATTRIBUTION_HOLD_MS);
    assert.ok(hold);timers.delete(hold[0]);await Renderer.act(async()=>hold[1].callback());
    assert.equal(visible,mode?2:1);
    assert.equal(tree.root.findAllByProps({testID:'startup-static-wordmark'}).length,mode?1:0,'normal trace never swaps to complete raster');
    assert.ok(tree.root.findByProps({testID:'startup-wordmark'}).props.accessibilityLabel.includes('Powered by Soteria Genesis'));
    await Renderer.act(async()=>tree.unmount());
    assert.equal(timers.size,0);assert.equal(frames.size,0);assert.equal(recoverCalls,0);
  }
}
async function main(){
  await cacheChecks(); settleFenceChecks(); await mountedRunwayChecks(); await splashChecks();
  const screen=read('src/features/feed/components/RunwayFeedScreen.tsx');
  assert(screen.includes('previousFeedKey.current === feedKey) return'));
  assert(screen.includes('cached.snapshot.items.length && paintedFeedKey.current !== feedKey && launchCheckpointRef.current'));
  assert(screen.includes('chooseRunwayRequestAnchor({pull:flight.mode'));
  assert(screen.includes('testID="runway-retry-eligibility"'));
  assert(!screen.includes('rememberRunwayEligibility(liveEligibility,cachedItems'));
  assert(screen.includes('readRunwayCheckpoint({userId:viewer.userId'));
  assert(screen.includes('resolveRunwayResumeIndex(next, desiredResume)'));
  assert(screen.includes('!scopeHasPainted || !feedItems.length'));
  assert(screen.includes('persistRunwayCheckpoint(cacheIdentity,anchor)'));
  assert(!screen.includes('persistRunwayPosition(cacheIdentity'));
  assert(screen.includes("AppState.addEventListener('change'"));
  assert(screen.includes('runway-resume-placeholder'));
  assert(screen.includes('settleFence.suppressRestoration()'));
  assert(screen.includes('!settleFence.mayScheduleSettledWork()'));
  assert(screen.includes('!settleFence.settle(listReceipt, isRequestScopeCurrent()'));
  assert(screen.includes('!settleFence.canCorrect(ticket, listReceipt'));
  assert(screen.includes('listReceipt.serial'));
  assert(!screen.includes('useNativeDriver: true, listener'));

  assert(screen.includes('resumeIndex={activePageIndex}'));
  assert(screen.includes('positionInitializedRef.current = true'));
  assert(screen.includes('!isRequestScopeCurrent() || paintedFeedKey.current !== feedKey'));
  assert(screen.includes('if (!items.length || !scopeHasPainted) return'));
  assert(read('app.json').includes('aru-startup-ink-point.png'));
  console.log('Runway process restore, scope/expiry/zero-capability, mounted static startup fallback passed');
}
main().catch(error=>{console.error(error);process.exit(1);});
