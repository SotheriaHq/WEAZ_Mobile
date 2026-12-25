const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const logic = fs.readFileSync(path.join(root, 'src/features/market/metadataSheetGesture.ts'), 'utf8');
const { outputText } = ts.transpileModule(logic, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const mod = { exports: {} };
new Function('module', 'exports', outputText)(mod, mod.exports);
const { classifyMetadataDrag, metadataSnapTarget, metadataSheetTranslation } = mod.exports;

test('collapsed handle accepts only a clearly upward gesture and leaves a tap alone', () => {
  assert.equal(classifyMetadataDrag('handle', false, 0, 1, -3), 'wait');
  assert.equal(classifyMetadataDrag('handle', false, 0, 4, -18), 'claim');
  assert.equal(classifyMetadataDrag('handle', false, 0, 0, 18), 'fail');
  assert.equal(classifyMetadataDrag('handle', false, 0, 19, -5), 'fail');
  assert.equal(classifyMetadataDrag('handle', false, 0, 12, -13), 'wait');
});

test('expanded panel dismisses at the scroll top; scrolling and horizontal swipes are retained elsewhere', () => {
  assert.equal(classifyMetadataDrag('body', true, 0.67, 4, 19), 'claim');
  assert.equal(classifyMetadataDrag('body', true, 12, 4, 19), 'fail');
  assert.equal(classifyMetadataDrag('body', true, 0, 3, -20), 'fail');
  assert.equal(classifyMetadataDrag('body', true, 0, -18, 3), 'fail');
  assert.equal(classifyMetadataDrag('body', false, 0, 1, 20), 'fail');
  assert.equal(classifyMetadataDrag('handle', true, 100, 1, 20), 'claim');
});

test('distance or a deliberate fling snaps both directions, while tiny or reversed drags restore', () => {
  assert.equal(metadataSnapTarget(false, -70, -40, 280), true);
  assert.equal(metadataSnapTarget(false, -20, -900, 280), true);
  assert.equal(metadataSnapTarget(false, -9, -1400, 280), false);
  assert.equal(metadataSnapTarget(false, -45, 0, 280), false);
  assert.equal(metadataSnapTarget(false, -70, 600, 280), false);
  assert.equal(metadataSnapTarget(true, 70, 35, 280), false);
  assert.equal(metadataSnapTarget(true, 20, 900, 280), false);
  assert.equal(metadataSnapTarget(true, 10, 1400, 280), true);
  assert.equal(metadataSnapTarget(true, 70, -610, 280), true);
});

test('the native Product Detail route uses the direct handle, body and native scroll recognizers', () => {
  const route = fs.readFileSync(path.join(root, 'app/products/[productId].tsx'), 'utf8');
  const viewer = fs.readFileSync(path.join(root, 'src/features/market/components/MarketCommerceViewer.tsx'), 'utf8');
  assert.match(route, /<MarketCommerceViewer\s+sourceType="PRODUCT"/);
  assert.match(viewer, /gesture=\{sheetGesture\.handle\}/);
  assert.match(viewer, /gesture=\{sheetGesture\.body\}/);
  assert.match(viewer, /Gesture\.Native\(\)\.simultaneousWithExternalGesture\(body\)/);
  assert.match(viewer, /gesture=\{sheetGesture\.scroll\}[\s\S]*?onScroll=\{onSheetBodyScroll\}/);
  assert.match(viewer, /withSpring\(expand \? 1 : 0/);
  assert.match(viewer, /accessibilityState=\{\{ expanded: sheetExpanded \}\}/);
  assert.match(viewer, /onPress=\{toggleSheet\}/);
  assert.match(viewer, /ignoreHandleTapUntil\.value/);
});

test('fixed viewport translation follows the finger and clamps interrupted spring values', () => {
  assert.equal(metadataSheetTranslation(0,44,400),356);
  assert.equal(metadataSheetTranslation(0.25,44,400),267);
  assert.equal(metadataSheetTranslation(1,44,400),0);
  assert.equal(metadataSheetTranslation(-0.5,44,400),356);
  assert.equal(metadataSheetTranslation(1.2,44,400),0);
  const viewer=fs.readFileSync(path.join(root,'src/features/market/components/MarketCommerceViewer.tsx'),'utf8');
  assert.match(viewer,/sheetAnimatedStyle = useAnimatedStyle\(\(\) => \(\{\s*transform: \[\{translateY: metadataSheetTranslation/);
  assert.doesNotMatch(viewer,/height: interpolate\(sheetProgress/);
  assert.match(viewer,/styles.bottomDock, \{ bottom: chrome.immersiveOverlayBottomClearance, height: expandedSheetHeight \}/);
  assert.match(viewer,/bottomDock: \{\s*position: 'absolute',\s*overflow:'hidden'/);
  assert.match(viewer,/\.onEnd\([\s\S]*?sheetProgress.value = withSpring\(target \? 1 : 0[\s\S]*?runOnJS\(commitSheetTarget\)\(target\)/);
  assert.match(viewer,/sheetReviewsReady && !error/);
});
