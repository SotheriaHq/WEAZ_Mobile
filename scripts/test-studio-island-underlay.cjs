const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function load(relative, stubs) {
  const mod = { exports: {} };
  const js = ts.transpileModule(read(relative), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInThisContext(`(function(module,exports,require){${js}\n})`)(mod, mod.exports, (id) => {
    if (id in stubs) return stubs[id];
    throw new Error(`Unexpected dependency ${id}`);
  });
  return mod.exports;
}

const tokensSource = read('src/styles/tokens.ts');
assert.match(tokensSource, /pageBackdrop:\s*\{\s*blurPx:\s*24,\s*saturatePercent:\s*200,\s*lensFrostPx:\s*4,?\s*\}/);

const underlay = load('src/features/studio/studioIslandUnderlay.ts', {
  '@/src/styles/tokens': { tokens: { island: { pageBackdrop: { blurPx: 24, saturatePercent: 200, lensFrostPx: 4 } } } },
  '@/src/system/ScreenChrome': { NATIVE_ISLAND_NAV: { height: 56, radius: 28 } },
});

const layout = { sideOffset: 16, bottomOffset: 34.4, islandWidth: 360.2 };
assert.deepEqual(underlay.resolveStudioIslandUnderlayFrame(layout, true), {
  left: 16,
  bottom: 34,
  width: 360,
  height: 56,
  radius: 28,
});
assert.equal(underlay.resolveStudioIslandUnderlayFrame(layout, false), null);
assert.equal(underlay.resolveStudioIslandUnderlayFrame({ ...layout, islandWidth: 0 }, true), null);
assert.equal(underlay.studioIslandUnderlayFilter(), 'blur(24px) saturate(200%)');

function createWindow() {
  const listeners = {};
  const viewportListeners = {};
  const elements = new Map();
  const body = {
    children: [],
    appendChild(el) {
      this.children.push(el);
      elements.set(el.id, el);
    },
  };
  const document = {
    body,
    getElementById: (id) => elements.get(id) ?? null,
    createElement: () => ({
      id: '',
      className: '',
      style: {
        cssText: '',
        getPropertyValue(name) {
          const match = this.cssText.match(new RegExp(`(?:^|;)${name}:([^;]*)`));
          return match ? match[1] : '';
        },
      },
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      getAttribute(k) { return this.attrs[k] ?? null; },
    }),
  };
  const win = {
    document,
    messages: [],
    lensObservers: [],
    innerWidth: 390,
    innerHeight: 800,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    visualViewport: {
      height: 800,
      addEventListener: (type, fn) => { viewportListeners[type] = fn; },
    },
    fire(type) {
      if (listeners[type]) listeners[type]();
      if (viewportListeners[type]) viewportListeners[type]();
    },
  };
  win.window = win;
  win.ReactNativeWebView = { postMessage: (raw) => win.messages.push(JSON.parse(raw)) };
  win.MutationObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(target, options) { win.lensObservers.push({ callback: this.callback, target, options }); }
  };
  return win;
}

const win = createWindow();
const context = vm.createContext(win);
vm.runInContext(underlay.buildStudioIslandUnderlayInstallScript(), context);
assert.equal(typeof win.__ARU_SET_ISLAND_UNDERLAY__, 'function');
const installed = win.__ARU_SET_ISLAND_UNDERLAY__;
vm.runInContext(underlay.buildStudioIslandUnderlayInstallScript(), context);
assert.equal(win.__ARU_SET_ISLAND_UNDERLAY__, installed, 'installing twice keeps the first setter');

const frame = underlay.resolveStudioIslandUnderlayFrame(layout, true);
vm.runInContext(underlay.buildStudioIslandUnderlayUpdateScript(frame), context);
const el = win.document.getElementById(underlay.STUDIO_ISLAND_UNDERLAY_ELEMENT_ID);
assert.ok(el, 'underlay element is created');
assert.equal(win.document.body.children.length, 1);
assert.equal(el.attrs['aria-hidden'], 'true');
assert.match(el.style.cssText, /position:fixed;left:16px;bottom:34px;width:360px;height:56px;border-radius:28px;/);
assert.match(el.style.cssText, /pointer-events:none;/);
assert.match(el.style.cssText, /backdrop-filter:blur\(24px\) saturate\(200%\);/);
assert.match(el.style.cssText, /-webkit-backdrop-filter:blur\(24px\) saturate\(200%\);/);

assert.equal(el.className, 'wiez-lg-surface island-dock-pill', 'the page lens engine picks the underlay up');
assert.equal(el.attrs['data-lg-frost'], '4');
assert.equal(win.messages.at(-1).active, false, 'flat blur is reported as not refracting');
const [lensObserver] = win.lensObservers;
assert.deepEqual(Array.from(lensObserver.options.attributeFilter), ['data-lg-lens']);
el.attrs['data-lg-lens'] = 'on';
el.style.cssText += 'backdrop-filter:url(#wiez-lens-x);--wiez-lg-material:url("m");';
el.style.cssText = el.style.cssText.replace(/(^|;)(-webkit-)?backdrop-filter:blur[^;]*/g, '');
lensObserver.callback();
assert.match(el.style.cssText, /;backdrop-filter:url\(#wiez-lens-x\);/, 'the lens filter survives a re-render');
assert.match(el.style.cssText, /--wiez-lg-material:url\("m"\);/);
assert.doesNotMatch(el.style.cssText, /blur\(|background:transparent/);
assert.deepEqual({ ...win.messages.at(-1) }, { type: 'ISLAND_GLASS', active: true });
const reportedCount = win.messages.length;
lensObserver.callback();
assert.equal(win.messages.length, reportedCount, 'an unchanged state is not reported twice');
el.attrs['data-lg-lens'] = null;
lensObserver.callback();
assert.match(el.style.cssText, /backdrop-filter:blur\(24px\)/, 'losing the lens falls back to the flat blur');
assert.equal(win.messages.at(-1).active, false);

win.visualViewport.height = 480;
win.fire('resize');
assert.equal(el.style.cssText, 'display:none', 'keyboard open hides the underlay');
win.visualViewport.height = 800;
win.fire('resize');
assert.match(el.style.cssText, /position:fixed;/, 'keyboard closed restores the underlay');

win.innerWidth = 800;
win.visualViewport.height = 390;
win.fire('resize');
assert.match(el.style.cssText, /position:fixed;/, 'rotation resets the baseline instead of reading as a keyboard');

vm.runInContext(underlay.buildStudioIslandUnderlayUpdateScript(null), context);
assert.equal(el.style.cssText, 'display:none', 'hidden island hides the underlay');
assert.equal(win.document.body.children.length, 1, 'updates reuse the same element');

const webview = read('app/(tabs)/studio/webview.tsx');
assert.match(webview, /\$\{buildStudioIslandUnderlayInstallScript\(\)\}/);
assert.match(webview, /injectJavaScript\(buildStudioIslandUnderlayUpdateScript\(islandUnderlayFrame\)\)/);
assert.match(webview, /resolveStudioIslandUnderlayFrame\(islandLayout, !isStudioFocusedFlow\(resolvedRouteKey\)\)/);

const { isStudioWebViewPath } = load('src/navigation/nativeIslandConfig.ts', {
  '@/src/constants/bagging': { MY_BAG_EMOJI: 'bag' },
});
for (const alias of ['/studio', '/studio/', '/studio/webview', '/(tabs)/studio', '/(tabs)/studio/webview/']) {
  assert.equal(isStudioWebViewPath(alias), true, alias + ' is a separately composed native WebView');
}
for (const native of ['/', '/discover', '/inbox', '/studio/finance', '/studio/staff', '/studio/resolve-alias', '/studio-extra', '/other/studio/webview']) {
  assert.equal(isStudioWebViewPath(native), false, native + ' must retain native lens eligibility');
}
assert.match(read('app/(tabs)/studio/index.tsx'), /export \{ default \} from '.\/webview';/);
const shell = read('app/(tabs)/_layout.tsx');
assert.match(shell, /const onStudioWebView = isStudioWebViewPath\(pathname\);/);
assert.match(shell, /hidden=\{!inStudioIsland \|\| hideIslandForFocusedFlow\}\s*pageBackdropBlurred=\{Platform\.OS === 'android'\}/);
assert.match(shell, /pageBackdropRefracts=\{Platform\.OS === 'android' && onStudioWebView && studioPageRefractsIsland\}/);
assert.match(shell, /const islandRefracts = Platform\.OS === 'android' && !onStudioWebView;/);
assert.match(webview, /setStudioPageRefractsIsland\(pageRefractsIsland\)/);

const island = read('components/navigation/NativeIslandBottomNav.tsx');
assert.match(island, /pageBackdropBlurred && !lensTarget \?/);

console.log('studio island underlay: ok');
