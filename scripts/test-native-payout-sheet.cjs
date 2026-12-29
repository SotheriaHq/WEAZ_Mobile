const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');

global.IS_REACT_ACT_ENVIRONMENT = true;
const requests = [], confirmations = [];
let confirm, completed = 0;
const fixture = { amount: 5000, emailHint: 'fixture@example.invalid' };
const host = name => ({ children, ...props }) => React.createElement(name, props, children);
const mocks = {
  react: React,
  'react-native': { StyleSheet: { create: x => x }, View: 'View' },
  '@/components/ui/AppBottomSheet': { AppBottomSheet: ({ visible, children, title }) =>
    visible ? React.createElement('Sheet', { title }, children) : null },
  '@/components/ui/AppText': { AppText: host('AppText') },
  '@/components/ui/Button': { Button: host('Button') },
  '@/components/ui/Chip': { Chip: host('Chip') },
  '@/components/ui/Input': { Input: host('Input') },
  '@/src/styles/tokens': { tokens: { spacing: {} } },
  '@/src/api/BrandFinanceApi': { brandFinanceApi: {
    requestPayout: async (...args) => { requests.push(args); return fixture; },
    confirmPayoutRequest: (...args) => { confirmations.push(args); return confirm(); },
  } },
};
function load(file) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2021, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  const target = { exports: {} };
  new Function('module', 'exports', 'require', js)(target, target.exports, name => {
    assert.ok(Object.hasOwn(mocks, name), 'Unexpected import: ' + name);
    return mocks[name];
  });
  return target.exports;
}
mocks['@/src/features/payouts/payoutAmount'] = load('src/features/payouts/payoutAmount.ts');
const { PayoutRequestSheet } = load('components/studio/PayoutRequestSheet.tsx');
const find = (view, type, prop, value) => view.root.findAllByType(type).find(n => n.props[prop] === value);
const button = (view, title) => find(view, 'Button', 'title', title);
const input = (view, label) => find(view, 'Input', 'label', label);
const title = view => view.root.findByType('Sheet').props.title;
const strings = view => {
  const out = [];
  const visit = node => { if (typeof node === 'string') out.push(node); else if (Array.isArray(node)) node.forEach(visit); else if (node) visit(node.children); };
  visit(view.toJSON());
  return out.join(' ');
};
const change = async (node, value) => act(async () => { node.props.onChangeText(value); });
const press = async node => {
  assert.ok(node);
  assert.notEqual(node.props.disabled, true);
  await act(async () => { node.props.onPress(); });
};
async function main() {
  const prior = global.fetch;
  global.fetch = () => { throw new Error('External transport forbidden in native payout fixture'); };
  let view;
  try {
    await act(async () => { view = create(React.createElement(PayoutRequestSheet, {
      visible: true, brandId: 'fixture-brand', available: 10000, format: a => 'NGN ' + a,
      onClose: () => {}, onRequested: () => { completed++; },
    })); });
    assert.equal(title(view), 'Request payout');
    await change(input(view, 'Payout amount'), '4999');
    assert.equal(button(view, 'Continue').props.disabled, true);
    await change(input(view, 'Payout amount'), '5000');
    await press(button(view, 'Continue'));
    assert.equal(title(view), 'Review payout');
    assert.match(strings(view), /Amount NGN 5000 Fee NGN 0 You receive NGN 5000/);
    assert.deepEqual(requests, []);
    assert.deepEqual(confirmations, []);

    await press(button(view, 'Continue'));
    assert.equal(title(view), 'Confirm with the emailed code');
    assert.match(strings(view), /fixture@example\.invalid/);
    assert.deepEqual(requests, [['fixture-brand', 5000]]);
    await change(input(view, 'Confirmation code'), '12a');
    assert.equal(input(view, 'Confirmation code').props.value, '12');
    assert.equal(button(view, 'Confirm payout').props.disabled, true);
    assert.deepEqual(confirmations, []);
    confirm = async () => { throw { response: { data: { message: 'Fixture code rejected' } } }; };
    await change(input(view, 'Confirmation code'), '123456');
    await press(button(view, 'Confirm payout'));
    assert.equal(title(view), 'Confirm with the emailed code');
    assert.equal(input(view, 'Confirmation code').props.error, 'Fixture code rejected');
    assert.equal(completed, 0);

    confirm = async () => ({});
    await change(input(view, 'Confirmation code'), '654321');
    await press(button(view, 'Confirm payout'));
    assert.equal(title(view), 'Payout requested');
    assert.match(strings(view), /ARU reviews it/);
    assert.deepEqual(confirmations, [['fixture-brand', '123456'], ['fixture-brand', '654321']]);
    assert.equal(completed, 1);
    console.log('Mounted native payout sheet: amount guards, review, mocked emailed-code rejection and confirmation, submitted state all passed.');
  } finally {
    if (view) await act(async () => view.unmount());
    global.fetch = prior;
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
