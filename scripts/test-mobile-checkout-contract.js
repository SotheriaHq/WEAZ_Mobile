const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function assertIncludes(source, expected, label) {
  assert(
    source.includes(expected),
    `${label} must include ${JSON.stringify(expected)}`,
  );
}

function assertNotIncludes(source, forbidden, label) {
  assert(
    !source.includes(forbidden),
    `${label} must not include ${JSON.stringify(forbidden)}`,
  );
}

function assertMatches(source, expected, label) {
  assert(expected.test(source), `${label} must match ${expected}`);
}

const gate = read('src/features/checkout/mobileCheckoutGate.ts');
assertIncludes(gate, 'MOBILE_CHECKOUT_ENABLED = env.mobileCheckout.enabled', 'mobile checkout flag');
assertIncludes(gate, 'assertMobileCheckoutEnabled', 'mobile checkout guard');

const env = read('src/config/env.ts');
assertIncludes(env, "EXPO_PUBLIC_MOBILE_CHECKOUT_ENABLED", 'mobile checkout env flag');
assertIncludes(env, "getEnvVar('EXPO_PUBLIC_MOBILE_CHECKOUT_ENABLED', 'true')", 'mobile checkout default');

const paymentApi = read('src/api/PaymentApi.ts');
assertMatches(
  paymentApi,
  /apiClient\.post\(\s*['"]\/payment\/initialize-unified['"]/,
  'payment initialize endpoint',
);
assertIncludes(paymentApi, "{ ...config, headers: { ...config?.headers, 'Idempotency-Key': idempotencyKey } }", 'payment idempotency header');
assertIncludes(paymentApi, "apiClient.post('/payment/verify'", 'payment verify endpoint');
assertMatches(
  paymentApi,
  /apiClient\.get\(\s*`\/payment\/attempts\/\$\{encodeURIComponent\(reference\)\}`/,
  'payment attempt endpoint',
);
assertNotIncludes(paymentApi, '/store/checkout', 'payment api');

const checkoutRoute = read('app/checkout.tsx');
const paymentRoute = read('app/payment.tsx');
assertIncludes(checkoutRoute, 'MobileCheckoutScreen', 'checkout route');
assertIncludes(paymentRoute, 'MobilePaymentScreen', 'payment route');

const checkoutScreen = read('src/features/checkout/MobileCheckoutScreen.tsx');
assertIncludes(checkoutScreen, 'paymentApi.initializeUnified', 'checkout screen initialize');
assertIncludes(checkoutScreen, 'const [saveNewCard, setSaveNewCard] = useState(false)', 'new card saving is opt-in');
assertIncludes(checkoutScreen, 'saveNewCardConsent: effectiveChannel', 'explicit affirmative card save marker');
assert(checkoutScreen.match(/setSaveNewCard\(false\)/g)?.length >= 2, 'new payment channel/card clears old save choice');
assertIncludes(checkoutScreen, 'createMobileCheckoutIdempotencyKey', 'checkout screen idempotency');
assertIncludes(checkoutScreen, 'savePendingMobileCheckout', 'checkout screen pending persistence');
assertIncludes(checkoutScreen, "paymentMethod: 'PAYSTACK'", 'checkout screen payment method');
assertIncludes(checkoutScreen, "channel: effectiveChannel", 'checkout screen hosted channel');
assertIncludes(checkoutScreen, "channel === 'BANK_TRANSFER' && bankTransferAvailable", 'bank transfer only when eligible');
assertMatches(checkoutScreen, /paymentApi\s*\.quoteUnified\(/, 'checkout screen server quote');
assertIncludes(checkoutScreen, 'expectedTotalMinor: quote.grandTotalMinor', 'checkout binds accepted total');
assertIncludes(checkoutScreen, 'acceptPaystackProviderFee: acceptedProviderFee', 'checkout binds payment fee agreement');
assertIncludes(checkoutScreen, 'Estimated payment processing fee', 'checkout discloses estimated provider fee');
assertIncludes(checkoutScreen, 'Standard local Nigerian rate: 1.5% + ₦100, capped at ₦2,000', 'checkout discloses standard fee rate and cap');
assertIncludes(checkoutScreen, 'feeEstimate.grossMinor === feeEstimate.orderNetMinor + feeEstimate.feeMinor', 'checkout rejects inconsistent estimate');
assertIncludes(checkoutScreen, 'CHECKOUT_TOTAL_CHANGED', 'checkout reconfirms a changed total');
assertIncludes(checkoutScreen, "phase: 'SUBMITTING'", 'checkout persists intent before posting');
assertIncludes(checkoutScreen, 'isReusableCheckoutIntent', 'checkout reuses a lost-response key');
assertIncludes(checkoutScreen, 'submittingRef.current', 'checkout ignores repeated taps');
assertMatches(paymentApi, /APPROVED_HOSTED_PAYMENT_HOSTS[\s\S]*checkout\.paystack\.com[\s\S]*standard\.paystack\.co/, 'approved hosted payment hosts');
assertIncludes(paymentApi, "parsed.protocol !== 'https:'", 'hosted payment https only');

const pendingModule = read('src/features/checkout/mobileCheckoutPending.ts');
assertIncludes(pendingModule, 'pending.sessionFence === sessionFence', 'same exact transport session bound to retries');
assertIncludes(checkoutScreen, 'statusOnly:', 'admitted recovery cannot open a provider');
assertIncludes(checkoutScreen, 'result.reused===false', 'only explicit server fresh attempt grants hosted opening');
assertIncludes(checkoutScreen, 'hostedAction && isHostedPaymentAction(result.status) && Boolean(approvedHostedPaymentUrl(result.authorizationUrl))', 'fresh pending/unsupported/unsafe action remains status-only');
assertIncludes(paymentApi, 'customQueueDisclosureVersion: CUSTOM_QUEUE_DISCLOSURE_VERSION', 'modern quote declares capability on every request');
assertIncludes(pendingModule, 'pending.userId === userId', 'a reused checkout key is bound to the account');
assertIncludes(pendingModule, '!pending.userId || pending.userId !== owner', 'ownerless or foreign pending checkout is never exposed');
assertIncludes(pendingModule, 'if (!owner) return null;', 'pending checkout is unreadable without a signed-in account');
assertIncludes(pendingModule, 'throw new PendingCheckoutStorageError()', 'secure-store failures are surfaced, not treated as empty');
assertIncludes(checkoutScreen, 'status >= 500', 'ambiguous server errors keep the same checkout key');
assertIncludes(checkoutScreen, 'refreshGlobalBagCount({ forceRefresh: true }).catch(', 'bag refresh cannot block payment routing');
assertNotIncludes(checkoutScreen, 'await refreshGlobalBagCount({ forceRefresh: true });', 'bag refresh is not awaited before routing');
assertIncludes(pendingModule, 'MOBILE_CHECKOUT_INTENT_MAX_AGE_MS', 'pending intent expires');
assertNotIncludes(pendingModule, 'authorizationUrl', 'pending checkout stores no provider destination');
assertNotIncludes(pendingModule, 'accessCode', 'pending checkout stores no provider credential');
assertIncludes(checkoutScreen, "queryClient.invalidateQueries({ queryKey: ['store'] })", 'checkout screen lifecycle refetch');

const paymentScreen = read('src/features/checkout/MobilePaymentScreen.tsx');
assertIncludes(paymentScreen, 'WebBrowser.openBrowserAsync', 'payment screen secure browser');
assertIncludes(paymentScreen, "AppState.addEventListener('change'", 'payment screen resume verification');
assertMatches(paymentScreen, /paymentApi\s*\.verifyWithStatus\(/, 'payment screen backend verification');
assertIncludes(paymentScreen, 'paymentApi.getAttempt', 'payment screen backend attempt refresh');
assertIncludes(paymentScreen, 'clearPendingMobileCheckout', 'payment screen pending cleanup');
assertIncludes(paymentScreen, "finalStatus === 'PAID'", 'payment screen success branch');
assertNotIncludes(paymentScreen, 'markPaid', 'payment screen must not mark paid locally');
assertIncludes(paymentScreen, 'approvedHostedPaymentUrl(summary.authorizationUrl)', 'payment screen validates destination before opening');
assertIncludes(paymentScreen, 'verifyCustomOrderByReference', 'payment screen routes custom-order references');
assertIncludes(paymentScreen, 'AUTO_VERIFY_MAX_ATTEMPTS', 'payment screen bounds automatic checks');
assertIncludes(paymentScreen, 'verifyResult?.paymentBreakdown ?? attempt?.paymentBreakdown', 'paid receipt uses canonical backend evidence');

const subscriptionsScreen = read('app/settings/subscriptions.tsx');
assertIncludes(subscriptionsScreen, 'approvedHostedPaymentUrl(payment.authorizationUrl)', 'subscription payment destination validated');

const myBagSheet = read('components/bagging/MyBagSheet.tsx');
// The DESTINATION is the contract. `drillDownPush` replaced `router.push` to add
// the navigation lock that dedupes rapid double taps on the checkout CTA.
assertMatches(
  myBagSheet,
  /(?:router\.push|drillDownPush)\('\/checkout'/,
  'my bag checkout route',
);
assertIncludes(myBagSheet, 'mobile-checkout-cta', 'my bag checkout cta');
assertNotIncludes(myBagSheet, 'mobile-checkout-disabled-cta', 'my bag sheet');

const sessionCleanup = read('src/auth/sessionCleanup.ts');
assertIncludes(sessionCleanup, 'clearAllPendingMobileCheckouts()', 'logout clears pending checkout under storage generation fence');

console.log('mobile checkout safety contract passed');
assertIncludes(checkoutScreen, 'Estimated total', 'neutral estimated total label');
assertIncludes(checkoutScreen, 'quote.quotedAt, quote.expiresAt', 'fee agreement tied to fresh quote');
assertIncludes(checkoutScreen, 'quote.items.map(line => [line.lineId, line.quantity, line.lineTotal])', 'fee agreement tied to actual bag quote lines');
assertIncludes(checkoutScreen, 'setAcceptedFeeQuoteKey(current => current === feeQuoteKey ? current : null)', 'fee agreement cannot resurrect after payment context change');
assert(checkoutScreen.indexOf('accessibilityLabel="Accept payment processing fee"') < checkoutScreen.indexOf("title={submitting ? 'Initializing...' : 'Continue to secure payment'}"), 'fee agreement precedes native initialization CTA');
assertIncludes(checkoutScreen, 'tone="itemPrice"', 'checkout numeric fields use semantic price tone');

const authorityModule = {exports:{}};
const authorityCode = require('typescript').transpileModule(read('src/features/checkout/paymentLaunchAuthority.ts'), {compilerOptions:{module:require('typescript').ModuleKind.CommonJS}}).outputText;
require('node:vm').runInNewContext(authorityCode,{module:authorityModule,exports:authorityModule.exports});
const canLaunch = authorityModule.exports.canLaunchHostedPayment;
assert.equal(canLaunch('PENDING','CHECKING','PENDING',false),true);
assert.equal(canLaunch('REQUIRES_ACTION','ACTION_REQUIRED','REQUIRES_ACTION',false),true);
for (const status of ['PAID','PROCESSING','FAILED','CANCELLED','EXPIRED',undefined]) {
  assert.equal(canLaunch(status,'CHECKING','PENDING',false),false);
  assert.equal(canLaunch('PENDING','CHECKING',status,false),false);
}
for (const state of ['REVIEW','REFUNDED','ORDER_READY','CAPTURED_AWAITING_ORDER',undefined]) {
  assert.equal(canLaunch('PENDING',state,'PENDING',false),false);
}
assert.equal(canLaunch('PENDING','CHECKING','PENDING',true),false);
assertIncludes(paymentScreen, 'canLaunchHostedPayment(summary.status, safe.state, safe.status, statusOnly)', 'durable status gates provider launch');
assertIncludes(paymentScreen, 'openedRef.current || !canOpenProvider', 'auto-open follows same state guard');
assertIncludes(paymentScreen, "resolvedStatus === 'PAID' ? <Button title=\"View payment status\"", 'paid receipt refresh is read-only status route');

(async()=>{
  const ts=require('typescript'), vm=require('node:vm');
  let raw=null, delayed=null;
  const mockStore={
    async getItemAsync(){return raw;},
    async setItemAsync(_key,value){const gate=delayed;delayed=null;if(gate){gate.started();await gate.wait;}raw=value;},
    async deleteItemAsync(){raw=null;}
  };
  const module={exports:{}};
  const code=ts.transpileModule(read('src/features/checkout/mobileCheckoutPending.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInNewContext(code,{module,exports:module.exports,require:n=>n==='expo-secure-store'?mockStore:require(n),Date,Map,Promise,JSON});
  const {savePendingMobileCheckout:save,loadPendingMobileCheckout:load,clearPendingMobileCheckout:clear,clearAllPendingMobileCheckouts:logout,isReusableCheckoutIntent:reusable}=module.exports;
  const pending=(owner,key,reference=null)=>({phase:reference?'SUBMITTED':'SUBMITTING',reference,gateway:reference?'PAYSTACK':null,checkoutSessionId:null,idempotencyKey:key,userId:owner,sessionFence:'fixture-session',intentFingerprint:'fixture-opaque-token',startedAt:new Date().toISOString()});
  const a=pending('fixture-a','a-legacy'), b=pending('fixture-b','b-new');
  raw=JSON.stringify(a);
  assert.equal(await load('fixture-b'),null);
  assert.equal(JSON.parse(raw).userId,'fixture-a','foreign legacy read must not delete or rewrite the record');
  assert.equal((await load('fixture-a')).idempotencyKey,a.idempotencyKey);
  await save(b);
  assert.equal(JSON.parse(raw).version,2);
  assert.equal((await load('fixture-a')).idempotencyKey,a.idempotencyKey,'legacy actor preserved when another actor saves');
  assert.equal((await load('fixture-b')).idempotencyKey,b.idempotencyKey);
  assert.equal(await clear('fixture-a',{idempotencyKey:b.idempotencyKey}),false);
  assert.equal(await clear('fixture-b',{idempotencyKey:'wrong'}),false);
  const bPaid=pending('fixture-b','b-new','b-ref');
  await save(bPaid);
  assert.equal(await clear('fixture-b',{reference:'wrong'}),false);
  assert.equal(await clear('fixture-b',{reference:'b-ref'}),true);
  assert.equal(await load('fixture-b'),null);
  assert.equal((await load('fixture-a')).idempotencyKey,a.idempotencyKey);
  assert.equal(reusable({...a,sessionFence:null},'fixture-a','fixture-session','fixture-opaque-token'),false,'old record without scope is status-only');
  assert.equal(reusable(await load('fixture-a'),'fixture-a','other-session','fixture-opaque-token'),false);
  assert.equal(reusable(await load('fixture-a'),'fixture-a','fixture-session','fixture-opaque-token'),true);
  assert.equal(reusable(await load('fixture-a'),'fixture-a','fixture-session','changed-opaque-token'),false);
  assert.equal(reusable({...a,intentFingerprint:null},'fixture-a','fixture-session','fixture-opaque-token'),false);
  await assert.rejects(save({...a,intentFingerprint:'changed-opaque-token'}),e=>e.name==='PendingCheckoutIntentChangedError');
  await assert.rejects(save(pending('fixture-a','a-new-intent')),e=>e.name==='PendingCheckoutIntentChangedError','uncertain original cannot be replaced');
  assert.equal((await load('fixture-a')).idempotencyKey,'a-legacy');
  assert.equal(await clear('fixture-a',{idempotencyKey:'a-legacy'}),true); // fixture's definitive rejection only
  await save(pending('fixture-a','a-new-intent'));
  await assert.rejects(save(pending('fixture-a','a-legacy','old-receipt')),e=>e.name==='PendingCheckoutIntentChangedError');
  assert.equal((await load('fixture-a')).idempotencyKey,'a-new-intent','late successful old response cannot overwrite a newer same-owner intent');
  await save(pending('fixture-a','a-new-intent','new-receipt'));
  assert.equal((await load('fixture-a')).reference,'new-receipt');
  await assert.rejects(save(pending('fixture-a','replacement-after-admission')),e=>e.name==='PendingCheckoutIntentChangedError');
  await assert.rejects(save(pending('fixture-a','a-new-intent')),e=>e.name==='PendingCheckoutIntentChangedError');
  assert.equal(await clear('fixture-a',{idempotencyKey:'a-new-intent'}),false,'idempotency-only rejection cannot erase admitted receipt');
  assert.equal((await load('fixture-a')).reference,'new-receipt');
  assert.equal(await clear('fixture-a',{reference:'new-receipt'}),true); // verified terminal reference
  let release, started;
  const wait=new Promise(done=>release=done), entered=new Promise(done=>started=done);
  delayed={started,wait};
  let current=true;
  const oldWrite=save(pending('fixture-a','a-delayed'),()=>current);
  const oldOutcome=oldWrite.then(()=>false,()=>true);
  await entered;
  current=false;
  const newWrite=save(pending('fixture-b','b-after-switch'));
  release();
  assert.equal(await oldOutcome,true);
  await newWrite;
  assert.equal((await load('fixture-b')).idempotencyKey,'b-after-switch','old actor completion cannot clobber the new actor');
  assert.equal(await clear('fixture-b',{idempotencyKey:'a-delayed'}),false);
  await clear('fixture-a',{idempotencyKey:'a-delayed'});
  await clear('fixture-b',{idempotencyKey:'b-after-switch'});
  let releaseLogout, startedLogout;
  const logoutWait=new Promise(done=>releaseLogout=done), logoutEntered=new Promise(done=>startedLogout=done);
  delayed={started:startedLogout,wait:logoutWait};
  const inFlight=save(pending('fixture-a','a-before-logout'));
  const inFlightOutcome=inFlight.then(()=>false,()=>true);
  await logoutEntered;
  const queuedBeforeLogout=save(pending('fixture-b','b-before-logout'));
  const queuedOutcome=queuedBeforeLogout.then(()=>false,()=>true);
  const cleanup=logout();
  releaseLogout();
  assert.equal(await inFlightOutcome,true);
  assert.equal(await queuedOutcome,true);
  await cleanup;
  assert.equal(raw,null,'queued/in-flight prior-generation writes cannot resurrect after logout');
  await save(pending('fixture-b','b-fresh'));
  assert.equal((await load('fixture-b')).idempotencyKey,'b-fresh');
  assert.equal(await load('fixture-a'),null);
  console.log('Actor-scoped pending checkout storage: legacy preservation, exact owner/intent clear, delayed account switch and logout generation fences PASS (mock SecureStore only).');
})().catch(error=>{console.error(error);process.exitCode=1;});

require('./test-native-pending-checkout-race.cjs');
