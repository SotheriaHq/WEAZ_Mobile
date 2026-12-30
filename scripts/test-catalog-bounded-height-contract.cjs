/**
 * The Catalogue never grows without end (owner, Nov 2026).
 *
 *  1. "Two cards on my Shop tab, but the screen keeps scrolling to blanks."
 *     The Bag It pill (a Button whose inner pressable has flexGrow: 1) grew to
 *     the pager's height; the page then measured taller and the pager grew —
 *     4,499,230px on device. The compact card buttons now have a FIXED height.
 *  2. "A brand with 50 cards must not get a very long screen." Content and
 *     Shop keep the two-column grid up to four cards; from the fifth, the grid
 *     stays two across but gets a fixed height and scrolls inline, vertically
 *     (InlineCardGrid). Never three across, never sideways (owner: "the height
 *     is the most important issue").
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

// 1. No growable card buttons.
const bagIt = read('components/commerce/BagItButton.tsx');
assert.match(bagIt, /pill: \{[\s\S]*?height: tokens\.button\.xs\.height,/, 'Bag It has a fixed height');
const card = read('components/commerce/UnifiedProductCard.tsx');
assert.match(card, /compactAction: \{[\s\S]*?height: tokens\.button\.xs\.height,/, 'the compact action has a fixed height');

// 2. The strip rules.
const output = ts.transpileModule(read('components/catalog/InlineCardGrid.tsx'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
const sandboxModule = { exports: {} };
let metrics = { windowHeight: 900, insets: { top: 24 }, standardScreenBottomPadding: 110 };
vm.runInNewContext(output, {
  module: sandboxModule,
  exports: sandboxModule.exports,
  require: (request) => {
    if (request === 'react') {
      return {
        useCallback: (fn) => fn,
        useEffect: () => {},
        useRef: (current) => ({current}),
        useState: (value) => [value, () => {}],
        Fragment: 'Fragment',
        createElement: (type, props, ...children) => ({type, props, children}),
      };
    }
    if (request === 'react-native') return { FlatList: 'FlatList', StyleSheet: { create: (s) => s }, View: 'View' };
    if (request === '@/src/styles/tokens') return { tokens: { spacing: { lg: 16 } } };
    if (request === '@/src/system/ScreenChrome') {
      return { useScreenChrome: () => metrics };
    }
    return require(request);
  },
});
const grid = sandboxModule.exports;
assert.equal(grid.shouldCapGridHeight(4), false, 'four cards stay a plain grid');
assert.equal(grid.shouldCapGridHeight(5), true, 'the fifth card caps the height');
assert.equal(grid.shouldCapGridHeight(50), true);
// The capped height does not depend on the count: 6 cards and 50 are as tall.
const h = grid.cappedGridHeight({ cardHeight: 300, rowGap: 12, visibleRows: 2.5, paddingVertical: 16 });
assert.equal(h, Math.round(300 * 2.5 + 12 * 2 + 16), 'two and a half rows, so the next row peeks');

// 3. The capped area fits above the floating island (owner, Nov 2026: "i had
//    to extra scroll out of it to see the complete part of the bottom cards").
const fit = (height) =>
  grid.fitGridHeightToViewport({ height, windowHeight: 900, topInset: 24, bottomClearance: 110, margin: 16 });
assert.equal(fit(850), 900 - 24 - 110 - 16, 'a grid taller than the clear space is cut to it');
assert.equal(fit(500), 500, 'a grid that already fits keeps its height');
assert.equal(
  grid.fitGridHeightToViewport({ height: 500, windowHeight: 0, topInset: 0, bottomClearance: 110, margin: 16 }),
  500,
  'an unmeasured window never collapses the grid',
);
// Render the real grid function. The Catalog path can draw through the Island,
// but only its list owns the end inset. Shop keeps the original viewport cap.
const props = {
  keyOf: (item) => String(item), renderCard: (item) => item,
  gridCardWidth: 140, sidePadding: 12, columnGap: 12, rowGap: 12,
  estimatedCardHeight: 350, paddingVertical: 16,
};
for (const windowHeight of [640, 900]) {
  metrics = {...metrics, windowHeight};
  const inset = metrics.standardScreenBottomPadding + 24;
  const render = (count, islandEndInset) => grid.InlineCardGrid({
    ...props, islandEndInset, items: Array.from({length: count}, (_, i) => i),
  });
  assert.equal(render(4, inset).children[0].length, 4, 'four cards are not nested in a scroll list');
  const legacy = render(6);
  assert.equal(legacy.props.style.height, windowHeight - metrics.insets.top - 110 - 16);
  assert.equal(legacy.children[0].props.contentContainerStyle.paddingBottom, 8);
  for (const count of [5, 6, 50]) {
    const rendered = render(count, inset);
    const list = rendered.children[0];
    assert.equal(rendered.props.style.height, windowHeight - metrics.insets.top - 16);
    assert.equal(list.type, 'FlatList');
    assert.equal(list.props.numColumns, 2);
    assert.equal(list.props.data.at(-1), count - 1, 'final row remains in the list, including odd counts');
    assert.equal(list.props.contentContainerStyle.paddingBottom, 8 + inset, 'the inner scroll end clears the Island');
    // At the capped list's end with its frame at the screen bottom, the
    // trailing inset fits below the last card, not outside the list.
    const finalCardBottom = windowHeight - list.props.contentContainerStyle.paddingBottom;
    assert.ok(finalCardBottom < windowHeight - 110);
  }
}
const catalog = read('app/(tabs)/catalog/index.tsx');
assert.match(catalog, /paddingBottom: visualActiveTab === 'Collections' && contentIsCapped \? 0 : catalogEndInset/);
assert.match(catalog, /islandEndInset=\{catalogEndInset\}/);
const collectionCard = read('components/catalog/CollectionCard.tsx');
assert.match(collectionCard, /cardMetaRow: \{[\s\S]*?flexWrap: 'wrap'/);
assert.match(collectionCard, /<AppText variant="moneySmall" tone="itemPrice" onDarkStage=\{!textBelow\} style=\{textBelow \? styles\.ownerPriceText : styles\.priceText\}>\s*\{priceLabel\}/);
assert.match(collectionCard, /<AppText variant="captionBold" tone=\{textBelow \? "muted" : "inverse"\} style=\{styles\.angleCountText\}>\s*\{pieceCount\} \{countLabel\}/);

const source = read('components/catalog/InlineCardGrid.tsx');
assert.match(source, /numColumns=\{2\}/, 'two cards per row, always (owner: no three across)');
assert.doesNotMatch(source, /\bhorizontal\b(?!\s*\w*:)/, 'never a sideways strip');
assert.match(source, /<View style=\{\{ height \}\}>/, 'a fixed height');
assert.match(source, /showsVerticalScrollIndicator=\{false\}/, 'no scrollbar');
assert.match(source, /overScrollMode="never"/, 'no overscroll glow');
assert.match(source, /nestedScrollEnabled/, 'hands scrolling back to the page at the ends');
assert.match(source, /<FlatList/, 'virtualized');

// Both tabs use it.
assert.match(read('components/catalog/CollectionsGrid.tsx'), /<InlineCardGrid/, 'the Content tab is bounded');
assert.match(read('components/catalog/BrandShopTab.tsx'), /<InlineCardGrid/, 'the Shop tab is bounded');

console.log('catalog bounded height contract: all checks passed');

const measurementFile = 'src/features/catalog/catalogPagerLayout.ts';
const measureModule = { exports: {} };
vm.runInNewContext(ts.transpileModule(read(measurementFile),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:measureModule,exports:measureModule.exports});
const pager = measureModule.exports;
const visitorA = pager.catalogMeasurementScope('brand-a','visitor',360);
const visitorB = pager.catalogMeasurementScope('brand-b','visitor',360);
const rotated = pager.catalogMeasurementScope('brand-b','visitor',640);
let measurements = {scope:visitorA,values:{}};
measurements = pager.recordCatalogPageHeight(measurements,visitorA,visitorA,'Collections:Public',180);
assert.equal(pager.catalogPagerHeight(pager.catalogPageHeights(measurements,visitorA)['Collections:Public'],undefined,500,false),180,'meaningful short empty page has no phantom height');
assert.equal(pager.catalogPagePlaceholderHeight(180,500),undefined,'real measurement removes placeholder');
assert.equal(pager.catalogPagePlaceholderHeight(undefined,500),500,'only unmeasured shell gets estimate');
assert.equal(pager.catalogPageHeights(measurements,visitorB)['Collections:Public'],undefined,'new brand never inherits a short measured page');
const prior = measurements;
measurements = pager.recordCatalogPageHeight(measurements,visitorB,visitorA,'Collections:Public',180);
assert.equal(measurements,prior,'late previous-brand layout cannot overwrite current scope');
measurements = pager.recordCatalogPageHeight(measurements,visitorB,visitorB,'Collections:Public',920);
assert.equal(pager.catalogPageHeights(measurements,visitorB)['Collections:Public'],920,'new longer content can reach its bottom');
measurements = pager.recordCatalogPageHeight(measurements,visitorB,visitorB,'Shop',700);
assert.equal(pager.catalogPagerHeight(700,920,500,true),920,'horizontal transition does not clamp vertical content');
assert.equal(pager.catalogPagerHeight(700,920,500,false),700,'settled tab uses its own natural height');
assert.equal(pager.catalogPageHeights(measurements,rotated)['Shop'],undefined,'width changes remeasure cards');
assert.equal(pager.catalogPagerIndex(720,360,3),2);
assert.equal(pager.catalogPagerIndex(361,360,3),1);
assert.equal(pager.catalogPagerIndex(-100,360,3),0);
assert.equal(pager.catalogPagerIndex(2000,360,3),2);
assert.match(catalog,/ref=\{outerScrollRef\}\s*nestedScrollEnabled/,'outer parent participates in Android nested vertical scroll');
assert.match(catalog,/horizontal\s*pagingEnabled\s*nestedScrollEnabled\s*directionalLockEnabled/,'horizontal paging remains directionally constrained');
assert.match(catalog,/tabPageContent\} onLayout=\{\(event\) => handleTabPageLayout\(`Collections:\$\{visibilityFilter\}`, event\)\}/,'measure the real inner content, never the shell minimum');
assert.match(catalog,/onScrollEndDrag=\{handleTabPagerScrollEndDrag\}/);
assert.match(catalog,/setTimeout\(\(\) => finishPager\(lastPagerIndexRef\.current\), 220\)/,'low-velocity drag without momentum settles');
assert.doesNotMatch(catalog,/setTabHeights\(\{\}\)/,'scope is explicit, not an asynchronous clear');
console.log('Scoped visitor pager heights, preserved horizontal tabs and nested scroll contracts passed');
