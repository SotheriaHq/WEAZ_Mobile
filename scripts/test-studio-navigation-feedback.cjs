const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function compile(code, context) {
  const module = { exports: {} };
  const compiled = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(compiled, { module, exports: module.exports, ...context });
  return module.exports;
}
const routes = compile(fs.readFileSync(path.join(root, 'src/features/studio/studioRoutes.ts'), 'utf8'), {
  URL, URLSearchParams, require: () => ({ env: { webAppUrl: 'https://weaz.me', trustedWebOrigins: [] } }),
});
const { getStudioRouteReport, getStudioRouteSignature } = routes;
assert.equal(getStudioRouteReport('/studio?tab=customers').routeKey, 'customers');
assert.equal(getStudioRouteReport('/studio').routeKey, 'overview');
assert.equal(getStudioRouteReport('/unrelated'), null);
const product = getStudioRouteReport('/studio/store/products/product-2/edit');
assert.equal(product.productId, 'product-2');
assert.equal(product.studioRouteReport, getStudioRouteSignature('editProduct', { productId: 'product-2' }));
assert.equal(getStudioRouteReport('/studio/store/products/new').productId, '');
assert.equal(getStudioRouteReport('/studio/custom-orders/order-2').orderId, 'order-2');
assert.equal(getStudioRouteReport('/studio/store/products/%/edit'), null);

const source = fs.readFileSync(path.join(root, 'app/(tabs)/studio/webview.tsx'), 'utf8');
const ast = ts.createSourceFile('screen.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let effect, messageHandler, profileReplayEffect, eligibility, resetScopeEffect;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'isStudioEligible') eligibility = node.initializer.getText(ast);
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect') {
    const fn = node.arguments[0];
    if (fn?.getText(ast).includes('StudioApi.createHandoff(intendedPath)')) effect = fn.getText(ast);
    if (fn?.getText(ast).includes('documentStudioScopeRef.current === studioScope')) resetScopeEffect = fn.getText(ast);
    if (fn?.getText(ast).includes('const deferred = deferredProfileSetupRef.current')) profileReplayEffect = fn.getText(ast);
  }
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useCallback' &&
      node.arguments[0]?.getText(ast).includes("message.action === 'STORE_SETUP_COMPLETE'")) messageHandler = node.arguments[0].getText(ast);
  ts.forEachChild(node, visit);
}
visit(ast);
assert.ok(effect, 'Exercise the actual Studio routing effect.');
function run(routeKey, report, params = {}, overrides = {}) {
  const commands = [];
  const cleanup = compile(`module.exports = (${effect})();`, {
    status: 'authenticated', invalidRouteKey: false, isStudioEligible: true, hasBrandWorkspace: true,
    actorId: 'actor', nativeIdentity: 'actor:session:1:User', getApiSecurityIdentity: () => 'actor:session:1:User',
    isFocusedRef: { current: true }, storeSetupComplete: true, resolvedRouteKey: routeKey, reportedRouteSignature: report,
    productId: params.productId, orderId: params.orderId, getStudioRouteSignature,
    sessionEstablishedRef: { current: true }, loadStateRef: { current: 'ready' },
    webViewRef: { current: {} }, pendingRouteRef: { current: null },
    navigateStudioInPlace: (...args) => commands.push(args),
    STORE_SETUP_EXEMPT_ROUTES: new Set(['setup', 'essentials']),
    ...overrides,
  });
  cleanup();
  return commands;
}
for (const key of ['overview', 'customers', 'analytics', 'orders']) {
  assert.equal(run(key, getStudioRouteSignature(key)).length, 0,
    'A web report must update chrome without injecting another navigation.');
}
assert.equal(run('editProduct', product.studioRouteReport, { productId: 'product-2' }).length, 0);
assert.equal(run('customers', '').length, 1, 'An explicit island intent must still navigate.');
assert.equal(run('customers', '', {}, { isFocusedRef: { current: false }, storeSetupComplete: null }).length, 0,
  'A hidden retained document must not start while store ownership readiness is unresolved.');
assert.equal(run('customers', '', {}, { isFocusedRef: { current: true }, storeSetupComplete: null }).length, 1,
  'Unknown setup does not suppress an explicit foreground Studio intent.');
assert.equal(run('analytics', getStudioRouteSignature('customers')).length, 1,
  'An external destination must not be swallowed by an older web report.');
assert.equal(run('customers', '', {}, { getApiSecurityIdentity: () => 'next:session:1:User' }).length, 0,
  'A retained screen cannot navigate its old document after the credential changes.');

const { getActiveBrandId } = compile(fs.readFileSync(path.join(root, 'src/auth/brandAccess.ts'), 'utf8'), {});
const { queryKeys } = compile(fs.readFileSync(path.join(root, 'src/query/queryKeys.ts'), 'utf8'), {});
const {createScriptRequire}=require('./helpers/mobile-script-require');
const fixture=createScriptRequire({repoRoot:root,mocks:{'@/src/api/BrandApi':{brandApi:{}},'@/src/api/httpClient':{getApiSecurityIdentity:()=> 'actor:session:1:User',getApiSessionScope:()=>1,getApiEnvironmentKey:()=> 'sit'}}});
const {captureStoreSetupScope,isCurrentStoreSetupScope,storeSetupStatusKey}=fixture('@/src/features/studio/storeSetupStatusQuery');
const user = { id: 'actor', type: 'BRAND', activeBrandId: null,
  brandMemberships: [{ brandId: 'brand-a', role: 'OWNER', status: 'ACTIVE', isOwner: true }] };
assert.ok(messageHandler, 'Exercise the actual scoped message handler.');
function publishMessage(overrides = {}, message = { type: 'ACTION_COMPLETE', action: 'STORE_SETUP_COMPLETE' }) {
  const writes = [], invalidates = [], routes = [];
  const scope = 'actor:brand-a:actor:session:1:User';
  const handler = compile(`module.exports = ${messageHandler};`, {
    actorId: user.id, activeBrandId: getActiveBrandId(user), nativeIdentity: 'actor:session:1:User', studioScope: scope,
    currentStudioScopeRef: { current: scope }, documentStudioScopeRef: { current: scope },
    retryKey: 1, documentRetryKeyRef: { current: 1 }, loadStateRef: {current:'ready'}, isFocusedRef: {current:true}, deferredSetupCompleteRef:{current:null},
    getApiSecurityIdentity: () => 'actor:session:1:User', webBackPendingRef: { current: false }, webPositionRef: { current: null }, visitBaseRef: { current: 0 }, visitMovedRef: { current: false }, lastPageSignalRef: { current: 0 },
    trackStudioWebViewEvent() {}, sanitizePathForTelemetry() {}, queryKeys,
    setupQueryScope:captureStoreSetupScope(user.id,getActiveBrandId(user)), isCurrentStoreSetupScope,storeSetupStatusKey,
    queryClient: { setQueryData(key, update) { writes.push({ key: Array.from(key), value: update({ isSetupComplete: false }) }); },
      invalidateQueries({ queryKey }) { invalidates.push(Array.from(queryKey)); return Promise.resolve(); } },
    router: { setParams: value => routes.push(value) }, ...overrides,
  });
  handler({ nativeEvent: { url: 'https://weaz.me/studio', data: JSON.stringify(message) } });
  return { writes, invalidates, routes, handler };
}
const publication = publishMessage();
assert.deepEqual(publication.writes[0].key, Array.from(storeSetupStatusKey(captureStoreSetupScope(user.id, getActiveBrandId(user)))));
assert.deepEqual(publication.invalidates[0], publication.writes[0].key);
assert.equal(publication.writes[0].value.isSetupComplete, true);
assert.equal(publication.routes[0].routeKey, 'store');
assert.equal(publishMessage({ currentStudioScopeRef: { current: 'actor:brand-b:new-session' } }).writes.length, 0,
  'A delayed old-workspace message cannot update the new workspace.');
assert.equal(publishMessage({ setupQueryScope:{...captureStoreSetupScope(user.id,getActiveBrandId(user)),environment:'older'} }).writes.length,0, 'An old environment cannot update the current setup status.');
assert.equal(publishMessage({ documentRetryKeyRef: { current: 2 } }).writes.length, 0, 'An old remounted renderer cannot update current document state.');
const hiddenPublication=publishMessage({isFocusedRef:{current:false}});
assert.equal(hiddenPublication.writes.length,1,'Hidden scoped publication may reconcile server-owned cache');
assert.equal(hiddenPublication.routes.length,0,'Hidden Studio cannot change visible route params');
assert.equal(publishMessage({ getApiSecurityIdentity: () => 'other:session:1:User' }).writes.length, 0,
  'A credential change is enforced even before the next React render.');
assert.match(source, /router\.setParams\(report as never\)/);
const layout = fs.readFileSync(path.join(root, 'app/(tabs)/_layout.tsx'), 'utf8');
assert.equal((layout.match(/studioRouteReport: ''/g) || []).length, 1,
  'Only the native-stack return intent must clear the report marker.');
const visibleHop = layout.slice(layout.indexOf('if (injected && onStudioWebView)'), layout.indexOf('if (injected) {', layout.indexOf('if (injected && onStudioWebView)')));
assert.ok(visibleHop.includes("releaseNavigationLock('studio_in_place')"));
assert.doesNotMatch(visibleHop, /router\.setParams/, 'The visible SPA owns selection until the route report arrives.');
console.log('Studio feedback regression: route resources, observed-only effects and explicit intents passed.');

assert.ok(eligibility,'Exercise actual WebView admission');
const {isBrandAccount}=compile(fs.readFileSync(path.join(root,'src/auth/brandAccess.ts'),'utf8'),{});
const staff={id:'staff',type:'REGULAR',activeBrandId:'brand-a',brandMemberships:[{brandId:'brand-a',role:'MANAGER',status:'ACTIVE'}]};
const staffEligible=compile('module.exports = '+eligibility,{user:staff,hasBrandWorkspace:true,isBrandAccount});
assert.equal(staffEligible,false);assert.equal(run('customers','',{}, {isStudioEligible:staffEligible,setErrorMessage:()=>{},setLoadState:()=>{}}).length,0);
assert.equal(compile('module.exports = '+eligibility,{user:{type:'REGULAR'},hasBrandWorkspace:false,isBrandAccount}),false);
const deferredProfileSetupRef={current:null}, navigation=[];
const profile=publishMessage({isFocusedRef:{current:false},deferredProfileSetupRef,toast:{info:()=>navigation.push('toast')},router:{replace:target=>navigation.push(target)},closeStudio:()=>navigation.push('close'),describeMissingBrandProfileFields:()=>''},{type:'PROFILE_SETUP_REQUIRED',reason:'brand-profile',missingFields:['location']});
assert.equal(navigation.length,0,'Hidden Studio must not navigate or toast');assert.ok(deferredProfileSetupRef.current);
assert.ok(profileReplayEffect,'Exercise actual focus replay effect');
const deferred=deferredProfileSetupRef.current;
function replay(scope,isFocused=true){compile('module.exports = ('+profileReplayEffect+')();',{isFocused,studioScope:scope,deferredProfileSetupRef,handleMessage:profile.handler});}
replay(deferred.scope,false);assert.equal(navigation.length,0);assert.ok(deferredProfileSetupRef.current);
replay('different-workspace');assert.equal(navigation.length,0);assert.equal(deferredProfileSetupRef.current,null);
const focus={current:false};const q={current:null};const actual=publishMessage({isFocusedRef:focus,deferredProfileSetupRef:q,toast:{info:()=>{}},router:{replace:target=>navigation.push(target)},closeStudio:()=>{},describeMissingBrandProfileFields:()=>''},{type:'PROFILE_SETUP_REQUIRED',reason:'brand-profile'});
focus.current=true;compile('module.exports = ('+profileReplayEffect+')();',{isFocused:true,studioScope:q.current.scope,deferredProfileSetupRef:q,handleMessage:actual.handler});assert.deepEqual(navigation,['/catalog/edit-profile']);assert.equal(q.current,null);
console.log('Actual brand-only browser admission and scoped hidden-profile focus recovery passed');

assert.ok(resetScopeEffect);const abandoned={current:{scope:'workspace-A',message:{type:'PROFILE_SETUP_REQUIRED'}}};
compile('module.exports = ('+resetScopeEffect+')();',{documentStudioScopeRef:{current:'workspace-A'},documentRetryKeyRef:{current:1},studioScope:'workspace-B',phoneVerification:{current:null},deferredProfileSetupRef:abandoned,deferredSetupCompleteRef:{current:'workspace-A'},sessionEstablishedRef:{current:true},handoffFlightRef:{current:null},bootStartedAtRef:{current:null},rendererDeadRef:{current:false},rendererHandledGenerationRef:{current:1},lastInjectedRouteRef:{current:'old'},pendingRouteRef:{current:null},webPositionRef:{current:null},visitBaseRef:{current:0},visitMovedRef:{current:false},visitTrailRef:{current:[]},lastWebPathRef:{current:null},backIntentRef:{current:null},recordedIntentRef:{current:null},webBackPendingRef:{current:false},setWebUrl:()=>{},setCanGoBack:()=>{},setLoadState:()=>{}});assert.equal(abandoned.current,null,'A→B→A must not restore an old profile assessment');

// Actual cold effect: a hidden warm, foreground entry, and route changes
// share one in-flight one-use handoff. Only the existing entry path is used
// for authentication; the latest authorized destination is pending for READY.
async function checkHandoffRaces() {
  function fixture() {
    const scope='actor:brand-a:actor:session:1:User';
    const calls=[], urls=[], states=[], failures=[], pending=[];
    const state={
      status:'authenticated',invalidRouteKey:false,isStudioEligible:true,hasBrandWorkspace:true,
      actorId:'actor',nativeIdentity:'actor:session:1:User',getApiSecurityIdentity:()=>state.nativeIdentity,
      studioScope:scope,currentStudioScopeRef:{current:scope},documentStudioScopeRef:{current:null},documentRetryKeyRef:{current:null},
      storeSetupComplete:true,setupCompleteRef:{current:true},resolveStudioSetupAccess:(route,complete)=>complete===true||['setup','essentials'].includes(route)?'allow':complete===false?'setup':'check',
      retryKey:1,sessionEstablishedRef:{current:false},sessionBootedForRef:{current:null},sessionOwnerNowRef:{current:'actor:brand-a'},
      handoffFlightRef:{current:null},bootStartedAtRef:{current:null},pendingRouteRef:{current:null},lastInjectedRouteRef:{current:null},
      loadStateRef:{current:'booting'},webViewRef:{current:null},isFocusedRef:{current:false},
      setupRedirectNotifiedRef:{current:false},reportedRouteSignature:'',
      buildStudioPath:routes.buildStudioPath,getStudioRouteSignature,
      StudioApi:{createHandoff(path){calls.push(path);return new Promise((resolve,reject)=>pending.push({resolve,reject}));}},
      ExpoImage:{clearMemoryCache:async()=>{calls.push('clear-memory');}},
      schemeRef:{current:'light'},buildStudioWebUrl:({routeKey,params,handoffCode})=>({routeKey,params,handoffCode}),
      setWebUrl:url=>urls.push(url),setLoadState:value=>{states.push(value);state.loadStateRef.current=value;},
      setErrorMessage:text=>failures.push(text),trackStudioWebViewEvent(){},navigateStudioInPlace(){},
      STORE_SETUP_EXEMPT_ROUTES:new Set(['setup','essentials']),toast:{info(){}},router:{replace(){}},
    };
    const run=(routeKey,params={})=>compile(`module.exports = (${effect})();`,{...state,resolvedRouteKey:routeKey,productId:params.productId,orderId:params.orderId});
    return {state,calls,urls,states,failures,pending,run};
  }
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  const f=fixture();
  const cancelWarm=f.run('overview');
  assert.deepEqual(f.calls,['/studio']);
  cancelWarm(); f.state.isFocusedRef.current=true;
  const cancelForeground=f.run('store');
  assert.deepEqual(f.calls,['/studio'],'focus and route changes share the hidden warm without issuing a second code or clearing memory');
  cancelForeground();
  f.run('orders');
  assert.equal(f.state.pendingRouteRef.current.routeKey,'orders');
  f.pending[0].resolve({code:'test-only',expiresAt:'2099-01-01T00:00:00Z'});
  await settle();
  assert.equal(f.urls.length,1);
  assert.equal(f.urls[0].routeKey,'overview','exchange stays bound to original allowlisted path');
  assert.equal(f.state.pendingRouteRef.current.routeKey,'orders','latest authorized route waits for READY');
  assert.equal(f.state.documentRetryKeyRef.current,1);
  assert.deepEqual(f.states,['loading']);

  const stale=fixture();
  stale.run('overview');
  stale.state.currentStudioScopeRef.current='actor:other:another-session';
  stale.pending[0].resolve({code:'wrong-scope'});
  await settle();
  assert.equal(stale.urls.length,0,'a late old-workspace handoff cannot install a WebView');

  const revoked=fixture();
  revoked.run('overview');
  revoked.state.setupCompleteRef.current=false;
  revoked.pending[0].resolve({code:'revoked'});
  await settle();
  assert.equal(revoked.urls.length,0,'an unapproved setup capability cannot install the returned handoff');

  const retry=fixture();
  const cancelOld=retry.run('overview');
  cancelOld(); retry.state.handoffFlightRef.current=null; retry.state.retryKey=2;
  retry.run('store');
  assert.deepEqual(retry.calls,['/studio','/studio?tab=store']);
  retry.pending[0].resolve({code:'old'});
  retry.pending[1].resolve({code:'new'});
  await settle();
  assert.equal(retry.urls.length,1);
  assert.equal(retry.urls[0].handoffCode,'new');
  assert.equal(retry.state.documentRetryKeyRef.current,2);

  const failed=fixture();
  failed.run('overview');
  failed.pending[0].reject(new Error('synthetic handoff failure'));
  await settle();
  assert.deepEqual(failed.states,['error']);
  failed.state.isFocusedRef.current=true;
  failed.run('overview');
  assert.equal(failed.calls.length,1,'failed handoff requires deliberate retry, not a route/focus churn loop');
  console.log('Actual Studio handoff race fixtures passed: one warm/foreground/route handoff, latest target, revocation, scope and retry generation isolation.');
}
checkHandoffRaces().catch(error=>{console.error(error);process.exitCode=1;});
