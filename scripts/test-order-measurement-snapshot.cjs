const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');

global.IS_REACT_ACT_ENVIRONMENT = true;
let order;
const noop = () => {};
const actualLifecycle={exports:{}};
new Function('module','exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/features/orders/buyerCustomLifecycle.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(actualLifecycle,actualLifecycle.exports);
const mock = {
  react: React,
  'react-native': { ScrollView: 'ScrollView', View: 'View', StyleSheet: { create: x => x } },
  'expo-router': { router: {}, useLocalSearchParams: () => ({ orderId: 'custom-test', kind: 'CUSTOM' }) },
  'react-native-safe-area-context': { SafeAreaView: 'View', useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
  '@/src/cache': { useCachedQuery: () => ({ data: order, refetch: noop, mutate: noop }), cachePolicies: {} },
  '@/src/query/queryKeys': { queryKeys: { orders: { detail: noop } } },
  '@/src/auth/AuthContext': { useAuth: () => ({ status: 'authenticated', user: { id: 'test' } }) },
  '@/src/toast/ToastContext': { useToast: () => ({ success: noop, error: noop }) },
  '@/src/theme/ThemeProvider': { useTheme: () => ({ theme: { colors: {} } }) },
  '@/src/styles/tokens': { tokens: { spacing: {}, radius: {}, color: {}, scrim: noop } },
  '@/src/features/orders/buyerCustomLifecycle': actualLifecycle.exports,
  '@/src/features/orders/useOrderQueueRefresh': { useOrderQueueRefresh: noop },
  '@/src/features/sizing/measurementCatalog': { formatMeasurementLabel: key => key },
  '@/src/utils/money': { formatMoney: String },
  '@/src/utils/sizeRecommendation': { readRecommendationSnapshot: noop },
};
const source = fs.readFileSync(path.join(__dirname, '../app/orders/[orderId].tsx'), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, jsx: ts.JsxEmit.React, esModuleInterop: true,
} }).outputText;
const target = { exports: {} };
const mockRequire = name => mock[name] ?? new Proxy({}, { get: (_, key) => String(key) });
new Function('module', 'exports', 'require', js)(target, target.exports, mockRequire);
const Screen = target.exports.default;
const base = { id: 'custom-test', kind: 'CUSTOM', title: 'Fixture', status: 'IN_PRODUCTION', paymentStatus: 'PAID',
  amount: 1, currency: 'NGN', brandName: 'Maker', extensionRequests: [], timelineEvents: [], disputes: [],
  delayDispute: {}, schedule: {}, measurementCount: 3 };
const note = 'Units were not recorded for this order.';
const strings = root => {
  const out = [];
  const visit = node => {
    if (typeof node === 'string') out.push(node);
    else if (Array.isArray(node)) node.forEach(visit);
    else if (node) visit(node.children);
  };
  visit(root.toJSON());
  return out;
};
async function main() {
  let view;
  order = { ...base, measurementSnapshot: { height: 178, waist: 84, bust: 91.25, ignored: null } };
  await act(async () => { view = create(React.createElement(Screen)); });
  const shown = strings(view);
  for (const field of ['HEIGHT', 'WAIST', 'BUST', '178', '84', '91.25', note]) assert(shown.includes(field), field);
  assert(!shown.includes('IGNORED'));
  assert(!shown.some(x => /^(178|84|91\.25)\s*(in|cm)$/.test(x)));
  assert.equal(shown.filter(x => x === note).length, 1);
  order = { ...base, measurementSnapshot: {}, measurementCount: 0 };
  await act(async () => { view.update(React.createElement(Screen)); });
  assert(strings(view).includes('No measurement values are stored on this order.'));
  assert(!strings(view).includes(note));
  // Simulate the old stale schedule response before B242: no invented due date
  // or new delay complaint for a shopper who is paid but not yet Active.
  for(const lane of ['PENDING','UP_NEXT',null]){
    order={...base,status:'QUEUED',queue:lane?{lane}:null,promisedDeliveryAt:'2000-01-01T00:00:00.000Z',originalPromisedDeliveryAt:'1999-12-31T00:00:00.000Z',schedule:{state:'OVERDUE',expectedDeliveryAt:'2000-01-01T00:00:00.000Z'},delayDispute:{eligible:true,basis:'PRODUCTION'},measurementSnapshot:{}};
    await act(async()=>{ view.update(React.createElement(Screen)); });
    assert(strings(view).includes(lane==='PENDING'?'Pending':lane==='UP_NEXT'?'Up Next':'Queued'));
    assert(strings(view).includes('Starts when Active'));
    assert(!strings(view).includes('DELIVERY PROMISE'));
    assert(!strings(view).some(line=>/Jan 1, 2000|Dec 31, 1999/.test(line)));
    assert.equal(view.root.findAllByType('OrderScheduleBadge').length,0);
    const panel=view.root.findByType('OrderAttentionPanel');assert(!panel.props.items.some(item=>item.id==='delay:eligible'||item.id==='delay:grace'));
  }
  order={...base,status:'IN_PRODUCTION',queue:{lane:'ACTIVE'},promisedDeliveryAt:'2030-01-01T00:00:00.000Z',schedule:{state:'ON_TRACK'},measurementSnapshot:{}};
  await act(async()=>{ view.update(React.createElement(Screen)); });
  assert(strings(view).includes('DELIVERY PROMISE'));
  assert.equal(view.root.findAllByType('OrderScheduleBadge').length,1);


  await act(async () => { view.unmount(); });
  console.log('Mounted Native order detail preserves recorded measurement values without guessing units.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });