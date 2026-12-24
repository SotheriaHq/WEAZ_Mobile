const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createScriptRequire } = require('./helpers/mobile-script-require');

const repoRoot = path.resolve(__dirname, '..');
const scriptRequire = createScriptRequire({ repoRoot, mocks: {} });
const leadTime = scriptRequire('@/src/utils/customOrderLeadTime');

assert.equal(leadTime.getCustomOrderLeadTimeMaxDays('1-2'), 2);
assert.equal(leadTime.getCustomOrderLeadTimeMaxDays('2-4'), 4);
assert.equal(leadTime.getCustomOrderLeadTimeMaxDays('4-7'), 7);
assert.equal(leadTime.getCustomOrderLeadTimeMaxDays('30-plus'), 7);
assert.equal(leadTime.getCustomOrderLeadTimeMaxDays(''), null);
assert.equal(leadTime.getCustomOrderLeadTimeMaxDays(null), null);
assert.equal(leadTime.getCustomOrderLeadTimeMaxDays('soon'), null);

assert.equal(
  leadTime.readCustomOrderLeadTime({ shippingRules: { customOrderSettings: { leadTime: ' 2-4 ' } } }),
  '2-4',
);
assert.equal(leadTime.readCustomOrderLeadTime({ shippingRules: {} }), null);
assert.equal(leadTime.readCustomOrderLeadTime(null), null);

assert.match(leadTime.productionLeadCapMessage(4, '2-4'), /2-4 days\. Use 4 days or fewer\./);

const provider = fs.readFileSync(
  path.join(repoRoot, 'src/features/design-editor/DesignEditorProvider.tsx'),
  'utf8',
);
assert.match(provider, /apiClient\s*\.get\('\/store\/policies'\)/);
assert.match(provider, /productionLeadCap \?\? DEFAULT_PRODUCTION_LEAD_DAYS/);
assert.match(provider, /productionLeadDays > productionLeadCap/);

const composer = fs.readFileSync(
  path.join(repoRoot, 'app/(tabs)/catalog/create-design/composer.tsx'),
  'utf8',
);
assert.match(composer, /Number\(form\.productionLeadDays\) > productionLeadCap/);
assert.match(composer, /placeholder=\{String\(productionLeadCap \?\? 7\)\}/);

console.log('custom-order lead time cap: ok');

assert.deepEqual(JSON.parse(JSON.stringify(leadTime.readStoreCustomOrderCapabilities(null))), { customOrdersAllowed: true, rushAllowed: true });
assert.deepEqual(JSON.parse(JSON.stringify(leadTime.readStoreCustomOrderCapabilities({ shippingRules: { customOrderSettings: { customOrdersEnabled: false, rushSupported: true } } }))), { customOrdersAllowed: false, rushAllowed: false });
assert.deepEqual(JSON.parse(JSON.stringify(leadTime.readStoreCustomOrderCapabilities({ shippingRules: { customOrderSettings: { customOrdersEnabled: true, rushSupported: false } } }))), { customOrdersAllowed: true, rushAllowed: false });
assert.match(provider, /storeCustomOrdersAllowed !== true/);
assert.match(provider, /key === 'rushEnabled' && value === true && storeRushAllowed !== true/);
assert.match(provider, /customOrderConfiguration: storeCustomOrdersAllowed === true \? customOrderConfiguration : undefined/);
assert.match(composer, /disabled=\{storeCustomOrdersAllowed !== true \|\| \(storeRushAllowed !== true && !form\.rushEnabled\)\}/);
console.log('store custom-order capability authority: ok');
