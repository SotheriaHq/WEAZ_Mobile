const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const bagIt = read('components/commerce/BagItButton.tsx');
assert.match(bagIt, /pill: \{[\s\S]*?height: tokens\.button\.xs\.height,/, 'Bag It has a fixed height');
const card = read('components/commerce/UnifiedProductCard.tsx');
assert.match(card, /compactAction: \{[\s\S]*?height: tokens\.button\.xs\.height,/, 'the compact action has a fixed height');

const output = ts.transpileModule(read('components/catalog/InlineCardGrid.tsx'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
const sandboxModule = { exports: {} };
vm.runInNewContext(output, {
  module: sandboxModule,
  exports: sandboxModule.exports,
  require: (request) => {
    if (request === 'react') return { useCallback: (fn) => fn, useMemo: (fn) => fn(), Fragment: 'Fragment', createElement: () => null };
    if (request === 'react-native') return { FlatList: 'FlatList', StyleSheet: { create: (s) => s }, View: 'View' };
    if (request === '@/src/styles/tokens') return { tokens: { spacing: { lg: 16 } } };
    if (request === '@/src/system/ScreenChrome') {
      return { useScreenChrome: () => ({ windowHeight: 900, insets: { top: 24 }, standardScreenBottomPadding: 110 }) };
    }
    return require(request);
  },
});
const grid = sandboxModule.exports;
assert.equal(grid.shouldCapGridHeight(4), false, 'four cards stay a plain grid');
assert.equal(grid.shouldCapGridHeight(5), true, 'the fifth card caps the height');
assert.equal(grid.shouldCapGridHeight(50), true);
const h = grid.cappedGridHeight({ cardHeight: 300, rowGap: 12, visibleRows: 2.5, paddingVertical: 16 });
assert.equal(h, Math.round(300 * 2.5 + 12 * 2 + 16), 'two and a half rows, so the next row peeks');

const fit = (height) =>
  grid.fitGridHeightToViewport({ height, windowHeight: 900, topInset: 24, bottomClearance: 110, margin: 16 });
assert.equal(fit(850), 900 - 24 - 110 - 16, 'a grid taller than the clear space is cut to it');
assert.equal(fit(500), 500, 'a grid that already fits keeps its height');
assert.equal(
  grid.fitGridHeightToViewport({ height: 500, windowHeight: 0, topInset: 0, bottomClearance: 110, margin: 16 }),
  500,
  'an unmeasured window never collapses the grid',
);
assert.match(read('components/catalog/InlineCardGrid.tsx'), /bottomClearance: standardScreenBottomPadding/, 'the island clearance is the floor');

const source = read('components/catalog/InlineCardGrid.tsx');
assert.match(source, /numColumns=\{2\}/, 'two cards per row, always (owner: no three across)');
assert.doesNotMatch(source, /\bhorizontal\b(?!\s*\w*:)/, 'never a sideways strip');
assert.match(source, /<View style=\{\{ height \}\}>/, 'a fixed height');
assert.match(source, /showsVerticalScrollIndicator=\{false\}/, 'no scrollbar');
assert.match(source, /overScrollMode="never"/, 'no overscroll glow');
assert.match(source, /nestedScrollEnabled/, 'hands scrolling back to the page at the ends');
assert.match(source, /<FlatList/, 'virtualized');

assert.match(read('components/catalog/CollectionsGrid.tsx'), /<InlineCardGrid/, 'the Content tab is bounded');
assert.match(read('components/catalog/BrandShopTab.tsx'), /<InlineCardGrid/, 'the Shop tab is bounded');

console.log('catalog bounded height contract: all checks passed');
