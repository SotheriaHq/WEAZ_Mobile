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
 actor=null;scope++;
 let kind='SHOPPER',flowContext;
 const persisted=new Map(),flowWaits=[];
 const bagFlowContext=load('src/features/bagging/BagFlowContext.ts',{react:React});
 const flowAuth={useAuth:()=>({status:actor?'authenticated':'unauthenticated',user:actor?{id:actor,type:kind}:null})};
 const statusForSelector={standard:{inBag:false},custom:{alreadyBagged:false},canBag:true,ui:{defaultAction:'OPEN_SELECTOR'}};
 const flowService={prepareBag:(id,config)=>{const d=defer();flowWaits.push({id,config,d});return d.promise;},prepareSourceBag:()=>{throw Error('unexpected source');},addStandard:()=>{throw Error('fixture no auto write');}};
 const flowToast={error(){},success(){},info(){}};const flowRefresh=async()=>empty;
 const flow=load('src/features/bagging/BagFlowProvider.tsx',{
  react:React,'expo-router':{router:{},usePathname:()=>'/market'},'@/src/utils/mobileNavigation':{drillDownPush(){}},
  'expo-secure-store':{getItemAsync:async key=>persisted.get(key)??null,setItemAsync:async(key,val)=>{persisted.set(key,val);},deleteItemAsync:async key=>{persisted.delete(key);}},
  'react-native':{StyleSheet:{create:x=>x},View:'View'},'@/src/auth/AuthContext':flowAuth,
  '@/src/auth/brandAccess':{hasActiveBrandMembership:u=>u?.type==='BRAND'},
  '@/src/toast/ToastContext':{useToast:()=>flowToast},
  '@/components/ui/AppBottomSheet':{AppBottomSheet:'AuthSheet'},'@/components/ui/AppText':{AppText:'AppText'},'@/components/ui/Button':{Button:'Button'},
  '@/components/bagging/ProductBagSelectorSheet':'Selector','@/components/bagging/BagFittingsSheet':'Fittings','@/components/bagging/BagSummarySheet':'Summary',
  '@/components/bagging/CustomBagSheet':'Custom','@/components/bagging/MyBagSheet':'MyBag','@/components/bagging/StaleFittingConfirmationSheet':'Stale',
  '@/src/features/bagging/BagCountContext':{useBagCount:()=>({refreshGlobalBagCount:flowRefresh})},
  '@/src/services/bagging':{baggingService:flowService},'@/src/features/bagging/BagFlowContext':bagFlowContext,
  '@/src/features/delivery/deliveryAddressCache':{clearDeliveryAddressCache(){},warmDeliveryAddressCache:async()=>{}},
  '@/src/perf/commitCost':{useCommitCost(){}},'@/src/styles/tokens':{tokens:{spacing:{md:12}}},'./bagSessionScope':scopeMod
 }).BagFlowProvider;
 function FlowProbe(){flowContext=bagFlowContext.useBagFlow();return null;}
 const flowTree=()=>React.createElement(flow,null,React.createElement(FlowProbe));
 let mounted;
 await act(async()=>{mounted=Renderer.create(flowTree());});
 await act(async()=>flowContext.openAuthPrompt({id:'item'},'OPEN_SELECTOR'));
 assert.equal(persisted.size,1);
 actor='A';scope++;await act(async()=>mounted.update(flowTree()));
 assert.equal(flowWaits.length,1);assert.equal(flowWaits[0].config._securityIdentity,'A:session');
 await act(async()=>{flowWaits[0].d.resolve(statusForSelector);});
 assert.equal(mounted.root.findByType('Selector').props.visible,true,'legitimate guest sign-in resumes approved selector');
 const staleExistingA=flowContext.openExistingBag;
 await act(async()=>flowContext.openExistingBag({id:'a-existing'},statusForSelector));
 assert.equal(mounted.root.findByType('Summary').props.visible,true,'existing bag opens after guest-to-A sign-in');
 assert.equal(mounted.root.findByType('Summary').props.product.id,'a-existing');
 const staleCloseA=mounted.root.findByType('Summary').props.onClose;
 actor='B';scope++;await act(async()=>mounted.update(flowTree()));
 assert.equal(mounted.root.findByType('Selector').props.visible,false,'A selector not visible in B');
 assert.equal(flowWaits.length,1,'no old intent replay across actors');
 assert.equal(mounted.root.findByType('Summary').props.visible,false,'A summary is hidden on switch');
 await act(async()=>staleExistingA({id:'stale-a'},statusForSelector));
 assert.equal(mounted.root.findByType('Summary').props.visible,false,'stale A callback cannot open B summary');
 await act(async()=>flowContext.openExistingBag({id:'b-existing'},statusForSelector));
 assert.equal(mounted.root.findByType('Summary').props.visible,true,'existing bag opens for B');
 assert.equal(mounted.root.findByType('Summary').props.product.id,'b-existing');
 await act(async()=>staleCloseA());
 assert.equal(mounted.root.findByType('Summary').props.visible,true,'late A sheet cannot close B');
 const staleCloseB=mounted.root.findByType('Summary').props.onClose;
 await act(async()=>flowContext.openExistingBag({id:'b-replaced'},statusForSelector));
 await act(async()=>staleCloseB());
 assert.equal(mounted.root.findByType('Summary').props.product.id,'b-replaced','old same-session sheet closure is fenced');
 await act(async()=>mounted.root.findByType('Summary').props.onClose());
 assert.equal(mounted.root.findByType('Summary').props.visible,false,'current sheet closes normally');
 actor=null;scope++;await act(async()=>mounted.update(flowTree()));
 await act(async()=>flowContext.openAuthPrompt({id:'item'},'OPEN_SELECTOR'));
 actor='Brand';kind='BRAND';scope++;await act(async()=>mounted.update(flowTree()));
 assert.equal(persisted.size,0,'brand sign-in discards guest bag intent');
 assert.equal(flowWaits.length,1,'seller never starts shopper action');
 await act(async()=>mounted.unmount());
 console.log('Bag session fences: late A status, scoped B cache, post-mutation scope guard, no cross-actor badge');
})().catch(error=>{console.error(error);process.exitCode=1;});
