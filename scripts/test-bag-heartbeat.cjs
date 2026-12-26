const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const renderer = require('react-test-renderer');
const ts = require('typescript');

/** Mount the real shared clock under deterministic app, focus and motion state. */
module.exports = async function verifyBagHeartbeat() {
  const timers = new Map();
  let timerId = 0, beats = 0, focus = true, appListener, motionListener, resolveMotion;
  const native = {
    AppState: { currentState: 'active', addEventListener: (_, listener) => { appListener = listener; return { remove: () => { appListener = undefined; } }; } },
    AccessibilityInfo: {
      addEventListener: (_, listener) => { motionListener = listener; return { remove: () => { motionListener = undefined; } }; },
      isReduceMotionEnabled: () => new Promise(resolve => { resolveMotion = resolve; }),
    },
    Animated: {
      Value: class { interpolate(config) { return config; } setValue() {} },
      timing: () => ({}),
      sequence: () => ({ start: () => { beats++; }, stop() {} }),
    },
    Easing: { quad: n => n, out: n => n, inOut: n => n },
  };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/features/bagging/bagHeartbeat.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', 'setInterval', 'clearInterval', code)(
    mod, mod.exports, request => {
      if (request === 'react') return React;
      if (request === 'react-native') return native;
      if (request === 'expo-router') return { useIsFocused: () => focus };
      throw Error('Unexpected module ' + request);
    },
    (fn, period) => { assert.equal(period, 4200); const id = ++timerId; timers.set(id, fn); return id; },
    id => timers.delete(id),
  );
  const { useBagHeartbeat } = mod.exports;
  function Probe({ live }) { useBagHeartbeat(live); return null; }
  const row = live => React.createElement(React.Fragment, null,
    React.createElement(Probe, { live }), React.createElement(Probe, { live }));
  let root;
  await renderer.act(async () => { root = renderer.create(row(true)); });
  assert.equal(timers.size, 0, 'no animation until reduced-motion preference known');
  await renderer.act(async () => resolveMotion(false));
  assert.equal(timers.size, 1, 'two controls share one clock');
  const firstBeat = beats;
  for (let i = 0; i < 5; i++) [...timers.values()][0]();
  assert.equal(beats, firstBeat + 5, 'beats continue beyond the former three-pulse limit');
  motionListener(true);
  assert.equal(timers.size, 0, 'system reduced motion stops clock');
  motionListener(false);
  assert.equal(timers.size, 1, 'disabling reduced motion resumes clock');
  appListener('background');
  assert.equal(timers.size, 0, 'background stops');
  appListener('active');
  assert.equal(timers.size, 1, 'foreground resumes');
  focus = false;
  await renderer.act(async () => root.update(row(true)));
  assert.equal(timers.size, 0, 'unfocused controls unsubscribe');
  focus = true;
  await renderer.act(async () => root.update(row(true)));
  motionListener(true);
  await renderer.act(async () => resolveMotion(false));
  assert.equal(timers.size, 0, 'stale asynchronous preference cannot override new reduce-motion event');
  motionListener(false);
  assert.equal(timers.size, 1);
  await renderer.act(async () => root.update(row(false)));
  assert.equal(timers.size, 0, 'disabled or loading controls unsubscribe');
  await renderer.act(async () => root.unmount());
  assert.equal(timers.size, 0);
  assert.equal(appListener, undefined);
  assert.equal(motionListener, undefined);
  console.log('Bag heartbeat: continuous shared clock, focus, loading, background and reduced-motion cases passed.');
};
