const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { BaseRouter } = require('expo-router/build/react-navigation/routers/BaseRouter');
const root = path.resolve(__dirname, '..');
function load(file) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', code)(module, module.exports);
  return module.exports;
}
const { AUTO_OPEN_CONSUMED_PARAMS, isBlankComposerStart, trackAndroidGalleryReturn } = load(path.join(root, 'src/features/design-editor/designComposerEntry.ts'));

for (const params of [{ blank: '1' }, { blank: 'true' }, { blank: ['1'] }, { autoOpenPickerSource: 'library' }, { autoOpenPickerSource: ['camera'] }]) {
  assert.equal(isBlankComposerStart(params), true, JSON.stringify(params));
}
for (const params of [{}, { blank: '0' }, { recoveryTaskId: 'task-1' }]) {
  assert.equal(isBlankComposerStart(params), false, JSON.stringify(params));
}

// Runs the installed router's own reducer, so this breaks if setParams stops being one merge.
const arrival = { autoOpenPickerSource: 'library', brandId: 'brand-1' };
const afterSetParams = (params) => BaseRouter.getStateForAction(
  { index: 0, routes: [{ key: 'composer', name: 'composer', params: arrival }] },
  { type: 'SET_PARAMS', payload: { params } },
).routes[0].params;

assert.equal(isBlankComposerStart(arrival), true);
assert.equal(isBlankComposerStart(afterSetParams({ autoOpenPickerSource: undefined })), false, 'Clearing the param alone is the redirect bug');
const consumed = afterSetParams(AUTO_OPEN_CONSUMED_PARAMS);
assert.equal(isBlankComposerStart(consumed), true, 'The empty composer must stay open once the picker launches');
assert.equal(consumed.autoOpenPickerSource, undefined, 'The picker must not open a second time');
assert.equal(consumed.brandId, 'brand-1', 'Other route params must survive');

const composer = fs.readFileSync(path.join(root, 'app/(tabs)/catalog/create-design/composer.tsx'), 'utf8');
assert.match(composer, /const isBlankStart = isBlankComposerStart\(params\);/);
assert.match(composer, /router\.setParams\(AUTO_OPEN_CONSUMED_PARAMS\);/);
assert.match(composer, /!isEditMode &&\s+!isBlankStart &&/);
assert.equal((composer.match(/router\.setParams\(/g) ?? []).length, 1, 'Composer params may only change through the entry handover');
// Save draft / Preview end the form; no pinned footer and its band of page
// colour under them (owner, Nov 2026: "the darkbg under the buttons on the
// create design form is back again").
assert.doesNotMatch(composer, /KeyboardStickyFooter/, 'the composer actions are not a pinned footer');
assert.ok(
  composer.indexOf('styles.footerActions') > composer.indexOf('<KeyboardAwareFormScroll') &&
    composer.indexOf('styles.footerActions') < composer.indexOf('</KeyboardAwareFormScroll>'),
  'the composer actions sit inside the scrolling form',
);
console.log('Design composer entry: the empty composer stays open and the picker opens once.');

const chip = fs.readFileSync(path.join(root, 'components/ui/Chip.tsx'), 'utf8');
const optionsChip = chip.slice(chip.indexOf('function OptionChip('), chip.indexOf('function ChipComponent('));
const selectSheet = fs.readFileSync(path.join(root, 'components/ui/AppSelectSheet.tsx'), 'utf8');
assert.match(composer, /selected=\{\(filterSelection\[dimension\.id\] \?\? \[\]\)\.includes\(/);
assert.match(selectSheet, /<Chip\s+key=\{option\.value\}[\s\S]*?selected=\{selectedSet\.has\(option\.value\)\}/);
assert.match(optionsChip, /disabled \? 'disabled' : selected \? 'brand' : 'control'/);
assert.match(optionsChip, /disabled \? 'disabled' : selected \? 'inverse' : 'default'/);
assert.doesNotMatch(optionsChip, /solidBrandAction/);
assert.match(optionsChip, /borderWidth: 0/);
assert.match(optionsChip, /style=\{styles\.optionMark\}>\s*\{selected \? <AppText[^>]+>✓<\/AppText> : null\}/);
assert.match(optionsChip, /accessibilityState=\{\{ selected: Boolean\(selected\), disabled: Boolean\(disabled \|\| readOnly\) \}\}/);
assert.match(chip, /touchTarget: \{\s*minHeight: 44,/);

function pickerWatch() {
  let listener;
  let pending;
  let removed = false;
  const values = [];
  const stop = trackAndroidGalleryReturn({
    subscribe: (fn) => { listener = fn; return () => { removed = true; }; },
    schedule: (fn) => { pending = fn; return () => { pending = undefined; }; },
    setWaiting: (value) => values.push(value),
  });
  return {
    emit: (state) => listener(state),
    tick: () => { const fn = pending; pending = undefined; fn?.(); },
    removed: () => removed, stop, values,
  };
}

const returned = pickerWatch();
returned.emit('active');
returned.tick();
returned.emit('background');
returned.tick();
assert.deepEqual(returned.values, []);
returned.emit('active');
returned.tick();
assert.deepEqual(returned.values, [true]);
returned.stop();
assert.deepEqual(returned.values, [true, false]);
assert.equal(returned.removed(), true);

const fast = pickerWatch();
fast.emit('background');
fast.emit('active');
fast.stop();
fast.tick();
assert.deepEqual(fast.values, []);

const backgroundedAgain = pickerWatch();
backgroundedAgain.emit('background');
backgroundedAgain.emit('active');
backgroundedAgain.emit('background');
backgroundedAgain.tick();
assert.deepEqual(backgroundedAgain.values, []);
backgroundedAgain.emit('active');
backgroundedAgain.tick();
backgroundedAgain.emit('background');
assert.deepEqual(backgroundedAgain.values, [true, false]);
backgroundedAgain.stop(false);
backgroundedAgain.emit('active');
backgroundedAgain.tick();
assert.deepEqual(backgroundedAgain.values, [true, false]);

assert.match(composer, /Platform\.OS !== 'android' \|\| source !== 'library'/);
assert.match(composer, /return await pickMedia\(source\);[\s\S]*?finally/);
assert.match(composer, /preparingGalleryMedia \? 'Preparing media…' : 'Selected media'/);
