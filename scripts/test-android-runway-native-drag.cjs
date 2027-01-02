const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const ts=require('typescript');const React=require('react');const Renderer=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const file=path.join(__dirname,'../src/features/feed/hooks/useAndroidRunwayNativeDrag.ts');const mod={exports:{}};
new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(require,mod,mod.exports);
const {useAndroidRunwayNativeDrag}=mod.exports;
const src=fs.readFileSync(path.join(__dirname,'../src/features/feed/components/RunwayFeedScreen.tsx'),'utf8');
assert.match(src,/const nativeVerticalPaging = Platform.OS === 'android' \|\| nativePagingFallback/);
assert.match(src,/pagingEnabled=\{nativeVerticalPaging\}/);assert.match(src,/scrollEnabled=\{!commentsTarget && !metadataOpen && nativeVerticalPaging\}/);
assert.match(src,/enabled: !nativeVerticalPaging && feedViewportReady && !commentsTarget && !metadataOpen/);assert.match(src,/observeOffset: !nativeVerticalPaging/);
assert.match(src,/onScrollBeginDrag=\{nativeDrag.enabled \? nativeDrag.beginDrag : handleFeedScrollBeginDrag\}/);
assert.match(src,/if \(nativeDrag.enabled\) nativeDrag.momentumEnd\(e\)/);assert.match(src,/if\(nativeDrag.enabled\) \{ nativeDrag.endDrag\(e\); return; \}/);
assert.match(src,/nativePagingFallback=\{nativePagingFallback\}/,'horizontal behavior unchanged');
assert.doesNotMatch(src,/snapToInterval=\{|\n\s+disableIntervalMomentum\s*\n/);
let hook,tree,allow=true,allowSettle=true,begins=0,abandons=0,settles=[];const first={},second={};
const event=(t,y,v)=>({timeStamp:t,nativeEvent:{contentOffset:{y},velocity:{y:v}}});
function Host({receipt=first,enabled=true}){hook=useAndroidRunwayNativeDrag({enabled,receipt,pageHeight:700,begin:()=>{begins++;return allow},settle:y=>{if(!allowSettle)return false;settles.push(y);return true},abandon:()=>abandons++});return null}
(async()=>{await Renderer.act(async()=>{tree=Renderer.create(React.createElement(Host,{}))});
 hook.momentumEnd(event(1,700,0));assert.deepEqual(settles,[]);
 hook.beginDrag(event(10,0,0));hook.endDrag(event(20,500,2));assert.deepEqual(settles,[]);hook.momentumEnd(event(30,700,0));assert.deepEqual(settles,[700]);hook.momentumEnd(event(31,700,0));assert.deepEqual(settles,[700]);
 hook.beginDrag(event(40,700,0));hook.endDrag(event(50,850,0));assert.deepEqual(settles,[700]);hook.momentumEnd(event(60,700,0));assert.deepEqual(settles,[700,700]);
 hook.beginDrag(event(70,700,0));hook.endDrag(event(80,1400,0));hook.momentumEnd(event(90,1400,0));assert.deepEqual(settles,[700,700,1400]);
 hook.beginDrag(event(100,1400,0));hook.endDrag(event(110,1550,1));hook.beginDrag(event(120,1550,0));hook.momentumEnd(event(115,2100,0));hook.momentumEnd(event(125,2100,0));assert.equal(settles.length,3);hook.endDrag(event(130,1650,1));hook.momentumEnd(event(115,2100,0));assert.equal(settles.length,3);hook.momentumEnd(event(140,1400,0));assert.equal(settles.length,4);
 hook.beginDrag(event(150,1400,0));hook.endDrag(event(160,1650,1));await Renderer.act(async()=>tree.update(React.createElement(Host,{receipt:second})));hook.momentumEnd(event(170,2100,0));assert.equal(settles.length,4);
 hook.beginDrag(event(180,1400,0));hook.endDrag(event(190,1700,1));hook.momentumEnd(event(200,1700,0));assert.equal(abandons,1);assert.equal(settles.length,4);
 hook.beginDrag(event(210,1400,0));await Renderer.act(async()=>tree.update(React.createElement(Host,{receipt:second,enabled:false})));assert.equal(abandons,2);hook.momentumEnd(event(220,2100,0));assert.equal(settles.length,4);
 await Renderer.act(async()=>tree.update(React.createElement(Host,{receipt:second})));allow=false;hook.beginDrag(event(230,1400,0));hook.endDrag(event(240,2100,0));hook.momentumEnd(event(250,2100,0));assert.equal(settles.length,4);assert.equal(abandons,2);assert(begins>=7);
 // Denied newer native begin must retire any prior released ticket.
 allow=true;hook.beginDrag(event(260,1400,0));hook.endDrag(event(270,1550,1));allow=false;hook.beginDrag(event(280,1550,0));hook.momentumEnd(event(290,2100,0));assert.equal(settles.length,4);assert.equal(abandons,3);
 // A live exact settle rejected by the existing scope guard abandons only
 // its current admitted receipt, never persists or holds deferred work.
 allow=true;allowSettle=false;hook.beginDrag(event(300,1400,0));hook.endDrag(event(310,1550,1));hook.momentumEnd(event(320,2100,0));hook.momentumEnd(event(330,2100,0));assert.equal(settles.length,4);assert.equal(abandons,4);
 await Renderer.act(async()=>tree.unmount());console.log('Mounted Android native drag fence: release, exact zero velocity, duplicate/stale/new drag, receipt change, off-boundary abandon, modal disable and rejected admission; no custom vertical input commands. Physical frame performance remains unverified.');
})().catch(e=>{console.error(e);process.exit(1)});
