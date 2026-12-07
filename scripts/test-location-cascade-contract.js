const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

function loadTsModule(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', transpiled)(
    module,
    module.exports,
    require,
  );
  return module.exports;
}

const projectRoot = path.join(__dirname, '..');
const mobileRegionsPath = path.join(projectRoot, 'src', 'data', 'countryRegions.ts');
const webRegionsPath = path.join(
  projectRoot,
  '..',
  'fthreadly',
  'src',
  'data',
  'countryRegions.ts',
);

const mobileRegions = loadTsModule(mobileRegionsPath);

assert.strictEqual(
  mobileRegions.getOfflineRegions('Nigeria').length,
  37,
  'Nigeria must resolve to 36 states + the Federal Capital Territory',
);
assert.ok(
  mobileRegions.getOfflineRegions('Nigeria').includes('Lagos'),
  'Nigeria regions must include Lagos',
);
assert.strictEqual(
  mobileRegions.getOfflineRegions(
    'United Kingdom of Great Britain and Northern Ireland',
  ).length,
  4,
  'the long-form UK name must resolve to the same four nations as "United Kingdom"',
);
assert.strictEqual(
  mobileRegions.getOfflineRegions(undefined, 'GH').length,
  16,
  'Ghana must resolve to its 16 post-2019 regions from the ISO2 alone',
);
assert.deepStrictEqual(
  mobileRegions.getOfflineRegions('Atlantis'),
  [],
  'an unknown country must return an empty list, not throw and not guess',
);

const serviceSource = fs.readFileSync(
  path.join(projectRoot, 'src', 'services', 'locationService.ts'),
  'utf8',
);
for (const endpoint of ['/locations/countries', '/locations/states', '/locations/cities']) {
  assert.ok(serviceSource.includes(endpoint), `the location service must call ${endpoint}`);
}
assert.ok(
  !/https?:\/\/[^'"`\s]*(countriesnow\.space|restcountries\.com|flagcdn\.com)/.test(serviceSource),
  'the location service must not call third-party location services from the device',
);
assert.ok(
  serviceSource.includes('getOfflineRegions'),
  'getStates must fall back to bundled regions; returning [] renders a disabled dropdown',
);

const fieldsSource = fs.readFileSync(
  path.join(projectRoot, 'components', 'forms', 'LocationCascadeFields.tsx'),
  'utf8',
);
assert.ok(
  fieldsSource.includes('City / LGA'),
  'the city field must name the Local Government Area too — it is the same level under two names',
);

if (!fs.existsSync(webRegionsPath)) {
  console.log(
    'location cascade contract: SKIPPED the cross-repo half — fthreadly is not checked out beside this repo.',
  );
  console.log('location cascade contract passed (mobile-only assertions)');
  process.exit(0);
}

const webRegions = loadTsModule(webRegionsPath);

const mobileCodes = Object.keys(mobileRegions.OFFLINE_COUNTRY_REGIONS).sort();
const webCodes = Object.keys(webRegions.OFFLINE_COUNTRY_REGIONS).sort();
assert.deepStrictEqual(
  mobileCodes,
  webCodes,
  'the two repos cover different countries offline — one surface can complete a form the other cannot',
);

for (const code of mobileCodes) {
  assert.deepStrictEqual(
    mobileRegions.OFFLINE_COUNTRY_REGIONS[code],
    webRegions.OFFLINE_COUNTRY_REGIONS[code],
    `offline regions for ${code} differ between mobile and web`,
  );
}

for (const name of [
  'Nigeria',
  'Ghana',
  'Kenya',
  'South Africa',
  'United Kingdom',
  'United Kingdom of Great Britain and Northern Ireland',
  'United States',
  'Canada',
  'Atlantis',
]) {
  assert.deepStrictEqual(
    mobileRegions.getOfflineRegions(name),
    webRegions.getOfflineRegions(name),
    `"${name}" resolves to different regions on mobile and web`,
  );
}

console.log(
  `location cascade contract passed (${mobileCodes.length} countries agree across both repos)`,
);
