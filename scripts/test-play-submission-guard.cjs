const assert = require('node:assert/strict');
const { test } = require('node:test');

const createConfig = require('../app.config.js');

const GUARDED = ['EAS_BUILD_PROFILE', 'ARU_PLAY_BILLING_READY'];

function withEnv(values, run) {
  const saved = Object.fromEntries(GUARDED.map((key) => [key, process.env[key]]));
  try {
    for (const key of GUARDED) {
      if (values[key] === undefined) delete process.env[key];
      else process.env[key] = values[key];
    }
    return run();
  } finally {
    for (const key of GUARDED) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test('a production build is refused until Play Billing (B9) is ready', () => {
  for (const ready of [undefined, '', 'false', 'TRUE', '1', 'yes']) {
    withEnv({ EAS_BUILD_PROFILE: 'production', ARU_PLAY_BILLING_READY: ready }, () => {
      assert.throws(() => createConfig({ config: {} }), (error) => {
        assert.match(error.message, /B9/);
        assert.match(error.message, /Paystack brand plan purchase is not allowed on Play/);
        return true;
      });
    });
  }
});

test('a production build proceeds once Play Billing is declared ready', () => {
  withEnv({ EAS_BUILD_PROFILE: 'production', ARU_PLAY_BILLING_READY: 'true' }, () => {
    const config = createConfig({ config: {} });
    assert.equal(config.android.package, process.env.EXPO_PUBLIC_ANDROID_PACKAGE?.trim() || 'com.wiez.wiez');
  });
});

test('preview, development and local configs are unaffected', () => {
  for (const profile of ['preview', 'development', undefined, '']) {
    withEnv({ EAS_BUILD_PROFILE: profile, ARU_PLAY_BILLING_READY: undefined }, () => {
      assert.doesNotThrow(() => createConfig({ config: {} }));
      assert.doesNotThrow(() => createConfig());
    });
  }
});

test('the guard reads an explicit environment without touching process state', () => {
  const { assertPlaySubmissionAllowed } = createConfig;
  assert.throws(() => assertPlaySubmissionAllowed({ EAS_BUILD_PROFILE: ' production ' }), /B9/);
  assert.doesNotThrow(() => assertPlaySubmissionAllowed({ EAS_BUILD_PROFILE: 'production', ARU_PLAY_BILLING_READY: 'true' }));
  assert.doesNotThrow(() => assertPlaySubmissionAllowed({ EAS_BUILD_PROFILE: 'preview' }));
});
