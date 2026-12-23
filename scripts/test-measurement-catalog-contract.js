/**
 * Behavioural tests for the measurement catalog.
 *
 * The thing this module exists to prevent is invisible when it breaks: a
 * profile that quietly lists one body three times, or a measurement that stops
 * counting toward "6/8 sizing points" because an alias went missing and it got
 * filed as a garment-specific extra. Source-text assertions cannot see either,
 * so these run the real functions over the real shape the server sends.
 *
 * The last section checks the mobile alias table against the backend's, which
 * is the actual drift risk — they live in separate repos and there is nothing
 * but this test to notice when one gains a key the other does not.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const projectRoot = path.join(__dirname, '..');
const moduleCache = new Map();

function loadTsModule(filePath) {
  const resolvedPath = path.resolve(filePath);
  if (moduleCache.has(resolvedPath)) return moduleCache.get(resolvedPath).exports;

  const source = fs.readFileSync(resolvedPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      strict: true,
    },
    fileName: resolvedPath,
  });
  const moduleShim = { exports: {} };
  moduleCache.set(resolvedPath, moduleShim);
  const localRequire = (request) => {
    if (request.startsWith('@/')) return loadTsModule(path.join(projectRoot, request.slice(2) + '.ts'));
    if (request.startsWith('.')) return loadTsModule(path.join(path.dirname(resolvedPath), request + '.ts'));
    return require(request);
  };
  const evaluate = new Function('exports', 'require', 'module', '__filename', '__dirname', transpiled.outputText);
  evaluate(moduleShim.exports, localRequire, moduleShim, resolvedPath, path.dirname(resolvedPath));
  return moduleShim.exports;
}

const catalog = loadTsModule(
  path.join(projectRoot, 'src/features/sizing/measurementCatalog.ts'),
);

const {
  CORE_MEASUREMENT_SLOTS,
  CORE_MEASUREMENT_KEYS,
  collapseMeasurements,
  convertMeasurementValues,
  formatMeasurementLabel,
  resolveCoreMeasurementKey,
  readMeasurementScalar,
  compactMeasurementLabel,
} = catalog;

// ── The eight are the eight ────────────────────────────────────────────────
assert.strictEqual(
  CORE_MEASUREMENT_SLOTS.length,
  8,
  'the core set is what SizeComputationService weighs — eight canonical points',
);
assert.deepStrictEqual(
  [...CORE_MEASUREMENT_KEYS],
  ['HEIGHT', 'CHEST_BUST', 'WAIST', 'HIP_SEAT', 'SHOULDER', 'SLEEVE_LENGTH', 'INSEAM', 'NECK_COLLAR'],
  'core keys must match the backend CANONICAL_KEYS, in order',
);
for (const slot of CORE_MEASUREMENT_SLOTS) {
  assert.ok(slot.label && slot.label.trim(), `${slot.key} needs a label`);
  assert.ok(
    slot.hint && slot.hint.trim(),
    `${slot.key} needs a hint — a bare tailoring label leaves a shopper to guess, and a wrong guess is worse than a blank`,
  );
  assert.doesNotMatch(
    slot.label,
    /^(MEN|WOMEN)[ _]/i,
    'labels must not carry gender prefixes; the brand already chose who the design is for',
  );
}

// ── The fan-out collapses to one row per measurement ───────────────────────
/*
  This is the exact shape reported from a real profile: eight measurements
  stored under nineteen keys, which the profile rendered as nineteen rows —
  "Height 182" twice, "Chest Bust 45" beside "Chest Full Bust 45", "Hip 26"
  beside "Hip Seat 26".
*/
const fannedOut = {
  HEIGHT: 182,
  MEN_HEIGHT: 182,
  CHEST_BUST: 45,
  CHEST_FULL_BUST: 45,
  MEN_CHEST: 45,
  WAIST: 56,
  MEN_WAIST: 56,
  HIP: 26,
  HIP_SEAT: 26,
  SHOULDER: 59,
  INSEAM: 85,
  MEN_INSEAM: 85,
  NECK: 46,
  NECK_COLLAR: 46,
  SLEEVE_LENGTH_LONG: 62,
  THIGH: 54,
  WRIST: 17,
};

const collapsed = collapseMeasurements(fannedOut);

assert.strictEqual(
  collapsed.coreSavedCount,
  8,
  'all eight core points are present in the fan-out and must all be counted once',
);
assert.deepStrictEqual(
  collapsed.missingCoreKeys,
  [],
  'nothing is missing from this profile',
);
assert.strictEqual(collapsed.core.HEIGHT, '182');
assert.strictEqual(collapsed.core.CHEST_BUST, '45');
assert.strictEqual(collapsed.core.HIP_SEAT, '26');
assert.strictEqual(
  collapsed.core.SLEEVE_LENGTH,
  '62',
  'SLEEVE_LENGTH_LONG is the key the sizing sheet actually writes and must resolve',
);
assert.strictEqual(collapsed.core.NECK_COLLAR, '46');

assert.deepStrictEqual(
  collapsed.extras.map((entry) => entry.label),
  ['Thigh', 'Wrist'],
  'only genuinely garment-specific points are extras — everything else is a duplicate of a core point',
);

const totalRows = collapsed.coreSavedCount + collapsed.extras.length;
assert.strictEqual(
  totalRows,
  10,
  `nineteen stored keys must render as ten rows, not ${totalRows}`,
);

// Labels must be distinguishable — two rows a shopper cannot tell apart is the bug.
const allLabels = [
  ...CORE_MEASUREMENT_KEYS.filter((key) => collapsed.core[key]).map((key) => formatMeasurementLabel(key)),
  ...collapsed.extras.map((entry) => entry.label),
];
assert.strictEqual(
  new Set(allLabels).size,
  allLabels.length,
  `duplicate labels rendered: ${allLabels.join(', ')}`,
);

// ── Priority: canonical wins, exactly as the server resolves it ────────────
assert.strictEqual(
  collapseMeasurements({ CHEST: 40, MEN_CHEST: 42, CHEST_BUST: 45 }).core.CHEST_BUST,
  '45',
  'canonical beats registry beats alias, mirroring the server entryPriority — a stale alias must not win',
);
assert.strictEqual(
  collapseMeasurements({ CHEST: 40, MEN_CHEST: 42 }).core.CHEST_BUST,
  '42',
  'with no canonical key present, the registry key wins over the loose alias',
);

// ── Values ────────────────────────────────────────────────────────────────
assert.strictEqual(readMeasurementScalar({ value: 91.4, unit: 'CM' }), '91.4', 'object-shaped values must read');
assert.strictEqual(readMeasurementScalar('56'), '56');
assert.strictEqual(readMeasurementScalar(0), null, 'zero is not a measurement');
assert.strictEqual(readMeasurementScalar(''), null);
assert.strictEqual(readMeasurementScalar(null), null);
assert.strictEqual(readMeasurementScalar(true), null, 'a boolean is not a measurement');
assert.strictEqual(
  collapseMeasurements({ HEIGHT: 0, WAIST: '' }).coreSavedCount,
  0,
  'blank and zero values must not count toward the saved total',
);
assert.strictEqual(
  collapseMeasurements({ _gender: 'MEN', HEIGHT: 182 }).extras.length,
  0,
  'underscore-prefixed metadata is not a measurement',
);
assert.strictEqual(
  collapseMeasurements(null).coreSavedCount,
  0,
  'a profile with no measurements must not throw',
);

// ── Unit toggle converts, it does not reinterpret ──────────────────────────
/*
  Scalars carry no unit marker; `preferredLengthUnit` is the only thing that
  says what "182" means. Flipping the toggle without converting redefines a
  182cm shopper as 182 INCHES, which the server then multiplies by 2.54 into a
  four-and-a-half-metre body.
*/
const inches = convertMeasurementValues({ HEIGHT: '182', WAIST: '' }, 'CM', 'IN');
assert.strictEqual(inches.HEIGHT, '71.7', '182cm is 71.7in');
assert.strictEqual(inches.WAIST, '', 'blank fields stay blank');
assert.strictEqual(
  convertMeasurementValues({ HEIGHT: '71.7' }, 'IN', 'CM').HEIGHT,
  '182.1',
  'the conversion round-trips within rounding',
);
assert.strictEqual(
  convertMeasurementValues({ HEIGHT: '182' }, 'CM', 'CM').HEIGHT,
  '182',
  'a no-op toggle must not touch the values',
);

// ── Drift check against the backend's own table ────────────────────────────
/*
  The alias table is a deliberate duplicate of
  `bthreadly/src/sizing/measurement-normalization.service.ts` — separate repos,
  so it cannot be imported. An alias added there and not here means a
  measurement the server understands renders as a stray extra row on the
  profile and stops counting toward the core total.

  Skipped when the backend is not checked out beside this repo (mobile CI clones
  only its own repo), because a test that fails on a missing sibling is a test
  people learn to ignore.
*/
/*
  ── Compact chip labels ──

  The profile header renders measurement VALUES beside the avatar, in a column
  about 190pt wide. Every core point must have a short label or one chip fills a
  row and eight fittings become eight rows — which is what pushed the values off
  that screen in the first place.
*/
for (const key of CORE_MEASUREMENT_KEYS) {
  const compact = compactMeasurementLabel(key);
  assert.ok(
    compact && compact.length > 0,
    `${key} has no compact chip label`,
  );
  assert.ok(
    compact.length <= 14,
    `compact label for ${key} is "${compact}" (${compact.length} chars) — too long for the header chip column`,
  );
}
assert.strictEqual(compactMeasurementLabel('CHEST_BUST'), 'Chest');
assert.strictEqual(compactMeasurementLabel('MEN_CHEST'), 'Chest');
assert.strictEqual(compactMeasurementLabel('HIP_SEAT'), 'Hip');
// Anything the registry does not know keeps its full label rather than vanishing.
assert.strictEqual(compactMeasurementLabel('EXTRA_AGBADA_DROP'), 'Extra Agbada Drop');

/*
  ── The profile shows the computed SIZE and nothing else about sizing ──

  Supersedes the 2026-08-27 assertion that the hero must render `FittingsChips`.
  That rule was written against a card reduced to "6 of 8" — a completeness bar
  that never said what was in it — and the correction then was to move the
  values into the header. The product decision since is narrower: a profile
  answers "what size am I" and nothing more. Every measurement value, its
  completeness and its problems live on `/fittings`, one tap away.

  The guard is inverted rather than deleted, because the failure is silent in
  both directions: a screen that quietly grows a measurement list back still
  renders, still typechecks and still looks deliberate.
*/
const meScreen = fs.readFileSync(
  path.join(projectRoot, 'app', '(tabs)', 'me.tsx'),
  'utf8',
);
assert.ok(
  !/<FittingsChips\b/.test(meScreen),
  'the profile hero renders FittingsChips again — raw measurement values are back on the profile',
);
assert.ok(
  !/<FittingsSummaryCard\b/.test(meScreen),
  'the profile renders the "My fittings" card again — sizing workings are back on the profile',
);
assert.ok(
  /<ComputedSizeChip\b/.test(meScreen),
  'the profile hero must still render ComputedSizeChip — the computed size is the one sizing readout it keeps',
);

/*
  The values moved to the fittings screen, so that is where the compact labels
  asserted above have to be consumed. Without this the coverage check guards a
  catalog nothing reads.
*/
const fittingsScreen = fs.readFileSync(
  path.join(projectRoot, 'app', 'fittings.tsx'),
  'utf8',
);
assert.ok(
  fittingsScreen.includes('measurementCatalog'),
  'the fittings screen must read labels from the shared measurement catalog, not a local map',
);

/*
  ── MeasurementProblem is a cross-repo contract ──

  The backend audit withholds a measurement that cannot describe a body and
  reports a code with it. A code the client does not know renders as an unhandled
  branch, so the two unions have to agree.
*/
const backendIntegrity = path.join(
  projectRoot,
  '..',
  'bthreadly',
  'src',
  'sizing',
  'measurement-integrity.ts',
);
if (fs.existsSync(backendIntegrity)) {
  const integritySource = fs.readFileSync(backendIntegrity, 'utf8');
  const codeBlock = integritySource.match(
    /export type MeasurementProblemCode =([\s\S]*?);/,
  );
  assert.ok(codeBlock, 'could not read MeasurementProblemCode from the backend');
  const backendCodes = [...codeBlock[1].matchAll(/'([A-Z_]+)'/g)]
    .map((match) => match[1])
    .sort();

  const profileApi = fs.readFileSync(
    path.join(projectRoot, 'src', 'api', 'ProfileApi.ts'),
    'utf8',
  );
  const clientBlock = profileApi.match(/code:\s*((?:'[A-Z_]+'\s*\|?\s*)+);/);
  assert.ok(clientBlock, 'MeasurementProblem.code is missing from ProfileApi');
  const clientCodes = [...clientBlock[1].matchAll(/'([A-Z_]+)'/g)]
    .map((match) => match[1])
    .sort();

  assert.strictEqual(
    clientCodes.join(','),
    backendCodes.join(','),
    'MeasurementProblem codes have drifted between bthreadly and threadly-mobile',
  );

  /*
    Every canonical key must have a plausibility range on the server, or a
    measurement is scored with no defence at all — which is the whole defect
    this file's sibling test suite exists to pin.
  */
  const rangeBlock = integritySource.match(
    /export const PLAUSIBLE_RANGE_CM[\s\S]*?\{([\s\S]*?)\n\};/,
  );
  assert.ok(rangeBlock, 'could not read PLAUSIBLE_RANGE_CM from the backend');
  for (const key of CORE_MEASUREMENT_KEYS) {
    assert.ok(
      new RegExp(`\\b${key}:\\s*\\{`).test(rangeBlock[1]),
      `${key} has no plausibility range on the server — it can be saved as any number`,
    );
  }
}

const backendNormalizer = path.join(
  projectRoot,
  '..',
  'bthreadly',
  'src',
  'sizing',
  'measurement-normalization.service.ts',
);

if (!fs.existsSync(backendNormalizer)) {
  console.log('measurement catalog contract passed (backend drift check skipped — bthreadly not checked out)');
} else {
  const backendSource = fs.readFileSync(backendNormalizer, 'utf8');

  const canonicalBlock = backendSource.match(
    /const CANONICAL_KEYS: CanonicalMeasurementKey\[\] = \[([\s\S]*?)\];/,
  );
  assert.ok(canonicalBlock, 'could not read CANONICAL_KEYS from the backend normalizer');
  const backendCanonical = [...canonicalBlock[1].matchAll(/'([A-Z_]+)'/g)].map((match) => match[1]);
  assert.deepStrictEqual(
    [...CORE_MEASUREMENT_KEYS],
    backendCanonical,
    'the mobile core set has drifted from the backend CANONICAL_KEYS',
  );

  const aliasBlock = backendSource.match(
    /const ALIASES: Record<string, CanonicalMeasurementKey> = \{([\s\S]*?)\n\};/,
  );
  assert.ok(aliasBlock, 'could not read ALIASES from the backend normalizer');
  const backendAliases = [...aliasBlock[1].matchAll(/^\s*([A-Z0-9]+):\s*'([A-Z_]+)',/gm)];
  assert.ok(backendAliases.length > 40, 'backend alias table parsed suspiciously small');

  const drifted = [];
  for (const [, aliasKey, canonicalKey] of backendAliases) {
    const resolved = resolveCoreMeasurementKey(aliasKey);
    if (resolved !== canonicalKey) {
      drifted.push(`${aliasKey} -> expected ${canonicalKey}, mobile resolves ${resolved}`);
    }
  }
  assert.deepStrictEqual(
    drifted,
    [],
    `mobile alias table has drifted from the backend:\n  ${drifted.join('\n  ')}`,
  );

  console.log(
    `measurement catalog contract passed (${backendAliases.length} backend aliases verified)`,
  );
}

{
  const guide = loadTsModule(path.join(projectRoot,'src/data/measurementGuideData.ts')).MEASUREMENT_GUIDES;
  const layout = loadTsModule(path.join(projectRoot,'src/features/sizing/guideWorkspaceLayout.ts'));
  const figure = fs.readFileSync(path.join(projectRoot,'components/sizing/GuideMeasurementFigure.tsx'),'utf8');
  const MarkRegistry = JSON.parse(figure.match(/GUIDE_MEASUREMENT_MARKS: Record<string, GuideMark> = (\{[\s\S]*?\});\n/)[1]);
  assert.strictEqual(guide.length,38);
  assert.deepStrictEqual(Object.keys(MarkRegistry).sort(),guide.map(p=>p.key).sort());
  assert.strictEqual(MarkRegistry.CROTCH_RISE.kind,'path');
  assert.strictEqual(MarkRegistry.ELBOW.pose,'bent');
  assert.strictEqual(MarkRegistry.JACKET_LENGTH.v,'back');
  assert.deepStrictEqual(guide.filter(p=>layout.guideRegionsPointMatches(p,'inseam')).map(p=>p.key),['INSEAM']);
  for(const available of [360,440,520,650,740]){
    const low=layout.guidePanelHeight(available,false),high=layout.guidePanelHeight(available,true);
    assert.ok(low<=high&&low>0);
    assert.ok(available-high>=Math.min(165,available*0.34),'expanded sheet must leave a prominent stage');
  }
  const workspace=fs.readFileSync(path.join(projectRoot,'components/sizing/MeasurementGuideWorkspace.tsx'),'utf8');
  assert.match(workspace,/Gesture\.Pan\(\)/);
  assert.match(workspace,/accessibilityState=\{\{expanded\}\}/);
  assert.match(workspace,/ref=\{pointList\}[\s\S]*?nestedScrollEnabled showsVerticalScrollIndicator/);
  assert.match(workspace,/ref=\{instructionScroll\}[\s\S]*?nestedScrollEnabled showsVerticalScrollIndicator/);
  assert.match(figure,/viewBox="65 8 270 608"/);
  for (const mark of Object.values(MarkRegistry)) {
    const points = mark.kind === 'path' ? mark.ends : mark.kind === 'ring' ? [[mark.xy[0],mark.xy[1]-mark.xy[3]],[mark.xy[0],mark.xy[1]+mark.xy[3]]] : [[mark.xy[0],mark.xy[1]],[mark.xy[2],mark.xy[3]]];
    for(const [x,y] of points) assert.ok(x-8>=65&&x+8<=335&&y-8>=8&&y+8<=616, 'full tape endpoints stay inside figure viewBox');
  }
  assert.match(figure,/vectorEffect="non-scaling-stroke"/);
  const route=fs.readFileSync(path.join(projectRoot,'app/(tabs)/charts.tsx'),'utf8');
  assert.match(route,/<MeasurementGuideWorkspace unit=\{unit\}/);
  assert.match(route,/ProfileApi\.getSizeFit\(\)/);
  assert.doesNotMatch(route,/screenMode|guideModeBar|<ScrollView|MeasurementSilhouette/);
  assert.match(route,/pathname: '\/size-chart-reference'/);

  const workspacePath = path.join(projectRoot,'components/sizing/MeasurementGuideWorkspace.tsx');
  const compiledWorkspace = ts.transpileModule(fs.readFileSync(workspacePath,'utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true},
  }).outputText;

  function fixture(width,available,fontScale) {
    let slot=0;
    let referenceOpened=0;
    const state=['ALL','','CHEST_BUST','front','finder',false,available];
    const ReactMock={
      createElement:(type,props,...children)=>({type,props:{...props,children}}),
      Fragment:'Fragment',
      useState:initial=>{const pos=slot++;if(state[pos]===undefined)state[pos]=typeof initial==='function'?initial():initial;return [state[pos],update=>{state[pos]=typeof update==='function'?update(state[pos]):update;}];},
      useRef:current=>({current}),
      useMemo:fn=>fn(),
      useEffect:()=>{},
      useCallback:fn=>fn,
    };
    const pan={};for(const key of ['activeOffsetY','failOffsetX','maxPointers','onStart','onUpdate','onEnd','onFinalize'])pan[key]=()=>pan;
    const colors={bg:'#fff',surface:'#eee',primary:'#663399',primarySoft:'#eee',textMuted:'#666',text:'#111'};
    const fakeModule={exports:{}};
    const requireMock=request=>{
      if(request==='react')return {__esModule:true,default:ReactMock,...ReactMock};
      if(request==='react-native')return {View:'View',Pressable:'Pressable',ScrollView:'ScrollView',TextInput:'TextInput',StyleSheet:{create:x=>x},useWindowDimensions:()=>({width,fontScale})};
      if(request==='react-native-gesture-handler')return {Gesture:{Pan:()=>pan},GestureDetector:'GestureDetector'};
      if(request==='react-native-reanimated')return {__esModule:true,default:{View:'AnimatedView'},cancelAnimation:()=>{},ReduceMotion:{System:'system'},runOnJS:x=>x,useAnimatedStyle:fn=>fn(),useSharedValue:value=>({value}),withSpring:value=>value};
      if(request==='@/components/ui/AppText')return {AppText:'AppText'};
      if(request==='@/src/theme/ThemeProvider')return {useTheme:()=>({theme:{colors}})};
      if(request==='@/src/data/measurementGuideData')return {MEASUREMENT_GUIDES:guide};
      if(request==='@/src/features/sizing/guideWorkspaceLayout')return layout;
      if(request==='./GuideMeasurementFigure')return {GUIDE_MEASUREMENT_MARKS:MarkRegistry,GuideMeasurementFigure:'GuideMeasurementFigure'};
      throw new Error('Unexpected workspace fixture require: '+request);
    };
    new Function('exports','require','module',compiledWorkspace)(fakeModule.exports,requireMock,fakeModule);
    const render=()=>{slot=0;return fakeModule.exports.MeasurementGuideWorkspace({unit:'CM',onUnitChange:()=>{},onOpenReference:()=>referenceOpened++});};
    const nodes=node=>Array.isArray(node)?node.flatMap(nodes):node&&typeof node==='object'?[node,...nodes(node.props?.children??[])]:[];
    const textOf=node=>Array.isArray(node)?node.map(textOf).join(''):typeof node==='string'||typeof node==='number'?String(node):node&&typeof node==='object'?textOf(node.props?.children??[]):'';
    const button=(tree,label)=>nodes(tree).find(node=>node.type==='Pressable'&&textOf(node)===label);
    let tree=render();
    const pointScroll=nodes(tree).find(node=>node.props?.accessibilityLabel==='Measurement points list');
    const guideScroll=nodes(tree).find(node=>node.props?.accessibilityLabel==='Complete measurement instructions');
    assert.ok(pointScroll&&guideScroll&&pointScroll.props.nestedScrollEnabled&&guideScroll.props.nestedScrollEnabled);
    const compact=layout.guideUsesCompactScroll(available,width,fontScale);
    assert.equal(nodes(pointScroll).some(node=>node.props?.accessibilityLabel==='Search measurement points'),compact,'compact finder scroll includes its controls');
    assert.equal(nodes(guideScroll).some(node=>textOf(node)==='Full Chest / Bust'),compact,'compact instructions scroll includes its heading');
    const longPoint=guide.find(point=>point.key==='BUST_POINT_TO_BUST_POINT');
    const longButton=button(tree,longPoint.label);
    assert.ok(longButton,'long point remains selectable at every width/font scale');
    assert.ok(nodes(longButton).every(node=>node.props?.numberOfLines===undefined),'measurement point label does not truncate');
    button(tree,'Height').props.onPress();
    tree=render();
    let figureNode=nodes(tree).find(node=>node.type==='GuideMeasurementFigure');
    assert.equal(figureNode.props.pointKey,'HEIGHT');
    assert.equal(figureNode.props.view,'front');
    assert.equal(state[4],'guide','explicit point selection opens its detailed description in place');
    assert.ok(textOf(nodes(tree).find(node=>node.props?.accessibilityLabel==='Complete measurement instructions')).includes(guide.find(point=>point.key==='HEIGHT').summary));
    button(tree,'Find point').props.onPress();
    tree=render();
    button(tree,'Armhole (Armscye)').props.onPress();
    tree=render();
    figureNode=nodes(tree).find(node=>node.type==='GuideMeasurementFigure');
    assert.equal(figureNode.props.pointKey,'ARMHOLE');
    assert.equal(figureNode.props.view,'side','side measurement automatically changes focused image');
    nodes(tree).find(node=>node.props?.accessibilityLabel==='Open size conversion charts and fitting reference').props.onPress();
    assert.equal(referenceOpened,1,'small contextual reference action remains accessible');
  }
  for (const width of [320,360,390,430]) {
    for (const height of [360,520,690]) {
      for (const fontScale of [1,1.3,2]) {
        fixture(width,height,fontScale);
        assert.ok(height-layout.guidePanelHeight(height,true)>=height*0.48-1,'expanded sheet protects at least 48% full-body stage');
      }
    }
  }
  console.log('36 responsive native guide fixtures preserve selection, detailed in-place instructions, body view and scrolling controls');
  console.log('38-point measurement guide, sheet geometry and independent scrolling contract passed');
}
