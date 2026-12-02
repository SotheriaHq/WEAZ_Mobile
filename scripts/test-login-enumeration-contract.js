/**
 * Sign-in no longer reveals whether an account exists.
 *
 * The server now gives every address the same sign-in options and the same
 * failed-sign-in body (no remaining-attempt count). The login screen must still
 * reach every sign-in method from that uniform answer:
 *   - the password step offers "Email me a sign-in code instead", which asks
 *     for a DIRECT_LOGIN code (Google accounts used to be routed there
 *     automatically, from the per-account answer the server no longer gives);
 *   - password setup is offered from the code sign-in step;
 *   - the code step and its toast do not claim a code was sent, since the
 *     server sends one only to an eligible account;
 *   - the attempts warning still renders only when the server sends a number.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.resolve(__dirname, '..', 'app', '(auth)', 'login.tsx'), 'utf8');

const startCodeLogin = /const startCodeLogin = async \(\) => \{([\s\S]*?)\n  \};/.exec(source);
assert.ok(startCodeLogin, 'startCodeLogin exists');
assert.match(startCodeLogin[1], /setLoginStep\('code-login'\)/, 'startCodeLogin opens the code step');
assert.match(
  startCodeLogin[1],
  /sendDirectLoginCode\(normalizedEmail, loginOptions\?\.requestId\)/,
  'startCodeLogin requests a code for the typed address',
);
assert.match(source, /purpose: 'DIRECT_LOGIN'/, 'the code requested is a DIRECT_LOGIN code');

const passwordLink =
  /\{loginStep === 'password' \? \(\s*<InlineNavLink\s+label="Email me a sign-in code instead"\s+onPress=\{\(\) => authFlow\.run\('login-code-send', startCodeLogin\)\}/.exec(
    source,
  );
assert.ok(passwordLink, 'the password step offers code sign-in through the auth flow lock');

assert.match(
  source,
  /const canRequestPasswordSetup =\s*Boolean\(loginOptions\?\.methods\.passwordSetupAvailable\) \|\| loginStep === 'code-login';/,
  'password setup is offered from the code sign-in step',
);

assert.doesNotMatch(source, /A sign-in code has been sent/, 'the code step does not claim a code was sent');
assert.doesNotMatch(source, /'Sign-in code has been sent to your email\.'/, 'the toast does not claim a code was sent');
assert.match(source, /If this email can use a sign-in code, we(&apos;|')ve sent one\./);

assert.match(
  source,
  /typeof structuredErrors\?\.attemptsRemaining === 'number'/,
  'the attempts warning renders only when the server sends a count',
);

console.log('login enumeration contract: 9 checks passed');
