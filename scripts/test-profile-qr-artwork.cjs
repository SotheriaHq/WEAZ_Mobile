const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const qrcode = require('qrcode');
const { Module } = require('node:module');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'src/utils/profileQrArtwork.ts');
const js = ts.transpileModule(fs.readFileSync(source, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const mod = new Module(source, module);
mod.filename = source;
mod.paths = module.paths;
mod._compile(js, source);
const { buildProfileQrArtwork, PROFILE_QR_QUIET_MODULES } = mod.exports;
assert.equal(PROFILE_QR_QUIET_MODULES, 4);
const links = [
  ['https://weaz.me/u/aru', '@aru'],
  ['https://weaz.me/brand/demo', '@demo'],
  ['https://sit.weaz.me/u/sample', '@sample'],
  ['https://weaz.me/u/the02liners', '@the02liners'],
  ['https://weaz.me/brands/8f46e58a-8ef5-407a-a1e4-ce88f26aabc6', null],
  ['https://weaz.me/u/' + 'synthetic-very-long-handle-'.repeat(6), '@long'],
  ['https://weaz.me/u/%E6%97%A5%E6%9C%AC', '@日本'],
];
const fixtures = [];
for (const [value, handle] of links) {
  for (const size of [240, 270, 540]) {
    const artwork = buildProfileQrArtwork(value, handle, size);
    const encoded = qrcode.create(value, { errorCorrectionLevel: artwork.correction });
    const original = encoded.modules;
    const rendered = Array.from({ length: artwork.modules }, () => Array(artwork.modules).fill(0));
    for (const match of artwork.path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      const [col, row, length] = match.slice(1).map(Number);
      for (let x = col; x < col + length; x++) rendered[row][x] = 1;
    }
    assert.equal(original.size, artwork.modules);
    if (artwork.center) {
      const ec = require('qrcode/lib/core/error-correction-code');
      const blocks = ec.getBlocksCount(encoded.version, encoded.errorCorrectionLevel);
      const ecPerBlock = ec.getTotalCodewordsCount(encoded.version, encoded.errorCorrectionLevel) / blocks;
      assert.equal(artwork.center.touchedPerBlock.length, blocks);
      assert.ok(artwork.center.touchedPerBlock.every(count => count <= Math.floor(ecPerBlock / 4)));
      assert.equal(artwork.center.touchedPerBlock.reduce((a,b)=>a+b,0), artwork.center.touchedCodewords);
      assert.equal(artwork.correction, 'H');
      assert.ok(artwork.center.fontSize * size / (original.size + 8) >= 8);
    }
    for (let row = 0; row < original.size; row++) for (let col = 0; col < original.size; col++) {
      if (rendered[row][col] !== original.get(row, col)) {
        assert.ok(artwork.center, 'an intact symbol must be bit-for-bit identical');
        assert.equal(original.isReserved(row, col), 0, 'no functional pattern is altered');
        assert.ok(row >= artwork.center.top && row < artwork.center.top + artwork.center.height);
        assert.ok(col >= artwork.center.left && col < artwork.center.left + artwork.center.width);
      }
    }
    fixtures.push({ value, size, artwork, rendered });
  }
}
assert.ok(fixtures.some(x => x.artwork.center), 'at least one short profile gets a blended safe center');
assert.ok(fixtures.some(x => !x.artwork.center), 'long or unsupported profiles keep an intact QR');
const sheet = fs.readFileSync(path.join(root, 'components/ui/AppQrSheet.tsx'), 'utf8');
assert.match(sheet, /buildProfileQrArtwork\(value, handleLabel, qrSize\)/);
assert.doesNotMatch(sheet, /centerLabel:|labelWidth|labelHeight/);
assert.match(sheet, /clipPath="url\(#profileQrLabelClip\)"/);
assert.match(sheet, /handleLabel && !artwork\?\.center/);
if (process.argv.includes('--fixtures')) process.stdout.write(JSON.stringify(fixtures));
else console.log(`Profile QR geometry contract passed: ${fixtures.length} symbols; ${fixtures.filter(x => x.artwork.center).length} guarded centers.`);
