const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const Module = require('node:module');
const file = 'src/features/orders/buyerCustomLifecycle.ts';
const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = new Module(file, module);
loaded._compile(compiled, file);
const { buyerCustomLifecycle, isWaitingCustomOrder, confirmCustomDeliveryAndContinue, completedStandardDeliveryDestination } = loaded.exports;

test('shopper status follows delivery, confirmation, completion and refund', () => {
  assert.equal(buyerCustomLifecycle('READY_FOR_DISPATCH', 'PAID').label, 'Ready for dispatch');
  assert.equal(buyerCustomLifecycle('IN_TRANSIT', 'PAID').label, 'In transit');
  assert.equal(buyerCustomLifecycle('DELIVERED_PENDING_BUYER_CONFIRMATION', 'PAID').label, 'Delivered, awaiting your confirmation');
  assert.equal(buyerCustomLifecycle('COMPLETED', 'PAID').label, 'Completed');
  assert.equal(buyerCustomLifecycle('COMPLETED', 'REFUNDED').label, 'Refunded');
  assert.equal(buyerCustomLifecycle('IN_PRODUCTION','PAID','HELD').label, 'On hold');
});

test('paid waiting orders have a queue label, not production progress', () => {
  for (const [lane, label] of [['PENDING', 'Pending'], ['UP_NEXT', 'Up Next'], [undefined, 'Queued']]) {
    assert.equal(isWaitingCustomOrder('QUEUED', 'PAID', lane), true);
    const state = buyerCustomLifecycle('QUEUED', 'PAID', lane);
    assert.equal(state.label, label);
    assert.equal(state.productionComplete, false);
    assert.match(state.description, /timing begin when your order becomes Active/);
  }
  assert.equal(isWaitingCustomOrder('IN_PRODUCTION','PAID','ACTIVE'), false);
  assert.equal(buyerCustomLifecycle('IN_PRODUCTION','PAID','ACTIVE'), null);
  assert.equal(isWaitingCustomOrder('COMPLETED','PAID','PENDING'), false);
  assert.equal(isWaitingCustomOrder('QUEUED','REFUNDED','PENDING'), false);
  assert.equal(buyerCustomLifecycle('QUEUED','REFUNDED','PENDING').label, 'Refunded');
  // Active and issue lifecycle statuses take precedence over stale pending metadata.
  for (const lane of ['PENDING', 'UP_NEXT']) {
    assert.equal(isWaitingCustomOrder('IN_PRODUCTION','PAID',lane), false);
    assert.equal(buyerCustomLifecycle('IN_PRODUCTION','PAID',lane), null);
    for (const status of ['DISPUTED', 'DELIVERY_ISSUE_REPORTED']) {
      assert.equal(isWaitingCustomOrder(status,'PAID',lane), false);
      assert.equal(buyerCustomLifecycle(status,'PAID',lane).label, 'Issue under review');
    }
  }
});

test('only the verified completed response leaves the detail', async () => {
  let resolve;
  let routes = 0;
  const onComplete = (destination) => {
    assert.deepEqual(destination, { pathname: '/orders', params: { kind: 'custom', status: 'completed' } });
    routes += 1;
  };
  const result = confirmCustomDeliveryAndContinue('order-1', () => new Promise(done => { resolve = done; }), onComplete);
  assert.equal(routes, 0);
  resolve({ id: 'order-1', status: 'COMPLETED' });
  await result;
  await assert.rejects(confirmCustomDeliveryAndContinue('order-1', async () => ({ id: 'order-1', status: 'IN_TRANSIT' }), onComplete));
  assert.equal(routes, 1);
});

test('standard delivery requires the matching server confirmation before returning to completed orders', () => {
  const confirmed = { id: 'order-1', status: 'DELIVERED', buyerConfirmedDeliveryAt: '2026-12-22T13:00:00Z' };
  assert.deepEqual(completedStandardDeliveryDestination('order-1', confirmed), { pathname: '/orders', params: { kind: 'standard', status: 'completed' } });
  assert.throws(() => completedStandardDeliveryDestination('other', confirmed));
  assert.throws(() => completedStandardDeliveryDestination('order-1', { ...confirmed, buyerConfirmedDeliveryAt: null }));
});
