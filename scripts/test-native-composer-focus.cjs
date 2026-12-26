const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { create, act } = require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const flatten = (style) => Object.assign({}, ...(Array.isArray(style) ? style.flat(Infinity).filter(Boolean) : [style || {}]));
const tokens = { spacing: { xs: 4, sm: 8, md: 12, lg: 16 }, radius: { md: 8, lg: 12, full: 999 }, typography: { body: { size: 16, lineHeight: 22 } }, fontFamily: { semiBold: 'medium' } };
const native = {
  View: 'View', TextInput: 'TextInput',
  Pressable: ({ children, ...props }) => React.createElement('Pressable', props, typeof children === 'function' ? children({ pressed: false }) : children),
  StyleSheet: { create: (styles) => styles, absoluteFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, hairlineWidth: 1 },
  Animated: { View: 'AnimatedView', Value: class { interpolate() { return 0; } }, timing: () => ({ start() {}, stop() {} }) },
};
function load(relative, colors) {
  const mod = { exports: {} };
  const mocks = {
    react: React, 'react-native': native,
    '@/components/ui/AppText': { AppText: 'AppText' },
    '@/components/ui/KeyboardAwareFormScroll': { useKeyboardFormField: () => ({ onFieldFocus() {} }) },
    '@/src/styles/tokens': { tokens },
    '@/src/theme/ThemeProvider': { useTheme: () => ({ theme: { colors } }) },
  };
  new Function('module', 'exports', 'require', ts.transpileModule(read(relative), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText)(mod, mod.exports, (id) => {
    if (!(id in mocks)) throw new Error('Unexpected dependency ' + id);
    return mocks[id];
  });
  return mod.exports;
}
const palettes = [
  { primary: '#5c23be', border: '#b4b4b4', danger: '#b00', surfaceRecessed: '#f5f5f5', surfaceAlt: '#eee', primarySoft: '#ece1fd', text: '#111', disabledSurface: '#eee', textMuted: '#555' },
  { primary: '#b998ff', border: '#555', danger: '#ff9191', surfaceRecessed: '#242424', surfaceAlt: '#333', primarySoft: '#322453', text: '#ddd', disabledSurface: '#222', textMuted: '#aaa' },
];
for (const colors of palettes) {
  test('mounted native focus scales the field with no outline or bottom rule; errors and disable remain distinct ' + colors.text, async () => {
    const { Input } = load('components/ui/Input.tsx', colors);
    let tree;
    await act(async () => { tree = create(React.createElement(Input, { label: 'Minimum', value: '', floatingLabel: true })); });
    const styles = () => tree.root.findAllByType('View').map((v) => flatten(v.props.style));
    const ring = () => styles().find((s) => s.position === 'absolute' && s.borderColor !== undefined);
    const rule = () => styles().find((s) => s.position === 'absolute' && s.height === 2 && s.backgroundColor === colors.primary);
    assert.equal(ring(), undefined);
    assert.equal(rule(), undefined);
    let field = tree.root.findByType('TextInput');
    assert.equal(field.props.accessibilityLabel, 'Minimum');
    await act(async () => { field.props.onFocus({}); });
    assert.equal(ring(), undefined, 'focus draws no coloured outline');
    assert.ok(styles().some((s) => JSON.stringify(s.transform) === JSON.stringify([{ scale: 1.015 }])), 'the focused field scales up slightly');
    assert.equal(rule(), undefined, 'typing must never expose a bottom-only focus indicator');
    assert.equal(tree.root.findAllByType('AppText').some(x => x.props.tone === 'primary'), false, 'the label takes no highlight colour');
    field = tree.root.findByType('TextInput');
    await act(async () => { field.props.onBlur({}); });
    assert.equal(rule(), undefined);
    assert.equal(ring(), undefined);
    assert.ok(styles().every((s) => s.transform === undefined), 'the field returns to its resting size');
    await act(async () => { tree.update(React.createElement(Input, { label: 'Minimum', value: '', error: 'Invalid price' })); });
    assert.equal(ring().borderColor, colors.danger);
    assert.ok(tree.root.findAllByType('AppText').some(x => x.props.accessibilityRole === 'alert'));
    await act(async () => { tree.update(React.createElement(Input, { label: 'Minimum', editable: false, value: '1' })); });
    assert.equal(tree.root.findByType('TextInput').props.editable, false);
    assert.equal(rule(), undefined);
    assert.equal(ring(), undefined);
    await act(async () => { tree.unmount(); });
  });
  test('mounted legacy profile field and bare composer keep stable layout with no bottom-only line ' + colors.text, async () => {
    const { Input } = load('components/ui/Input.tsx', colors);
    let tree;
    await act(async () => { tree = create(React.createElement(Input, { label: 'Website', variant: 'underline', restingUnderline: true })); });
    const styles = () => tree.root.findAllByType('View').map(v=>flatten(v.props.style));
    const ring = () => styles().find(s=>s.position === 'absolute' && s.borderColor !== undefined);
    const geometry = () => styles().find(s=>s.minHeight === 52);
    assert.equal(ring(),undefined,'fields show no resting border');
    const idle=geometry();
    await act(async () => { tree.root.findByType('TextInput').props.onFocus({}); });
    assert.equal(ring(),undefined,'focus draws no coloured outline');
    assert.equal(geometry().minHeight,idle.minHeight);
    assert.ok(styles().every(s=>s.borderBottomWidth === undefined));
    await act(async () => { tree.root.findByType('TextInput').props.onBlur({}); });
    await act(async () => { tree.update(React.createElement(Input, { label: 'Message', variant: 'bare', density: 'compact' })); });
    await act(async () => { tree.root.findByType('TextInput').props.onFocus({}); });
    assert.equal(ring(),undefined);
    assert.ok(styles().every(s=>s.borderBottomWidth === undefined));
    assert.equal(tree.root.findByType('TextInput').props.underlineColorAndroid,'transparent');
    await act(async () => { tree.unmount(); });
  });
  test('mounted neutral composer option has actionable semantics without brand-filled background; errors and selected values remain distinguishable ' + colors.text, async () => {
    const { OptionRow } = load('components/ui/OptionRow.tsx', colors);
    let tree, pressed = 0;
    await act(async () => { tree = create(React.createElement(OptionRow, { title: 'Price', leading: '$', value: '₦5,000', appearance: 'neutral', valueTone: 'primary', valueState: 'selected', onPress: () => pressed++ })); });
    const control = tree.root.findByType('Pressable');
    assert.equal(control.props.accessibilityRole, 'button');
    control.props.onPress();
    assert.equal(pressed, 1);
    assert.equal(tree.root.findAllByType('View').some(v => flatten(v.props.style).backgroundColor === colors.primarySoft), false);
    assert.ok(tree.root.findAllByType('AppText').some(v => v.props.tone === 'primary'));
    await act(async () => { tree.update(React.createElement(OptionRow, { title: 'Required', value: 'Select', appearance: 'neutral', valueState: 'error' })); });
    assert.ok(tree.root.findAllByType('AppText').some(v => v.props.tone === 'danger'));
    await act(async () => { tree.unmount(); });
  });
}
test('real Create Design price sheet retains controlled inputs, validation and action hierarchy', () => {
  const source = read('app/(tabs)/catalog/create-design/composer.tsx');
  const start = source.indexOf('title="Price range"');
  assert.ok(start >= 0);
  const sheet = source.slice(start, source.indexOf('title="Fit preference"', start));
  assert.match(sheet, /title="Cancel" variant="neutralOutline"/);
  assert.match(sheet, /title="Save" disabled=\{Boolean\(priceError\)\}/);
  assert.match(sheet, /<Input\s+label="Minimum"[\s\S]*?error=\{priceRangeError.min/);
  assert.match(sheet, /<Input\s+label="Maximum"[\s\S]*?error=\{priceRangeError.max/);
  assert.equal((source.match(/<OptionRow\s+appearance="neutral"/g) || []).length, (source.match(/<OptionRow/g) || []).length);
  assert.match(source, /glassRole=\{isSelected \? 'brand' : 'control'\}/);
  assert.match(source, /title="Preview →"/);
  assert.match(source, /'Save draft'[\s\S]*?variant="neutralOutline"/);
  const preview = read('app/(tabs)/catalog/create-design/preview.tsx');
  assert.match(preview, /title="← Edit"\s+variant="neutralOutline"/);
  assert.match(preview, /'Save Draft'\}\s+variant="neutralOutline"/);
  assert.match(preview, /submitLabelFor\(activeDesignStatus\)[\s\S]*?variant="brand"/);
  assert.match(preview, /title="Delete draft" variant="danger"/);
  assert.match(read('components/ui/AppSelectSheet.tsx'), /title="Add"\s+variant="neutralOutline"/);
});


test('independent raw Android auth and measurement search controls suppress the platform underline', () => {
  assert.match(read('components/auth/FloatingLabelInput.tsx'), /<TextInput\s+\{\.\.\.rest\}\s+underlineColorAndroid="transparent"/);
  assert.match(read('components/sizing/MeasurementGuideWorkspace.tsx'), /<TextInput\s+underlineColorAndroid="transparent"\s+accessibilityLabel="Search measurement points"/);
});
