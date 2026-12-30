const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const Renderer = require('react-test-renderer');
const { act } = React;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const product = { id: 'fixture', name: 'Fixture', selectedSize: 'M', selectedColor: 'Black' };
const status = available => ({
  standard: { enabled: available, stock: 0, requiresSize: true, requiresColor: true, sizes: ['M', 'L'], colors: ['Black', 'Blue'] },
  custom: { fittingState: 'COMPLETE' }, ui: {},
});
let writes = [], closeCount = 0, deferred = null;
let actor='A', epoch=1;
const mocks = {
  react: React,
  'react-native': { View: 'View', Pressable: 'Pressable', StyleSheet: { create: x => x } },
  '@/components/ui/AppBottomSheet': { AppBottomSheet: 'BottomSheet' },
  '@/components/ui/AppText': { AppText: 'AppText' },
  '@/components/ui/LiquidGlassFill': { LiquidGlassFill: 'Glass' },
  '@/components/ui/Button': { Button: 'Button' },
  '@/src/features/bagging/useMobileBagging': { useMobileBagging: () => ({ loadingByProductId: {}, addStandard: payload => { writes.push(payload); return deferred.promise; } }) },
  '@/src/styles/tokens': { tokens: { spacing: { lg: 16, sm: 8, md: 12, xs: 4 }, radius: { full: 99, lg: 12 } } },
  '@/src/theme/ThemeProvider': { useTheme: () => ({ theme: { colors: {} } }) },
  '@/src/api/StoreApi': { MobileStoreApi: { getProductById: async () => ({ variants: [] }), getProductSizeRecommendation: async () => null } },
  '@/src/toast/ToastContext': { useToast: () => ({ success: () => {}, error: () => {} }) },
  '@/src/auth/AuthContext': { useAuth: () => ({ status: 'authenticated', user:{id:actor} }) },
  '@/src/features/bagging/bagSessionScope': { captureBagSessionScope: expected=>{const captured=epoch, owner=actor;return{key:String(epoch),config:{_authScope:epoch,_securityIdentity:actor+':fixture'},current:()=>captured===epoch&&owner===actor&&expected===actor,assert(){if(!this.current())throw Error('changed');}};} },
  '@/src/constants/bagging': { BAG_IT_LABEL: 'Bag it' },
  '@/src/api/ProfileApi': { ProfileApi: { getSizeFit: async () => null } },
  '@/src/utils/sizeRecommendation': { buildSizeRecommendationSnapshot: () => null, canUseRecommendedSize: () => false, CONFIDENCE_LABELS: {}, SIZING_REGION_LABELS: {} },
};
const filename = path.join(__dirname, '../components/bagging/ProductBagSelectorSheet.tsx');
const mod = { exports: {} };
const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
vm.runInNewContext(code, { module: mod, exports: mod.exports, require(name) { return name in mocks ? mocks[name] : require(name); } }, { filename });
const Selector = mod.exports.default;
const props = (available, visible = true) => ({ visible, product, status: status(available), onClose: () => { closeCount++; } });
const sheet = r => r.root.findByType('BottomSheet').props;
// Mount the actual selector: both choice groups stay neutral and accessible.
// The selected transform is visual-only; its host padding/border stay identical.
const chip = (r,label) => r.root.findAllByType('Pressable').find(node =>
  node.findAllByType('AppText').some(text => text.props.children === label) &&
  node.findAllByType('Glass').length === 1
);
function assertNeutralChip(r,label,selected) {
  const node=chip(r,label);
  assert.ok(node, 'mounted option exists: '+label);
  assert.equal(node.props.accessibilityRole,'button');
  assert.equal(node.props.accessibilityState.selected,selected);
  assert.equal(node.props.accessibilityState.disabled,false);
  assert.equal(Boolean(node.props.disabled),false);
  assert.equal(node.findByType('Glass').props.glassRole,'control');
  assert.equal(node.findByType('AppText').props.tone,selected?'default':'secondary');
  assert.equal(node.props.style[1].backgroundColor,'transparent');
  assert.equal(node.props.style[1].borderColor,'transparent');
  assert.equal(node.props.style[2]?.transform?.[0]?.scale,selected?1.04:undefined);
}

function makeDeferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
(async () => {
  let r;
  await act(async () => { r = Renderer.create(React.createElement(Selector, props(false))); });
  assert.equal(sheet(r).doneDisabled, true);
  await act(async () => { await sheet(r).onDone(); });
  assert.equal(writes.length, 0);
  await act(async () => { r.update(React.createElement(Selector, props(true))); });
  assert.equal(sheet(r).doneDisabled, false);
  assertNeutralChip(r,'M',true); assertNeutralChip(r,'L',false);
  assertNeutralChip(r,'Black',true); assertNeutralChip(r,'Blue',false);
  await act(async()=>{chip(r,'L').props.onPress();chip(r,'Blue').props.onPress();});
  assertNeutralChip(r,'M',false); assertNeutralChip(r,'L',true);
  assertNeutralChip(r,'Black',false); assertNeutralChip(r,'Blue',true);
  assert.equal(sheet(r).doneDisabled,false);
  await act(async()=>{chip(r,'M').props.onPress();chip(r,'Black').props.onPress();});
  assertNeutralChip(r,'M',true); assertNeutralChip(r,'Black',true);
  assert.equal(writes.length,0,'choice styling/toggling alone must not write');
  deferred = makeDeferred();
  let first, second;
  await act(async () => {
    const press = sheet(r).onDone;
    first = press(); second = press();
    await Promise.resolve();
  });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].size, 'M');
  assert.equal(writes[0].color, 'Black');
  assert.equal(writes[0].qty, 1);
  assert.equal(sheet(r).doneDisabled, true);
  await act(async () => { deferred.reject(new Error('response lost')); await first; await second; });
  assert.match(JSON.stringify(r.toJSON()), /check your Bag/);
  assert.equal(sheet(r).doneDisabled, true);
  await act(async () => { await sheet(r).onDone(); });
  assert.equal(writes.length, 1);
  assert.equal(closeCount, 0);
  await act(async () => { r.update(React.createElement(Selector, props(true, false))); });
  await act(async () => { r.update(React.createElement(Selector, props(true))); });
  assert.equal(sheet(r).doneDisabled, false);
  deferred = makeDeferred();
  await act(async () => { const pending = sheet(r).onDone(); deferred.resolve({}); await pending; });
  assert.equal(writes.length, 2);
  assert.equal(closeCount, 1);
  deferred=makeDeferred();let old;
  await act(async()=>{old=sheet(r).onDone();await Promise.resolve();});
  actor='B';epoch++;
  await act(async()=>{r.update(React.createElement(Selector,props(true)));});
  await act(async()=>{deferred.resolve({});await old;});
  assert.equal(closeCount,1,'late A response cannot close B selector');
  assert.doesNotMatch(JSON.stringify(r.toJSON()),/check your Bag/);
  deferred=makeDeferred();let closed;
  await act(async()=>{closed=sheet(r).onDone();await Promise.resolve();});
  await act(async()=>{r.update(React.createElement(Selector,props(true,false)));});
  await act(async()=>{r.update(React.createElement(Selector,props(true)));});
  await act(async()=>{deferred.resolve({});await closed;});
  assert.equal(closeCount,1,'late closed selector response cannot close reopened selector');
  assert.equal(sheet(r).doneDisabled,false);
  await act(async () => { r.unmount(); });
  console.log('Mounted product bag selector: server eligibility, synchronous duplicate guard, uncertain result and explicit reopening.');
})().catch(error => { console.error(error); process.exitCode = 1; });
