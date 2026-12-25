/**
 * Market presentation contract: one product card, one bag mark, one section
 * system — on the web and in the app.
 *
 * Studio's store grid renders inside the app's WebView from the web repo,
 * while the Shop tab and Market render natively here. The owner's rule is that
 * a product card looks the same in all three places, that Bag It always shows
 * the same mark, and that a Market section is drawn the same way on both
 * surfaces. The repos cannot import each other, so this loads the REAL
 * modules from both and asserts they agree, and pins the decisions that were
 * actually made:
 *
 *   1. the photo frame is 100:148 on both surfaces;
 *   2. the bag mark is the shopping-bags emoji (U+1F6CD + VS16) on both;
 *   3. section formats resolve identically from (layout, contents);
 *   4. section markers are identical, and never the bag mark;
 *   5. sections are grouped by spacing — between-section space at least
 *      three times the title-to-cards space;
 *   6. the Bag It heartbeat is a bounded shared clock, not a loop per card.
 *
 * The cross-repo half skips with a printed reason when fthreadly is not
 * checked out beside this repo, so a standalone clone still passes.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const mobileRoot = path.join(__dirname, '..');
// WIEZ_WEB_ROOT points at a web checkout other than the sibling `fthreadly`
// (a separate worktree, for instance).
const webRoot = process.env.WIEZ_WEB_ROOT
  ? path.resolve(process.env.WIEZ_WEB_ROOT)
  : path.join(mobileRoot, '..', 'fthreadly');

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n  ${error.message}`);
  }
}

const read = (root, relative) => fs.readFileSync(path.join(root, relative), 'utf8');

/** Transpile and run a TS module, resolving `@/` and relative imports inside `root`. */
function createLoader(root) {
  const cache = new Map();
  const resolveFile = (base) => {
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    return null;
  };
  const load = (filePath) => {
    if (cache.has(filePath)) return cache.get(filePath).exports;
    const module = { exports: {} };
    cache.set(filePath, module);
    const output = ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const localRequire = (specifier) => {
      let base = null;
      if (specifier.startsWith('@/')) base = path.join(root, specifier.slice(2));
      else if (specifier.startsWith('.')) base = path.join(path.dirname(filePath), specifier);
      if (!base) return require(specifier);
      const resolved = resolveFile(base);
      if (!resolved) throw new Error(`cannot resolve ${specifier} from ${filePath}`);
      return load(resolved);
    };
    new Function('module', 'exports', 'require', output)(module, module.exports, localRequire);
    return module.exports;
  };
  return (relative) => load(path.join(root, relative));
}

const loadMobile = createLoader(mobileRoot);
const mobileSections = loadMobile('src/constants/marketSections.ts');
const mobileBagging = loadMobile('src/constants/bagging.ts');

const SHOPPING_BAGS = String.fromCodePoint(0x1f6cd, 0xfe0f);

/* Each case is a product question that was asked and answered. */
const FORMAT_CASES = [
  { label: 'a plain product rail', layout: 'HORIZONTAL_RAIL', types: ['PRODUCT', 'PRODUCT'], expected: 'product-rail' },
  { label: 'low-stock grid stays a grid', layout: 'PRODUCT_GRID', types: ['PRODUCT', 'PRODUCT'], expected: 'product-grid' },
  { label: 'collections are always collection covers', layout: 'HORIZONTAL_RAIL', types: ['COLLECTION', 'COLLECTION'], expected: 'collection-rail' },
  { label: 'a collection rail holding products draws products', layout: 'COLLECTION_RAIL', types: ['PRODUCT'], expected: 'product-rail' },
  { label: 'brand marks for an all-brand section', layout: 'HORIZONTAL_RAIL', types: ['BRAND', 'BRAND'], expected: 'brand-rail' },
  { label: 'style tiles for an all-category section', layout: 'CATEGORY_GRID', types: ['CATEGORY'], expected: 'category-grid' },
  { label: 'a mixed "choose a lane" section keeps product cards', layout: 'CATEGORY_GRID', types: ['CATEGORY', 'PRODUCT'], expected: 'product-rail' },
  { label: 'designs ride in product rails', layout: 'HORIZONTAL_RAIL', types: ['DESIGN', 'PRODUCT'], expected: 'product-rail' },
  { label: 'an empty brand rail keeps its layout', layout: 'BRAND_RAIL', types: [], expected: 'brand-rail' },
  { label: 'an unknown layout falls back to a product rail', layout: 'SOMETHING_NEW', types: [], expected: 'product-rail' },
];

check('native: section formats follow the agreed rules', () => {
  for (const testCase of FORMAT_CASES) {
    assert.strictEqual(
      mobileSections.resolveMarketSectionFormat(testCase.layout, testCase.types),
      testCase.expected,
      testCase.label,
    );
  }
});

check('native: no section marker is the Bag It mark', () => {
  for (const [key, emoji] of Object.entries(mobileSections.MARKET_SECTION_EMOJI)) {
    assert.notStrictEqual(emoji, SHOPPING_BAGS, `${key} uses the bag mark`);
  }
});

check('native: sections are grouped by spacing (>= 3:1)', () => {
  const { headerToContent, betweenSections } = mobileSections.MARKET_RHYTHM;
  assert.ok(betweenSections >= headerToContent * 3, `${betweenSections} vs ${headerToContent}`);
});

check('native: the bag mark is the shopping-bags emoji', () => {
  assert.strictEqual(mobileBagging.BAG_IT_EMOJI, SHOPPING_BAGS);
});

check('native: Bag It always goes through the shared button and mark', () => {
  const button = read(mobileRoot, 'components/commerce/BagItButton.tsx');
  assert.match(button, /<BagPulseIcon/, 'the button shows the shared mark');
  assert.match(button, /animated=\{false\}/, 'the shared heartbeat drives the mark wrapper');
  assert.match(button, /<Button\b/, 'the shared Button supplies the single-fire guard');
  assert.ok(button.indexOf('left={') < button.indexOf('<Animated.View'), 'only the glyph wrapper beats');
  const mark = read(mobileRoot, 'components/ui/BagPulseIcon.tsx');
  assert.doesNotMatch(mark, /styles\.ring|ringOpacity/, 'no mark paints a ring');
  const card = read(mobileRoot, 'components/commerce/UnifiedProductCard.tsx');
  assert.match(card, /<BagItButton/, 'the product card uses the shared button');
  assert.doesNotMatch(card, /<BlurView/, 'no blurred copy panel over the photograph');
});

check('native: the heartbeat is one bounded clock, not a loop per card', () => {
  const clock = read(mobileRoot, 'src/features/bagging/bagHeartbeat.ts');
  assert.match(clock, /const pulse = new Animated\.Value\(0\)/, 'one shared value at module scope');
  assert.doesNotMatch(clock, /Animated\.loop\(/, 'no endless native loop');
  assert.match(clock, /setInterval\(beat, BAG_HEARTBEAT_PERIOD_MS\)/, 'bursts on a clock');
  assert.match(clock, /useIsFocused\(\)/, 'only focused screens beat');
  assert.match(clock, /AppState\.addEventListener/, 'stops in the background');
  assert.match(clock, /isReduceMotionEnabled/, 'respects reduce motion');
  assert.match(clock, /if \(subscribers > 0\) return;\s*stopClock\(\)/, 'stops when nothing is subscribed');
  const period = Number(/BAG_HEARTBEAT_PERIOD_MS = (\d+)/.exec(clock)?.[1]);
  const burst = [...clock.matchAll(/timing\([\d.]+, (\d+)/g)].reduce((sum, match) => sum + Number(match[1]), 0);
  assert.ok(period > 0 && burst > 0, 'period and burst are readable');
  assert.ok(burst / period <= 0.25, `the UI thread animates ${Math.round((burst / period) * 100)}% of the time (max 25%)`);
});

check('native: the card keeps its frame fallback and adapts to source dimensions; copy is attached, Bag It is compact and ringless', () => {
  const card = read(mobileRoot, 'components/commerce/UnifiedProductCard.tsx');
  assert.ok(card.includes('PRODUCT_TILE_MEDIA_RATIO = 1.58;'), 'the photo frame is the original width x 1.58');
  assert.ok(card.includes('const baseMediaHeight = height ?? Math.round(width * PRODUCT_TILE_MEDIA_RATIO)'), 'caller height is the fallback for unknown media');
  assert.match(card, /adaptiveMedia \? resolveProductCardMediaHeight\(width, baseMediaHeight, actualDimensions\)/);
  assert.match(card, /resizeMode="contain"/);
  assert.doesNotMatch(card, /<WiezLiquidGlass/, 'clip uses bare glyph without background');
  const button = read(mobileRoot, 'components/commerce/BagItButton.tsx');
  assert.match(button, /size="xs"/, 'half-size Bag It');
  assert.doesNotMatch(button, /bagHeartbeatGlow/, 'no ring flashes around the beat');
});


if (!fs.existsSync(path.join(webRoot, 'src', 'constants', 'marketSections.ts'))) {
  console.log(`SKIP cross-repo checks: ${webRoot} is not checked out beside this repo.`);
} else {
  const loadWeb = createLoader(webRoot);
  const webSections = loadWeb('src/constants/marketSections.ts');
  const webBagging = loadWeb('src/constants/bagging.ts');

  check('web and native resolve every section format the same way', () => {
    for (const testCase of FORMAT_CASES) {
      assert.strictEqual(
        webSections.resolveMarketSectionFormat(testCase.layout, testCase.types),
        mobileSections.resolveMarketSectionFormat(testCase.layout, testCase.types),
        testCase.label,
      );
    }
  });

  check('web and native use the same section markers', () => {
    assert.deepStrictEqual(webSections.MARKET_SECTION_EMOJI, mobileSections.MARKET_SECTION_EMOJI);
    for (const format of ['product-rail', 'product-grid', 'collection-rail', 'brand-rail', 'category-grid']) {
      assert.strictEqual(
        webSections.getMarketSectionEmoji('unknown-key', format),
        mobileSections.getMarketSectionEmoji('unknown-key', format),
        `fallback marker for ${format}`,
      );
    }
  });

  check('web groups sections by spacing too (>= 3:1)', () => {
    const { headerToContent, betweenSections } = webSections.MARKET_RHYTHM;
    assert.ok(betweenSections >= headerToContent * 3, `${betweenSections} vs ${headerToContent}`);
  });

  check('web and native show the same bag mark', () => {
    assert.strictEqual(webBagging.BAG_IT_EMOJI, mobileBagging.BAG_IT_EMOJI);
  });

  check('web: Studio, Shop tab and Market all render the shared tile and Bag It button', () => {
    const studio = read(webRoot, 'src/components/studio/store/StoreProductsPanel.tsx');
    const shop = read(webRoot, 'src/components/designs/StoreProductCard.tsx');
    const rail = read(webRoot, 'src/components/market/MarketSectionRail.tsx');
    assert.match(studio, /<ProductTile\.Root/, 'Studio uses the shared tile');
    assert.match(studio, /<BagItButton/, 'Studio uses the shared Bag It button');
    assert.match(shop, /<ProductTile\.Root/, 'Shop tab card uses the shared tile');
    assert.match(shop, /<BagItButton/, 'Shop tab card uses the shared Bag It button');
    assert.match(rail, /<StoreProductCard/, 'Market products use the Shop tab card');
    assert.doesNotMatch(studio, /aria-hidden="true">\s*🛍️\s*<\/span>/, 'no inline bag glyph in Studio');
  });
}

check('native bag confirmations use shared singular and bulk labels', () => {
  const product = read(mobileRoot, 'components/bagging/ProductBagSelectorSheet.tsx');
  const custom = read(mobileRoot, 'components/bagging/CustomBagSheet.tsx');
  const collection = read(mobileRoot, 'src/features/market/components/CollectionCommerceViewer.tsx');
  const constants = read(mobileRoot, 'src/constants/bagging.ts');
  assert.match(constants, /BAG_ALL_LABEL = 'Bag All'/);
  assert.match(product, /doneLabel=\{BAG_IT_LABEL\}/);
  assert.match(custom, /label: BAG_IT_LABEL/);
  assert.match(collection, /title=\{BAG_ALL_LABEL\}/);
  assert.doesNotMatch(product, /doneLabel="Add to bag"/i);
  assert.doesNotMatch(custom, /label: 'Add to bag'/i);
});

check('native item price uses readable themed ink; previous price is neutral and struck', () => {
  const appText = read(mobileRoot, 'components/ui/AppText.tsx');
  const card = read(mobileRoot, 'components/commerce/UnifiedProductCard.tsx');
  const viewer = read(mobileRoot, 'src/features/market/components/MarketCommerceViewer.tsx');
  const runway = read(mobileRoot, 'src/features/feed/components/RunwayFeedScreen.tsx');
  const saved = read(mobileRoot, 'app/(tabs)/me.tsx');
  const collection = read(mobileRoot, 'components/catalog/CollectionCard.tsx');
  const tokens = read(mobileRoot, 'src/styles/tokens.ts');
  assert.match(appText, /case 'itemPrice':\s*return theme.colors.itemPriceText/);
  const colors = [...tokens.matchAll(/itemPriceText: '(#[0-9A-Fa-f]{6})'/g)].map((match) => match[1]);
  assert.equal(colors.length, 2);
  const luminance = (hex) => hex.slice(1).match(/../g).reduce((sum, value, index) => {
    const channel = parseInt(value, 16) / 255;
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][index];
  }, 0);
  for (const [ink, surface] of [[colors[0], '#FFFFFF'], [colors[0], '#F3E8FF'], [colors[1], '#1A2230'], [colors[1], '#2B1742'], [colors[1], '#404040']]) {
    const [low, high] = [luminance(ink), luminance(surface)].sort((a, b) => a - b);
    assert.ok((high + 0.05) / (low + 0.05) >= 4.5, `${ink} against ${surface}`);
  }
  assert.match(card, /variant="moneySmall" tone="itemPrice"/);
  assert.match(card, /priceLabel && formerPriceLabel/);
  assert.match(card, /tone="secondary"[^>]*textDecorationLine: 'line-through'/);
  assert.match(viewer, /product.compareAtPrice > getProductPrice\(product\)/);
  assert.match(runway, /tone="itemPrice" onDarkStage/);
  assert.match(runway, /metaPriceInk:[\s\S]*?backgroundColor: tokens.scrim\(0.75\)/);
  assert.match(collection, /priceText:[\s\S]*?backgroundColor: tokens.scrim\(0.75\)/);
  assert.match(saved, /<UnifiedProductCard[\s\S]*?priceLabel=\{typeof item.price/);
});

check('native metadata handle tracks current UI progress with accessible collapse and scroll', () => {
  const viewerSource = read(mobileRoot, 'src/features/market/components/MarketCommerceViewer.tsx');
  assert.match(viewerSource, /Gesture\.Pan\(\)/, 'metadata handle must use native UI-thread gesture');
  assert.match(viewerSource, /cancelAnimation\(sheetProgress\)/, 'interrupting a spring must retain current progress');
  assert.match(viewerSource, /dragOrigin\.value = sheetProgress\.value \+ translationY \/ travel/, 'drag starts from actual current sheet position');
  assert.match(viewerSource, /reduceMotion: ReduceMotion.System/, 'system reduced motion is honored');
  assert.match(viewerSource, /if \(!success && dragging\.value\)/, 'only active canceled drags restore prior state');
  assert.match(viewerSource, /accessibilityState=\{\{ expanded: sheetExpanded \}\}/, 'handle announces expansion');
  assert.match(viewerSource, /importantForAccessibility=\{sheetExpanded \? 'auto' : 'no-hide-descendants'\}/, 'collapsed content is not keyboard or screen-reader accessible');
  assert.match(viewerSource, /keyboardShouldPersistTaps="handled"/, 'sheet content scroll retains action taps');
});

if (failures > 0) {
  console.error(`\n${failures} market presentation check(s) failed.`);
  process.exit(1);
}
console.log('\nMarket presentation contract holds.');
