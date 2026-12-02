const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// 1. NativeIslandBottomNav removes Android elevation shadow artifact on transparent navWrap
//    and enables calibrated optical frost blur on refracting shopper tabs.
const islandSource = read('components/navigation/NativeIslandBottomNav.tsx');
assert.match(
  islandSource,
  /elevation:\s*Platform\.OS === 'android'\s*\?\s*0\s*:\s*20/,
  'Android navWrap must use elevation 0 so Android never paints an opaque/grey outline shadow behind translucent Island glass.',
);
assert.match(
  islandSource,
  /blurRadius=\{lensTarget\s*\?\s*4\s*:\s*undefined\}/,
  'Refracting shopper Island applies light 4dp optical frost while lightweight Studio/low-end fallback keeps 0 blur.',
);

// 2. Every screen inside app/(tabs) must declare explicit `edges=` on every <SafeAreaView>
//    so React Native SafeAreaView never adds a default opaque bottom inset behind the floating Island.
const tabFilesToCheck = [
  'app/(tabs)/me.tsx',
  'app/(tabs)/charts.tsx',
  'app/(tabs)/inbox.tsx',
  'app/(tabs)/create.tsx',
  'app/(tabs)/me-edit.tsx',
  'app/(tabs)/catalog/index.tsx',
  'app/(tabs)/catalog/edit-profile.tsx',
  'app/(tabs)/catalog/create-collection.tsx',
  'app/(tabs)/catalog/create-design/composer.tsx',
  'app/(tabs)/catalog/create-design/preview.tsx',
  'app/(tabs)/studio/webview.tsx',
  'app/(tabs)/studio/staff.tsx',
  'app/(tabs)/studio/finance.tsx',
  'app/(tabs)/studio/resolve-alias.tsx',
];

for (const rel of tabFilesToCheck) {
  const src = read(rel);
  const openingTags = src.match(/<SafeAreaView\b[\s\S]*?>/g) || [];
  assert.ok(openingTags.length > 0, `${rel} expected at least one <SafeAreaView>`);
  for (const tag of openingTags) {
    assert.match(
      tag,
      /\bedges=/,
      `${rel} contains <SafeAreaView> without explicit edges={['top']} or edges={[]}: ${tag}`,
    );
    assert.doesNotMatch(
      tag,
      /\bedges=\{\[\s*['"]top['"][\s\S]*['"]bottom['"]/,
      `${rel} must not include bottom edge on <SafeAreaView> inside (tabs): ${tag}`,
    );
  }
}

console.log('PASS test-island-layering-contract: Android navWrap elevation=0, refracting frost blur, and explicit (tabs) SafeAreaView edges verified.');
