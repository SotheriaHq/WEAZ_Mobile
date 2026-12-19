const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { stripTypeScriptTypes } = require('node:module');
const path = require('node:path');

const root = path.join(__dirname, '..');
const relative = 'src/features/market/v2/marketV2Sponsorship.ts';
const source = readFileSync(path.join(root, relative), 'utf8');
const moduleSource = typeof stripTypeScriptTypes === 'function'
  ? stripTypeScriptTypes(source, { mode: 'strip' })
  : (() => {
    const ts = require('typescript');
    return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  })();
const loadContract = import(`data:text/javascript,${encodeURIComponent(moduleSource)}`);
const categoryId = 'd021f49f-076e-4f66-b814-6c479d942283';
const productId = 'dad7741e-1bfb-4cbe-8809-169a079dad51';
const id = '26d03380-6ad7-47c0-a397-3fa8929faf14';
const expiresAt = Date.now() + 20_000;
const item = {
  id, productId, headline: 'Occasionwear', label: 'Sponsored',
  imageUrl: 'https://example.com/never-loaded', validUntil: new Date(expiresAt).toISOString(),
};
const expected = { id, productId, headline: 'Occasionwear', label: 'Sponsored', expiresAt };
const origin = 'https://api.example.test/api/v1';

test('sponsorship requires exact configured market and a single explicit category UUID', async () => {
  const { sponsoredCategory, readSponsoredPlacements } = await loadContract;
  assert.equal(sponsoredCategory('NG', [categoryId]), categoryId);
  assert.equal(sponsoredCategory(undefined, [categoryId]), null);
  assert.equal(sponsoredCategory('GB', [categoryId]), null);
  let requests = 0;
  const request = async () => { requests++; throw new Error('must not request'); };
  const signal = new AbortController().signal;
  for (const [base, market, categories] of [
    [origin, undefined, [categoryId]],
    [origin, 'ng', [categoryId]],
    [origin, 'NG', []],
    [origin, 'NG', ['occasionwear']],
    [origin, 'NG', [categoryId, productId]],
    ['http://api.example.test', 'NG', [categoryId]],
    ['https://user:pass@api.example.test', 'NG', [categoryId]],
  ]) {
    assert.deepEqual(await readSponsoredPlacements(base, market, categories, signal, request), []);
  }
  assert.equal(requests, 0);
});

test('anonymous sponsored reads limit query, credentials, caching and accepted fields', async () => {
  const { parseSponsoredPlacements, readSponsoredPlacements } = await loadContract;
  const signal = new AbortController().signal;
  const request = async (url, options) => {
    assert.equal(url, `${origin}/sponsored-placements?categoryId=${categoryId}&market=NG`);
    assert.deepEqual(options, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    });
    return { ok: true, json: async () => ({ data: { items: [item, { ...item, label: '' }, item] } }) };
  };
  assert.deepEqual(await readSponsoredPlacements(origin, 'NG', [categoryId], signal, request), [expected]);
  assert.deepEqual(parseSponsoredPlacements({ items: [{ ...item, productId: 'https://evil.example' }, item] }), [expected]);
  assert.deepEqual(parseSponsoredPlacements({ data: { items: [] } }), []);
  assert.deepEqual(parseSponsoredPlacements({ items: [{ ...item, headline: '' }] }), []);
  assert.deepEqual(parseSponsoredPlacements({ items: [{ ...item, validUntil: undefined }] }), []);
  assert.deepEqual(parseSponsoredPlacements({ items: [item] }, expiresAt), []);
  assert.equal(parseSponsoredPlacements({
    items: [{ ...item, validUntil: new Date(expiresAt + 60_000).toISOString() }],
  }, expiresAt)[0].expiresAt, expiresAt + 30_000);
});

test('disabled, timed out, revoked and malformed responses leave no placements', async () => {
  const { readSponsoredPlacements } = await loadContract;
  const controller = new AbortController();
  const read = (request) => readSponsoredPlacements(origin, 'NG', [categoryId], controller.signal, request);
  assert.deepEqual(await read(async () => ({ ok: false })), []);
  assert.deepEqual(await read(async () => ({ ok: true, json: async () => { throw new Error('not json'); } })), []);
  assert.deepEqual(await read(async () => ({ ok: true, json: async () => ({ data: { items: [] } }) })), []);
  assert.deepEqual(await read(async () => {
    controller.abort();
    return { ok: true, json: async () => ({ items: [item] }) };
  }), []);
});

test('native route gates the separate panel and does not route creatives to remote URLs', () => {
  const list = readFileSync(path.join(root, 'src/features/market/v2/components/MarketV2ListScreen.tsx'), 'utf8');
  const panel = readFileSync(path.join(root, 'src/features/market/v2/components/MarketV2SponsoredPlacements.tsx'), 'utf8');
  assert.match(list, /Platform\.OS === 'android' && isFocused && deferredReady && fixedCategory/);
  assert.match(list, /EXPO_PUBLIC_SPONSORED_PLACEMENTS_MARKET/);
  assert.match(list, /key=\{sponsorshipCategoryId\}/);
  assert.match(panel, /if \(!items.length\) return null/);
  assert.match(panel, /placement.expiresAt - now/);
  assert.match(panel, /pathname: '\/products\/\[productId\]'/);
  assert.doesNotMatch(panel, /Image|Linking|WebView|trackMarketSignal|apiClient|Authorization/);
});
