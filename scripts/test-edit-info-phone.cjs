const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const React = require('react');
const Renderer = require('react-test-renderer');
const { compile, createScriptRequire } = require('./helpers/mobile-script-require');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const repoRoot = path.resolve(__dirname, '..');
let viewport = { width: 320, fontScale: 1 };
const styles = { create: (value) => value, hairlineWidth: 1 };
const noop = () => {};
const baseRequire = createScriptRequire({ repoRoot });
const cache = new Map();
const calls = [];
const mocks = {
  react: React,
  'react-native': {
    View: 'View', Pressable: 'Pressable', TextInput: 'TextInput',
    Animated: { Value: class {} }, StyleSheet: styles,
    useWindowDimensions: () => viewport,
  },
  '@/components/ui/AppText': { AppText: 'Text' },
  '@/components/ui/KeyboardAwareFormScroll': { useKeyboardFormField: () => ({ onFieldFocus: () => calls.push('keyboard-scroll') }) },
  '@/components/ui/AppSelectSheet': { AppSelectSheet: 'CountrySheet' },
  '@/src/theme/ThemeProvider': { useTheme: () => ({ theme: { colors: {} } }) },
  '@/src/utils/phoneCountries': {
    PHONE_COUNTRIES: [{ iso2: 'NG', name: 'Nigeria', flag: '🇳🇬', callingCode: '234' }, { iso2: 'GH', name: 'Ghana', flag: '🇬🇭', callingCode: '233' }],
    splitE164: () => ({ iso2: 'NG', nationalNumber: '' }),
    checkPhoneCompleteness: (value, code) => ({ isEmpty: !value, isValid: value === '8031234567', e164: value ? '+' + (code === 'GH' ? '233' : '234') + value : undefined }),
    getDialCode: (code) => code === 'GH' ? '+233' : '+234',
    getExampleNationalNumber: () => '803 123 4567',
    formatAsYouType: (value) => value,
    getPhoneCountry: (code) => code === 'GH' ? { name: 'Ghana', flag:'🇬🇭' } : { name:'Nigeria', flag:'🇳🇬' },
  },
};
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const filename = path.join(repoRoot, file);
  vm.runInNewContext(compile(filename), {
    module, exports: module.exports, require(name) {
      if (name in mocks) return mocks[name];
      if (name === '@/components/ui/Input') return load('components/ui/Input.tsx');
      if (name === '@/components/forms/SelectField') return load('components/forms/SelectField.tsx');
      return baseRequire(name);
    }
  }, { filename });
  return module.exports;
}
const { PhoneNumberField } = load('components/forms/PhoneNumberField.tsx');
const edit = fs.readFileSync(path.join(repoRoot, 'app/(tabs)/me-edit.tsx'), 'utf8');
const profile = fs.readFileSync(path.join(repoRoot, 'app/(tabs)/me.tsx'), 'utf8');
assert.match(profile, /pathname: '\/\(tabs\)\/me-edit', params: \{ from: '\/\(tabs\)\/me' \}/);
assert.match(edit, /if \(returnHref === '\/settings'\) dismissToSource\('\/settings'\);/);
assert.match(edit, /jumpToIslandTabRoot\('me'\)/);
assert.match(edit, /const didSave = await persistOnExit\(\);[\s\S]+?if \(!didSave\)[\s\S]+?returnToOrigin\(\);/);
assert(!edit.includes('router.back()'));

(async () => {
  for (const fontScale of [1, 1.5, 2]) {
    viewport = { width: 320, fontScale };
    let screen;
    await React.act(async () => { screen = Renderer.create(React.createElement(PhoneNumberField, {
      value: '', onChange: (next, valid) => calls.push([next, valid]), testID: 'me-edit-phone',
    })); });
    const picker = screen.root.findByType('Pressable');
    assert.match(picker.props.accessibilityValue.text, /\+234/);
    assert.equal(picker.props.accessibilityLabel, 'Country code: Nigeria');
    const row = screen.root.findAllByType('View').find(v => v.props.style?.flexDirection === 'row' && v.props.children?.length === 2);
    assert(row, 'Two controls remain in one row');
    const [country, phone] = row.children;
    const input = screen.root.findByType('TextInput');
    const inputBranch = phone.findByType('TextInput').parent.parent;
    assert.equal(inputBranch.children.length, 1, 'input must not reserve a second feedback row');
    assert.equal(input.props.style[1].minHeight, 52);
    assert.equal(picker.props.style({ pressed: false })[0].minHeight, 52);
    assert(country.props.containerStyle[1].width <= 119);
    assert.equal(input.props.keyboardType, 'phone-pad');
    await React.act(async () => { input.props.onFocus({}); });
    assert(calls.includes('keyboard-scroll'));
    assert.equal(screen.root.findByType('TextInput').props.style[1].minHeight, 52);
    await React.act(async () => { picker.props.onPress(); });
    assert.equal(screen.root.findByType('CountrySheet').props.visible, true);
    await React.act(async () => { screen.root.findByType('CountrySheet').props.onChange('GH'); });
    assert.match(screen.root.findByType('Pressable').props.accessibilityValue.text, /\+233/);
    await React.act(async () => { input.props.onChangeText('8031234567'); });
    assert.deepEqual(calls.at(-1), ['+2338031234567', true]);
    await React.act(async () => { screen.unmount(); });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
