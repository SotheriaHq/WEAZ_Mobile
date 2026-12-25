const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

const tabLayout = read('app/(tabs)/_layout.tsx');
// Was pointed at the deprecated `MarketFeedScreen.tsx` re-export shim, so every
// `runway` assertion below was running against an eight-line re-export.
const runway = read('src/features/feed/components/RunwayFeedScreen.tsx');
const profile = read('app/(tabs)/me.tsx');
const inbox = read('app/(tabs)/inbox.tsx');
const catalog = read('app/(tabs)/catalog/index.tsx');

// Automatic route warm must wait until Runway is usable. A route preload mounts
// a hidden screen and starts its data work, so an immediate fallback competes
// with first paint on constrained phones. The fallback remains bounded for an
// empty/offline feed; explicit destinations still warm at press-in.
assert.match(
  tabLayout,
  /const TAB_PRELOAD_FALLBACK_DELAY_MS = 8_000;/,
  'Automatic route warming must reserve a meaningful first-paint window.',
);
assert.match(
  tabLayout,
  /setTimeout\(\(\) => \{\s*schedulePreloads\('early-warm'\);\s*\},\s*TAB_PRELOAD_FALLBACK_DELAY_MS\);/,
  'Tab warming must retain a bounded fallback when first Runway media is slow or absent.',
);
assert.match(runway, /readMemoryCachedMarketFeed/, 'Runway must synchronously seed from its memory cache.');
assert.match(runway, /readCachedMarketFeed\(cacheIdentity\)/, 'Runway must hydrate its persisted cache before fetching fresh data.');
assert.match(
  runway,
  /const nextItems = reconcileFeedItems\(itemsRef\.current, sortedItems, feedActiveIndex\);/,
  'A silent Runway revalidation must preserve the item already painted instead of replacing it with a newly ranked head.',
);
assert.doesNotMatch(
  runway,
  /isFirstRevalidationThisSession\s*&&\s*feedActiveIndex\s*===\s*0\s*\?\s*sortedItems/,
  'The first silent revalidation must not swap a visible cached Runway item for a different item.',
);
assert.match(profile, /<ProfileSectionSkeleton\s*\/>/, 'Profile secondary orders loading must use a section skeleton, not a blocking spinner.');
assert.match(
  profile,
  /hasWarmProfileSnapshotRef\.current/,
  'A previously loaded profile must keep its warm-state knowledge across background refresh callbacks.',
);
assert.doesNotMatch(
  profile,
  /\[hasWarmProfileSnapshot, setHasWarmProfileSnapshot\]/,
  'Profile refresh callbacks must not capture the first render\'s cold warm-state value.',
);
assert.match(
  inbox,
  /enabled:\s*deferredWorkReady\s*&&\s*status === 'authenticated'/,
  'Inbox realtime setup must wait until first-paint work has settled.',
);
assert.doesNotMatch(
  catalog,
  /!transitionReady/,
  'Catalog cold rendering must not wait for InteractionManager before showing its destination surface.',
);
assert.match(
  catalog,
  /!hasCachedCatalogContent\s*&&\s*Boolean\(/,
  'Catalog full skeleton must be limited to a genuine cold profile/grid load.',
);

for (const source of [runway, profile, inbox, catalog]) {
  assert.match(source, /cache_hit|cache_miss/, 'Every scoped data screen must expose cache nav-perf evidence.');
}

assert.match(
  tabLayout,
  /detachInactiveScreens=\{false\}/,
  'Visited island tabs must stay attached. Detaching rebuilt Market/Inbox/Me/Studio on every return.',
);
assert.match(
  tabLayout,
  /freezeOnBlur:\s*true/,
  'Hidden island tabs must freeze JS without detaching their native views.',
);

const deferredWork = read('src/hooks/useDeferredScreenWork.ts');
assert.doesNotMatch(
  deferredWork,
  /InteractionManager\./,
  'Deferred screen work must not wait on InteractionManager — decorative animations can hold that queue open for seconds.',
);
assert.match(
  deferredWork,
  /requestAnimationFrame/,
  'Deferred screen work must yield one frame, then run.',
);

console.log('Latency Phase 3 cache-first contract checks passed.');

const ts = require('typescript');
const vm = require('node:vm');
const profileModule = { exports: {} };
const pending = {};
const calls = [];
const deferred = name => () => {
  calls.push(name);
  return new Promise(resolve => { pending[name] = resolve; });
};
const mocks = {
  '@/src/api/ProfileApi': { ProfileApi: {
    getMe: deferred('profile'), getSizeFit: deferred('size'), getComputedSizeFit: deferred('computed'),
    getSaved: deferred('saved'), getPatches: deferred('patches'),
  } },
  '@/src/api/BuyerOrdersApi': { BuyerOrdersApi: { list: deferred('orders') } },
  '@/src/perf/wiezPerf': { perfEnabled: () => false, perfNote: () => {} },
  '@/src/state/screenWarmState': { readWarmScreenState: () => null },
};
vm.runInNewContext(ts.transpileModule(read('src/profile/shopperProfileWarmup.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { module: profileModule, exports: profileModule.exports, require: name => {
  if (!(name in mocks)) throw new Error('Unexpected dependency ' + name);
  return mocks[name];
} });
(async () => {
  const api = profileModule.exports;
  let fullComplete = false;
  const full = api.fetchShopperProfileWarmState('fixture').then(result => { fullComplete = true; return result; });
  const duplicate = api.fetchShopperProfileWarmState('fixture');
  const header = api.getShopperProfileHeaderWarmup('fixture');
  assert.ok(header);
  assert.equal(calls.filter(name => name === 'profile').length, 1);
  pending.profile({ id: 'fixture' });
  assert.equal((await header).id, 'fixture');
  assert.equal(fullComplete, false, 'Profile header must not wait on slower list requests');
  pending.size(null);
  pending.computed(null);
  pending.saved([]);
  pending.patches([]);
  pending.orders([]);
  await Promise.all([full, duplicate]);
  assert.equal(api.getShopperProfileHeaderWarmup('fixture'), undefined);
  assert.match(profile, /fastProfileHeader \?\? state\.profile/);
  assert.match(profile, /loading && state\.saved\.length === 0/);
  assert.match(profile, /loading && state\.patches\.length === 0/);
  console.log('Profile header becomes available before delayed optional requests; one shared fan-out.');
})().catch(error => { console.error(error); process.exitCode = 1; });
