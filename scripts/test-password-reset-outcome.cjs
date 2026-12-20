const assert = require('node:assert/strict');
const { test } = require('node:test');
const { submitPasswordReset } = require('../src/auth/passwordResetOutcome.ts');

test('confirmed, unconfirmed and rejected resets each submit only once', async () => {
  const rejected = { response: { status: 401 } };
  for (const [error, outcome] of [
    [null, { kind: 'confirmed' }],
    [new Error('Connection lost'), { kind: 'unconfirmed' }],
    [{ response: { status: 502 } }, { kind: 'unconfirmed' }],
    [rejected, { kind: 'rejected', error: rejected }],
  ]) {
    let calls = 0;
    const result = await submitPasswordReset(async () => { calls++; if (error) throw error; });
    assert.deepEqual(result, outcome);
    assert.equal(calls, 1);
  }
});
