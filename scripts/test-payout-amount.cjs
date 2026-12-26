const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/features/payouts/payoutAmount.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
const mod = { exports: {} };
new Function('module', 'exports', outputText)(mod, mod.exports);
const { quickPayoutAmounts, parsePayoutAmount, payoutAmountError } = mod.exports;
const fmt = (n) => `N${n}`;

test('quick amounts never exceed the balance', () => {
  assert.deepEqual(quickPayoutAmounts(30000), [5000, 25000]);
  assert.deepEqual(quickPayoutAmounts(4000), []);
});

test('typed amounts accept commas and reject junk', () => {
  assert.equal(parsePayoutAmount('5,000'), 5000);
  assert.equal(parsePayoutAmount('₦12000.50'), 12000.5);
  assert.equal(parsePayoutAmount('12a'), null);
  assert.equal(parsePayoutAmount(''), null);
});

test('minimum and balance are enforced', () => {
  assert.equal(payoutAmountError(4999, 10000, fmt), 'The minimum payout is N5000.');
  assert.equal(payoutAmountError(10001, 10000, fmt), 'You can pay out up to N10000.');
  assert.equal(payoutAmountError(null, 10000, fmt), 'Enter an amount to pay out.');
  assert.equal(payoutAmountError(5000, 10000, fmt), null);
});
