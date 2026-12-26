// Emailed web links open the native screen that shows the same thing, and only
// for paths the app claims as Android App Links. Runs the real routing module
// and the real Expo config.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const appLinkPaths = require('../src/navigation/appLinkPaths.json');

function load(relativePath, mocks) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  const requireMock = (id) => {
    if (id in mocks) return mocks[id];
    throw new Error(`${relativePath} imported ${id}, which this test does not provide`);
  };
  new Function('module', 'exports', 'require', compiled)(mod, mod.exports, requireMock);
  return mod.exports;
}

const envMock = { env: { webAppUrl: 'https://weaz.me', apiBaseUrl: 'https://api.weaz.me' } };
const studioRoutes = load('src/features/studio/studioRoutes.ts', { '@/src/config/env': envMock });
const routing = load('src/navigation/webLinkRouting.ts', {
  './appLinkPaths.json': appLinkPaths,
  '@/src/config/env': envMock,
  '@/src/features/studio/studioRoutes': studioRoutes,
});

const authRouting = load('src/utils/authLinkRouting.ts', {});
assert.deepEqual(authRouting.resolveMobileAuthRoute('arumobile://login'), { pathname: '/(auth)/login' });
assert.equal(authRouting.resolveMobileAuthRoute('arumobile://login?token=synthetic'), null);
assert.deepEqual(authRouting.resolveMobileAuthRoute('https://weaz.me/email/sign-in'), { pathname: '/(auth)/login' });
assert.equal(authRouting.resolveMobileAuthRoute('https://weaz.me/email/sign-in#token=synthetic'), null);
assert.equal(authRouting.resolveMobileAuthRoute('https://example.invalid/email/sign-in'), null);
assert.equal(routing.isClaimedAppLinkPath('/email/sign-in'), true);
assert.deepEqual(authRouting.resolveMobileAuthRoute('https://weaz.me/email/reset#token=reset-fixture'), { pathname:'/(auth)/reset-password', params:{token:'reset-fixture'} });
assert.deepEqual(authRouting.resolveMobileAuthRoute('https://weaz.me/email/reset?token=wrong#token=reset-fixture'), { pathname:'/(auth)/reset-password' });
assert.equal(authRouting.resolveMobileAuthRoute('https://elsewhere.invalid/email/reset#token=reset-fixture'),null);
assert.equal(authRouting.resolveMobileAuthRoute('arumobile://email/reset#token=reset-fixture'),null);
assert.deepEqual(authRouting.resolveMobileAuthRoute('https://weaz.me/reset-password#token=reset-fixture'), { pathname:'/(auth)/reset-password', params:{token:'reset-fixture'} });
assert.deepEqual(authRouting.resolveMobileAuthRoute('https://weaz.me/reset-password?token=conflicting#token=reset-fixture'), { pathname:'/(auth)/reset-password' });
assert.equal(routing.isClaimedAppLinkPath('/email/reset'),true);
assert.equal(routing.isClaimedAppLinkPath('/email/reset/other'),false);
assert.deepEqual(authRouting.resolveMobileAuthRoute('https://weaz.me/email/verify#token=synthetic'), {
  pathname: '/(auth)/verify-email', params: { token: 'synthetic', explicitConfirm: '1' },
});
assert.deepEqual(authRouting.resolveMobileAuthRoute('https://weaz.me/email/verify?token=ignored'), {
  pathname: '/(auth)/verify-email', params: { token: '', explicitConfirm: '1' },
});
assert.equal(authRouting.resolveMobileAuthRoute('https://elsewhere.invalid/email/verify#token=synthetic'), null);
assert.equal(authRouting.resolveMobileAuthRoute('arumobile://email/verify#token=synthetic'), null);
assert.equal(routing.isClaimedAppLinkPath('/email/verify'), true);
assert.equal(routing.isClaimedAppLinkPath('/email/verify/other'), false);
assert.deepEqual(authRouting.resolveMobileAuthRoute('https://weaz.me/verify-email?token=synthetic'), {
  pathname: '/(auth)/verify-email', params: { token: 'synthetic' },
});
const pendingExplicit = load('src/auth/explicitVerificationLaunch.ts', {});
const coldLink = 'https://weaz.me/email/verify#token=synthetic';
const observedCold = [];
pendingExplicit.recordExplicitVerificationLaunch(coldLink);
const stop = pendingExplicit.subscribeExplicitVerificationLaunch((url) => observedCold.push(url));
assert.deepEqual(observedCold, [coldLink]);
stop();
const stopAgain = pendingExplicit.subscribeExplicitVerificationLaunch((url) => observedCold.push(url));
assert.deepEqual(observedCold, [coldLink], 'cold-start inbox drains once');
stopAgain();

const open = (url) => routing.nativePathForWebLink(url);
const web = (p) => open(`https://weaz.me${p}`);

// Every link shape the backend puts in emails and notification targets.
const expectations = [
  ['/orders/ord-1', '/orders/ord-1?kind=STANDARD'],
  ['/orders', '/orders'],
  ['/custom-orders/123e4567-e89b-12d3-a456-426614174000', '/orders/123e4567-e89b-12d3-a456-426614174000?kind=CUSTOM'],
  ['/custom-orders', '/orders'],
  ['/custom-orders/123e4567-e89b-12d3-a456-426614174000/extensions/223e4567-e89b-12d3-a456-426614174000', '/orders/extension/223e4567-e89b-12d3-a456-426614174000?orderId=123e4567-e89b-12d3-a456-426614174000'],
  ['/profile?tab=orders&orderId=ord-1', '/orders/ord-1?kind=STANDARD'],
  ['/profile?tab=orders&customOrderId=co-1', '/orders/co-1?kind=CUSTOM'],
  ['/profile?tab=orders', '/orders'],
  ['/profile?tab=fits', '/fittings'],
  ['/profile?tab=Account', '/me'],
  ['/profile', '/me'],
  ['/profile/user-7', '/profile/user-7'],
  ['/messages?thread=th-1', '/messages/th-1'],
  ['/messages?threadId=th-1&messageId=m-2', '/messages/th-1?messageId=m-2'],
  ['/messages', '/inbox'],
  ['/studio/messages?thread=th-1', '/messages/th-1'],
  ['/notifications', '/notifications'],
  ['/settings?tab=account-security', '/settings/account-security'],
  ['/settings?tab=notifications', '/settings/notifications'],
  ['/settings?tab=billing', '/settings/subscriptions'],
  ['/settings?tab=subscription-billing', '/settings/subscriptions'],
  ['/settings?tab=patches', '/settings'],
  ['/settings?tab=store-hours', '/settings'],
  ['/settings/collections', '/settings'],
  ['/studio', '/studio'],
  ['/studio?tab=orders', '/studio?routeKey=orders'],
  ['/studio/verification', '/studio?routeKey=verification'],
  ['/studio/store/setup', '/studio?routeKey=setup'],
  ['/studio/custom-orders/co-1', '/studio?routeKey=customOrderDetail&orderId=co-1'],
  ['/studio/store/products/p-1/edit?returnTo=x', '/studio?routeKey=editProduct&productId=p-1'],
  ['/studio/products/discontinued', '/studio'],
  ['/store/payouts', '/studio?routeKey=finance'],
  ['/products/p-1', '/products/p-1'],
  ['/posts/post-1', '/posts/post-1'],
  ['/catalog/brand-1', '/catalog/brand-1'],
  ['/u/jayde', '/studio/resolve-alias?aliasType=profile&aliasValue=jayde&source=app-link'],
];
for (const [input, expected] of expectations) {
  assert.equal(web(input), expected, `https://weaz.me${input}`);
}
assert.equal(open('https://www.weaz.me/orders/ord-1'), '/orders/ord-1?kind=STANDARD', 'www twin');

// Paths the app does not claim stay on the web: admin, bag, account email
// changes and staff invites have no native screen.
for (const unclaimed of ['/', '/admin/finance', '/admin/custom-orders/co-1', '/bag', '/change-email/confirm?token=t', '/verify-email?token=t', '/brand/staff/invite?token=t', '/market', '/designs/d-1']) {
  assert.equal(web(unclaimed), null, `${unclaimed} must stay on the web`);
  assert.equal(routing.isClaimedAppLinkPath(unclaimed.split(/[?#]/)[0]), false, `${unclaimed} must not be claimed`);
}

// Recovery and creation have web checkout screens, not native order details.
// They must be excluded in Android's manifest too, or browser fallback loops.
for (const unclaimed of ['/custom-orders/new', '/custom-orders/new?designId=d-1',
  '/custom-orders/resume/123e4567-e89b-12d3-a456-426614174000',
  '/custom-orders/checkout-sessions/resume/123e4567-e89b-12d3-a456-426614174000']) {
  assert.equal(web(unclaimed), null, `${unclaimed} stays in browser checkout`);
}

// Other hosts, plain http, custom schemes and native paths pass through.
for (const passthrough of [
  'https://evil.example/orders/ord-1',
  'http://weaz.me/orders/ord-1',
  'wiezmobile://orders/ord-1',
  'com.wiez.wiez:/oauthredirect?code=x',
  '/orders/ord-1',
  'not a url',
]) {
  assert.equal(open(passthrough), null, passthrough);
}

// An id cannot smuggle a path: the family list opens instead.
assert.equal(web('/orders/..%2Fadmin'), '/orders');
assert.equal(web('/messages?thread=..%2F..%2Fadmin'), '/inbox');
assert.equal(web('/products/a%5Cb'), '/');

// Every claimed prefix is routed; none of them is a web-only area.
for (const prefix of appLinkPaths.pathPrefixes) {
  assert.ok(prefix.startsWith('/'), prefix);
  assert.ok(!/^\/(admin|bag|change-email|brand)/.test(prefix), `${prefix} has no native screen`);
  assert.notEqual(routing.nativePathForWebPath(`${prefix}x`), undefined);
}

// No https web app → nothing claimed.
assert.equal(routing.appLinkHosts('http://localhost:5173').size, 0);
assert.deepEqual([...routing.appLinkHosts('https://weaz.me')].sort(), ['weaz.me', 'www.weaz.me']);

// The Expo config claims exactly these prefixes, verified, on the web host only.
function loadAppConfig(env) {
  const saved = { ...process.env };
  delete process.env.APP_LINK_HOSTS;
  delete process.env.EXPO_PUBLIC_WEB_APP_URL;
  Object.assign(process.env, env);
  const configPath = require.resolve('../app.config.js');
  delete require.cache[configPath];
  try {
    return require(configPath)({ config: {} });
  } finally {
    process.env = saved;
  }
}
const appLinkFilter = (config) =>
  (config.android.intentFilters ?? []).find((filter) => filter.autoVerify === true);

const sitConfig = loadAppConfig({ EXPO_PUBLIC_WEB_APP_URL: 'https://weaz.me' });
const filter = appLinkFilter(sitConfig);
assert.ok(filter, 'an https web app gets a verified App Links filter');
assert.equal(filter.action, 'VIEW');
assert.deepEqual(filter.category, ['BROWSABLE', 'DEFAULT']);
assert.deepEqual(
  filter.data,
  [
    ...appLinkPaths.pathPrefixes.map((pathPrefix) => ({ scheme: 'https', host: 'weaz.me', pathPrefix })),
    ...appLinkPaths.paths.map((path) => ({ scheme: 'https', host: 'weaz.me', path })),
    ...appLinkPaths.pathPatterns.map((pathPattern) => ({ scheme: 'https', host: 'weaz.me', pathPattern })),
  ],
);
// These fixed simple globs have no '*' or advanced API-31-only operators.
// Verify Android's single-character '.' rule against the real reserved paths.
for (const input of ['/custom-orders/new', '/custom-orders/resume/123e4567-e89b-12d3-a456-426614174000']) {
  assert.equal(filter.data.some((entry) => entry.path === input ||
    (entry.pathPrefix && input.startsWith(entry.pathPrefix)) ||
    (entry.pathPattern && new RegExp(`^${entry.pathPattern}$`).test(input))), false);
}
assert.equal(sitConfig.android.package, 'com.wiez.wiez');

const overridden = appLinkFilter(loadAppConfig({ APP_LINK_HOSTS: 'wiez.com, www.wiez.com', EXPO_PUBLIC_WEB_APP_URL: 'https://weaz.me' }));
assert.deepEqual([...new Set(overridden.data.map((entry) => entry.host))], ['wiez.com', 'www.wiez.com']);

assert.equal(appLinkFilter(loadAppConfig({})), undefined, 'no web app URL → no claim');
assert.equal(appLinkFilter(loadAppConfig({ EXPO_PUBLIC_WEB_APP_URL: 'http://192.168.1.4:5173' })), undefined, 'http → no claim');

// +native-intent: auth links are resolved before web links, and the replay
// ledger sees the URL Android delivered.
const intent = fs.readFileSync(path.join(root, 'app/+native-intent.tsx'), 'utf8');
assert.ok(intent.indexOf('resolveMobileAuthRoute(path)') < intent.indexOf('nativePathForWebLink('), 'auth links first');
assert.match(intent, /claimFreshLaunchUrl\(path\)/);

// The running app's Linking listener sees the same App Link. It must leave it
// to +native-intent, or it builds a routeless notification and replaces the
// opened screen with the notifications list.
const deepLinks = fs.readFileSync(path.join(root, 'src/utils/notificationRouting.ts'), 'utf8');
const handler = deepLinks.slice(deepLinks.indexOf('const handleDeepLink = useCallback('));
assert.ok(
  handler.indexOf('nativePathForWebLink(url)') > 0 &&
    handler.indexOf('nativePathForWebLink(url)') < handler.indexOf('buildNotificationFromPushData({ targetUrl: url })'),
  'handleDeepLink must skip claimed web links before treating a URL as a notification',
);

console.log(`app link routing contract: ${expectations.length} link shapes, all checks passed`);


// Use the real POST helper with a synthetic server response, no external network.
async function verificationPostContract() {
  const original = global.fetch;
  let attempts = 0;
  let respond;
  global.fetch = (url, init) => {
    attempts += 1;
    assert.equal(url, 'https://api.weaz.me/auth/verify-email/confirm');
    assert.equal(init.method, 'POST');
    assert.equal(init.credentials, 'omit');
    assert.deepEqual(JSON.parse(init.body), { token: 'synthetic' });
    return new Promise((resolve) => { respond = resolve; });
  };
  try {
    const { confirmEmailFromAppLink } = load('src/auth/confirmEmailFromAppLink.ts', { '@/src/config/env': envMock });
    const request = confirmEmailFromAppLink('synthetic');
    assert.equal(confirmEmailFromAppLink('synthetic'), request);
    respond({ ok: true, json: async () => ({ data: { verified: true } }) });
    assert.equal((await request).verified, true);
    assert.equal(attempts, 1);
    const invalid = confirmEmailFromAppLink('synthetic');
    respond({ ok: false, status: 400 });
    await assert.rejects(invalid, /invalid/);
  } finally {
    global.fetch = original;
  }
}

void verificationPostContract().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

const adminEmailContinuation = load('src/auth/adminEmailContinuation.ts', {});
assert.equal(adminEmailContinuation.adminEmailContinuationUrl('/admin', 'https://weaz.me/email/verify?token=synthetic#ignore'), 'https://weaz.me/admin');
assert.equal(adminEmailContinuation.adminEmailContinuationUrl('/admin?token=synthetic', 'https://weaz.me'), null);
assert.equal(adminEmailContinuation.adminEmailContinuationUrl('https://example.test/admin', 'https://weaz.me'), null);
assert.equal(adminEmailContinuation.adminEmailContinuationUrl('/admin', 'http://weaz.me'), null);
assert.ok(!appLinkPaths.paths.includes('/admin/verify-email'));
assert.ok(!appLinkPaths.pathPrefixes.some(prefix => '/admin/verify-email'.startsWith(prefix)));

const { resolveOwnedPushNotification } = load('src/notifications/ownedPushRouting.ts', {});
(async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const record = { id, type: 'SYSTEM', targetUrl: '/profile' };
  assert.deepEqual(await resolveOwnedPushNotification(id, () => true, async () => record), { kind: 'owned', notification: record });
  assert.deepEqual(await resolveOwnedPushNotification(id, () => true, async () => { throw new Error('not found'); }), { kind: 'unavailable' });
  assert.deepEqual(await resolveOwnedPushNotification('', () => true, async () => { throw new Error('must not look up'); }), { kind: 'unavailable' });
  assert.deepEqual(await resolveOwnedPushNotification(id, () => true, async () => ({ ...record, id: 'different' })), { kind: 'unavailable' });
  let current = true, finish;
  const pending = resolveOwnedPushNotification(id, () => current, () => new Promise(resolve => { finish = resolve; }));
  current = false;
  finish(record);
  assert.deepEqual(await pending, { kind: 'discarded' }, 'Late valid response cannot route after account/session/intent changes');
  const hook = fs.readFileSync(path.join(root, 'src/utils/notificationRouting.ts'), 'utf8');
  assert.match(hook, /NotificationsApi\.getMine\(id, config\)/);
  assert.match(hook, /notification = result\.notification/);
  assert.match(hook, /if \(!current\(\) \|\| result\.kind === 'discarded'\) \{/);
  assert.match(hook,/const navKey = identity \+ ':' \+ scope/);
  assert.ok(hook.indexOf('lastHandledKeyRef.current = navKey') > hook.indexOf('notification = result.notification'));
  assert.match(hook,/if \(result\.kind !== 'owned'\) \{\s*drillDownPush\('\/notifications' as any\);\s*return;/);
  assert.match(hook, /NotificationsApi\.markAsRead\(notification\.id, config\)/);
  const pushHandler = hook.slice(hook.indexOf('const handleNotification = useCallback'), hook.indexOf('const handleDeepLink = useCallback'));
  const linkHandler = hook.slice(hook.indexOf('const handleDeepLink = useCallback'));
  assert.match(pushHandler, /navigateToNotification\(built, 'push'\)/, 'Actual tapped notifications must use recipient confirmation');
  assert.doesNotMatch(pushHandler, /navigateToNotification\(built, 'link'\)/);
  assert.match(linkHandler, /navigateToNotification\(built, 'link'\)/, 'Public URL intents stay separate');
  for(const branch of ['resolveMobileAuthRoute(url)','nativePathForWebLink(url)','paymentRoute']) {
    const start=linkHandler.indexOf('if ('+branch+')');
    assert.ok(start>=0 && linkHandler.slice(start,start+200).includes('invalidateNavigationIntent()'),branch+' invalidates older push');
  }
  let intent=1, late;
  const delayed=resolveOwnedPushNotification(id,()=>intent===1,()=>new Promise(resolve=>{late=resolve;}));
  intent++;late(record);
  assert.deepEqual(await delayed,{kind:'discarded'},'new deep link invalidates pending old owner lookup');
  assert.deepEqual(await resolveOwnedPushNotification(id,()=>true,async()=>record),{kind:'owned',notification:record},'retry can succeed after transient unavailable');
  const React=require('react'),Renderer=require('react-test-renderer');
  const {act}=React;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  let actor='A',epoch=1,view;const routes=[],requests=[],reads=[];
  const routingHook=load('src/utils/notificationRouting.ts',{
    react:React,'expo-router':{router:{replace:route=>routes.push(route)}},
    'react-native':{Platform:{OS:'android'}},'expo-constants':{},
    '@/src/notifications/pushTokenRegistration':{},'@/src/notifications/pushChannels':{},'@/src/realtime/messaging':{},
    '@/src/api/httpClient':{getApiSecurityIdentity:()=>actor+':session:0:Regular',getApiSessionScope:()=>epoch},
    '@/src/notifications/ownedPushRouting':{resolveOwnedPushNotification},
    '@/src/auth/AuthContext':{useAuth:()=>({status:'authenticated',user:{id:actor}})},
    '@/src/toast/ToastContext':{useToast:()=>({error(){},info(){}})},
    '@/src/api/NotificationsApi':{NotificationsApi:{getMine:(id,config)=>new Promise((resolve,reject)=>requests.push({id,config,resolve,reject})),markAsRead:async(id,config)=>reads.push({id,config})}},
    './mobileRouting':{buildNotificationFromPushData:data=>({id:data.id??'',type:'SYSTEM',targetUrl:data.targetUrl}),getMessageNotificationTarget:()=>null,routeForNotification:n=>n.targetUrl},
    './mobileNavigation':{drillDownPush:r=>routes.push(r)},'./authLinkRouting':{resolveMobileAuthRoute:url=>url.includes('verify-email')?{}:null},
    '@/src/navigation/webLinkRouting':{nativePathForWebLink:()=>null},
  }).useNotificationRouting;
  function Probe(){view=routingHook();return null;}
  let mounted;await act(async()=>{mounted=Renderer.create(React.createElement(Probe));});
  const tap=()=>view.handleNotification({request:{content:{data:{id,targetUrl:'/raw-noncanonical'}}}});
  await act(async()=>{tap();tap();});
  assert.equal(requests.length,1,'concurrent duplicate tap coalesces');
  await act(async()=>requests[0].reject(new Error('temporary')));
  assert.deepEqual(routes,['/notifications']);
  await act(async()=>tap());
  assert.equal(requests.length,2,'transient failure can retry same id');
  await act(async()=>requests[1].resolve({...record,isRead:false}));
  assert.deepEqual(routes,['/notifications','/profile'],'only canonical owned target routed');
  assert.equal(reads.length,1);
  await act(async()=>tap());assert.equal(requests.length,2,'successful tap deduped');
  epoch++;await act(async()=>tap());assert.equal(requests.length,3,'same actor new epoch can recheck');
  await act(async()=>view.handleDeepLink('https://fixture.invalid/bag/payment-return?reference=fixture'));
  await act(async()=>requests[2].resolve(record));
  assert.equal(routes.at(-1).pathname,'/payment','late push does not override payment return');
  await act(async()=>tap());assert.equal(requests.length,4);
  await act(async()=>view.handleDeepLink('https://fixture.invalid/verify-email?token=fixture'));
  await act(async()=>requests[3].resolve(record));
  assert.equal(routes.at(-1).pathname,'/payment','auth link invalidates older push without navigation');
  await act(async()=>tap());assert.equal(requests.length,5);
  actor='B';epoch++;await act(async()=>mounted.update(React.createElement(Probe)));
  await act(async()=>requests[4].resolve(record));
  assert.equal(reads.length,1,'prior actor never marks read');
  assert.equal(routes.at(-1).pathname,'/payment','prior actor never routes');
  await act(async()=>mounted.unmount());
  console.log('Push routing uses owned canonical record and discards late prior-session results.');
})().catch(error => { console.error(error); process.exitCode = 1; });
