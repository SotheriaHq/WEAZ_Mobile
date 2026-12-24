const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const Module = require('node:module');
const filename = 'src/features/market/components/marketDesignDetail.ts';
const javascript = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const loaded = new Module(filename, module);
loaded._compile(javascript, filename);
const { hasCompleteMarketDesign, marketDesignPublicBrand, marketDesignPrice } = loaded.exports;

test('market design viewer distinguishes incomplete cached content from an exact full response', () => {
  const partial = { id: 'design-1', medias: [{ id: 'media-1' }], owner: {
    id: 'owner-1', firstName: 'Personal', lastName: 'Owner', username: 'private',
  } };
  assert.equal(hasCompleteMarketDesign(partial, 'design-1'), false);
  assert.deepEqual(marketDesignPublicBrand(partial), { id: null, name: null });
  const full = { ...partial, title: 'Ceremony Kaftan', minPrice: 100, maxPrice: 150, owner: {
    ...partial.owner, brand: { id: 'brand-1', name: 'Public Atelier' },
  } };
  assert.equal(hasCompleteMarketDesign(full, 'design-1'), true);
  assert.equal(hasCompleteMarketDesign(full, 'design-2'), false);
  const { minPrice, ...withoutPrice } = full;
  assert.equal(hasCompleteMarketDesign(withoutPrice, 'design-1'), false);
  assert.equal(hasCompleteMarketDesign({ ...full, minPrice: null, maxPrice: null }, 'design-1'), true);
  assert.deepEqual(marketDesignPublicBrand({ owner: { id: 'owner-only', brandFullName: 'Atelier' } }), { id: null, name: 'Atelier' });
  assert.deepEqual(marketDesignPublicBrand(full), { id: 'brand-1', name: 'Public Atelier' });
});

test('market design price uses the hydrated range and only active sale dates', () => {
  const detail = { minPrice: 100, maxPrice: 150, saleMinPrice: 80,
    saleStartAt: '2030-01-01T00:00:00Z', saleEndAt: '2030-02-01T00:00:00Z' };
  const format = (value) => `₦${value}`;
  assert.deepEqual(marketDesignPrice(detail, format, Date.parse('2030-01-15')),
    { current: '₦80', former: '₦100 – ₦150' });
  assert.deepEqual(marketDesignPrice(detail, format, Date.parse('2030-03-15')),
    { current: '₦100 – ₦150', former: null });
});
