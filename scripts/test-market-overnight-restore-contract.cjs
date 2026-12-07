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
  assert.equal(JSON.stringify(warm.get('market-home:v1:user_1')), '{"cachedAt":1,"products":[]}', 'the Market home snapshot is restored');
  assert.equal(JSON.stringify(warm.get('profile:user_1')), '{"from":"this-session"}', 'fresher state from this session wins');

  assert.match(read('src/auth/sessionCleanup.ts'), /clearPersistentScreenCache\(\)/);

  console.log('market overnight restore contract: all checks passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
