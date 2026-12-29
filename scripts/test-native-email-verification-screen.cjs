'use strict';
// Mounted native verification of synthetic explicit app links. No device, real
// transport, mail, secure storage, provider, or real credentials are used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const renderer = require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

const root = path.resolve(__dirname, '..');
const modules = new Map();
const routes = [], requests = [], refreshes = [];
const listeners = new Set();
let auth, params, result;
const appState = {
  currentState: 'background',
  addEventListener(event, handler) {
    assert.equal(event, 'change');
    listeners.add(handler);
    return { remove: () => listeners.delete(handler) };
  },
};
const native = {
  AppState: appState,
  View: 'View',
  Pressable: 'Pressable',
  Linking: { openURL: () => assert.fail('No external navigation') },
  StyleSheet: { create: s => s, absoluteFill: {} },
};
const colors = { surface: '#fff', surfaceAlt: '#fff', border: '#111', danger: '#f00', bg: '#fff' };
const tokens = {
  auth: { screenGradientLight: ['#fff','#fff'], screenGradientDark: ['#000','#000'], cardGradientLight: ['#fff','#fff'], cardGradientDark: ['#000','#000'], gold: '#aa0' },
  colors: { shadow: '#000' }, spacing: { lg: 12, md: 8, xl: 16, '2xl': 20 }, radius: { lg: 8 },
};
const env = { apiBaseUrl: 'https://example.invalid/api', webAppUrl: 'https://example.invalid' };
const fetchFixture = async (url, options) => {
  assert.equal(url, env.apiBaseUrl + '/auth/verify-email/confirm');
  assert.equal(options.method, 'POST');
  assert.equal(options.credentials, 'omit');
  assert.deepEqual(options.headers, { 'Content-Type': 'application/json', Accept: 'application/json' });
  assert.deepEqual(JSON.parse(options.body), { token: params.token });
  requests.push(params.token);
  const code = result;
  return { ok: code === 200, status: code, json: async () => ({ data: { verified: true, message: 'Synthetic confirmed' } }) };
};
function load(relative) {
  if (modules.has(relative)) return modules.get(relative);
  const filename = path.join(root, relative);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, jsx: ts.JsxEmit.React, esModuleInterop: true },
    fileName: filename,
  }).outputText;
  const mod = { exports: {} };
  const imports = name => {
    if (name === 'react') return React;
    if (name === 'react-native') return native;
    if (name === 'expo-router') return { router: { replace: route => routes.push(route) }, useLocalSearchParams: () => params };
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({top: 0, bottom: 0}) };
    if (name === 'expo-linear-gradient') return { LinearGradient: 'View' };
    if (name === '@/components/ui/KeyboardAwareFormScroll') return { KeyboardAwareFormScroll: ({children}) => React.createElement('View', {}, children) };
    if (name === '@/src/config/env') return { env };
    if (name === '@/src/auth/AuthContext') return { useAuth: () => auth };
    if (name === '@/src/auth/confirmEmailFromAppLink') return load('src/auth/confirmEmailFromAppLink.ts');
    if (name === '@/src/auth/brandAccess') return load('src/auth/brandAccess.ts');
    if (name === '@/src/auth/adminEmailContinuation') return { adminEmailContinuationUrl: () => assert.fail('Unexpected admin handoff') };
    if (name === '@/src/auth/pendingEmailVerification') return { spendEmailVerificationToken: () => assert.fail('Explicit confirmation must not spend legacy token') };
    if (name === '@/src/styles/tokens') return { tokens };
    if (name === '@/src/theme/ThemeProvider') return { useTheme: () => ({ theme: { colors }, scheme: 'light' }) };
    if (name === '@/components/ui/AppText') return { AppText: props => React.createElement('Text', props, props.children) };
    if (name === '@/components/ui/Button') return { Button: props => React.createElement('Pressable', props, React.createElement('Text', {}, props.title)) };
    if (name === '@/components/ui/MuseLoader') return { MuseLoader: () => React.createElement('View') };
    if (name === '@/src/brand/AruMark') return { __esModule: true, default: () => React.createElement('View') };
    throw Error('Unexpected import: '+name);
  };
  new Function('module','exports','require','fetch',source)(mod,mod.exports,imports,fetchFixture);
  modules.set(relative,mod.exports);
  return mod.exports;
}

const Verify = load('app/(auth)/verify-email.tsx').default;
const getButton = (tree,id) => tree.root.findAll(node=>node.type==='Pressable'&&node.props.testID===id);
const display = (tree,text) => tree.root.findAll(node=>node.type==='Text'&&node.props.children===text).length;
const foreground = async () => {
  await renderer.act(async () => {
    appState.currentState='active';
    for (const listener of [...listeners]) { listener('active'); listener('active'); }
    await Promise.resolve();
  });
};
async function mount(token, user, code) {
  auth = Object.freeze({
    isAuthenticated: !!user, status: user ? 'authenticated' : 'anonymous', user,
    validateToken: async options => { assert.deepEqual(options,{forceRefresh:true}); refreshes.push(user?.id); return true; },
  });
  params = { token, explicitConfirm: '1' };
  result = code;
  appState.currentState = 'background';
  const before = requests.length;
  let tree;
  await renderer.act(async () => { tree=renderer.create(React.createElement(Verify)); });
  assert.equal(requests.length,before,'background does not spend the link');
  assert.equal(display(tree,'Verifying email'),1);
  await foreground();
  assert.equal(requests.length,before+1,'foreground delivery submits exactly one token-only confirmation');
  return tree;
}
async function main() {
  for (const [role,user,destination] of [
    ['guest',null,'/login'],
    ['shopper',Object.freeze({id:'synthetic-shopper',type:'REGULAR',isEmailVerified:false}), '/(tabs)/me'],
    ['brand',Object.freeze({id:'synthetic-brand',type:'BRAND',isEmailVerified:false}), '/catalog'],
  ]) {
    const start=refreshes.length, routeStart=routes.length;
    const tree=await mount('synthetic-explicit-verify-'+role,user,200);
    assert.equal(display(tree,'Email verified'),1);
    assert.equal(routes.length,routeStart,'confirmation never signs in or auto-routes');
    const buttons=getButton(tree,'verify-email-continue');
    assert.equal(buttons.length,1);
    assert.equal(buttons[0].props.title,user?'Continue in ARu':'Sign in');
    assert.deepEqual(refreshes.slice(start),user?[user.id]:[]);
    if(user)assert.equal(user.isEmailVerified,false,'link response cannot mutate existing synthetic actor');
    await renderer.act(async()=>buttons[0].props.onPress());
    assert.equal(routes.pop(),destination);
    await renderer.act(async()=>tree.unmount());
    assert.equal(listeners.size,0);
  }
  let tree=await mount('synthetic-invalid-verification',null,410);
  assert.equal(display(tree,'Verification unavailable'),1);
  assert.equal(getButton(tree,'verify-email-retry').length,0);
  assert.equal(getButton(tree,'verify-email-continue').length,0);
  assert.equal(getButton(tree,'verify-email-login').length,1);
  await renderer.act(async()=>tree.unmount());
  tree=await mount('synthetic-retry-verification',null,503);
  assert.equal(display(tree,'Verification unavailable'),1);
  const retry=getButton(tree,'verify-email-retry');
  assert.equal(retry.length,1);
  const before=requests.length;result=200;
  await renderer.act(async()=>{retry[0].props.onPress();await Promise.resolve();});
  assert.equal(requests.length,before+1);
  assert.equal(display(tree,'Email verified'),1);
  await renderer.act(async()=>tree.unmount());
  assert.equal(listeners.size,0);
  assert.equal(routes.length,0);
  assert.equal(requests.length,6);
  console.log('AUTH01 mounted Native explicit email verification PASS: guest, shopper, brand, foreground-only single-spend, role-specific continuation, invalid/expired and retry; synthetic token-only mocked transport, no actual device or provider.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
