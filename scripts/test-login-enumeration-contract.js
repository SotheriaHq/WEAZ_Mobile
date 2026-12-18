/**
 * Sign-in no longer reveals whether an account exists.
 *
 * The server now gives every address the same sign-in options and the same
 * failed-sign-in body (no remaining-attempt count). The login screen must still
 * reach every sign-in method from that uniform answer:
 *   - the generic sign-in help reveals "Email me a code", which asks
 *     for a DIRECT_LOGIN code (Google accounts used to be routed there
 *     automatically, from the per-account answer the server no longer gives);
 *   - password setup is offered from the code sign-in step;
 *   - the code step and its toast do not claim a code was sent, since the
 *     server sends one only to an eligible account;
 *   - account-state hints stay out of public sign-in.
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

const help = /\{loginStep === 'password' \? \(\s*<View>\s*<Pressable([\s\S]*?)<\/Pressable>([\s\S]*?)<\/View>/.exec(source);
assert.ok(help, 'the help disclosure is on the password screen');
assert.match(help[1], /accessibilityRole="button"/);
assert.match(help[1], /accessibilityState=\{\{ expanded: signInHelpExpanded \}\}/);
assert.match(help[1], /onPress=\{\(\) => setSignInHelpExpanded\(\(expanded\) => !expanded\)\}/);
assert.match(help[1], /Trouble signing in\?/);
assert.match(help[2], /signInHelpExpanded \? \(\s*<InlineNavLink\s+label="Email me a code"\s+wrap\s+onPress=\{\(\) => authFlow\.run\('login-code-send', startCodeLogin\)\}/);
assert.equal((source.match(/label="Email me a code"/g) ?? []).length, 1);
assert.match(source, /label="Forgot password\?"\s+wrap[\s\S]{0,180}pathname: '\/forgot-password'/);
assert.match(source, /forgotBtn: \{[\s\S]{0,100}maxWidth: '100%'/);
const inlineNavLink = fs.readFileSync(path.resolve(__dirname, '..', 'components', 'ui', 'InlineNavLink.tsx'), 'utf8');
assert.match(inlineNavLink, /wrap = false/);
assert.match(inlineNavLink, /numberOfLines=\{wrap \? undefined : 1\}/);

assert.match(
  source,
  /const canRequestPasswordSetup =\s*Boolean\(loginOptions\?\.methods\.passwordSetupAvailable\) \|\| loginStep === 'code-login';/,
  'password setup is offered from the code sign-in step',
);

assert.doesNotMatch(source, /A sign-in code has been sent/, 'the code step does not claim a code was sent');
assert.doesNotMatch(source, /'Sign-in code has been sent to your email\.'/, 'the toast does not claim a code was sent');
assert.equal((source.match(/If there’s an account for this email, we’ll send a sign-in code\./g) ?? []).length, 2, 'the screen and toast both use generic copy');

assert.doesNotMatch(source, /LOGIN_TEMPORARILY_LOCKED|ACCOUNT_SUSPENDED_LOGIN_LOCKOUT|attemptsRemaining/);
const forgot = fs.readFileSync(path.resolve(__dirname, '..', 'app', '(auth)', 'forgot-password.tsx'), 'utf8');
const reset = fs.readFileSync(path.resolve(__dirname, '..', 'app', '(auth)', 'reset-password.tsx'), 'utf8');
assert.match(forgot, /Need help with account access/);
assert.match(reset, /expired\|invalid[\s\S]*?title="Request new link"[\s\S]*?onPress=\{goToForgotPassword\}/);

console.log('login enumeration and help disclosure contracts passed');

const authContext = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'auth', 'AuthContext.tsx'), 'utf8');
const client = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'api', 'httpClient.ts'), 'utf8');
const signIn = authContext.slice(authContext.indexOf('const signIn ='), authContext.indexOf('const signUp ='));
assert.equal((signIn.match(/post\('\/auth\/login'/g) ?? []).length, 1, 'one password request per submission');
assert.doesNotMatch(signIn, /trimmed-password-retry|identifier-fallback/);
assert.match(signIn, /applyAuthResponse\(tokenPayload, true\)/, 'email code sign-in requires a usable session');
assert.match(signIn, /applyAuthResponse\(response.data, true\)/, 'password sign-in requires a usable session');
assert.match(authContext, /requireUsableSession && !validated[\s\S]{0,160}throw new AuthRequestError/);
assert.match(source, /emailRevision.current === revision && navigation.isFocused\(\)/);
assert.match(source, /const options = await getLoginOptions[\s\S]{0,100}!isCurrentEmailRequest\(revision\)/);
assert.match(source, /const result = await confirmDirectLoginCode[\s\S]{0,100}!isCurrentEmailRequest\(revision\)/);
assert.match(source, /if \(rejected\) recordCredentialFailure\(\)/);
assert.match(authContext, /if \(!nextAccess\) \{\s*if \(wasRefreshTokenRejected\(\)\) await signOut[\s\S]{0,240}return;/);
assert.match(client, /if \(stillCurrent\(\) && \(refreshStatus === 401 \|\| refreshStatus === 403\)\)/);

const googleLogin = source.slice(source.indexOf('const handleGoogleSignIn'), source.indexOf('const requestPasswordSetupCode'));
assert.match(googleLogin, /GOOGLE_LINK_REQUIRED[\s\S]*setFlowError\(error.message\)/);
assert.doesNotMatch(googleLogin, /router.replace\(/, 'Google link guidance must not force signup');
