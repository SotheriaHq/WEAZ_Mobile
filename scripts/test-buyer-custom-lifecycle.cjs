const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const Module = require('node:module');
const file = 'src/features/orders/buyerCustomLifecycle.ts';
const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = new Module(file, module);
loaded._compile(compiled, file);
const { buyerCustomLifecycle, confirmCustomDeliveryAndContinue, completedStandardDeliveryDestination } = loaded.exports;

test('shopper status follows delivery, confirmation, completion and refund', () => {
  assert.equal(buyerCustomLifecycle('READY_FOR_DISPATCH', 'PAID').label, 'Ready for dispatch');
  assert.equal(buyerCustomLifecycle('IN_TRANSIT', 'PAID').label, 'In transit');
  assert.equal(buyerCustomLifecycle('DELIVERED_PENDING_BUYER_CONFIRMATION', 'PAID').label, 'Delivered, awaiting your confirmation');
  assert.equal(buyerCustomLifecycle('COMPLETED', 'PAID').label, 'Completed');
  assert.equal(buyerCustomLifecycle('COMPLETED', 'REFUNDED').label, 'Refunded');
  assert.equal(buyerCustomLifecycle('IN_PRODUCTION','PAID','HELD').label, 'On hold');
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
