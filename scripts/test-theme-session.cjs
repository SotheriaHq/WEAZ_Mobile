const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/theme/themeSession.ts'), 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText;
const loaded = {exports: {}};
new Function('exports', compiled)(loaded.exports);
const {createThemeSession} = loaded.exports;
const current = () => true;
const fail = error => { throw error; };

test('sign-out and next login reject late old-account and old-session reads', async () => {
  const session = createThemeSession();
  const painted = [];
  const paint = value => painted.push(value);
  session.adopt('A:1', 'dark', paint);
  let finish;
  const old = session.refresh('A:1', current, () => new Promise(resolve => { finish = resolve; }), paint);
  session.adopt(null, 'light', paint);
  session.adopt('B:2', 'light', paint);
  finish('dark');
  await old;
  session.adopt('B:2', 'dark', paint);
  session.adopt('B:3', 'system', paint);
  assert.deepEqual(painted, ['dark', 'light', 'light', 'system']);
});

test('failed local choice lasts until confirmed; later cross-device changes still work', async () => {
  const session = createThemeSession();
  const painted = [];
  const paint = value => painted.push(value);
  session.adopt('A:1', 'dark', paint);
  paint('light');
  await session.save('A:1', 'light', current, async () => { throw Error('offline'); }, paint, () => {});
  await session.refresh('A:1', current, async () => 'dark', paint);
  assert.deepEqual(painted, ['dark', 'light']);
  await session.refresh('A:1', current, async () => 'light', paint);
  await session.refresh('A:1', current, async () => 'dark', paint);
  assert.deepEqual(painted, ['dark', 'light', 'light', 'dark']);
});

test('pending old-account write cannot repaint the next session', async () => {
  const session = createThemeSession();
  const painted = [];
  const paint = value => painted.push(value);
  session.adopt('A:1', 'dark', paint);
  let finish;
  const previous = session.save('A:1', 'dark', current, () => new Promise(resolve => { finish = resolve; }), paint, fail);
  await Promise.resolve();
  session.adopt('B:2', 'light', paint);
  finish('system');
  await previous;
  assert.deepEqual(painted, ['dark', 'light']);
});

test('only the first validated profile replaces a cached startup theme', () => {
  const session = createThemeSession();
  const painted = [];
  const paint = value => painted.push(value);
  session.adopt('A:1', 'light', paint, false);
  session.adopt('A:1', 'dark', paint, true);
  session.adopt('A:1', 'light', paint, true);
  assert.deepEqual(painted, ['light', 'dark']);
});
