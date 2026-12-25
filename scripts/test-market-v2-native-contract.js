/**
 * Cross-repo contract for the server-composed Market on native.
 *
 * The app, the web and the API each declare the Market filter wire format,
 * the sort list and the optional signal telemetry. They share no package, so
 * this runs the real modules side by side:
 *
 * 1. Filter encoding: the same filters encoded by native and by web parse,
 *    through the API's own parser, to the same canonical filters and the same
 *    filter hash. The hash binds a signed cursor, so a mismatch would reject
 *    every second page. A web share link decoded on native also hashes the same.
 * 2. Sorts: native and web offer the same sorts, and the API accepts each.
 * 3. Limits: native and web enforce the API's per-key and total value limits.
 * 4. Signal telemetry: the optional event fields native sends are exactly the
 *    ones the API's DTO validates, and the batch carries `sentAt`.
 *
 * Sibling sources are read from each repo's `origin/SIT` (what is deployed),
 * falling back to the working tree. Skips with a printed reason when a sibling
 * repo is not checked out.
 */
const assert = require('assert');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const MOBILE = path.join(__dirname, '..');
const ROOT = path.join(MOBILE, '..');
const BACKEND = path.join(ROOT, 'bthreadly');
const WEB = path.join(ROOT, 'fthreadly');

// The Android Market sheet contract is local and must run without sibling repos.
{
  const sheetSource = fs.readFileSync(path.join(MOBILE, 'src/features/market/v2/components/MarketV2FilterSheet.tsx'), 'utf8');
  const sheetShell = fs.readFileSync(path.join(MOBILE, 'components/ui/AppBottomSheet.tsx'), 'utf8');
  assert.match(sheetSource, /placement="bottom"/);
  assert.match(sheetShell, /placement = 'bottom'/, 'unrelated sheets keep their default placement');
  assert.match(sheetShell, /rightDrawer \? \[\{ translateX:/, 'right drawer moves on the horizontal axis');
  assert.match(sheetShell, /rightDrawer \? gestureState\.dx : gestureState\.dy/, 'dismiss gesture follows the same axis');
  assert.match(sheetShell, /rightDrawer \? getExitTranslateRef\.current\(\) : slideFromEdge \? windowHeight : 28/, 'drawer/opted-in Market sheet starts beyond its edge; unrelated bottom sheets retain their opening motion');
  assert.match(sheetShell, /rightDrawer \? drawerWidth : Math\.max/, 'drawer exits by its measured responsive width');
  assert.match(sheetSource, /onPress=\{clearDraft\}/);
  assert.match(sheetSource, /onPress=\{apply\}/);
  assert.match(sheetSource,/slideFromEdge/);
  assert.match(sheetSource,/swipeDownFromHeader/);
  assert.match(sheetSource,/onDismiss=/);
  assert.ok(sheetSource.indexOf('Price\n') < sheetSource.indexOf('<Section title="Sort">'));
  assert.match(sheetShell, /bodyScrollYRef\.current <= 1\s*&&\s*gestureState\.dy > 3\s*&&\s*gestureState\.dy > Math\.abs\(gestureState\.dx\)/);
  assert.match(sheetShell, /windowWidth < 400 \|\| fontScale > 1\.2 \? 0\.6 : 0\.5/);
  const home = fs.readFileSync(path.join(MOBILE, 'src/features/market/v2/components/MarketV2HomeScreen.tsx'), 'utf8');
  const list = fs.readFileSync(path.join(MOBILE, 'src/features/market/v2/components/MarketV2ListScreen.tsx'), 'utf8');
  assert.match(home, /applied\.filter\(\(entry\) => !AUDIENCES\.some/);
  assert.match(home, /\{displayedApplied\.map\(/);
  assert.match(home, /selected=\{selectedAudience\.includes\(audience\)\}/);
  assert.match(home, /\{applied\.length \? <FilterChip kind="link" label="Clear all"/, 'Clear all stays in the same toolbar');
  assert.equal((home.match(/contentContainerStyle=\{styles\.chipRow\}/g)||[]).length,1,'audience and applied chips share one horizontal row');
  assert.match(home, /openMarketV2Catalogue\('All Pieces', filtersRef\.current, sortRef\.current\)/);
  assert.doesNotMatch(home, /onEndReached=|type: 'grid'|glassRole="solidBrandAction"/);
  assert.match(list, /\{applied\.map\(/, 'list has no quick row and retains its applied chips');
  console.log('Android Market drawer and quick-chip contract passed');
}

function readSibling(repo, relativePath) {
  try {
    return execFileSync('git', ['-C', repo, 'show', `origin/SIT:${relativePath}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    const file = path.join(repo, relativePath);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  }
}

function loadTs(source, requireStub = () => ({})) {
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', transpiled)(module, module.exports, requireStub);
  return module.exports;
}

/** Enough of Prisma.Decimal for `money()`: the input is already bounded to two decimals. */
class BoundedDecimal {
  constructor(raw) {
    this.value = Number(raw);
  }
  isFinite() {
    return Number.isFinite(this.value);
  }
  lt(other) {
    return this.value < Number(other);
  }
  gt(other) {
    return this.value > Number(other);
  }
  eq(other) {
    return this.value === Number(other);
  }
  toNumber() {
    return this.value;
  }
}

class BadRequestException extends Error {
  constructor(body) {
    super(typeof body === 'string' ? body : body && body.message);
    this.response = body;
  }
}

const backendFiltersSource = readSibling(BACKEND, 'src/market/catalog/market-filters.ts');
const backendTagSource = readSibling(BACKEND, 'src/common/utils/tag-validator.ts');
const backendCursorSource = readSibling(BACKEND, 'src/market/catalog/market-cursor.ts');
const backendSignalDtoSource = readSibling(BACKEND, 'src/market/dto/market-signal.dto.ts');
const webFiltersSource = readSibling(WEB, 'src/features/market-v2/marketFilterState.ts');

const missing = [
  ['backend filter parser', backendFiltersSource],
  ['backend tag rules', backendTagSource],
  ['backend cursor sorts', backendCursorSource],
  ['backend signal DTO', backendSignalDtoSource],
  ['web filter state', webFiltersSource],
].filter(([, source]) => !source);
if (missing.length) {
  console.log(`SKIP market v2 native contract: ${missing.map(([name]) => name).join(', ')} not available.`);
  process.exit(0);
}

const tagValidator = loadTs(backendTagSource);
const backend = loadTs(backendFiltersSource, (id) => {
  if (id === '@nestjs/common') return { BadRequestException };
  if (id === '@prisma/client') return { Prisma: { Decimal: BoundedDecimal } };
  if (id === 'node:crypto' || id === 'crypto') return crypto;
  if (id.endsWith('tag-validator')) return tagValidator;
  throw new Error(`Unexpected backend import: ${id}`);
});
const backendCursor = loadTs(backendCursorSource, (id) => {
  if (id === '@nestjs/common') return { BadRequestException };
  if (id === 'node:crypto' || id === 'crypto') return crypto;
  return {};
});
const web = loadTs(webFiltersSource);
const native = loadTs(
  fs.readFileSync(path.join(MOBILE, 'src/features/market/v2/marketV2Contract.ts'), 'utf8'),
);

const canonical = (pairs) => {
  const params = new URLSearchParams();
  for (const [key, value] of pairs) params.append(key, value);
  const filters = backend.parseMarketFilters(params);
  // Parameter order is not part of the contract: the API re-encodes in one
  // fixed order before hashing, so compare values (any key order) and hashes.
  return { filters, hash: backend.marketFilterHash(filters) };
};
const nativeCanonical = (filters) => canonical(native.encodeMarketV2Filters(filters));
const webCanonical = (filters) => canonical([...web.marketFiltersToParams(filters)]);

const ID = {
  category: '0b8a4f1e-7c2d-4e5f-9a1b-2c3d4e5f6a7b',
  type: '1c9b5a2f-8d3e-4f60-8b2c-3d4e5f6a7b8c',
  brandA: '2dac6b3a-9e4f-4071-9c3d-4e5f6a7b8c9d',
  brandB: '3ebd7c4b-af50-4182-8d4e-5f6a7b8c9dae',
};

/** Each case states one shopper's filters in both clients' own shapes. */
const CASES = [
  {
    name: 'no filters',
    native: {},
    web: web.EMPTY_MARKET_FILTERS,
  },
  {
    name: 'every filter at once, in unsorted input order',
    native: {
      audience: ['WOMEN', 'MEN'],
      categoryIds: [ID.category],
      categoryTypeIds: [ID.type],
      brandIds: [ID.brandB, ID.brandA],
      tags: ['aso-oke', 'ankara'],
      colors: ['red', 'blue'],
      sizes: ['M', '8,5'],
      dimensions: { occasion: ['wedding'], fabric: ['silk', 'cotton'] },
      price: { min: 1500.5, max: 90000 },
      onSale: true,
      inStockOnly: true,
      fulfilment: 'READY_TO_WEAR',
    },
    web: {
      ...web.EMPTY_MARKET_FILTERS,
      audience: ['WOMEN', 'MEN'],
      category: [ID.category],
      type: [ID.type],
      brand: [ID.brandB, ID.brandA],
      tag: ['aso-oke', 'ankara'],
      color: ['red', 'blue'],
      size: ['M', '8,5'],
      dimensions: { occasion: ['wedding'], fabric: ['silk', 'cotton'] },
      priceMin: 1500.5,
      priceMax: 90000,
      onSale: true,
      inStockOnly: true,
      fulfilment: 'READY_TO_WEAR',
    },
  },
  {
    name: 'a free minimum and made to order',
    native: { price: { min: 0 }, fulfilment: 'MADE_TO_ORDER' },
    web: { ...web.EMPTY_MARKET_FILTERS, priceMin: 0, fulfilment: 'MADE_TO_ORDER' },
  },
];

let passed = 0;
const check = (name, run) => {
  run();
  passed += 1;
  console.log(`  ok ${name}`);
};

console.log('market v2 native contract');

for (const testCase of CASES) {
  check(`filters hash the same on native and web: ${testCase.name}`, () => {
    const fromNative = nativeCanonical(testCase.native);
    const fromWeb = webCanonical(testCase.web);
    assert.deepStrictEqual(fromNative.filters, fromWeb.filters);
    assert.strictEqual(fromNative.hash, fromWeb.hash);
  });
  check(`a web link decodes on native to the same filters: ${testCase.name}`, () => {
    const webLink = web.marketFiltersToParams(testCase.web).toString();
    const decoded = native.decodeMarketV2Filters(webLink);
    assert.strictEqual(nativeCanonical(decoded).hash, webCanonical(testCase.web).hash);
  });
  check(`native round-trips its own route parameter: ${testCase.name}`, () => {
    const param = native.encodeMarketV2FilterParam(testCase.native);
    assert.strictEqual(
      nativeCanonical(native.decodeMarketV2Filters(param)).hash,
      nativeCanonical(testCase.native).hash,
    );
  });
}

check('native and web offer the same sorts, and the API accepts each', () => {
  const nativeSorts = [...native.MARKET_V2_SORTS].sort();
  const webSorts = [...web.MARKET_SORTS].sort();
  assert.deepStrictEqual(nativeSorts, webSorts);
  for (const sort of nativeSorts) assert.ok(backendCursor.MARKET_SORTS.includes(sort), `API refuses sort ${sort}`);
});

check('native and web enforce the API value limits', () => {
  const api = backend.MARKET_FILTER_LIMITS;
  for (const limits of [native.MARKET_V2_FILTER_LIMITS, web.MARKET_FILTER_LIMITS]) {
    assert.strictEqual(limits.valuesPerKey, api.valuesPerKey);
    assert.strictEqual(limits.valuesTotal, api.valuesTotal);
  }
});

check('native telemetry fields are exactly the ones the API validates', () => {
  const nativeApi = fs.readFileSync(path.join(MOBILE, 'src/api/MarketApi.ts'), 'utf8');
  const declared = nativeApi.match(/MARKET_SIGNAL_TELEMETRY_FIELDS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(declared, 'MARKET_SIGNAL_TELEMETRY_FIELDS not found in src/api/MarketApi.ts');
  const nativeFields = [...declared[1].matchAll(/'([A-Za-z]+)'/g)].map((match) => match[1]).sort();

  // The in-class marker; a file-level comment above the class also mentions telemetry.
  const block = backendSignalDtoSource.match(/\n\s+\/\/ Optional telemetry:[\s\S]*?\n}\n/);
  assert.ok(block, 'optional telemetry block not found in market-signal.dto.ts');
  const apiFields = [...block[0].matchAll(/^\s+([A-Za-z]+)\?:/gm)].map((match) => match[1]).sort();
  assert.deepStrictEqual(nativeFields, apiFields);
  assert.match(backendSignalDtoSource, /class MarketSignalBatchDto[\s\S]*?\bsentAt\?:/);
});

check('category options stay stable across narrowed or empty filtered results', () => {
  const baseCategories = [
    { value: ID.category, label: 'Dresses', count: 12, disabled: false, categoryId: null },
    { value: ID.type, label: 'Outerwear', count: 7, disabled: false, categoryId: null },
  ];
  const emptyFiltered = native.withStableMarketV2CategoryFacets(
    {
      categories: [],
      categoryTypes: [],
      brands: [],
      tags: [],
      colors: [],
      sizes: [],
      audience: [],
      fulfilment: [],
      onSale: [],
      inStockOnly: [],
      dimensions: [],
      price: null,
      customFitAnySize: false,
      truncation: {},
    },
    baseCategories,
    [ID.category],
  );
  assert.deepStrictEqual(
    emptyFiltered.categories.map((c) => ({ value: c.value, disabled: c.disabled, count: c.count })),
    [
      { value: ID.category, disabled: false, count: 0 },
      { value: ID.type, disabled: true, count: 0 },
    ],
  );
});

check('Market home removes inline search & redundant category bar, and sheet keeps Clear all draft-only', () => {
  const homeSource = fs.readFileSync(
    path.join(MOBILE, 'src/features/market/v2/components/MarketV2HomeScreen.tsx'),
    'utf8',
  );
  const sheetSource = fs.readFileSync(
    path.join(MOBILE, 'src/features/market/v2/components/MarketV2FilterSheet.tsx'),
    'utf8',
  );
  const inputSource = fs.readFileSync(path.join(MOBILE, 'components/ui/Input.tsx'), 'utf8');
  const filterChipSource = fs.readFileSync(path.join(MOBILE, 'components/ui/FilterChip.tsx'), 'utf8');

  assert.doesNotMatch(homeSource, /styles\.searchEntry/, 'inline Market header search bar removed');
  assert.match(homeSource, /openMarketV2Catalogue\('All Pieces', filtersRef\.current, sortRef\.current\)/);
  assert.doesNotMatch(homeSource, /onEndReached=|type: 'grid'/);
  assert.doesNotMatch(homeSource, /glassRole="solidBrandAction"/);
  assert.ok(sheetSource.indexOf('Price\n') < sheetSource.indexOf('<Section title="Sort">'));
  assert.match(fs.readFileSync(path.join(MOBILE, 'components/ui/AppBottomSheet.tsx'), 'utf8'), /gestureState\.dy > Math\.abs\(gestureState\.dx\)/);
  assert.match(homeSource, /pathname:\s*'\/search',\s*params:\s*\{\s*type:\s*'product'\s*\}/, 'standalone search routes to /search?type=product');
  assert.match(sheetSource, /title="Clear all"/, 'filter sheet includes Clear all');
  assert.match(sheetSource, /onPress=\{clearDraft\}/, 'Clear all modifies draft only');
  assert.match(sheetSource, /<Section title="Deals and stock">/, 'filter sheet organizes Deals and stock section');
  assert.match(inputSource, /:\s*leading\s*\?\s*44\b/, 'Input clears leading icon without overlapping placeholder');
  assert.doesNotMatch(filterChipSource, /numberOfLines=\{1\}/, 'FilterChip obeys anti-truncation rule');
});

console.log(`market v2 native contract: ${passed} passed`);
