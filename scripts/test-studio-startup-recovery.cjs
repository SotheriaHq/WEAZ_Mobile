const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.resolve(__dirname, '../app/(tabs)/studio/webview.tsx'), 'utf8');
const ast = ts.createSourceFile('webview.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let watchdog;
function visit(node) {
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useFocusEffect') {
    const callback = node.arguments[0];
    if (callback && ts.isCallExpression(callback)) {
      const body = callback.arguments[0];
      if (body?.getText(ast).includes("if (!webUrl || loadState !== 'loading')")) watchdog = body.getText(ast);
    }
  }
  ts.forEachChild(node, visit);
}
visit(ast);
assert.ok(watchdog, 'The startup watchdog must belong to the focused Studio screen.');
const timers = new Map();
let nextId = 0;
let listener;
let removed = 0;
const recovered = [];
const state = {
  currentState: 'active',
  addEventListener(event, callback) {
    assert.equal(event, 'change');
    listener = callback;
    return { remove() { removed += 1; listener = undefined; } };
  },
};
const context = {
  webUrl: 'https://weaz.me/studio', loadState: 'loading', AppState: state,
  READY_TIMEOUT_MS: 25000,
  recoverStudio: (...args) => recovered.push(args),
  setTimeout(callback, delay) { assert.equal(delay, 25000); timers.set(++nextId, callback); return nextId; },
  clearTimeout(id) { timers.delete(id); },
};
const code = ts.transpileModule(`module.exports = ${watchdog}`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
context.module = { exports: null };
vm.runInNewContext(code, context);
const cleanup = context.module.exports();
assert.equal(timers.size, 1);
state.currentState = 'background'; listener();
assert.equal(timers.size, 0, 'Backgrounding must cancel a pending reload.');
state.currentState = 'active'; listener();
assert.equal(timers.size, 1, 'Resume must grant a fresh timeout.');
Array.from(timers.values())[0]();
assert.deepEqual(recovered, [['ready-timeout']]);
cleanup();
assert.equal(timers.size, 0, 'Leaving Studio must cancel the watchdog.');
assert.equal(removed, 1);
context.loadState = 'ready';
assert.equal(context.module.exports(), undefined);
assert.equal(timers.size, 0, 'A ready page must not start a loading watchdog.');

const failure = source.match(/case 'BOOT_FAILED':([\s\S]*?)\n\s*case 'PONG':/);
assert.ok(failure, 'The web startup failure must stop the native loader.');
const result = { sessionEstablishedRef: { current: true }, resolvedRouteKey: 'overview' };
const states = [];
vm.runInNewContext(`switch ('BOOT_FAILED') { case 'BOOT_FAILED': ${failure[1]} }`, {
  ...result, setErrorMessage: (message) => assert.match(message, /could not start/),
  setLoadState: (value) => states.push(value), trackStudioWebViewEvent: () => {},
});
assert.equal(result.sessionEstablishedRef.current, false);
assert.deepEqual(states, ['error'], 'A startup failure must never establish a ready session.');
// Regression (17 Nov 2026): a brand that had just signed up opened store
// setup and got "Studio unavailable — session expired" with a Close button.
// A sign-in refusal now gets one fresh handoff silently; only a refusal that
// survives it is shown, and the panel offers Retry, never Close.
const authCase = source.match(/case 'HANDOFF_FAILED':([\s\S]*?)\n\s*case 'PROFILE_SETUP_REQUIRED':/);
assert.ok(authCase, 'The sign-in refusal handler must exist.');
const windowMs = Number(source.match(/const AUTH_AUTO_RETRY_WINDOW_MS = ([\d_]+);/)?.[1].replace(/_/g, ''));
assert.ok(windowMs > 0, 'The automatic sign-in retry must be bounded by a window.');
let now = 1_000_000;
const auth = {
  sessionEstablishedRef: { current: true },
  lastAuthAutoRetryAtRef: { current: 0 },
  retries: 0,
  states: [],
  messages: [],
};
const runAuth = (message) => vm.runInNewContext(
  `switch (message.type) { case 'AUTH_REQUIRED': case 'HANDOFF_FAILED': ${authCase[1]} }`,
  {
    message,
    Date: { now: () => now },
    AUTH_AUTO_RETRY_WINDOW_MS: windowMs,
    resolvedRouteKey: 'essentials',
    sessionEstablishedRef: auth.sessionEstablishedRef,
    lastAuthAutoRetryAtRef: auth.lastAuthAutoRetryAtRef,
    trackStudioWebViewEvent: () => {},
    retry: () => { auth.retries += 1; },
    setErrorMessage: (value) => auth.messages.push(value),
    setLoadState: (value) => auth.states.push(value),
  },
);
runAuth({ type: 'AUTH_REQUIRED', reason: 'missing_user' });
assert.equal(auth.retries, 1, 'The first refusal must hand the page a fresh session.');
assert.deepEqual(auth.states, [], 'The first refusal must not show the error panel.');
now += 1_000;
runAuth({ type: 'AUTH_REQUIRED', reason: 'missing_user' });
assert.equal(auth.retries, 1, 'A second refusal inside the window must not reload again (no loop).');
assert.deepEqual(auth.states, ['error']);
assert.match(auth.messages[0], /Retry/);
assert.doesNotMatch(auth.messages.join(' '), /expired|Close Studio/, 'The panel must not blame an expired session or send people to Close.');
now += windowMs + 1;
runAuth({ type: 'HANDOFF_FAILED', reason: 'network_or_cors_error' });
assert.equal(auth.retries, 2, 'Once the window has passed, a new refusal gets its own fresh handoff.');

const errorPanel = source.match(/\{loadState === 'error' \? \(([\s\S]*?)\) : null\}/);
assert.ok(errorPanel, 'The Studio error panel must exist.');
assert.match(errorPanel[1], /title="Retry"/);
assert.doesNotMatch(errorPanel[1], /closeStudio|title="Close"/, 'The error panel offers Retry only.');

console.log('Studio startup recovery: focus, background, resume, cleanup, failure and sign-in retry checks passed.');

// Execute native renderer loss/re-entry handlers rather than claiming hidden
// WebView reloads from a static marker. A dead renderer must be replaced once.
let terminationHandler, returnRecovery, recoverHandler, hiddenRouteHandler;
function findRecovery(node) {
  if (ts.isVariableDeclaration(node)) {
    const name = node.name.getText(ast);
    if (node.initializer && ts.isCallExpression(node.initializer)) {
      if (name === 'handleRendererTermination') terminationHandler = node.initializer.arguments[0].getText(ast);
      if (name === 'recoverStudio') recoverHandler = node.initializer.arguments[0].getText(ast);
      if (name === 'openNavigationTarget') hiddenRouteHandler = node.initializer.arguments[0].getText(ast);
    }
  }
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useFocusEffect') {
    const arg = node.arguments[0];
    if (arg && ts.isCallExpression(arg) && arg.arguments[0]?.getText(ast).includes("if (!rendererDeadRef.current || AppState.currentState")) returnRecovery = arg.arguments[0].getText(ast);
  }
  ts.forEachChild(node, findRecovery);
}
findRecovery(ast);
assert.ok(terminationHandler && returnRecovery && recoverHandler && hiddenRouteHandler);
function loadCallback(fn, variables) {
  const module={exports:null};
  vm.runInNewContext(ts.transpileModule(`module.exports = ${fn}`,{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText,{...variables,module});
  return module.exports;
}
for (const focused of [true,false]) {
  const recovered=[], errors=[], states=[], urls=[];
  let resumeListener;
  const refs={
    retryKey:1,studioScope:'a:brand:session',documentRetryKeyRef:{current:1},documentStudioScopeRef:{current:'a:brand:session'},
    rendererHandledGenerationRef:{current:null},sessionEstablishedRef:{current:true},lastInjectedRouteRef:{current:'dashboard'},
    isFocusedRef:{current:focused},rendererDeadRef:{current:false},
    AppState:{currentState:'active',addEventListener:(_type,listener)=>{resumeListener=listener;return{remove(){}};}},setWebUrl:url=>urls.push(url),
    recoverStudio:reason=>recovered.push(reason),setErrorMessage:message=>errors.push(message),setLoadState:state=>states.push(state),
  };
  const terminate=loadCallback(terminationHandler,refs);
  terminate();terminate();
  assert.equal(refs.sessionEstablishedRef.current,false);
  if (focused) assert.deepEqual(recovered,['renderer-terminated'],'duplicate renderer events remount at most once');
  else {
    assert.deepEqual(recovered,[],'hidden tab must not reload');
    assert.deepEqual(states,['error']);
    assert.equal(refs.rendererDeadRef.current,true);
    assert.deepEqual(urls,[null],'dead native renderer is detached without booting in background');
    const resume=loadCallback(returnRecovery,refs);
    refs.AppState.currentState='background';
    const clean=resume();
    assert.equal(recovered.length,0);
    refs.AppState.currentState='active';resumeListener();resumeListener();clean();
    assert.deepEqual(recovered,['renderer-terminated'],'foreground remount occurs exactly once');
  }
  refs.documentRetryKeyRef.current=2;
  terminate();
  assert.equal(recovered.length,1,'old renderer cannot terminate current generation');
}
const calls=[], clearStates=[];
const budget={
  trackStudioWebViewEvent(){},resolvedRouteKey:'overview',silentReloadsRef:{current:0},MAX_SILENT_RELOADS:1,
  retry:()=>calls.push('retry'),sessionEstablishedRef:{current:true},documentStudioScopeRef:{current:'scope'},
  documentRetryKeyRef:{current:1},setWebUrl:value=>calls.push(value),setErrorMessage:()=>{},setLoadState:state=>clearStates.push(state),
};
const recover=loadCallback(recoverHandler,budget);
recover('renderer-terminated');recover('renderer-terminated');
assert.deepEqual(calls,['retry',null],'only one automatic remount; exhausted state discards dead surface and exposes manual Retry');
assert.equal(budget.documentStudioScopeRef.current,null);
assert.equal(budget.documentRetryKeyRef.current,null);
assert.deepEqual(clearStates,['error']);

const navigations=[];
const navVars={
  getTrustedAliasPath:target=>target==='alias'?{type:'u',value:'demo'}:null,
  classifyStudioWebUrl:target=>target==='studio'?{type:'studio'}:target==='native'?{type:'native',path:'/settings',nativeRoute:'/settings'}:{type:'external',url:'https://synthetic.invalid'},
  trustedOrigins:new Set(),isFocusedRef:{current:false},lastInjectedRouteRef:{current:'overview'},perfMark(){},drillDownPush:target=>navigations.push(target),
  trackStudioWebViewEvent(){},sanitizePathForTelemetry:value=>value,sanitizeUrlForTelemetry:value=>value,
  WebBrowser:{openBrowserAsync:async url=>navigations.push(url)},toast:{info:message=>navigations.push(message)},
};
const openHidden=loadCallback(hiddenRouteHandler,navVars);
assert.equal(openHidden('studio','navigation'),true);
for(const target of ['alias','native','external']) assert.equal(openHidden(target,'route-report'),false);
assert.deepEqual(navigations,[],'prewarmed hidden content never opens unrelated native screens');
assert.equal(navVars.lastInjectedRouteRef.current,null,'a hidden native route report leaves foreground route reconciliation eligible');
console.log('Studio renderer-loss and hidden navigation fixtures passed (bounded foreground remount, stale-event isolation, no background route interruptions).');
