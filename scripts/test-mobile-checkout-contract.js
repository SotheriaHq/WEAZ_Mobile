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
assertIncludes(paymentApi, "{ headers: { 'Idempotency-Key': idempotencyKey } }", 'payment idempotency header');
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
assertIncludes(pendingModule, 'pending.userId === userId', 'a reused checkout key is bound to the account');
assertIncludes(pendingModule, '!pending.userId || pending.userId !== owner', 'ownerless or foreign pending checkout is discarded');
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
assertIncludes(sessionCleanup, 'MOBILE_PENDING_CHECKOUT_STORAGE_KEY', 'logout clears pending checkout');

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
