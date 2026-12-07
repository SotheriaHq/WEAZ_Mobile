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
    if (request.startsWith('@/')) {
      return loadTsModule(path.join(projectRoot, request.slice(2) + '.ts'));
    }
    if (request.startsWith('.')) {
      return loadTsModule(path.join(path.dirname(resolvedPath), request + '.ts'));
    }
    return require(request);
  };
  const evaluate = new Function('exports', 'require', 'module', '__filename', '__dirname', transpiled.outputText);
  evaluate(moduleShim.exports, localRequire, moduleShim, resolvedPath, path.dirname(resolvedPath));
  return moduleShim.exports;
}

const strategyPath = path.join(projectRoot, 'src', 'components', 'media', 'aspectAwareMediaStrategy.ts');
const moduleShim = { exports: loadTsModule(strategyPath) };

const {
  getContainerAspectBucket,
  getImageAspectClass,
  resolveMediaStrategy,
} = moduleShim.exports;
const {
  RUNWAY_FILL_MAX_ASPECT,
  RUNWAY_SAFE_COVER_CROP_TOLERANCE,
  resolveRunwayMediaStrategy,
  shouldRunwayMediaFill,
} = loadTsModule(path.join(projectRoot, 'src', 'features', 'feed', 'media', 'runwayMediaStrategy.ts'));
const {
  buildFeedImageCacheKey,
  resolveFeedImageSourcePolicy,
} = loadTsModule(path.join(projectRoot, 'src', 'features', 'feed', 'media', 'feedImageSourcePolicy.ts'));

const bucketAspects = {
  'ultra-tall': 0.4,
  tall: 0.5,
  'standard-tall': 0.6,
  'near-square-portrait': 0.75,
  'square-ish': 1,
  'near-square-landscape': 1.3,
  wide: 1.7,
  'ultra-wide': 2.1,
};

const imageAspects = {
  'ultra-portrait': 0.4,
  portrait: 0.7,
  square: 1,
  landscape: 1.4,
  'ultra-wide': 2,
};

const matrix = {
  'ultra-portrait': {
    'ultra-tall': 'edge',
    tall: 'edge',
    'standard-tall': 'letter-solid',
    'near-square-portrait': 'letter-solid',
    'square-ish': 'letter-solid',
    'near-square-landscape': 'letter-solid',
    wide: 'letter-solid',
    'ultra-wide': 'letter-solid',
  },
  portrait: {
    'ultra-tall': 'letter-solid',
    tall: 'letter-solid',
    'standard-tall': 'edge',
    'near-square-portrait': 'edge',
    'square-ish': 'letter-solid',
    'near-square-landscape': 'letter-solid',
    wide: 'letter-solid',
    'ultra-wide': 'letter-solid',
  },
  square: {
    'ultra-tall': 'letter-soft',
    tall: 'letter-soft',
    'standard-tall': 'letter-soft',
    'near-square-portrait': 'edge',
    'square-ish': 'edge',
    'near-square-landscape': 'edge',
    wide: 'letter-soft',
    'ultra-wide': 'letter-soft',
  },
  landscape: {
    'ultra-tall': 'letter-blur',
    tall: 'letter-blur',
    'standard-tall': 'letter-blur',
    'near-square-portrait': 'letter-blur',
    'square-ish': 'letter-blur',
    'near-square-landscape': 'edge',
    wide: 'edge',
    'ultra-wide': 'letter-blur',
  },
  'ultra-wide': {
    'ultra-tall': 'letter-blur',
    tall: 'letter-blur',
    'standard-tall': 'letter-blur',
    'near-square-portrait': 'letter-blur',
    'square-ish': 'letter-blur',
    'near-square-landscape': 'letter-blur',
    wide: 'edge',
    'ultra-wide': 'edge',
  },
};

const failures = [];

function check(name, actual, expected) {
  if (actual !== expected) {
    failures.push(`${name}: expected ${expected}, received ${actual}`);
  }
}

for (const [bucket, aspect] of Object.entries(bucketAspects)) {
  check(`bucket ${bucket}`, getContainerAspectBucket(aspect), bucket);
}

for (const [imageClass, aspect] of Object.entries(imageAspects)) {
  check(`image class ${imageClass}`, getImageAspectClass(aspect), imageClass);
}

for (const [imageClass, byBucket] of Object.entries(matrix)) {
  for (const [bucket, expected] of Object.entries(byBucket)) {
    const containerAspect = bucketAspects[bucket];
    const imageAspect = imageAspects[imageClass];
    const actual = resolveMediaStrategy({
      containerWidth: containerAspect * 1000,
      containerHeight: 1000,
      imageAspectRatio: imageAspect,
    });
    check(`${imageClass} in ${bucket}`, actual, expected);
  }
}

check(
  'unknown image aspect with known container',
  resolveMediaStrategy({ containerWidth: 400, containerHeight: 600 }),
  'letter-solid',
);
check(
  'invalid image dimensions with known container',
  resolveMediaStrategy({ containerWidth: 400, containerHeight: 600, imageWidth: 0, imageHeight: 800 }),
  'letter-solid',
);
check(
  'missing all dimensions',
  resolveMediaStrategy({ containerWidth: 0, containerHeight: 0 }),
  'letter-solid',
);
check(
  'known portrait image before container is measured stays immersive',
  resolveMediaStrategy({ containerWidth: 0, containerHeight: 0, imageAspectRatio: 0.7 }),
  'edge',
);
check(
  'viewer: snug portrait is contained, not cover-fit',
  resolveMediaStrategy({ containerWidth: 400, containerHeight: 800, imageAspectRatio: 0.56, allowCrop: false }),
  'letter-solid',
);
check(
  'viewer: portrait before container measurement is contained, not cover-fit',
  resolveMediaStrategy({ containerWidth: 0, containerHeight: 0, imageAspectRatio: 0.7, allowCrop: false }),
  'letter-solid',
);
check(
  'default (allowCrop) still cover-fits the same snug portrait',
  resolveMediaStrategy({ containerWidth: 400, containerHeight: 800, imageAspectRatio: 0.56 }),
  'edge',
);

const squareRunway = resolveMediaStrategy({ containerWidth: 500, containerHeight: 1000, imageAspectRatio: 1 });
const landscapeRunway = resolveMediaStrategy({ containerWidth: 500, containerHeight: 1000, imageAspectRatio: 1.4 });
check('square media in a tall runway container uses the subtle ambient', squareRunway, 'letter-soft');
check('landscape media in a tall runway container uses the stronger ambient', landscapeRunway, 'letter-blur');
if (squareRunway === landscapeRunway) {
  failures.push('square and landscape must not share the same strategy value');
}
check(
  'override strategy',
  resolveMediaStrategy({
    containerWidth: 400,
    containerHeight: 600,
    imageAspectRatio: 2,
    override: 'letter-solid',
  }),
  'letter-solid',
);

const unknownRunway = resolveRunwayMediaStrategy({ viewportWidth: 400, viewportHeight: 800 });
check('runway unknown stays unknown', unknownRunway.imageClass, 'unknown');
check('runway unknown uses safe matte', unknownRunway.strategy, 'letter-solid');
check('runway unknown has no fake aspect', unknownRunway.imageAspectRatio, null);

const safePortraitRunway = resolveRunwayMediaStrategy({
  viewportWidth: 400,
  viewportHeight: 800,
  imageAspectRatio: 0.55,
});
check('runway portrait within crop tolerance uses edge', safePortraitRunway.strategy, 'edge');
if (safePortraitRunway.coverCropFraction > RUNWAY_SAFE_COVER_CROP_TOLERANCE) {
  failures.push('runway edge strategy exceeded the safe crop tolerance');
}

const nearSquarePortraitRunway = resolveRunwayMediaStrategy({
  viewportWidth: 400,
  viewportHeight: 800,
  imageAspectRatio: 0.75, // 3:4 — "favours square", must stay whole
});
const tallPortraitRunway = resolveRunwayMediaStrategy({
  viewportWidth: 400,
  viewportHeight: 800,
  imageAspectRatio: 2 / 3, // 0.667 — a vertical shot, must fill
});
const tallPhonePortraitRunway = resolveRunwayMediaStrategy({
  viewportWidth: 450,
  viewportHeight: 1000,
  imageAspectRatio: 9 / 16,
});
const squareSpecificRunway = resolveRunwayMediaStrategy({
  viewportWidth: 400,
  viewportHeight: 800,
  imageAspectRatio: 1,
});
const landscapeSpecificRunway = resolveRunwayMediaStrategy({
  viewportWidth: 400,
  viewportHeight: 800,
  imageAspectRatio: 1.4,
});
check('runway 3:4 pads rather than crops', nearSquarePortraitRunway.strategy, 'letter-solid');
check('runway 2:3 fills the stage', tallPortraitRunway.strategy, 'edge');
check('runway 9:16 on a 20:9 phone stays immersive', tallPhonePortraitRunway.strategy, 'edge');
check('runway square uses the solid black matte', squareSpecificRunway.strategy, 'letter-solid');
check('runway landscape uses the solid black matte', landscapeSpecificRunway.strategy, 'letter-solid');

const cliffLow = resolveRunwayMediaStrategy({
  viewportWidth: 411,
  viewportHeight: 937,
  imageAspectRatio: 0.5235,
});
const cliffHigh = resolveRunwayMediaStrategy({
  viewportWidth: 411,
  viewportHeight: 937,
  imageAspectRatio: 0.5625,
});
check('runway neighbouring tall shots agree (low)', cliffLow.strategy, 'edge');
check('runway neighbouring tall shots agree (high)', cliffHigh.strategy, 'edge');

for (const aspect of [9 / 16, 2 / 3, 0.75, 1, 1.4]) {
  const measured = resolveRunwayMediaStrategy({
    viewportWidth: 411,
    viewportHeight: 937,
    imageAspectRatio: aspect,
  }).strategy;
  const unmeasured = resolveRunwayMediaStrategy({ imageAspectRatio: aspect }).strategy;
  if (measured !== unmeasured) {
    failures.push(
      `runway aspect ${aspect} re-fits after measurement (${unmeasured} → ${measured})`,
    );
  }
  const expectedFill = shouldRunwayMediaFill(aspect);
  if ((measured === 'edge') !== expectedFill) {
    failures.push(`runway aspect ${aspect} disagrees with shouldRunwayMediaFill`);
  }
}

if (!(RUNWAY_FILL_MAX_ASPECT > 2 / 3 && RUNWAY_FILL_MAX_ASPECT <= 0.75)) {
  failures.push(
    'RUNWAY_FILL_MAX_ASPECT must keep 2:3 filling and 3:4 padded; the web twin ' +
      'fthreadly/src/components/runway/runwayMediaFit.ts must carry the same value',
  );
}

for (const [label, result] of [
  ['near-square portrait', nearSquarePortraitRunway],
  ['square', squareSpecificRunway],
  ['landscape', landscapeSpecificRunway],
]) {
  if (result.strategy === 'letter-blur' || result.strategy === 'letter-soft') {
    failures.push(`runway ${label} must never use a blurred/soft ambient backdrop`);
  }
}

const progressiveSources = resolveFeedImageSourcePolicy({
  displayUrl: 'https://cdn.threadly.test/look-detail.webp',
  previewUrl: 'https://cdn.threadly.test/look-card.webp',
  thumbnailUrl: 'https://cdn.threadly.test/look-thumb.webp',
});
check('feed source starts at the detail tier', progressiveSources.initialUrl, 'https://cdn.threadly.test/look-detail.webp');
check('feed source reports the detail tier', progressiveSources.initialTier, 'detail');
check('feed source detail target equals the initial url', progressiveSources.detailUrl, 'https://cdn.threadly.test/look-detail.webp');
check('feed source uses the CARD tier as placeholder', progressiveSources.placeholderUrl, 'https://cdn.threadly.test/look-card.webp');
check(
  'feed source falls back to the thumbnail placeholder without a preview',
  resolveFeedImageSourcePolicy({
    displayUrl: 'https://cdn.threadly.test/look-detail.webp',
    previewUrl: null,
    thumbnailUrl: 'https://cdn.threadly.test/look-thumb.webp',
  }).placeholderUrl,
  'https://cdn.threadly.test/look-thumb.webp',
);
check('feed source must not re-introduce a per-activation upgrade', progressiveSources.hasDetailUpgrade, false);

const previewOnlySources = resolveFeedImageSourcePolicy({
  displayUrl: null,
  previewUrl: 'https://cdn.threadly.test/look-card.webp',
  thumbnailUrl: 'https://cdn.threadly.test/look-thumb.webp',
});
check('preview-only source starts at the preview tier', previewOnlySources.initialUrl, 'https://cdn.threadly.test/look-card.webp');
check('preview-only source reports the preview tier', previewOnlySources.initialTier, 'preview');
check('preview-only source falls back to the thumbnail placeholder', previewOnlySources.placeholderUrl, 'https://cdn.threadly.test/look-thumb.webp');
check('preview-only source has no upgrade', previewOnlySources.hasDetailUpgrade, false);

const thumbnailOnlySources = resolveFeedImageSourcePolicy({
  displayUrl: '   ',
  previewUrl: null,
  thumbnailUrl: 'https://cdn.threadly.test/look-thumb.webp',
});
check('blank display url is treated as absent', thumbnailOnlySources.initialUrl, 'https://cdn.threadly.test/look-thumb.webp');
check('thumbnail-only source reports the thumbnail tier', thumbnailOnlySources.initialTier, 'thumbnail');
check('thumbnail-only source has no duplicate placeholder', thumbnailOnlySources.placeholderUrl, null);

const singleTierSources = resolveFeedImageSourcePolicy({
  displayUrl: 'https://cdn.threadly.test/look-detail.webp',
  previewUrl: 'https://cdn.threadly.test/look-detail.webp',
  thumbnailUrl: null,
});
check('placeholder must not repeat the initial url', singleTierSources.placeholderUrl, null);
check(
  'signed URL query does not fragment cache key',
  buildFeedImageCacheKey({
    url: 'https://cdn.threadly.test/look-card.webp?X-Amz-Signature=one',
    tier: 'preview',
  }),
  'runway:preview:https://cdn.threadly.test/look-card.webp',
);

if (failures.length > 0) {
  console.error('Aspect-aware media strategy contract failed:');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('Aspect-aware media strategy contract passed.');
