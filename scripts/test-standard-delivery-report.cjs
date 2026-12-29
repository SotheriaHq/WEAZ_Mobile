'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const React=require('react'),Renderer=require('react-test-renderer'),{act}=React;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
let actor='buyer',scope=1,readRows=[],postRows=[],reads=[],posts=[];
const identity=()=>`${actor}:session-${scope}:1:User`;
const session=()=>({_authScope:scope,_securityIdentity:identity()});
const detail=(overrides={})=>({id:'fixture-order',buyerId:'buyer',status:'SHIPPED',paymentStatus:'PAID',
  buyerConfirmedDeliveryAt:null,hasActiveOrderDispute:false,...overrides});
const http={getApiSecurityIdentity:identity,getApiSessionScope:()=>scope,apiClient:{
  get:async(url,config)=>{reads.push({url,config});const value=readRows.shift();if(value instanceof Error)throw value;return {data:{data:value}};},
  post:async(url,body,config)=>{posts.push({url,body,config});const value=postRows.shift();if(value instanceof Error)throw value;return {data:await value};},
}};
const mocks={'react':React,'react-native':{View:'View'},'@/components/ui/AppText':{AppText:'AppText'},
  '@/components/ui/Button':{Button:'Button'},'@/components/ui/Card':{Card:'Card'},
  '@/components/ui/Input':{Input:'Input'},'@/src/api/httpClient':http};
const modules=new Map();
function load(relative){
  if(modules.has(relative))return modules.get(relative);
  const filename=path.join(root,relative),module={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  vm.runInNewContext(code,{module,exports:module.exports,AbortController,AbortSignal,require(name){
    if(name in mocks)return mocks[name];if(name==='@/src/api/StandardDeliveryReportApi')return load('src/api/StandardDeliveryReportApi.ts');return require(name);
  }},{filename});modules.set(relative,module.exports);return module.exports;
}
const Panel=load('components/orders/StandardDeliveryReportPanel.tsx').StandardDeliveryReportPanel;
const text=r=>JSON.stringify(r.toJSON()),button=(r,title)=>r.root.findAllByType('Button').find(n=>n.props.title===title);
const receipt={reviewPending:true,disputeId:'fixture-review',messagePosted:null,finalReleaseAlreadyRecorded:true};
async function mount(state=detail()){
  readRows.push(state);let r;
  await act(async()=>{r=Renderer.create(React.createElement(Panel,{orderId:'fixture-order',buyerId:'buyer',session:session(),isCurrentRoute:()=>true}));await Promise.resolve();});
  return r;
}
async function fill(r,reason='Package damaged'){
  await act(async()=>button(r,'Report non-delivery or damage').props.onPress());
  await act(async()=>button(r,reason).props.onPress());
  await act(async()=>r.root.findByType('Input').props.onChangeText(' Synthetic package delivery problem. '));
}
async function unmount(r){await act(async()=>r.unmount());}
(async()=>{
  let r=await mount();
  assert.equal(reads.at(-1).url,'/store/orders/fixture-order');
  assert.equal(reads.at(-1).config._authScope,1);assert.equal(reads.at(-1).config._securityIdentity,identity());
  await fill(r);assert.equal(posts.length,0);
  postRows.push(receipt);
  await act(async()=>{const submit=button(r,'Submit for review').props.onPress;const first=submit(),second=submit();await Promise.all([first,second]);});
  assert.equal(posts.length,1);assert.equal(posts[0].url,'/orders/fixture-order/messages/disputes');
  assert.deepEqual(JSON.parse(JSON.stringify(posts[0].body)),{deliveryProblem:'DAMAGE',description:'Synthetic package delivery problem.'});
  assert.equal(posts[0].config._authScope,1);assert.equal(posts[0].config._securityIdentity,identity());
  assert.match(text(r),/Delivery problem submitted for review/);assert.match(text(r),/final settlement release was already recorded/);
  assert.match(text(r),/update in Messages could not be confirmed/);assert(!button(r,'Report non-delivery or damage'));
  await unmount(r);
  r=await mount(detail({hasActiveOrderDispute:true}));assert.match(text(r),/An order issue is under review/);assert(!button(r,'Report non-delivery or damage'));await unmount(r);
  for(const state of [detail({buyerId:'foreign'}),detail({status:'PENDING'}),detail({paymentStatus:'PENDING'}),detail({hasActiveOrderDispute:undefined}),detail({buyerConfirmedDeliveryAt:'2026-12-29T00:00:00Z'})]){
    r=await mount(state);assert(!button(r,'Report non-delivery or damage'));await unmount(r);
  }
  r=await mount();await fill(r,'Package not received');scope=2;
  await act(async()=>button(r,'Submit for review').props.onPress());
  assert.equal(posts.length,1,'old scope cannot send');await unmount(r);
  for(const outcome of ['success','failure']){
    r=await mount();await fill(r);
    let resolve,reject;postRows.push(new Promise((yes,no)=>{resolve=yes;reject=no;}));
    let pending;await act(async()=>{pending=button(r,'Submit for review').props.onPress();});
    const before=reads.length;scope++;
    await act(async()=>{if(outcome==='success')resolve(receipt);else reject(Error('old session'));await pending;});
    assert(!text(r).includes('Delivery problem submitted for review'));assert(!text(r).includes('Submission could not be confirmed'));
    assert.equal(reads.length,before,'old result cannot refresh another session');await unmount(r);
  }
  r=await mount();await fill(r,'Package not received');postRows.push(Error('connection lost'));readRows.push(detail());
  await act(async()=>{await button(r,'Submit for review').props.onPress();await Promise.resolve();});
  assert.match(text(r),/Submission could not be confirmed/);assert(!button(r,'Submit for review'));
  assert.equal(posts.length,4);await unmount(r);
  const screen=fs.readFileSync(path.join(root,'app/orders/[orderId].tsx'),'utf8');
  assert.match(screen,/StandardDeliveryReportPanel key=/);assert.match(screen,/confirmable \? \(/);
  console.log('Mounted standard delivery reports: owner/eligible state, exact scoped GET/POST, explicit single-submit, prior release and unknown thread, persisted review, stale before/after scope, uncertain no retry, receipt preserved.');
})().catch(error=>{console.error(error);process.exitCode=1;});
