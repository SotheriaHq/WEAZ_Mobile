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

const {
  RUNWAY_PAGE_SCRIM_MAX_OPACITY,
  RUNWAY_PAGE_SCALE_MIN,
  CHROME_FADE_END_RATIO,
  SCRIM_MIDPOINT_RATIO,
  SCRIM_INCOMING_RATIO,
  buildScrimCurve,
  buildScaleCurve,
  buildChromeCurve,
  evaluateCurve,
} = loadTsModule(path.join(projectRoot, 'src', 'features', 'feed', 'utils', 'runwayTransitCurves.ts'));

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};
const near = (actual, expected, message, tolerance = 1e-9) => {
  if (Math.abs(actual - expected) > tolerance) {
    failures.push(`${message} (expected ~${expected}, got ${actual})`);
  }
};

const PAGE_HEIGHTS = [820, 844.6666564941406, 915.4285888671875, 640, 1, 0, -5, NaN];
const PAGE_INDICES = [0, 1, 2, 37, 500];

const curveBuilders = [
  ['scrim', (i, h) => buildScrimCurve(i, h)],
  ['scale', (i, h) => buildScaleCurve(i, h, true)],
  ['scale(reduced)', (i, h) => buildScaleCurve(i, h, false)],
  ['chrome', (i, h) => buildChromeCurve(i, h)],
];

for (const [name, build] of curveBuilders) {
  for (const height of PAGE_HEIGHTS) {
    for (const index of PAGE_INDICES) {
      const { inputRange, outputRange } = build(index, height);
      check(
        inputRange.length === outputRange.length,
        `${name}: inputRange/outputRange length mismatch at height=${height}`,
      );
      for (let i = 1; i < inputRange.length; i += 1) {
        check(
          inputRange[i] > inputRange[i - 1],
          `${name}: inputRange must strictly increase (height=${height}, index=${index}, at ${i})`,
        );
      }
      for (const value of inputRange.concat(outputRange)) {
        check(Number.isFinite(value), `${name}: non-finite range value at height=${height}, index=${index}`);
      }
    }
  }
}

for (const height of PAGE_HEIGHTS) {
  for (const index of PAGE_INDICES) {
    const centre = index * (Number.isFinite(height) && height > 1 ? height : 1);
    near(evaluateCurve(buildScrimCurve(index, height), centre), 0, `scrim must be 0 at centre (h=${height}, i=${index})`);
    near(evaluateCurve(buildScaleCurve(index, height, true), centre), 1, `scale must be 1 at centre (h=${height}, i=${index})`);
    near(evaluateCurve(buildChromeCurve(index, height), centre), 1, `chrome must be 1 at centre (h=${height}, i=${index})`);
  }
}

{
  const height = 820;
  const index = 4;
  const centre = index * height;
  const symmetricBuilders = curveBuilders.filter(([name]) => name !== 'scrim');
  check(symmetricBuilders.length === curveBuilders.length - 1, 'exactly one builder (scrim) may be asymmetric');
  for (const delta of [1, 37, height / 4, height / 2, height * 0.9, height, height * 3]) {
    for (const [name, build] of symmetricBuilders) {
      const curve = build(index, height);
      near(
        evaluateCurve(curve, centre - delta),
        evaluateCurve(curve, centre + delta),
        `${name}: must be symmetric about centre at delta=${delta}`,
      );
    }
  }
}

{
  const height = 820;
  const index = 3;
  const centre = index * height;
  for (const far of [height * 1.5, height * 10, height * 1000]) {
    near(evaluateCurve(buildScrimCurve(index, height), centre + far), RUNWAY_PAGE_SCRIM_MAX_OPACITY, 'scrim must clamp to the departure peak');
    near(
      evaluateCurve(buildScrimCurve(index, height), centre - far),
      RUNWAY_PAGE_SCRIM_MAX_OPACITY * SCRIM_INCOMING_RATIO,
      'scrim must clamp to the (lighter) approach peak',
    );
    near(evaluateCurve(buildScaleCurve(index, height, true), centre + far), RUNWAY_PAGE_SCALE_MIN, 'scale must clamp to min');
    near(evaluateCurve(buildChromeCurve(index, height), centre + far), 0, 'chrome must clamp to 0');
  }
}

{
  const height = 820;
  const index = 2;
  const centre = index * height;
  for (let step = -2 * height; step <= 2 * height; step += height / 64) {
    const at = centre + step;
    const scrim = evaluateCurve(buildScrimCurve(index, height), at);
    const scale = evaluateCurve(buildScaleCurve(index, height, true), at);
    const chrome = evaluateCurve(buildChromeCurve(index, height), at);
    check(scrim >= 0 && scrim <= 1, `scrim out of [0,1] at offset ${at}: ${scrim}`);
    check(chrome >= 0 && chrome <= 1, `chrome out of [0,1] at offset ${at}: ${chrome}`);
    check(scale >= RUNWAY_PAGE_SCALE_MIN && scale <= 1, `scale out of range at offset ${at}: ${scale}`);
  }
}

{
  const height = 820;
  const index = 1;
  const centre = index * height;
  check(RUNWAY_PAGE_SCRIM_MAX_OPACITY === 0, 'Runway must not apply a media scrim during swipes');
  for (const delta of [-height, -height / 2, 0, height / 2, height]) {
    near(evaluateCurve(buildScrimCurve(index, height), centre + delta), 0, 'scrim must stay transparent throughout a swipe');
  }
}

{
  const height = 820;
  const index = 6;
  const centre = index * height;
  check(CHROME_FADE_END_RATIO < 0.5, 'chrome must finish fading before the pages are halfway');
  near(evaluateCurve(buildChromeCurve(index, height), centre + height * CHROME_FADE_END_RATIO), 0, 'chrome must reach 0 at its fade end');
  check(
    evaluateCurve(buildChromeCurve(index, height), centre + height / 2) === 0,
    'chrome must already be gone at the halfway point',
  );
  near(
    evaluateCurve(buildScrimCurve(index, height), centre + height / 2),
    0,
    'chrome fade must not darken the media at the halfway point',
  );
}

{
  const height = 820;
  const index = 5;
  const centre = index * height;
  const reduced = buildScaleCurve(index, height, false);
  for (const delta of [0, height / 3, height, height * 4]) {
    near(evaluateCurve(reduced, centre + delta), 1, `reduced-motion scale must stay 1 at delta=${delta}`);
  }
  check(
    evaluateCurve(buildScrimCurve(index, height), centre + height) === 0,
    'scrim must remain disabled under Reduce Motion',
  );
}

{
  const height = 844.6666564941406;
  for (const index of PAGE_INDICES) {
    const curve = buildScrimCurve(index, height);
    near(curve.inputRange[2], index * height, `scrim centre must equal pageHeight * index (index=${index})`, 1e-6);
  }
}

{
  const height = 820;
  const index = 7;
  const centre = index * height;
  const scrim = buildScrimCurve(index, height);

  check(RUNWAY_PAGE_SCRIM_MAX_OPACITY === 0, 'Runway must not apply a media scrim during swipes');

  for (const delta of [height / 8, height / 4, height / 2, height * 0.75, height, height * 2]) {
    const arriving = evaluateCurve(scrim, centre - delta);
    const leaving = evaluateCurve(scrim, centre + delta);
    near(arriving, 0, `approaching media must stay un-veiled at delta=${delta}`);
    near(leaving, 0, `departing media must stay un-veiled at delta=${delta}`);
  }

  near(evaluateCurve(scrim, centre), 0, 'settled media must stay un-veiled');
}

{
  const carousel = fs.readFileSync(
    path.join(projectRoot, 'src', 'features', 'feed', 'components', 'FeedMediaCarousel.tsx'),
    'utf8',
  );
  const item = fs.readFileSync(
    path.join(projectRoot, 'src', 'features', 'feed', 'components', 'RunwayFeedItem.tsx'),
    'utf8',
  );
  check(/chromeOpacity\?\s*:\s*Animated\.AnimatedInterpolation/.test(carousel), 'carousel must accept the page chrome fade');
  check(/opacity:\s*chromeOpacity/.test(carousel), 'carousel dot row must bind the chrome fade to its opacity');
  check(/chromeOpacity=\{chromeOpacity\}/.test(item), 'page must hand its chrome fade to the carousel');
}

if (failures.length) {
  console.error('Runway transit curve tests failed:');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log('Runway transit curve tests passed.');
