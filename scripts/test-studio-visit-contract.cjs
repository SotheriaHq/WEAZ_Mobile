const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function loadVisit() {
  const mod = { exports: {} };
  const js = ts.transpileModule(read('src/features/studio/studioVisit.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInThisContext(`(function(module,exports){${js}\n})`)(mod, mod.exports);
  return mod.exports;
}

{
  const visit = loadVisit();
  visit.noteStudioPathChange('/inbox', '/studio/webview', 'studio');
  assert.equal(visit.readStudioOrigin(), '/inbox', 'Back leaves studio for the screen it was opened from');
  visit.noteStudioPathChange('/studio/webview', '/studio/finance', 'studio');
  assert.equal(visit.readStudioOrigin(), '/inbox', 'moving inside studio keeps the origin');
  visit.noteStudioPathChange('/studio/finance', '/settings', 'studio');
  visit.noteStudioPathChange('/settings', '/studio/webview', 'studio');
  assert.equal(visit.readStudioOrigin(), '/inbox', 'a screen stacked over studio does not restart the visit');
  visit.noteStudioPathChange('/studio/webview', '/market', 'market');
  visit.noteStudioPathChange('/market', '/studio/webview', 'studio');
  assert.equal(visit.readStudioOrigin(), '/market', 'a new visit records a new origin');
}

{
  const visit = loadVisit();
  for (const ignored of [null, '/', '/login']) {
    visit.noteStudioPathChange(ignored, '/studio/webview', 'studio');
    assert.equal(visit.readStudioOrigin(), null, `${ignored} is not somewhere to go back to`);
    visit.noteStudioPathChange('/studio/webview', '/me', 'me');
  }
}

{
  const visit = loadVisit();
  assert.deepEqual(visit.readStudioWebPosition({ idx: 3, overlay: true }), { index: 3, overlay: true });
  assert.equal(visit.readStudioWebPosition({}), null);
  assert.equal(visit.readStudioWebPosition({ idx: Number.NaN }), null);
  const at = (index, overlay = false) => ({ index, overlay });
  assert.equal(visit.resolveStudioBackStep(at(4), 2, true), 'page', 'steps through studio history first');
  assert.equal(visit.resolveStudioBackStep(at(2), 2, true), 'leave', 'the start of the visit leaves studio');
  assert.equal(visit.resolveStudioBackStep(at(2, true), 2, true), 'page', 'an open overlay closes first');
  assert.equal(visit.resolveStudioBackStep(at(4), 2, false), 'leave', 'a page with no history never traps Back');
}

console.log('studio visit contract: ok');

{
  const mod = { exports: {} };
  const js = ts.transpileModule(read('src/features/studio/storeVerificationHeader.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInThisContext(`(function(module,exports){${js}\n})`)(mod, mod.exports);
  const { getStoreVerificationHeader } = mod.exports;
  const neutral = { label: 'Verification', accessibilityLabel: 'View brand verification', verified: false, active: false };
  assert.deepEqual(getStoreVerificationHeader(null, 'brand-a'), neutral);
  assert.deepEqual(getStoreVerificationHeader({ scope: 'brand-a', status: 'unknown' }, 'brand-a'), neutral);
  assert.equal(getStoreVerificationHeader({ scope: 'brand-a', status: 'PHYSICAL_PENDING' }, 'brand-a').label, 'Pending visit');
  assert.equal(getStoreVerificationHeader({ scope: 'brand-a', status: 'APPROVED' }, 'brand-a').verified, true);
  assert.deepEqual(getStoreVerificationHeader({ scope: 'brand-a', status: 'APPROVED' }, 'brand-b'), neutral);
  const shell = read('app/(tabs)/studio/webview.tsx');
  assert.match(shell, /resolvedRouteKey === 'store' \? \(\s*<Pressable/);
  assert.match(shell, /onPress=\{\(\) => navigateStudioInPlace\('verification'\)\}/);
  assert.equal(getStoreVerificationHeader({ scope: 'brand-a', status: 'PENDING' }, 'brand-a').label, 'Pending review');
  assert.equal(getStoreVerificationHeader({ scope: 'brand-a', status: 'CANCELLED' }, 'brand-a').label, 'Cancelled');
  assert.match(shell, /trustedOrigins\.has\(source\.origin\).*\/studio\/verification/);
  const routes = read('src/features/studio/studioRoutes.ts');
  assert.match(routes, /normalized === '\/studio\/verification\/submitted'\) return 'verification'/);
  assert.match(shell, /dataset\.nativeStoreVerification = 'true'/);
}
