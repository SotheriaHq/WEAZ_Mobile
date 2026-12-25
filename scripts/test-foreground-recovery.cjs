const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const React=require('react');const {act,create}=require('react-test-renderer');
const {QueryClient}=require('@tanstack/react-query');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
function load(file,deps={},globals={}){
 const output=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 const module={exports:{}};vm.runInNewContext(output,{module,exports:module.exports,console,Date,setTimeout,clearTimeout,process,...globals,require:name=>{if(name==='react')return React;if(Object.hasOwn(deps,name))return deps[name];throw Error('Unexpected dependency '+name);}});return module.exports;
}
async function main(){
 const timers=new Map(),listeners=new Set();let nextTimer=0;
 const appState={currentState:'active',addEventListener(_name,fn){listeners.add(fn);return{remove:()=>listeners.delete(fn)}}};
 const emit=state=>{appState.currentState=state;for(const fn of [...listeners])fn(state)};
 const signal=load('src/query/transportRecoverySignal.ts');
 const {useBoundedForegroundRetry}=load('src/query/foregroundRecovery.ts',{'react-native':{AppState:appState},'./transportRecoverySignal':signal},{
  setTimeout(fn,delay){const id=++nextTimer;timers.set(id,{fn,delay});return id},clearTimeout:id=>timers.delete(id),
 });
 let readsA=0,readsB=0;
 const Mounted=props=>{useBoundedForegroundRetry(props);return null};
 let screen;
 await act(async()=>{screen=create(React.createElement(Mounted,{enabled:true,scope:'A',retry:async()=>{readsA++}}))});
 assert.equal(timers.size,1);
 await act(async()=>emit('background'));assert.equal(timers.size,0);
 await act(async()=>emit('active'));assert.equal(timers.size,1);
 async function fire(){const [id,timer]=[...timers][0];timers.delete(id);await act(async()=>{await timer.fn()});}
 await fire();assert.equal(readsA,1);
 await act(async()=>screen.update(React.createElement(Mounted,{enabled:true,scope:'B',retry:async()=>{readsB++}})));
 assert.equal(timers.size,1);
 await act(async()=>{signal.noteTransportUnavailable();signal.noteTransportResponse()});
 assert.equal([...timers.values()][0].delay,0);
 await fire();assert.equal(readsB,1);assert.equal(readsA,1);
 for(let i=0;i<4;i++)await fire();
 assert.equal(readsB,5);assert.equal(timers.size,0,'retries bounded, no background polling');
 await act(async()=>screen.update(React.createElement(Mounted,{enabled:false,scope:'B',retry:async()=>{readsB++}})));
 assert.equal(timers.size,0);await act(async()=>screen.unmount());

 const {warmReadDisposition}=load('src/query/warmReadPolicy.ts');
 const qc=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
 const key=['brand','collections','A'];qc.setQueryData(key,[{id:'last-good'}]);
 await assert.rejects(qc.fetchQuery({queryKey:key,queryFn:async()=>{throw Error('Offline')},staleTime:0}),/Offline/);
 assert.equal(qc.getQueryData(key)[0].id,'last-good');
 assert.equal(warmReadDisposition({hasData:true,pending:false,error:Error('Offline')}),'content');
 assert.equal(warmReadDisposition({hasData:true,pending:false,error:{response:{status:401}}}),'error');
 assert.equal(warmReadDisposition({hasData:false,pending:false,error:Error('Offline')}),'error');
 assert.equal(warmReadDisposition({hasData:false,pending:false,error:null}),'error');
 await qc.fetchQuery({queryKey:key,queryFn:async()=>[{id:'fresh'}],staleTime:0});assert.equal(qc.getQueryData(key)[0].id,'fresh');qc.clear();

 let session={localSessionReady:true,status:'unauthenticated',userId:null,activeBrandId:null,sessionRecoveryPending:true,sessionSettled:true};
 let currentPath='/',snapshot={href:'/catalog?tab=Shop',userId:'A',brandId:'brand-A',environment:'sit',savedAt:Date.now(),build:'build'};
 let taken=0,navigations=[],saved=[],notificationWait=()=>Promise.resolve({notification:null});
 const Gate=load('components/navigation/RouteRestorationGate.tsx',{
  'react-native':{AppState:appState},'expo-linking':{getInitialURL:async()=>null},
  'expo-router':{router:{navigate:href=>navigations.push(href)},usePathname:()=>currentPath,useGlobalSearchParams:()=>({}),useRootNavigationState:()=>({key:'nav'})},
  '@/src/api/httpClient':{getApiEnvironmentKey:()=> 'sit'},
  '@/src/auth/AuthContext':{useAuthSession:()=>session},
  '@/src/navigation/launchLinkLedger':{isNonDestinationUrl:()=>true,isReplayedLaunchUrl:async()=>false},
  '@/src/navigation/routeRestoration':{ROUTE_RESTORE_MAX_AGE_MS:86400000,buildRestorableHref:p=>p,currentBuildId:()=> 'build',saveRouteSnapshot:async value=>saved.push(value),clearRouteSnapshot:async()=>{},takeRouteSnapshot:async()=>{taken++;return snapshot}},
  '@/src/utils/notificationRouting':{handleInitialNotification:()=>notificationWait()},
 }).RouteRestorationGate;
 let gate;
 await act(async()=>{gate=create(React.createElement(Gate));});assert.equal(taken,0,'unverified offline credentials cannot consume protected route');
 session={...session,status:'authenticated',userId:'A',activeBrandId:'brand-A',sessionRecoveryPending:false};
 await act(async()=>gate.update(React.createElement(Gate)));assert.deepEqual(navigations,['/catalog?tab=Shop']);
 currentPath='/inbox';await act(async()=>gate.update(React.createElement(Gate)));await act(async()=>emit('background'));assert.equal(saved.at(-1).href,'/inbox');assert.equal(saved.at(-1).brandId,'brand-A');await act(async()=>gate.unmount());
 currentPath='/';let release;notificationWait=()=>new Promise(resolve=>{release=resolve});
 await act(async()=>{gate=create(React.createElement(Gate));});assert.equal(taken,2);
 session={...session,userId:'B',activeBrandId:'brand-B'};
 await act(async()=>gate.update(React.createElement(Gate)));await act(async()=>release({notification:null}));assert.equal(navigations.length,1,'stale async restore cannot route new account');
 await act(async()=>gate.unmount());

 let manual=0,logouts=0;
 const Recovery=load('components/navigation/SessionRecoveryGate.tsx',{
  'react-native':{View:'View',StyleSheet:{create:x=>x}},
  '@/src/auth/AuthContext':{useAuthSession:()=>({sessionSettled:true,retrySessionRecovery:async()=>{manual++},signOut:async()=>{logouts++}})},
  '@/src/theme/ThemeProvider':{useTheme:()=>({theme:{colors:{bg:'#fff'}}})},
  '@/components/ui/AppText':{AppText:'Text'},'@/components/ui/Button':{Button:'Button'},
 }).SessionRecoveryGate;
 let recovery;await act(async()=>{recovery=create(React.createElement(Recovery));});
 assert.equal(logouts,0);await act(async()=>recovery.root.findByProps({title:'Retry'}).props.onPress());assert.equal(manual,1);assert.equal(logouts,0);
 await act(async()=>recovery.unmount());
 console.log('PASS mounted bounded foreground/reconnect, scoped route recovery, genuine manual Retry, and same-actor cache/error behavior');
}
main().catch(e=>{console.error(e);process.exitCode=1});
