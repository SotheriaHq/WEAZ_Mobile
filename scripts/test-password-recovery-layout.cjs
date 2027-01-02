// Measure the real rendered Button tree with Yoga, including auto-height rows.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const React = require('react');
const renderer = require('react-test-renderer');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
global.IS_REACT_ACT_ENVIRONMENT = true;
const flatten = value => typeof value === 'function' ? flatten(value({ pressed: false })) : Array.isArray(value)
  ? Object.assign({}, ...value.filter(Boolean).map(flatten)) : (value || {});
const modules = new Map();
let params = {}, routes = [], apiCalls = 0, scale = 1;
let scheme = 'dark';
const native = {
  View: 'View', Pressable: 'Pressable', Linking: { openURL: () => assert.fail('unexpected external navigation') },
  StyleSheet: { create: value => value, flatten, absoluteFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } },
  Easing: { quad: value => value, out: value => value },
  Animated: {
    View: 'View', Value: class { constructor(value) { this.value = value; } },
    timing: () => ({}), parallel: () => ({ start() {} }),
  },
};
function load(file) {
  file = path.resolve(file);
  if (modules.has(file)) return modules.get(file);
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021,
      jsx: ts.JsxEmit.React, esModuleInterop: true },
    fileName: file,
  }).outputText;
  const module = { exports: {} };
  modules.set(file, module.exports);
  const localRequire = name => {
    if (name === 'react') return React;
    if (name === 'react-native') return native;
    // Recovery controls are not commerce actions; do not start a native heartbeat in Yoga.
    if (name === '@/src/features/bagging/bagHeartbeat') return {
      bagHeartbeatContentScale: 1.03, useBagHeartbeat: () => assert.fail('Password recovery cannot subscribe to bag heartbeat'),
    };
    if (name === 'expo-router') return { router: { replace: route => routes.push(route) }, useLocalSearchParams: () => params };
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 24, bottom: 24 }) };
    if (name === '@/src/api/AuthApi') return { requestPasswordReset: async () => { apiCalls++; }, confirmPasswordReset: async () => { apiCalls++; } };
    if (name === '@/src/auth/passwordResetOutcome') return { submitPasswordReset: async () => assert.fail('unexpected reset') };
    if (name === '@/src/config/env') return { env: { webAppUrl: 'https://example.test' } };
    if (name === '@/src/toast/ToastContext') return { useToast: () => ({ success: () => {}, error: () => {} }) };
    if (name === '@/src/brand/AruMark') return { default: ({size}) => React.createElement('View', {style: {width:size,height:size}}), __esModule: true };
    if (name === '@/components/ui/KeyboardAwareFormScroll') return { KeyboardAwareFormScroll: ({children,contentContainerStyle}) => React.createElement('View',{testID:'scroll-content',style:contentContainerStyle},children) };
    if (name === '@/components/auth/FloatingLabelInput') return { FloatingLabelInput: ({label,testID}) => React.createElement('View',{testID,style:{minHeight: 56,marginTop:8,marginBottom:8}}, React.createElement('Text',{},label)) };
    if (name === 'expo-linear-gradient') return { LinearGradient: 'View' };
    if (name === '@/components/ui/AppText') return {
      AppText: props => React.createElement('Text', props, props.children),
    };
    if (name === '@/components/ui/WiezLiquidGlass') return {
      WiezLiquidGlass: props => React.createElement('View', {...props, testID: 'optical-glass'}),
    };
    if (name === '@/components/ui/MuseLoader') return {
      MuseLoader: ({ size }) => React.createElement('View', { style: { width: size, height: size } }),
    };
    if (name === '@/src/theme/ThemeProvider') return {
      useTheme: () => ({ theme: tokens.themes[scheme], scheme }),
    };
    const base = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.resolve(path.dirname(file), name);
    for (const suffix of ['.ts', '.tsx', '/index.ts']) {
      if (fs.existsSync(base + suffix)) return load(base + suffix);
    }
    throw new Error(`Unexpected import: ${name}`);
  };
  new Function('module', 'exports', 'require', source)(module, module.exports, localRequire);
  return module.exports;
}
const { tokens } = load(path.join(root, 'src/styles/tokens.ts'));
const Forgot = load(path.join(root,'app/(auth)/forgot-password.tsx')).default;
const Reset = load(path.join(root,'app/(auth)/reset-password.tsx')).default;
async function main() {
  const { default: Yoga } = process.env.WIEZ_YOGA_MODULE
    ? await import(pathToFileURL(process.env.WIEZ_YOGA_MODULE).href)
    : await import('yoga-layout');
  const measured = new Map();
  function nodeFor(element) {
    const node = Yoga.Node.create();
    const style = flatten(element.props?.style);
    const setters = { width: 'setWidth', height: 'setHeight', minWidth: 'setMinWidth',
      minHeight: 'setMinHeight', maxWidth: 'setMaxWidth', maxHeight: 'setMaxHeight',
      flex: 'setFlex', flexGrow: 'setFlexGrow', flexShrink: 'setFlexShrink', flexBasis: 'setFlexBasis' };
    for (const [key, setter] of Object.entries(setters)) if (style[key] !== undefined) node[setter](style[key]);
    node.setFlexDirection(style.flexDirection === 'row' ? Yoga.FLEX_DIRECTION_ROW : Yoga.FLEX_DIRECTION_COLUMN);
    if (style.alignSelf === 'flex-start') node.setAlignSelf(Yoga.ALIGN_FLEX_START);
    if (style.alignSelf === 'stretch') node.setAlignSelf(Yoga.ALIGN_STRETCH);
    if (style.alignItems === 'center') node.setAlignItems(Yoga.ALIGN_CENTER);
    if (style.justifyContent === 'center') node.setJustifyContent(Yoga.JUSTIFY_CENTER);
    if (style.gap !== undefined) node.setGap(Yoga.GUTTER_ALL, style.gap);
    for (const [key, edge] of [['paddingHorizontal', Yoga.EDGE_HORIZONTAL], ['paddingVertical', Yoga.EDGE_VERTICAL], ['paddingTop', Yoga.EDGE_TOP], ['paddingBottom', Yoga.EDGE_BOTTOM]]) {
      if (style[key] !== undefined) node.setPadding(edge, style[key]);
    }
    if (style.borderWidth !== undefined) node.setBorder(Yoga.EDGE_ALL, style.borderWidth);
    if (style.marginTop !== undefined) node.setMargin(Yoga.EDGE_TOP, style.marginTop);
    if (style.marginBottom !== undefined) node.setMargin(Yoga.EDGE_BOTTOM, style.marginBottom);
    if (element.props?.testID) measured.set(element.props.testID, node);
    if (element.props?.accessibilityLabel && element.props?.accessibilityRole === 'link') measured.set(element.props.accessibilityLabel, node);
    if (element.type === 'Text') {
      const text = (element.children || []).join('');
      node.setMeasureFunc(width => {
        // Deterministic glyph measurement; Yoga computes the surrounding layout.
        const fullWidth = text.length * 8 * scale;
        const limit = Number.isFinite(width) ? Math.max(1, width) : fullWidth;
        const lines = element.props.numberOfLines === 1 ? 1 : Math.max(1, Math.ceil(fullWidth / limit));
        return { width: Math.min(fullWidth, limit), height: lines * 24 * scale };
      });
    } else {
      for (const child of element.children || []) {
        if (typeof child !== 'object' || flatten(child.props?.style).position === 'absolute') continue;
        node.insertChild(nodeFor(child), node.getChildCount());
      }
    }
    return node;
  }

  let cases = 0;
  for (const mode of ['light','dark']) for (const width of [320,360,430]) for (const fontScale of [1,1.6,2]) {
    scheme = mode;
    scale = fontScale;
    for (const [component, token] of [[Forgot, undefined],[Reset, undefined],[Reset,'synthetic-test-token']]) {
      params = token ? {token} : {};
      let tree;
      await renderer.act(() => { tree = renderer.create(React.createElement(component)); });
      const links = tree.root.findAll(node => node.type === 'Pressable' && node.props.accessibilityRole === 'link');
      const back = links.find(node => node.props.accessibilityLabel === 'Back to login');
      assert.ok(back, 'back link available');
      if (component === Forgot) {
        assert.ok(links.some(node => node.props.accessibilityLabel === 'Need help with account access? Opens website'));
        const codeEntry=links.find(node=>node.props.accessibilityLabel==='Sign in with an email code');
        assert.ok(codeEntry,'neutral code recovery remains on Forgot password');
        await renderer.act(()=>codeEntry.props.onPress({nativeEvent:{}}));
        assert.deepEqual(routes.pop(),{pathname:'/login',params:{recovery:'email-code',email:''}});
        assert.equal(apiCalls,0,'entering recovery does not request a code or reset');
        assert.ok(!tree.root.findAll(node => node.type === 'Text' && node.props.children === 'ACCOUNT EMAIL').length);
      }
      measured.clear();
      const layout = nodeFor(tree.toJSON());
      try {
        layout.calculateLayout(width, undefined, Yoga.DIRECTION_LTR);
        const scroll = measured.get('scroll-content').getComputedLayout();
        assert.ok(scroll.height > 0 && scroll.height < 1500, 'content has bounded natural height');
        for (const link of links) {
          const box = measured.get(link.props.accessibilityLabel).getComputedLayout();
          assert.ok(box.width > 44 && box.width <= width, JSON.stringify(box));
          assert.ok(box.height >= 44 && box.height < 240, 'secondary control stays compact: '+JSON.stringify(box));
        }
        await renderer.act(() => back.props.onPress({ nativeEvent: {} }));
        assert.equal(routes.pop(), '/login');
        assert.equal(apiCalls,0);
        cases++;
      } finally {
        layout.freeRecursive();
        await renderer.act(() => tree.unmount());
      }
    }
  }
  params={email:'  Recovery@example.invalid  '};
  let prefilled;
  await renderer.act(()=>{prefilled=renderer.create(React.createElement(Forgot));});
  const codeEntry=prefilled.root.findAll(node=>node.type==='Pressable'&&node.props.accessibilityLabel==='Sign in with an email code')[0];
  await renderer.act(()=>codeEntry.props.onPress({nativeEvent:{}}));
  assert.deepEqual(routes.pop(),{pathname:'/login',params:{recovery:'email-code',email:'Recovery@example.invalid'}});
  assert.equal(apiCalls,0);
  await renderer.act(()=>prefilled.unmount());
  console.log('Password recovery layout: '+cases+' mounted light/dark phone-width and font-scale cases, compact links, neutral recovery and safe back route; no reset or code calls.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
