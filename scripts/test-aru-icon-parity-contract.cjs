const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const mobileRoot = path.resolve(__dirname, '..');
const mobileIconsDir = path.join(mobileRoot, 'src', 'icons');
const mobileDefsDir = path.join(mobileIconsDir, 'definitions');
const mobileRenderer = path.join(mobileRoot, 'components', 'icons', 'AruIcon.tsx');

assert.ok(fs.existsSync(path.join(mobileIconsDir, 'aruIconTypes.ts')), 'Mobile aruIconTypes.ts missing');
assert.ok(fs.existsSync(path.join(mobileIconsDir, 'sharedGradients.ts')), 'Mobile sharedGradients.ts missing');
assert.ok(fs.existsSync(path.join(mobileIconsDir, 'aruIconRegistry.ts')), 'Mobile aruIconRegistry.ts missing');
assert.ok(fs.existsSync(mobileRenderer), 'Mobile components/icons/AruIcon.tsx missing');

const mobileDefs = fs.readdirSync(mobileDefsDir).filter((f) => f.endsWith('.ts')).sort();
assert.strictEqual(mobileDefs.length, 40, `Expected exactly 40 mobile icon definitions, got ${mobileDefs.length}`);

const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const seenNames = new Set();
let totalBytes = 0;

for (const file of mobileDefs) {
  const src = fs.readFileSync(path.join(mobileDefsDir, file), 'utf8');
  totalBytes += Buffer.byteLength(src, 'utf8');
  assert.ok(!emojiRe.test(src), `Emoji literal forbidden inside ${file}`);
  assert.ok(!/['"]#[0-9a-fA-F]{3,8}['"]/.test(src), `Hardcoded hex forbidden inside ${file}; use iconColorPrimitives`);
  assert.ok(/viewBox":\s*"0 0 120 120"|viewBox:\s*'0 0 120 120'/.test(src), `${file} must use viewBox 0 0 120 120`);
  const nameMatch = src.match(/name:\s*'([^']+)'|"name":\s*"([^"]+)"/);
  const iconName = nameMatch?.[1] ?? nameMatch?.[2];
  assert.ok(iconName, `${file} missing name`);
  assert.ok(!seenNames.has(iconName), `Duplicate mobile icon definition: ${iconName}`);
  seenNames.add(iconName);
}

const rendererSrc = fs.readFileSync(mobileRenderer, 'utf8');
assert.ok(/react-native-svg/.test(rendererSrc), 'Mobile renderer must use existing react-native-svg dependency');
assert.ok(!/Animated\.loop|requestAnimationFrame/.test(rendererSrc), 'Mobile renderer must not run continuous animations');

// Cross-repo parity check when sibling frontend worktree/checkout exists locally
const workspaceRoot = path.resolve(mobileRoot, '..');
const candidateWebDirs = [
  path.join(workspaceRoot, 'fthreadly-icons-phase5', 'src', 'components', 'icons'),
  path.join(workspaceRoot, 'fthreadly-icons-phase3', 'src', 'components', 'icons'),
  path.join(workspaceRoot, 'fthreadly', 'src', 'components', 'icons'),
].filter((p) => fs.existsSync(p));

let parityChecked = false;
for (const webIconsDir of candidateWebDirs) {
  const webDefsDir = path.join(webIconsDir, 'definitions');
  if (!fs.existsSync(webDefsDir)) continue;
  const webDefs = fs.readdirSync(webDefsDir).filter((f) => f.endsWith('.ts')).sort();
  if (webDefs.length === 0) continue;

  assert.deepStrictEqual(mobileDefs, webDefs, `Mobile and Web icon file lists drifted in ${webIconsDir}`);
  for (const file of mobileDefs) {
    const mob = fs.readFileSync(path.join(mobileDefsDir, file), 'utf8').replace(/\r\n/g, '\n');
    const web = fs.readFileSync(path.join(webDefsDir, file), 'utf8').replace(/\r\n/g, '\n');
    assert.strictEqual(mob, web, `Cross-platform vector drift detected in definitions/${file}`);
  }
  const mobShared = fs.readFileSync(path.join(mobileIconsDir, 'sharedGradients.ts'), 'utf8').replace(/\r\n/g, '\n');
  const webShared = fs.readFileSync(path.join(webIconsDir, 'sharedGradients.ts'), 'utf8').replace(/\r\n/g, '\n');
  assert.strictEqual(mobShared, webShared, 'Cross-platform sharedGradients.ts drift detected');

  const mobTypes = fs
    .readFileSync(path.join(mobileIconsDir, 'aruIconTypes.ts'), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace('@/src/styles/design-tokens/primitives', '@DESIGN_PRIMITIVES');
  const webTypes = fs
    .readFileSync(path.join(webIconsDir, 'aruIconTypes.ts'), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace('@/design-system/primitives', '@DESIGN_PRIMITIVES');
  assert.strictEqual(mobTypes, webTypes, 'Cross-platform aruIconTypes.ts drift detected');
  parityChecked = true;
}

console.log(
  `PASS Mobile ARU icon architecture: ${mobileDefs.length} canonical icons (${totalBytes} bytes TS defs, cross-repo parity: ${parityChecked ? 'verified exact' : 'standalone CI'}).`,
);
