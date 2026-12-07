const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createScriptRequire } = require('./helpers/mobile-script-require');

const repoRoot = path.resolve(__dirname, '..');
const scriptRequire = createScriptRequire({ repoRoot, mocks: {} });
const rules = scriptRequire('@/src/features/design-editor/designCreationRules');

assert.equal(rules.RUSH_FEE_CAP_RATIO, 0.7);
assert.equal(
  rules.getRushFeeCap({ baseProductionCharge: '5000', fabricCostPerYard: '2500', outputYards: ['4'] }),
  10500,
);
assert.equal(
  rules.getRushFeeCap({ baseProductionCharge: '5000', fabricCostPerYard: '2500', outputYards: ['4', 6, '2.5'] }),
  14000,
);
assert.equal(
  rules.getRushFeeCap({ baseProductionCharge: '1001', fabricCostPerYard: '0', outputYards: ['4'] }),
  700,
);
assert.equal(rules.getRushFeeCap({ baseProductionCharge: '', fabricCostPerYard: '2500', outputYards: ['4'] }), null);
assert.equal(rules.getRushFeeCap({ baseProductionCharge: '0', fabricCostPerYard: '0', outputYards: ['4'] }), null);

assert.equal(rules.formatNaira(10500), '₦10,500');
assert.equal(rules.formatNaira(1234567), '₦1,234,567');

assert.equal(rules.blankZeroAmount(0), '');
assert.equal(rules.blankZeroAmount('0'), '');
assert.equal(rules.blankZeroAmount('0.00'), '');
assert.equal(rules.blankZeroAmount(null), '');
assert.equal(rules.blankZeroAmount('2500'), '2500');

const composer = fs.readFileSync(path.join(repoRoot, 'app', '(tabs)', 'catalog', 'create-design', 'composer.tsx'), 'utf8');
const provider = fs.readFileSync(path.join(repoRoot, 'src', 'features', 'design-editor', 'DesignEditorProvider.tsx'), 'utf8');

assert.match(composer, /rushFee = `Max \$\{formatNaira\(rushFeeCap\)\}`/, 'Composer shows the cap inline on the rush fee field');
assert.match(composer, /if \(customOrderFieldErrors\.rushFee \|\| customOrderFieldErrors\.rushTime\)/, 'Rush errors block Preview');
assert.doesNotMatch(composer, /delivery\?\.includes\('min'\)/, 'Delivery errors are structured, not matched on message text');
assert.match(provider, /getCustomOrderRushValidationMessage\(form, rushFeeCap\)/, 'Provider checks the cap before saving');
assert.match(provider, /rushFee > rushFeeCap/, 'Provider rejects a rush fee above the cap');
assert.match(provider, /rushEnabled: Boolean\(activeCustomConfiguration\.rushEnabled\)/, 'Rush terms are restored on edit');
assert.match(provider, /baseProductionCharge: blankZeroAmount\(/, 'Zero base charge shows the placeholder');

console.log('Rush fee cap: client mirrors the server 70% guardrail, inline and before Preview.');
