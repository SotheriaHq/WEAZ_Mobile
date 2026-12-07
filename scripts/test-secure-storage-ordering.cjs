const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require('typescript');

function harness(initial = new Map()) {
  const values = new Map(initial);
  let hold;
  let started;
  const entered = new Promise(resolve => { started = resolve; });
  const blocked = new Promise(resolve => { hold = resolve; });
  let shouldBlock = false;
  const storage = {
    getItemAsync: async key => values.get(key) ?? null,
    setItemAsync: async (key, value) => { if (shouldBlock) { shouldBlock = false; started(); await blocked; } values.set(key, value); },
    deleteItemAsync: async key => { values.delete(key); },
  };
  const filename = path.join(__dirname, '../src/storage/secureStorage.ts');
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(source, { module, exports: module.exports, __DEV__: false, console, require: name => {
    if (name === 'expo-secure-store') return storage;
    if (name === 'react-native') return { Platform: { OS: 'android' } };
    if (name === '../config/env') return { env: {} };
    throw new Error(`Unexpected import: ${name}`);
  } }, { filename });
  return { api: module.exports, values, entered, release: hold, block: () => { shouldBlock = true; } };
}

test('logout waits for an in-flight rotated-token write and leaves no durable credentials', { timeout: 3000 }, async () => {
  const h = harness();
  h.block();
  let current = true;
  const rotation = h.api.setSessionTokens('new-access', 'new-refresh', () => current);
  await h.entered;
  current = false;
  const logout = h.api.clearCredentials();
  h.release();
  assert.equal(await rotation, false);
  assert.equal((await logout).success, true);
  assert.equal(await h.api.getAccessToken(), null);
  assert.equal(h.values.has(h.api.PRIMARY_CREDENTIALS_KEY), false);
});

test('a sign-in queued after logout survives deletion of the preceding account', async () => {
  const h = harness();
  h.block();
  const old = h.api.setSessionTokens('old', 'old-refresh');
  await h.entered;
  const logout = h.api.clearCredentials();
  const next = h.api.setSessionTokens('next', 'next-refresh');
  h.release();
  await Promise.all([old, logout, next]);
  assert.equal(await h.api.getAccessToken(), 'next');
  assert.equal(await h.api.getRefreshToken(), 'next-refresh');
});

test('corrupt credential recovery inside a queued writer does not deadlock', { timeout: 3000 }, async () => {
  const h = harness(new Map([['ARU_ACCESS_TOKEN.credentials.v2', '{broken']]));
  await h.api.setAccessToken('recovered');
  assert.equal(await h.api.getAccessToken(), 'recovered');
});

test('cached user deletion follows an in-flight user snapshot write', async () => {
  const h = harness();
  h.block();
  const write = h.api.setCachedAuthUser('old', { id: 'old' });
  await h.entered;
  const clear = h.api.removeCachedAuthUser();
  h.release();
  await Promise.all([write, clear]);
  assert.equal(await h.api.getCachedAuthUser('old'), null);
});
