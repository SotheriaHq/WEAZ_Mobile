const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');

function load(relativePath) {
  const filename = path.join(root, relativePath);
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, { module, exports: module.exports }, { filename });
  return module.exports;
}

const { getSignupPersonNameError, getPersonNameError, getChangedPersonNameError } = load('src/utils/personName.ts');
const { extractAuthFieldErrors, AuthRequestError } = load('src/auth/authErrors.ts');
const plain = (value) => JSON.parse(JSON.stringify(value));
const rejected = (status, data) => ({ response: { status, data } });

test('a surname with digits is refused on the device with the same reason as web', () => {
  const reason = 'Last name can only contain letters, spaces, or hyphens';
  assert.equal(getPersonNameError('Last name', '12345'), reason);
  assert.equal(getPersonNameError('Last name', 'Bello2'), reason);
  assert.equal(getPersonNameError('Last name', '7'), reason);
});

test('valid names pass and empty, short and long names say why', () => {
  assert.equal(getPersonNameError('First name', ' Mary Jane '), null);
  assert.equal(getPersonNameError('Last name', 'Ade-Bello'), null);
  assert.equal(getPersonNameError('First name', '  '), 'First name is required');
  assert.equal(getPersonNameError('First name', 'A'), 'First name must be at least 2 characters');
  assert.equal(getPersonNameError('First name', 'a'.repeat(50)), null);
  assert.equal(getPersonNameError('First name', 'a'.repeat(51)), 'First name must be 50 characters or fewer');
});

test('a saved name the person did not touch does not block other profile edits', () => {
  assert.equal(getChangedPersonNameError('First name', 'A ', 'A'), null);
  assert.notEqual(getChangedPersonNameError('First name', 'A1', 'A'), null);
});

test('API validation errors stay attached to their fields', () => {
  const fieldErrors = extractAuthFieldErrors(rejected(400, {
    message: 'Last name can only contain letters, spaces, or hyphens.',
    errors: [
      { property: 'lastName', messages: ['Last name can only contain letters, spaces, or hyphens'] },
      { property: 'brandFullName', messages: ['This name is reserved. Please choose another.'] },
    ],
  }));
  assert.deepEqual(plain(fieldErrors), {
    lastName: 'Last name can only contain letters, spaces, or hyphens',
    brandFullName: 'This name is reserved. Please choose another.',
  });
  assert.deepEqual(plain(new AuthRequestError('x', { fieldErrors }).fieldErrors), plain(fieldErrors));
});

test('a password policy refusal shows its real reason under the password', () => {
  const message = 'Password is too easy to guess. Avoid personal or account-related words';
  assert.deepEqual(plain(extractAuthFieldErrors(rejected(400, { message }))), { password: message });
});

test('internal failures, conflicts and lost connections are never shown as field errors', () => {
  assert.deepEqual(plain(extractAuthFieldErrors(rejected(400, { message: 'Password processing failed' }))), {});
  assert.deepEqual(plain(extractAuthFieldErrors(rejected(409, { message: 'Email already exists.' }))), {});
  assert.deepEqual(plain(extractAuthFieldErrors(rejected(500, { errors: [{ property: 'email', messages: ['x'] }] }))), {});
  assert.deepEqual(plain(extractAuthFieldErrors(new Error('Network Error'))), {});
});

test('signup checks names before sending and maps API fields back to its inputs', () => {
  const signup = fs.readFileSync(path.join(root, 'app/(auth)/signup.tsx'), 'utf8');
  assert.match(signup, /getSignupPersonNameError\('First name', trimmedFirstName\)/);
  assert.match(signup, /getSignupPersonNameError\('Last name', trimmedLastName\)/);
  assert.match(signup, /brandFullName: 'brandName'/);
  assert.match(signup, /\.\.\.current, \.\.\.serverErrors/);
});

test('both signup entry points keep shopper and brand routing bound to the submitted type', () => {
  const signup = fs.readFileSync(path.join(root, 'app/(auth)/signup.tsx'), 'utf8');
  const selector = fs.readFileSync(path.join(root, 'components/auth/AccountTypeSelector.tsx'), 'utf8');
  assert.equal(signup.split('navigateAfterAuth(submittedType)').length - 1, 2);
  assert.ok(signup.includes("submittedType === 'BRAND' ? '/catalog' : '/(tabs)/me'"));
  assert.ok(signup.includes('if (!signupMounted.current) return;'));
  assert.ok(signup.includes('disabled={authFlow.busy || submitting || googleSubmitting}'));
  assert.ok(signup.includes('onChange={authFlow.guard('));
  assert.ok(selector.split('disabled={disabled}').length >= 4);
});

test('signup accepts international names while retaining bounded field feedback', () => {
  for (const name of ['Amélie', '王', 'O’Connor', 'Ame\u0301lie', 'Ade-Bello']) {
    assert.equal(getSignupPersonNameError('First name', name), null);
  }
  assert.match(getSignupPersonNameError('Last name', '1234'), /letters/);
  assert.match(getSignupPersonNameError('Last name', 'a'.repeat(101)), /100 characters/);
});

test('signup keeps validation space without stacking extra field and action gaps', () => {
  const signup = fs.readFileSync(path.join(root, 'app/(auth)/signup.tsx'), 'utf8');
  const field = fs.readFileSync(path.join(root, 'components/auth/FloatingLabelInput.tsx'), 'utf8');
  assert.match(signup, /fieldsContainer: \{\s*gap: 0,/);
  assert.match(signup, /termsRow: \{[^}]+marginTop: tokens\.spacing\.xs,/);
  assert.match(signup, /primaryAction: \{\s*marginTop: tokens\.spacing\.sm,/);
  assert.match(field, /<View style=\{\[styles\.feedbackRow, compactFeedback \? styles\.compactFeedbackRow : null\]\}>\s*\{hasError \?/);
  const feedback = field.match(/feedbackRow: \{([^}]+)\}/)[1];
  assert.match(feedback, /minHeight: 18/);
  assert.doesNotMatch(feedback, /\b(?:height|maxHeight|overflow):/);
  assert.match(field, /<AppText variant="caption" tone="danger" accessibilityRole="alert">\s*\{error\}/);
});


test('signup updates name errors inline and preserves NFC normalization for submission', () => {
  const signup = fs.readFileSync(path.join(root, 'app/(auth)/signup.tsx'), 'utf8');
  assert.match(signup, /setFirstName\(value\);\s*const issue = getSignupPersonNameError\('First name', value\);\s*if \(issue\) setErrors\(\(current\) => \(\{ \.\.\.current, firstName: issue \}\)\);\s*else clearError\(setErrors, 'firstName'\);/);
  assert.match(signup, /setLastName\(value\);\s*const issue = getSignupPersonNameError\('Last name', value\);\s*if \(issue\) setErrors\(\(current\) => \(\{ \.\.\.current, lastName: issue \}\)\);\s*else clearError\(setErrors, 'lastName'\);/);
  assert.match(signup, /firstName\.trim\(\)\.normalize\('NFC'\)/);
  assert.match(signup, /lastName\.trim\(\)\.normalize\('NFC'\)/);
  for (const value of ['123', '456', '--', '’', 'Bello2', '-Bello', '💜']) {
    assert.match(getSignupPersonNameError('First name', value), /letters/);
    assert.match(getSignupPersonNameError('Last name', value), /letters/);
  }
  assert.equal(getSignupPersonNameError('First name', '𐐀'.repeat(100)), null);
  assert.match(getSignupPersonNameError('First name', '𐐀'.repeat(101)), /100 characters/);
});


test('signup password fields opt in to a compact wrapping feedback row only', () => {
  const signup = fs.readFileSync(path.join(root, 'app/(auth)/signup.tsx'), 'utf8');
  const field = fs.readFileSync(path.join(root, 'components/auth/FloatingLabelInput.tsx'), 'utf8');
  assert.match(signup, /isPassword\s*compactFeedback\s*error=\{errors.password\}/);
  assert.match(signup, /isPassword\s*compactFeedback\s*error=\{errors.confirmPassword\}/);
  assert.equal((signup.match(/\bcompactFeedback\b/g) || []).length, 2);
  const compact = field.match(/compactFeedbackRow: \{([^}]+)\}/)[1];
  assert.match(compact, /minHeight: 16/);
  assert.match(compact, /marginTop: 0/);
  assert.doesNotMatch(compact, /\b(?:height|maxHeight|overflow):/);
});
