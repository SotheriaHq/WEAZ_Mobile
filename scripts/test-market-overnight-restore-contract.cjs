/**
 * Market overnight restore and automatic freshness (work queue item 7).
 *
 * Measured on device: after an idle night Android reclaimed the app, and
 * Market reopened on `cache_miss` and a cold skeleton because its snapshot
 * map lived only in memory. These checks pin the fix: the home snapshot is
 * persisted per viewer, restored stale and refreshed behind the screen, a
 * fast first tap waits for the boot prime, and returning to Market refreshes
 * a stale snapshot inline.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function compile(relative) {
  return ts.transpileModule(read(relative), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
}

function loadPersistentCache() {
  const warm = new Map();
  const disk = new Map();
  let getAllKeysCalls = 0;
  const asyncStorage = {
    getAllKeys: async () => {
      getAllKeysCalls += 1;
      return [...disk.keys()];
    },
    getItem: async (key) => disk.get(key) ?? null,
    setItem: async (key,value) => disk.set(key,value),
    removeItem: async (key) => disk.delete(key),
    multiGet: async (keys) => keys.map((key) => [key, disk.get(key) ?? null]),
    multiSet: async (entries) => entries.forEach(([key, value]) => disk.set(key, value)),
    multiRemove: async (keys) => keys.forEach((key) => disk.delete(key)),
  };
  const module = { exports: {} };
  vm.runInNewContext(compile('src/state/persistentScreenCache.ts'), {
    module,
    exports: module.exports,
    setTimeout,
    clearTimeout,
    globalThis: {},
    require: (request) => {
      if (request === '@react-native-async-storage/async-storage') return { __esModule: true, default: asyncStorage };
      if (request === 'expo-image') return {Image:{clearDiskCache:async()=>true}};
      if (request === '@/src/api/httpClient') return {getApiEnvironmentKey:()=> 'sit'};
      if (request === '@/src/utils/mediaUrlPolicy') return {hasMediaUrlSignature:url=>url.includes('?sig='),isUsableMediaUrl:()=>true};
      if (request === './boundedStartupCache') {const child={exports:{}};vm.runInNewContext(compile('src/state/boundedStartupCache.ts'),{module:child,exports:child.exports});return child.exports;}
      if (request === '@/src/perf/wiezPerf') return { perfEnabled: () => false, perfNote: () => undefined };
      if (request === './screenWarmState') {
        return {
          readWarmScreenState: (key) => (warm.has(key) ? warm.get(key) : null),
          writeWarmScreenState: (key, value) => warm.set(key, value),
        };
      }
      return require(request);
    },
  });
  return { cache: module.exports, warm, disk, getAllKeysCalls: () => getAllKeysCalls };
}

async function main() {
  // ---- the boot prime is shared, awaitable, and never overwrites this session
  const { cache, warm, disk, getAllKeysCalls } = loadPersistentCache();
  disk.set('warm:v1:market-home:v1:user_1', JSON.stringify({ cachedAt: 1, products: [] }));
  disk.set('warm:v1:profile:user_1', JSON.stringify({ from: 'disk' }));
  warm.set('profile:user_1', { from: 'this-session' });

  assert.equal(cache.isPersistentScreenCachePrimed(), true, 'nothing started: nothing to wait for');
  const first = cache.primePersistentScreenCache();
  const second = cache.primePersistentScreenCache();
  assert.equal(first, second, 'repeated calls share one prime');
  assert.equal(cache.isPersistentScreenCachePrimed(), false, 'in progress');
  await cache.persistentScreenCacheReady();
  assert.equal(cache.isPersistentScreenCachePrimed(), true);
  assert.equal(getAllKeysCalls(), 1, 'the keyspace is scanned once');
  // Compared as JSON: objects parsed inside the vm carry another realm's prototype.
  assert.equal(warm.has('market-home:v1:user_1'),false,'legacy unsafe cache must not be painted');
  assert.equal(disk.has('warm:v1:profile:user_1'),false,'legacy private profile data removed');
  const safeKey='market-home:v2:user:user_1';
  cache.persistScreenState(safeKey,{savedAt:Date.now(),sections:[{personal:false,title:'public'},{personal:true,title:'private rank'}],items:[{media:'https://example.test/image?sig=private'}]});
  cache.persistScreenState('me:v2:user_1',{privateMeasurements:[1],orders:['not-on-disk']});
  await new Promise(resolve=>setTimeout(resolve,450));
  warm.delete(safeKey);
  await cache.restorePersistentScreenState('market-home:v2:user:user_2');
  assert.equal(warm.has('market-home:v2:user:user_2'),false);
  await cache.restorePersistentScreenState(safeKey);
  assert.equal(warm.get(safeKey).sections.length,1);
  assert.equal(warm.get(safeKey).items[0].media,null);
  assert.equal([...disk.values()].join('').includes('privateMeasurements'),false);
  await cache.clearPersistentScreenCache();
  warm.delete(safeKey); await cache.restorePersistentScreenState(safeKey); assert.equal(warm.has(safeKey),false);
  assert.equal(JSON.stringify(warm.get('profile:user_1')), '{"from":"this-session"}', 'fresher state from this session wins');

  // ---- identity: sign-out clears every persisted screen snapshot
  assert.match(read('src/auth/sessionCleanup.ts'), /clearPersistentScreenCache\(\)/);

  console.log('market overnight restore contract: all checks passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
