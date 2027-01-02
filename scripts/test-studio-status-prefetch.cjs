const assert=require('node:assert/strict');
const path=require('node:path');
const React=require('react');
const {create,act}=require('react-test-renderer');
const Query=require('@tanstack/react-query');
const {createScriptRequire}=require('./helpers/mobile-script-require');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
let scope=1,env='sit',identity='owner:session:1:User',transport=[];let auth={status:'authenticated',sessionSettled:true,user:{id:'owner',type:'BRAND',activeBrandId:'brand-1'}};
const deferred=()=>{let resolve,reject;const promise=new Promise((y,n)=>{resolve=y;reject=n});return {promise,resolve,reject}};
let pending=deferred();
const fixture=createScriptRequire({repoRoot:root,mocks:{react:React,'@tanstack/react-query':Query,
  '@/src/api/BrandApi':{brandApi:{getStoreStatus:config=>{transport.push(config);return pending.promise}}},
  '@/src/api/httpClient':{getApiSessionScope:()=>scope,getApiEnvironmentKey:()=>env,getApiSecurityIdentity:()=>identity},
  '@/src/auth/AuthContext':{useAuth:()=>auth},
}});
const {captureStoreSetupScope,storeSetupStatusKey,storeSetupStatusOptions,prefetchVerifiedStudioStatus}=fixture('@/src/features/studio/storeSetupStatusQuery');
const {isPersistableWiezQueryKey,queryKeys}=fixture('@/src/query/queryKeys');
const {useStoreSetupStatus}=fixture('@/src/hooks/useStoreSetupStatus');
const wait=()=>new Promise(r=>setTimeout(r,5));
const waitFor=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await act(async()=>{await wait()});}assert.fail('Timed out waiting for mounted query state');};
const client=new Query.QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
let displayed;
function Consumer(){displayed=useStoreSetupStatus();return null;}
const mount=async()=>{let tree;await act(async()=>{tree=create(React.createElement(Query.QueryClientProvider,{client},React.createElement(Consumer)));await wait()});return tree};
(async()=>{
 const originalAuth=auth;const key=storeSetupStatusKey(captureStoreSetupScope('owner','brand-1'));
 assert.equal(isPersistableWiezQueryKey(key),false);
 // Fire-and-forget: auth is free to continue even before the deferred read settles.
 assert.doesNotThrow(()=>prefetchVerifiedStudioStatus({prefetchQuery(){throw Error('synthetic cache failure')}},auth.user));
 assert.equal(prefetchVerifiedStudioStatus(client,auth.user),undefined);assert.equal(transport.length,1);
 let tree=await mount();assert.equal(displayed.isSetupComplete,null);assert.equal(transport.length,1,'mounted Studio coalesces the already-started query');
 assert.equal(transport[0]._authScope,scope);assert.equal(transport[0]._securityIdentity,identity);
 await act(async()=>{pending.resolve({isSetupComplete:true,brandId:'brand-1'});await wait()});await waitFor(()=>displayed.isSetupComplete===true);assert.equal(displayed.isSetupComplete,true);
 await act(async()=>tree.unmount());tree=await mount();assert.equal(displayed.isSetupComplete,true);assert.equal(transport.length,1,'same authorized fresh scope is immediately reusable');
 await act(async()=>tree.unmount());
 // Brand switch, environment and session changes each produce different keys;
 // delayed prior response must refuse acceptance after scope/environment change.
 pending=deferred();scope=2;identity='owner:session:2:User';const old=captureStoreSetupScope('owner','brand-1');const before=storeSetupStatusOptions(old).queryFn({signal:new AbortController().signal});
 env='other';pending.resolve({isSetupComplete:true,brandId:'brand-1'});await assert.rejects(before,/scope changed/);
 assert.notDeepEqual(storeSetupStatusKey(captureStoreSetupScope('owner','brand-1')),key);
 assert.notDeepEqual(storeSetupStatusKey(captureStoreSetupScope('owner','brand-2')),storeSetupStatusKey(captureStoreSetupScope('owner','brand-1')));
 scope=3;env='sit';identity='owner:session:3:User';pending=deferred();prefetchVerifiedStudioStatus(client,auth.user);tree=await mount();
 assert.equal(displayed.isSetupComplete,null,'new session cannot render prior complete answer');await act(async()=>{pending.resolve({isSetupComplete:false,brandId:'brand-1'});await wait()});await waitFor(()=>displayed.isSetupComplete===false);assert.equal(displayed.isSetupComplete,false,'unfinished is not silently promoted');
 pending=deferred();await act(async()=>{displayed.retry();await wait()});await act(async()=>{pending.reject({response:{status:403}});await wait()});await waitFor(()=>displayed.isError);assert.equal(displayed.isSetupComplete,null,'explicit denial suppresses cached answer');assert.equal(displayed.isError,true);
 await act(async()=>tree.unmount());
 const previous=transport.length;auth={...auth,user:{id:'shopper',type:'REGULAR'}};identity='shopper:session:1:User';prefetchVerifiedStudioStatus(client,auth.user);tree=await mount();assert.equal(transport.length,previous);assert.equal(displayed.isSetupComplete,true);await act(async()=>tree.unmount());
 auth={...originalAuth,sessionSettled:false};identity='owner:session:4:User';scope=4;tree=await mount();assert.equal(transport.length,previous,'unsettled cached profile cannot trigger private read');assert.equal(displayed.isSetupComplete,null);displayed.retry();assert.equal(transport.length,previous);await act(async()=>tree.unmount());
 // Exercise the actual AuthContext validation callback using real QueryClient
 // semantics: cached bootstrap profile can satisfy fetchQuery, but must not
 // trigger the newly added private warm. A completed server read may do so.
 const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
 const authSource=fs.readFileSync(path.join(root,'src/auth/AuthContext.tsx'),'utf8');
 const ast=ts.createSourceFile('AuthContext.tsx',authSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let callback;
 function visit(n){if(ts.isVariableDeclaration(n)&&n.name.getText(ast)==='validateTokenImpl')callback=n.initializer.arguments[0].getText(ast);ts.forEachChild(n,visit)}visit(ast);assert(callback);
 const authClient=new Query.QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
 const user=originalAuth.user;authClient.setQueryData(queryKeys.auth.profile(),user);
 let profileCalls=0;const module={exports:{}};const noop=()=>{};
 const code=ts.transpileModule('module.exports = '+callback+';',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,queryClient:authClient,queryKeys,WIEZ_QUERY_STALE_TIME_MS:180000,
   getApiAccessToken:()=> 'fixture-token', getApiRefreshToken:()=> 'fixture-refresh',getApiSessionScope:()=>scope,getApiSecurityIdentity:()=>identity,
   apiClient:{get:async url=>{assert.equal(url,'/auth/profile');profileCalls++;return {data:user}}},unwrapData:x=>x,normalizeAuthUser:x=>x,
   applyActiveBrandSelection:x=>x,perfRecordUserMutation:noop,setUser:noop,setToken:noop,setStatus:noop,setSessionRecoveryPending:noop,setSessionSettled:noop,
   cacheAuthenticatedUser:noop,prefetchVerifiedStudioStatus,devAuthLog:noop,signOut:()=>assert.fail('unexpected signout'),
 });
 const beforeWarm=transport.length;pending=deferred();
 assert.equal(await module.exports(),true,'cached restore still follows unchanged auth behavior');assert.equal(profileCalls,0);assert.equal(transport.length,beforeWarm,'cached bootstrap profile must not start new warm');
 assert.equal(await module.exports({forceRefresh:true}),true);assert.equal(profileCalls,1);assert.equal(transport.length,beforeWarm+1,'only actual completed server validation triggers optional status warm');
 pending.resolve({isSetupComplete:true,brandId:'brand-1'});await wait();authClient.clear();
 client.clear();console.log('Actual QueryClient + mounted setup hook: nonblocking one-flight prefetch, same-scope warm result, new identity/environment/workspace fence, unfinished/403 and guest/unsettled denial passed.');
})().catch(e=>{client.clear();console.error(e);process.exitCode=1});
