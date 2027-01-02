const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function loadVisit() {
  const mod = { exports: {} };
  const js = ts.transpileModule(read('src/features/studio/studioVisit.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInThisContext(`(function(module,exports){${js}\n})`)(mod, mod.exports);
  return mod.exports;
}

{
  const visit = loadVisit();
  visit.noteStudioPathChange('/inbox', '/studio/webview', 'studio');
  assert.equal(visit.readStudioOrigin(), '/inbox', 'Back leaves studio for the screen it was opened from');
  visit.noteStudioPathChange('/studio/webview', '/studio/finance', 'studio');
  assert.equal(visit.readStudioOrigin(), '/inbox', 'moving inside studio keeps the origin');
  visit.noteStudioPathChange('/studio/finance', '/settings', 'studio');
  visit.noteStudioPathChange('/settings', '/studio/webview', 'studio');
  assert.equal(visit.readStudioOrigin(), '/inbox', 'a screen stacked over studio does not restart the visit');
  visit.noteStudioPathChange('/studio/webview', '/market', 'market');
  visit.noteStudioPathChange('/market', '/studio/webview', 'studio');
  assert.equal(visit.readStudioOrigin(), '/market', 'a new visit records a new origin');
}

{
  const visit = loadVisit();
  for (const ignored of [null, '/login']) {
    visit.noteStudioPathChange(ignored, '/studio/webview', 'studio');
    assert.equal(visit.readStudioOrigin(), null, `${ignored} is not somewhere to go back to`);
    visit.noteStudioPathChange('/studio/webview', '/me', 'me');
  }
}

{
  const visit = loadVisit();
  assert.deepEqual(visit.readStudioWebPosition({ idx: 3, overlay: true }), { index: 3, overlay: true });
  assert.equal(visit.readStudioWebPosition({}), null);
  assert.equal(visit.readStudioWebPosition({ idx: Number.NaN }), null);
  const at = (index, overlay = false) => ({ index, overlay });
  assert.equal(visit.resolveStudioBackStep(at(4), 2, true), 'page', 'steps through studio history first');
  assert.equal(visit.resolveStudioBackStep(at(2), 2, true), 'leave', 'the start of the visit leaves studio');
  assert.equal(visit.resolveStudioBackStep(at(2, true), 2, true), 'page', 'an open overlay closes first');
  assert.equal(visit.resolveStudioBackStep(at(4), 2, false), 'page', 'SPA history index is authoritative when native canGoBack lags');
  assert.equal(visit.resolveStudioBackStep(at(2,true),2,false),'page','overlay is authoritative even without native canGoBack');
  assert.equal(visit.resolveStudioBackStep(at(2),2,false),'leave');
}

{
  const visit=loadVisit();
  visit.noteStudioPathChange('/','/studio','studio','A');
  assert.equal(visit.readStudioOrigin(),'/');
  visit.noteStudioPathChange('/studio','/studio','studio','B');
  assert.equal(visit.readStudioOrigin(),null,'new actor cannot inherit prior native origin');
  const at=index=>({index,overlay:false});
  let trail=[];
  trail=visit.observeStudioRoute(trail,'/studio',at(5),false,false);
  trail=visit.observeStudioRoute(trail,'/studio?tab=store',at(6),true,false);
  trail=visit.observeStudioRoute(trail,'/studio?tab=orders',at(7),true,false);
  assert.equal(visit.studioObservedBackPath(trail),'/studio?tab=store');
  trail=visit.observeStudioRoute(trail,'/studio?tab=store',at(6),false,true);
  assert.equal(visit.studioObservedBackPath(trail),'/studio');
  trail=visit.observeStudioRoute(trail,'/studio',at(5),false,true);
  assert.equal(visit.studioObservedBackPath(trail),null);
  let replaceTrail=visit.observeStudioRoute([], '/studio', at(5), false, false);
  replaceTrail=visit.observeStudioRoute(replaceTrail,'/studio?tab=store',at(5),true,false);
  replaceTrail=visit.observeStudioRoute(replaceTrail,'/studio?tab=orders',at(5),true,false);
  assert.equal(visit.studioObservedBackPath(replaceTrail),'/studio?tab=store','replace-only fallback preserves the explicitly visited section');
  replaceTrail=visit.observeStudioRoute(replaceTrail,'/studio?tab=store',at(5),false,true);
  assert.equal(visit.studioObservedBackPath(replaceTrail),'/studio');
  assert.equal(visit.studioBackAnswered({path:'/studio',position:at(5)},'/studio',at(5)),false);
  assert.equal(visit.studioBackAnswered({path:'/studio',position:{index:5,overlay:true}},'/studio',at(5)),true);
  const shell=read('app/(tabs)/studio/webview.tsx');
  const back=shell.slice(shell.indexOf('const handleStudioBack = useCallback'),shell.indexOf('/*',shell.indexOf('const handleStudioBack = useCallback')));
  const body=back.match(/useCallback\(\(\) => \{([\s\S]*)\}, \[canGoBack/)[1];
  const ref=current=>({current});
  const calls=[];
  let now=0;
  const context={
    ...visit,Date:{now:()=>now},loadStateRef:ref('ready'), webViewRef:ref({injectJavaScript:script=>calls.push(script),goBack:()=>calls.push('native-back')}),
    webPositionRef:ref(at(7)),lastWebPathRef:ref('/studio?tab=orders'),visitBaseRef:ref(5),
    backIntentRef:ref(null),webBackPendingRef:ref(false),catalogEntryRef:ref(null),visitTrailRef:ref([]),recordedIntentRef:ref(null),lastInjectedRouteRef:ref(null),
    canGoBack:false,resolvedRouteKey:'orders',trustedOrigins:new Set(['https://fixture.example']),
    classifyStudioWebUrl:p=>({type:p.startsWith('/studio')?'studio':'blocked'}),getStudioRouteReport:()=>({studioRouteReport:'ok'}),
    closeStudio:()=>calls.push('exit'),
  };
  const compiled=ts.transpileModule('function back(){'+body+'}',{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText;
  vm.runInNewContext(compiled,context);context.back();assert.match(calls.pop(),/window.history.back/);
  context.back();assert.equal(calls.length,0,'duplicate hardware/top back while awaiting ACK does not exit');
  context.backIntentRef.current=null;context.webPositionRef.current=at(6);context.lastWebPathRef.current='/studio?tab=store';
  context.back();assert.match(calls.pop(),/window.history.back/);
  context.backIntentRef.current=null;context.webPositionRef.current=at(5);context.lastWebPathRef.current='/studio';
  context.back();assert.equal(calls.pop(),'exit');
  context.visitTrailRef.current=visit.observeStudioRoute(visit.observeStudioRoute([],'/studio',at(5),false,false),'/studio?tab=store',at(5),true,false);
  context.lastWebPathRef.current='/studio?tab=store';context.back();assert.match(calls.pop(),/__WIEZ_STUDIO_NAV_GO__.*"\/studio".*replace:true/);
  now=1300;context.back();assert.equal(calls.pop(),'exit','dead document bounded fallback still exits on explicit Back');
  context.backIntentRef.current=null;context.webPositionRef.current={index:5,overlay:true};context.back();assert.match(calls.pop(),/window.history.back/);
  // Exact W756 editor uses /new?collectionId&mode=edit, not an /:id/edit route.
  // Details is a same-URL history overlay; first native Back closes the step,
  // preserving the editor and prior Collection management list/filters.
  const store='/studio/store?view=collections';
  const editor='/studio/store/collections/new?collectionId=test-collection&mode=edit';
  const {createScriptRequire}=require('./helpers/mobile-script-require');
  const fixture=createScriptRequire({repoRoot:root,mocks:{'@/src/config/env':{env:{webAppUrl:'https://fixture.example',trustedWebOrigins:[]}}}});
  const routes=fixture('@/src/features/studio/studioRoutes');
  assert.equal(routes.getStudioRouteReport(store).routeKey,'store');
  assert.equal(routes.getStudioRouteReport(editor).routeKey,'createCollection');
  let wizardTrail=visit.observeStudioRoute([],store,at(5),false,false);
  wizardTrail=visit.observeStudioRoute(wizardTrail,editor,at(6),false,false);
  wizardTrail=visit.observeStudioRoute(wizardTrail,editor,{index:6,overlay:true},false,false);
  assert.equal(visit.studioObservedBackPath(wizardTrail),store);
  context.visitTrailRef.current=wizardTrail;context.lastWebPathRef.current=editor;
  context.backIntentRef.current=null;context.webPositionRef.current={index:6,overlay:true};context.back();assert.match(calls.pop(),/window.history.back/);
  const wizardIntent=context.backIntentRef.current;
  assert.equal(visit.studioBackAnswered(wizardIntent,editor,{index:6,overlay:false}),true,'same editor step closure acknowledges only overlay change');
  context.backIntentRef.current=null;context.webPositionRef.current=at(6);
  context.visitTrailRef.current=visit.observeStudioRoute(wizardTrail,editor,at(6),false,true);
  context.back();assert.match(calls.pop(),/window.history.back/,'second Back follows actual same-visit browser history');
  context.backIntentRef.current=null;context.webPositionRef.current=at(5);
  context.visitTrailRef.current=visit.observeStudioRoute(visit.observeStudioRoute([],store,at(5),false,false),editor,at(5),true,false);
  context.back();assert.match(calls.pop(),/__WIEZ_STUDIO_NAV_GO__.*"\/studio\/store\?view=collections".*replace:true/,'fallback restores exact prior list when browser replaced instead of pushing');
  // Run the injected history shim itself, proving absolute and query-only
  // arguments are normalized to the actual current relative browser location.
  const shim=shell.slice(shell.indexOf('var originalPushState = history.pushState;'),shell.indexOf('// Store setup / Studio web forms'));
  const events=[];let current=new URL('https://fixture.example'+store), historyState={idx:5};
  const window={get location(){return current},ReactNativeWebView:{postMessage:x=>events.push(JSON.parse(x))},addEventListener(){}};
  const history={get state(){return historyState},pushState(state,title,url){historyState=state;current=new URL(url,current)},replaceState(state,title,url){historyState=state;current=new URL(url,current)}};
  vm.runInNewContext(shim,{window,history});
  history.pushState({idx:6},'',editor);assert.equal(events.at(-1).path,editor);
  history.pushState({idx:6,__wiezOverlay:true},'','https://fixture.example'+editor);assert.equal(events.at(-1).path,editor);assert.equal(events.at(-1).overlay,true);
  history.replaceState({idx:6},'','?collectionId=test-collection&mode=edit');assert.equal(events.at(-1).path,editor);assert.equal(events.at(-1).overlay,false);

  const stateChange=shell.slice(shell.indexOf('const handleNavigationStateChange'),shell.indexOf('const openNavigationTarget'));
  assert.doesNotMatch(stateChange,/injectJavaScript\(buildStudioThemeBootScript/,'same-document overlay transitions must not repaint global theme');
  assert.match(shell,/onPress=\{handleStudioBack\}/);
  assert.match(shell,/BackHandler.addEventListener\('hardwareBackPress',[\s\S]*?handleStudioBack\(\)/);
}
console.log('studio visit contract: ok');

{
  const mod = { exports: {} };
  const js = ts.transpileModule(read('src/features/studio/storeVerificationHeader.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInThisContext(`(function(module,exports){${js}\n})`)(mod, mod.exports);
  const { getStoreVerificationHeader } = mod.exports;
  const neutral = { label: 'Verification', accessibilityLabel: 'View brand verification', verified: false, active: false };
  assert.deepEqual(getStoreVerificationHeader(null, 'brand-a'), neutral);
  assert.deepEqual(getStoreVerificationHeader({ scope: 'brand-a', status: 'unknown' }, 'brand-a'), neutral);
  assert.equal(getStoreVerificationHeader({ scope: 'brand-a', status: 'PHYSICAL_PENDING' }, 'brand-a').label, 'Pending visit');
  assert.equal(getStoreVerificationHeader({ scope: 'brand-a', status: 'APPROVED' }, 'brand-a').verified, true);
  assert.deepEqual(getStoreVerificationHeader({ scope: 'brand-a', status: 'APPROVED' }, 'brand-b'), neutral);
  const shell = read('app/(tabs)/studio/webview.tsx');
  assert.match(shell, /resolvedRouteKey === 'store' \? \(\s*<Pressable/);
  assert.match(shell, /onPress=\{\(\) => navigateStudioInPlace\('verification'\)\}/);
  assert.equal(getStoreVerificationHeader({ scope: 'brand-a', status: 'PENDING' }, 'brand-a').label, 'Pending review');
  assert.equal(getStoreVerificationHeader({ scope: 'brand-a', status: 'CANCELLED' }, 'brand-a').label, 'Cancelled');
  assert.match(shell, /trustedOrigins\.has\(source\.origin\).*\/studio\/verification/);
  const routes = read('src/features/studio/studioRoutes.ts');
  assert.match(routes, /normalized === '\/studio\/verification\/submitted'\) return 'verification'/);
  assert.match(shell, /dataset\.nativeStoreVerification = 'true'/);
}
