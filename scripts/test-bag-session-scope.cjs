const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),React=require('react'),Renderer=require('react-test-renderer');
const {act}=React;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
function load(file,mocks){const mod={exports:{}};const js=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;new Function('module','exports','require',js)(mod,mod.exports,n=>n in mocks?mocks[n]:require(n));return mod.exports;}
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
let actor='A',scope=1;
const http={getApiSessionScope:()=>scope,getApiSecurityIdentity:()=>actor?actor+':session':null};
const scopeMod=load('src/features/bagging/bagSessionScope.ts',{'@/src/api/httpClient':http});
const auth={useAuth:()=>({status:actor?'authenticated':'unauthenticated',user:actor?{id:actor}:null})};
const native={AppState:{addEventListener:()=>({remove(){}})}};
const old=scopeMod.captureBagSessionScope('A');
assert.equal(old.config._authScope,1);assert.equal(old.current(),true);
actor='B';scope++;assert.equal(old.current(),false);assert.throws(()=>old.assert());assert.equal(scopeMod.captureBagSessionScope('A').current(),false);
actor='A';scope++;
const waits=[],writes=[],refreshes=[];
const service={
 prepareBag:(id,config)=>{const d=defer();waits.push({id,config,d});return d.promise;},
 prepareSourceBag:(type,id,config)=>service.prepareBag(id,config),
 addStandard:(payload,config)=>{const d=defer();writes.push({payload,config,d});return d.promise;},
 addCustomOrder:()=>{throw Error('fixture unexpected custom write');},
 getBagCount:()=>{throw Error('fixture separate count');}
};
const empty={standardQuantity:0,customLineCount:0,combinedCount:0};
const hook=load('src/features/bagging/useMobileBagging.ts',{
 react:React,'react-native':native,'@/src/auth/AuthContext':auth,
 '@/src/toast/ToastContext':{useToast:()=>({error(){},success(){},info(){}})},
 '@/src/features/bagging/BagFlowContext':{useBagFlow:()=>null},
 '@/src/features/bagging/BagCountContext':{useBagCount:()=>({count:empty,refreshGlobalBagCount:async opts=>{refreshes.push(opts);return empty;}})},
 '@/src/api/StoreApi':{MobileStoreApi:{getCart:async()=>({items:[],totalQuantity:0}),listCustomBag:async()=>({items:[],total:0})}},
 '@/src/services/bagging':{baggingService:service},'./bagSessionScope':scopeMod
}).useMobileBagging;
let seen;function HookProbe(){seen=hook();return null;}
const status=value=>({standard:{inBag:value},custom:{alreadyBagged:false},ui:{defaultAction:'OPEN_SELECTOR'},userState:{}});
(async()=>{
 let root;
 await act(async()=>{root=Renderer.create(React.createElement(HookProbe));});
 let late;await act(async()=>{late=seen.prepareBag('same').catch(e=>e);});
 assert.equal(waits[0].config._securityIdentity,'A:session');
 actor='B';scope++;
 await act(async()=>root.update(React.createElement(HookProbe)));
 assert.equal(seen.getStatus('same'),null);
 let b;await act(async()=>{b=seen.prepareBag('same');});
 assert.equal(waits[1].config._securityIdentity,'B:session');
 await act(async()=>{waits[0].d.resolve(status(true));await late;});
 assert.equal(seen.getStatus('same'),null,'late A cannot paint B or repopulate cache');
 await act(async()=>{waits[1].d.resolve(status(false));await b;});
 assert.equal(seen.getStatus('same').standard.inBag,false);
 let mutation;await act(async()=>{mutation=seen.addStandard({productId:'same',qty:1}).catch(e=>e);});
 assert.equal(writes[0].config._securityIdentity,'B:session');
 actor='C';scope++;await act(async()=>root.update(React.createElement(HookProbe)));
 await act(async()=>{writes[0].d.resolve({});await mutation;});
 assert.equal(refreshes.length,0,'old mutation cannot start a new-account refresh');
 assert.equal(waits.length,2,'old mutation cannot start new-account status lookup');
 await act(async()=>root.unmount());

 actor='A';scope++;
 const countWaits=[];
 const cache=new Map();
 const store={getQueryData:key=>cache.get(JSON.stringify(key)),removeQueries:()=>{},invalidateQueries:async()=>{},
 fetchQuery:async({queryKey,queryFn})=>{const result=await queryFn();cache.set(JSON.stringify(queryKey),result);return result;}};
 const countMod=load('src/features/bagging/BagCountContext.tsx',{react:React,'react-native':native,'@/src/auth/AuthContext':auth,
 '@/src/query/queryClient':{queryClient:store,WIEZ_COUNT_STALE_TIME_MS:5000},
 '@/src/query/queryKeys':{queryKeys:{store:{bagCount:id=>['store','bagCount',id]}}},
 '@/src/services/bagging':{baggingService:{getBagCount:config=>{const d=defer();countWaits.push({config,d});return d.promise;}}},
 './bagSessionScope':scopeMod,'@/src/perf/commitCost':{useCommitCost(){}}});
 let countView;function CountProbe(){countView=countMod.useBagCount();return null;}
 const mk=()=>React.createElement(countMod.BagCountProvider,null,React.createElement(CountProbe));
 let provider;await act(async()=>{provider=Renderer.create(mk());});
 assert.equal(countWaits[0].config._securityIdentity,'A:session');
 actor='B';scope++;await act(async()=>provider.update(mk()));
 assert.equal(countView.count.combinedCount,0,'new actor never paints A');
 assert.equal(countWaits[1].config._securityIdentity,'B:session');
 await act(async()=>{countWaits[0].d.resolve({standardQuantity:9,customLineCount:0,combinedCount:9});});
 assert.equal(countView.count.combinedCount,0);
 await act(async()=>{countWaits[1].d.resolve({standardQuantity:2,customLineCount:0,combinedCount:2});});
 assert.equal(countView.count.combinedCount,2);
 await act(async()=>provider.unmount());
 console.log('Bag session fences: late A status, scoped B cache, post-mutation scope guard, no cross-actor badge');
})().catch(error=>{console.error(error);process.exitCode=1;});
