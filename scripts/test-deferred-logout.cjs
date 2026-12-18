const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const ts = require('typescript');
const source = readFileSync('src/auth/deferredLogoutQueue.ts', 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
}).outputText;
const mod = { exports: {} };
new Function('module', 'exports', compiled)(mod, mod.exports);
const { createDeferredLogoutQueue } = mod.exports;
const baseUrl = 'https://sit.example.test';
const proof = (token, expiresAt = 120_000) => ({
  logoutRevocationProof: token,
  logoutRevocationExpiresAt: new Date(expiresAt).toISOString(),
});
const harness = (redeem) => {
  let clock = 100_000;
  let storage = null;
  const sends = [];
  const build = ({ load, save } = {}) => createDeferredLogoutQueue({
    baseUrl, now: () => clock,
    load: load ?? (async () => storage),
    save: save ?? (async (v) => { storage = v; }),
    redeem: async (url, value) => { sends.push([url, value]); return redeem(sends.length); },
  });
  return { build, sends, advance: (ms) => { clock += ms; }, stored: () => JSON.parse(storage) };
};

test('offline staged logout survives restart, retries once due, and never sends the incoming account proof', async () => {
  const h = harness((n) => { if (n === 1) throw Error('offline'); return 200; });
  const first = h.build();
  await first.remember('owner:old', proof('outgoing'));
  assert.equal(await first.stage('owner:old'), true);
  assert.equal(await first.drain(), 102_000);
  const next = h.build();
  await next.remember('owner:new', proof('incoming'));
  assert.equal(await next.drain(), 102_000);
  h.advance(2_000);
  const drain = next.drain();
  assert.equal(next.drain(), drain);
  assert.equal(await drain, null);
  assert.equal(await next.drain(), null);
  assert.deepEqual(h.sends, Array.from({ length: 2 }, () =>
    [`${baseUrl}/auth/logout/deferred`, 'outgoing']));
  assert.equal(h.stored().active.proof, 'incoming');
  assert.deepEqual(h.stored().pending, []);
});

test('duplicate staging, mismatched identity, and expiry are safe', async () => {
  const h = harness(() => 200);
  const q = h.build();
  await q.remember('owner:session', proof('outgoing', 101_000));
  assert.equal(await q.stage('different:session'), false);
  assert.equal(await q.stage('owner:session'), true);
  assert.equal(await q.stage('owner:session'), false);
  h.advance(1_001);
  assert.equal(await h.build().drain(), null);
  assert.deepEqual(h.sends, []);
});

test('storage failure allows the immediate legacy fallback and an in-process attempt', async () => {
  const h = harness(() => 200);
  const q = h.build({ save: async () => { throw Error('locked'); } });
  await q.remember('owner:session', proof('outgoing'));
  assert.equal(await q.stage('owner:session'), false);
  assert.equal(await q.drain(), null);
  assert.deepEqual(h.sends, [[`${baseUrl}/auth/logout/deferred`, 'outgoing']]);
});

test('backoff retains 429 and 5xx but stops on terminal responses', async () => {
  const h = harness((n) => [429, 503, 404][n - 1]);
  const q = h.build();
  await q.remember('owner:session', proof('outgoing'));
  await q.stage('owner:session');
  assert.equal(await q.drain(), 102_000);
  h.advance(2_000);
  assert.equal(await q.drain(), 106_000);
  h.advance(4_000);
  assert.equal(await q.drain(), null);
  assert.equal(h.sends.length, 3);
});
