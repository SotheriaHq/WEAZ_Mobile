const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const Module = require('node:module');
const file = 'src/features/orders/buyerCustomLifecycle.ts';
const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const loaded = new Module(file, module);
loaded._compile(compiled, file);
const { buyerCustomLifecycle } = loaded.exports;

test('shopper status follows delivery, confirmation, completion and refund', () => {
  assert.equal(buyerCustomLifecycle('READY_FOR_DISPATCH', 'PAID').label, 'Ready for dispatch');
  assert.equal(buyerCustomLifecycle('IN_TRANSIT', 'PAID').label, 'In transit');
  assert.equal(buyerCustomLifecycle('DELIVERED_PENDING_BUYER_CONFIRMATION', 'PAID').label, 'Delivered, awaiting your confirmation');
  assert.equal(buyerCustomLifecycle('COMPLETED', 'PAID').label, 'Completed');
  assert.equal(buyerCustomLifecycle('COMPLETED', 'REFUNDED').label, 'Refunded');
  assert.equal(buyerCustomLifecycle('IN_PRODUCTION','PAID','HELD').label, 'On hold');
});
