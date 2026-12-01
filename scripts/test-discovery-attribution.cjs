// Discovery attribution on native: a consented section touch rides along with
// the next cart or bag-all add, in exactly the shapes the server validates,
// and nothing is recorded or attached without analytics consent.
// Runs the real module with a stubbed consent switch.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');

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

let allowed = true;
const attribution = load('src/services/discoveryAttribution.ts', {
  '@/src/privacy/consent': { analyticsPermitted: () => allowed },
});
const {
  DISCOVERY_TOUCH_LIMIT,
  DISCOVERY_TOUCH_TTL_MS,
  clearDiscoveryTouches,
  discoveryAttributionFor,
  recordDiscoveryTouch,
  withDiscoveryAttribution,
} = attribution;

const open = (targetId, overrides = {}) => ({
  targetType: 'PRODUCT',
  targetId,
  signalType: 'OPEN',
  surface: 'MARKET_HOME',
  sectionKey: 'fresh-drops',
  position: 3,
  ...overrides,
});

const cases = [];
const test = (name, fn) => cases.push([name, fn]);

test('attaches the opened card section and position to the add', () => {
  recordDiscoveryTouch(open('p1'));
  assert.deepEqual(withDiscoveryAttribution({ productId: 'p1', quantity: 1 }, 'PRODUCT', 'p1'), {
    productId: 'p1',
    quantity: 1,
    sourceSection: 'fresh-drops',
    sourcePosition: 3,
  });
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'p2'), {});
  assert.deepEqual(discoveryAttributionFor('COLLECTION', 'p1'), {});
});

test('attaches nothing once analytics consent is withdrawn', () => {
  recordDiscoveryTouch(open('p1'));
  allowed = false;
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'p1'), {});
  allowed = true;
});

test('sends only shapes the cart endpoint accepts', () => {
  recordDiscoveryTouch(open('bad-case', { sectionKey: 'Fresh_Drops' }));
  recordDiscoveryTouch(open('too-long', { sectionKey: 'a'.repeat(81) }));
  recordDiscoveryTouch(open('none', { sectionKey: undefined }));
  recordDiscoveryTouch(open('far', { position: 501 }));
  recordDiscoveryTouch(open('fraction', { position: 1.5 }));
  recordDiscoveryTouch(open('suggested', { sectionKey: null, suggestionBlockKey: 'because-you-saved' }));
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'bad-case'), {});
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'too-long'), {});
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'none'), {});
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'far'), { sourceSection: 'fresh-drops' });
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'fraction'), { sourceSection: 'fresh-drops' });
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'suggested'), {
    sourceSection: 'because-you-saved',
    sourcePosition: 3,
  });
});

test('counts acting on a card, not seeing it, for products and collections only', () => {
  recordDiscoveryTouch(open('seen', { signalType: 'IMPRESSION' }));
  recordDiscoveryTouch(open('brand', { targetType: 'BRAND' }));
  recordDiscoveryTouch(open('c1', { targetType: 'COLLECTION', signalType: 'SUGGESTION_ITEM_CLICK' }));
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'seen'), {});
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'brand'), {});
  assert.deepEqual(discoveryAttributionFor('COLLECTION', 'c1'), { sourceSection: 'fresh-drops', sourcePosition: 3 });
});

test('keeps the latest touch, lets explicit values win and expires old touches', () => {
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    recordDiscoveryTouch(open('p1'));
    recordDiscoveryTouch(open('p1', { sectionKey: 'trending', position: 0 }));
    assert.deepEqual(discoveryAttributionFor('PRODUCT', 'p1'), { sourceSection: 'trending', sourcePosition: 0 });
    assert.deepEqual(withDiscoveryAttribution({ sourceSection: 'pinned' }, 'PRODUCT', 'p1'), {
      sourceSection: 'pinned',
      sourcePosition: 0,
    });
    now += DISCOVERY_TOUCH_TTL_MS + 1;
    assert.deepEqual(discoveryAttributionFor('PRODUCT', 'p1'), {});
  } finally {
    Date.now = realNow;
  }
});

test('stays bounded, evicting the oldest touch first', () => {
  for (let i = 0; i <= DISCOVERY_TOUCH_LIMIT; i += 1) recordDiscoveryTouch(open('p' + i));
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'p0'), {});
  assert.deepEqual(discoveryAttributionFor('PRODUCT', 'p1'), { sourceSection: 'fresh-drops', sourcePosition: 3 });
});

test('the signal funnel records touches and the clear path forgets them', () => {
  const signals = fs.readFileSync(path.join(root, 'src/services/marketSignals.ts'), 'utf8');
  const track = signals.slice(signals.indexOf('export function trackMarketSignal'));
  assert.ok(
    track.indexOf('analyticsPermitted()') < track.indexOf('recordDiscoveryTouch(normalized)'),
    'touches are recorded only after the consent check',
  );
  const clear = signals.slice(signals.indexOf('export async function clearMobileMarketSignalQueue'));
  assert.match(clear.slice(0, 200), /clearDiscoveryTouches\(\)/);
  const store = fs.readFileSync(path.join(root, 'src/api/StoreApi.ts'), 'utf8');
  assert.match(store, /withDiscoveryAttribution\(payload \?\? \{\}, 'COLLECTION', collectionId\)/);
  assert.match(store, /\}, 'PRODUCT', payload\.productId\)\);/);
});

let failed = 0;
for (const [name, fn] of cases) {
  clearDiscoveryTouches();
  allowed = true;
  try {
    fn();
    console.log('ok -', name);
  } catch (error) {
    failed += 1;
    console.error('not ok -', name, '\n ', error.message);
  }
}
console.log(`${cases.length - failed}/${cases.length} discovery attribution checks passed`);
if (failed) process.exitCode = 1;
