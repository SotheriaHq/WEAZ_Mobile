const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
const authLinkRoutingPath = path.join(repoRoot, 'src', 'utils', 'authLinkRouting.ts');
const notificationRoutingPath = path.join(repoRoot, 'src', 'utils', 'notificationRouting.ts');
const authApiPath = path.join(repoRoot, 'src', 'api', 'AuthApi.ts');
const resetPasswordRoutePath = path.join(repoRoot, 'app', '(auth)', 'reset-password.tsx');
const verifyEmailRoutePath = path.join(repoRoot, 'app', '(auth)', 'verify-email.tsx');
const authLayoutPath = path.join(repoRoot, 'app', '(auth)', '_layout.tsx');
const forgotPasswordPath = path.join(repoRoot, 'app', '(auth)', 'forgot-password.tsx');
const loginPath = path.join(repoRoot, 'app', '(auth)', 'login.tsx');
const signupPath = path.join(repoRoot, 'app', '(auth)', 'signup.tsx');
const googleMarkPath = path.join(repoRoot, 'components', 'auth', 'GoogleMark.tsx');
const googleHookPath = path.join(repoRoot, 'src', 'auth', 'useGoogleIdTokenRequest.ts');
const googleRecoveryPath = path.join(repoRoot, 'src', 'auth', 'googleRedirectRecovery.ts');
const rootLayoutPath = path.join(repoRoot, 'app', '_layout.tsx');
const appJsonPath = path.join(repoRoot, 'app.json');
const appConfigPath = path.join(repoRoot, 'app.config.js');
const packageJsonPath = path.join(repoRoot, 'package.json');

function compile(filePath) {
  return ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      jsx: ts.JsxEmit.React,
    },
    fileName: filePath,
  }).outputText;
}

function loadAuthLinkRouting() {
  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    URL,
    URLSearchParams,
  };

  vm.runInNewContext(compile(authLinkRoutingPath), sandbox, {
    filename: authLinkRoutingPath,
  });
  return module.exports;
}

function toJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function main() {
  assert.equal(fs.existsSync(resetPasswordRoutePath), true, 'Mobile reset-password route must exist.');
  assert.equal(fs.existsSync(verifyEmailRoutePath), true, 'Mobile verify-email route must exist.');

  const authLayoutSource = fs.readFileSync(authLayoutPath, 'utf8');
  assert.match(
    authLayoutSource,
    /<Stack\.Screen\s+name="reset-password"\s*\/>/,
    'Auth stack must register reset-password.',
  );
  assert.match(
    authLayoutSource,
    /<Stack\.Screen\s+name="verify-email"\s*\/>/,
    'Auth stack must register verify-email.',
  );

  const resetRouteSource = fs.readFileSync(resetPasswordRoutePath, 'utf8');
  assert.match(resetRouteSource, /useLocalSearchParams/, 'Reset route must read query params.');
  assert.match(resetRouteSource, /const PASSWORD_MIN_LENGTH = 12;/, 'Reset route must enforce the 12-character password floor.');
  assert.match(resetRouteSource, /passwordIsLongEnough/, 'Reset route must keep short-password validation.');
  assert.match(resetRouteSource, /passwordsMatch/, 'Reset route must keep mismatch validation.');
  assert.match(resetRouteSource, /renderMissingToken/, 'Reset route must include a missing-token state.');
  assert.match(resetRouteSource, /renderSuccess/, 'Reset route must include a success state.');
  assert.match(resetRouteSource, /confirmPasswordReset\(token,\s*newPassword\)/, 'Reset route must call the reset API with the route token.');
  assert.match(resetRouteSource, /router\.replace\('\/login'/, 'Reset route must send the user back to login after success.');
  assert.doesNotMatch(resetRouteSource, /console\.(log|warn|error).*token/, 'Reset route must not log raw tokens.');
  assert.doesNotMatch(resetRouteSource, /\b(useAuth|signIn)\b/, 'Reset route must not automatically log the user in.');

  const verifyEmailRouteSource = fs.readFileSync(verifyEmailRoutePath, 'utf8');
  assert.match(verifyEmailRouteSource, /useLocalSearchParams/, 'Verify route must read query params.');
  assert.match(verifyEmailRouteSource, /firstParamValue\(params\.token\)\.trim\(\)/, 'Verify route must trim route tokens.');
  assert.match(verifyEmailRouteSource, /spendEmailVerificationToken\(token\)/, 'Verify route must spend the route token through the shared single-spend helper.');
  assert.match(verifyEmailRouteSource, /AppState\.currentState !== 'active'[\s\S]+confirmEmailFromAppLink\(token\)/, 'New links must auto-confirm from the foreground screen.');
  assert.doesNotMatch(verifyEmailRouteSource, /title="Verify email"/, 'A new link must not require a second confirmation button.');
  assert.match(verifyEmailRouteSource, /testID="verify-email-continue"/, 'A successful verification has one explicit continuation action.');
  assert.match(verifyEmailRouteSource, /setRetryNonce/, 'Verify route must offer a retry: a request that never reached the server is not a rejected link.');
  assert.doesNotMatch(verifyEmailRouteSource, /[^.\w]verifyEmail\(token\)/, 'Verify route must not call the API directly: a second spend of a single-use token reads as "invalid or expired".');
  assert.match(
    fs.readFileSync(path.join(repoRoot, 'src', 'auth', 'emailVerificationLink.ts'), 'utf8'),
    /verifyEmail\(token\)/,
    'The single-spend helper must call the verify-email API with the token.',
  );
  assert.match(verifyEmailRouteSource, /renderMissingToken/, 'Verify route must include a missing-token state.');
  assert.match(verifyEmailRouteSource, /renderVerifying/, 'Verify route must include a verifying/loading state.');
  assert.match(verifyEmailRouteSource, /renderSuccess/, 'Verify route must include a success state.');
  assert.match(verifyEmailRouteSource, /renderError/, 'Verify route must include an invalid-or-expired error state.');
  assert.match(verifyEmailRouteSource, /destinationAfterVerification/, 'Verify route must resolve a post-verification destination.');
  assert.match(verifyEmailRouteSource, /!isAuthenticated[\s\S]{0,160}'\/login'/, 'Verify route must send guests to login.');
  assert.match(verifyEmailRouteSource, /isBrandAccount\(user\)[\s\S]{0,120}'\/catalog'/, 'Verify route must send newly verified brands to catalog.');
  assert.match(verifyEmailRouteSource, /:\s*'\/\(tabs\)\/me'/, 'Verify route must send verified shoppers to profile.');
  assert.doesNotMatch(verifyEmailRouteSource, /console\.(log|warn|error).*token/, 'Verify route must not log raw tokens.');
  assert.doesNotMatch(verifyEmailRouteSource, /\bsignIn\b/, 'Verify route must not automatically log the user in.');

  const authApiSource = fs.readFileSync(authApiPath, 'utf8');
  assert.match(authApiSource, /export async function verifyEmail/, 'Mobile AuthApi must expose verifyEmail.');
  assert.match(authApiSource, /apiClient\.post<VerifyEmailResponse[^\n]*>[\s\S]{0,64}'\/auth\/verify-email\/confirm'/, 'Mobile verifyEmail must use the backend confirmation POST.');
  assert.doesNotMatch(authApiSource, /apiClient\.get<VerifyEmailResponse>/, 'Mobile must not depend on verification over GET.');
  assert.match(authApiSource, /export async function googleAuth/, 'Mobile AuthApi must expose Google auth.');
  assert.match(authApiSource, /'\/auth\/google'/, 'Mobile Google auth must call the backend Google endpoint.');
  assert.match(authApiSource, /export async function getLoginOptions/, 'Mobile AuthApi must expose login-options.');
  assert.match(authApiSource, /'\/auth\/login-options'/, 'Mobile login-options must call the backend endpoint.');
  assert.match(authApiSource, /export async function requestEmailLoginCode/, 'Mobile AuthApi must expose email login code request.');
  assert.match(authApiSource, /'\/auth\/email-login-code\/request'/, 'Mobile email-code request must call the backend endpoint.');
  assert.match(authApiSource, /export async function confirmEmailLoginCode/, 'Mobile AuthApi must expose email login code confirm.');
  assert.match(authApiSource, /'\/auth\/email-login-code\/confirm'/, 'Mobile email-code confirm must call the backend endpoint.');
  assert.match(authApiSource, /export async function setupPassword/, 'Mobile AuthApi must expose Google-only password setup.');
  assert.match(authApiSource, /'\/auth\/password\/setup'/, 'Mobile password setup must call the backend endpoint.');

  const notificationRoutingSource = fs.readFileSync(notificationRoutingPath, 'utf8');
  assert.match(notificationRoutingSource, /resolveMobileAuthRoute/, 'Deep-link handling must check auth links explicitly.');
  assert.doesNotMatch(
    notificationRoutingSource,
    /router\.replace\(authRoute/,
    'Deep-link handling must leave auth links to AuthLinkGate; a second navigation raced the gate.',
  );

  // Cold-start auth links: Expo Router's Android launch-URL read races a 150 ms
  // timeout and dropped the verify link, so a gate owns them instead.
  const nativeIntentSource = fs.readFileSync(path.join(repoRoot, 'app', '+native-intent.tsx'), 'utf8');
  assert.match(nativeIntentSource, /export async function redirectSystemPath/, 'app/+native-intent.tsx must export redirectSystemPath.');
  assert.match(nativeIntentSource, /resolveMobileAuthRoute\(path\)/, 'Expo Router must not route auth links itself.');
  assert.match(
    nativeIntentSource,
    /rememberPendingEmailVerification\(authRoute\.params\.token\)/,
    'Expo Router sees system URLs the gate sometimes never gets: a verify link must be written down here even though it is not routed here.',
  );
  const authLinkGateSource = fs.readFileSync(path.join(repoRoot, 'components', 'auth', 'AuthLinkGate.tsx'), 'utf8');
  assert.match(authLinkGateSource, /Linking\.getInitialURL\(\)/, 'AuthLinkGate must read the launch URL itself, without a timeout.');
  assert.match(authLinkGateSource, /spendEmailVerificationToken\(token\)/, 'AuthLinkGate must spend a verify token before any screen mounts.');
  assert.match(
    authLinkGateSource,
    /drainPendingEmailVerification\(\)/,
    'AuthLinkGate must retry a link an earlier run could not spend; a request lost to a cold start had nothing to retry it.',
  );

  // Verification happens outside this process, and the request carrying it can
  // die with the process. Everything that notices the account is still
  // unverified must be able to finish the job, not just re-read the account.
  const noticeSource = fs.readFileSync(path.join(repoRoot, 'components', 'auth', 'EmailVerificationNotice.tsx'), 'utf8');
  assert.match(
    noticeSource,
    /drainPendingEmailVerification\(\)[\s\S]{0,200}validateToken\(\{ forceRefresh: true \}\)/,
    'The verification watcher must finish an unspent link BEFORE re-reading the account.',
  );
  const profileTabSource = fs.readFileSync(path.join(repoRoot, 'app', '(tabs)', 'me.tsx'), 'utf8');
  assert.match(
    profileTabSource,
    /handleRefresh[\s\S]{0,900}drainPendingEmailVerification\(\)/,
    'Pull-to-refresh on the profile must retry an unspent link, not only re-read the account.',
  );
  assert.match(authLinkGateSource, /useRootNavigationState\(\)/, 'AuthLinkGate must wait for the root navigator before navigating.');
  assert.match(authLinkGateSource, /validateToken\(\{ forceRefresh: true \}\)/, 'AuthLinkGate must load authoritative verification status.');
  assert.doesNotMatch(authLinkGateSource + noticeSource, /isEmailVerified:\s*true/, 'A legacy link may belong to another account and must not set current-account status.');

  const forgotPasswordSource = fs.readFileSync(forgotPasswordPath, 'utf8');
  assert.match(forgotPasswordSource, /browser/i, 'Forgot-password success copy must mention browser fallback.');
  assert.match(forgotPasswordSource, /web page still works/i, 'Forgot-password success copy must preserve web fallback.');

  const mobileEnvExampleSource = fs.readFileSync(path.join(repoRoot, '.env.example'), 'utf8');
  assert.match(mobileEnvExampleSource, /EXPO_PUBLIC_API_BASE_URL=/, 'Mobile env example must document API base URL.');
  assert.match(mobileEnvExampleSource, /EXPO_PUBLIC_WEB_APP_URL=/, 'Mobile env example must document web fallback URL.');
  assert.match(
    mobileEnvExampleSource,
    /EXPO_PUBLIC_TRUSTED_WEB_ORIGINS=/,
    'Mobile env example must document trusted web origins.',
  );
  assert.match(
    mobileEnvExampleSource,
    /EXPO_PUBLIC_API_WITH_CREDENTIALS=/,
    'Mobile env example must document API credential mode.',
  );
  assert.match(
    mobileEnvExampleSource,
    /EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<google-web-client-id>/,
    'Mobile env example must document the public Google web client ID placeholder.',
  );
  assert.match(
    mobileEnvExampleSource,
    /EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=<google-ios-client-id>/,
    'Mobile env example must document the public Google iOS client ID placeholder.',
  );
  assert.match(
    mobileEnvExampleSource,
    /EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=<google-android-client-id>/,
    'Mobile env example must document the public Google Android client ID placeholder.',
  );

  const loginSource = fs.readFileSync(loginPath, 'utf8');
  assert.match(loginSource, /getLoginOptions\(normalizedEmail\)/, 'Mobile login must resolve options only after Continue.');
  assert.match(loginSource, /loginStep === 'email'/, 'Mobile login must start in the email-first state.');
  assert.match(loginSource, /loginStep === 'password'/, 'Mobile login must render a password state.');
  assert.match(loginSource, /loginStep === 'google-only'/, 'Mobile login must render a Google-only state.');
  assert.match(loginSource, /\| 'generic'/, 'Mobile login must keep the generic unknown-state type available.');
  assert.match(
    loginSource,
    /toast\.error\('Invalid credentials'\)/,
    'Mobile login must use generic unknown-account copy instead of exposing account existence.',
  );
  assert.match(loginSource, /requestEmailLoginCode/, 'Mobile login must support email-code request.');
  assert.match(loginSource, /confirmEmailLoginCode/, 'Mobile login must support email-code confirmation.');
  assert.match(loginSource, /setupAccountPassword/, 'Mobile login must support first-password setup.');
  assert.match(loginSource, /useGoogleIdTokenRequest/, 'Mobile login must request a Google ID token through AuthSession.');
  assert.match(
    loginSource,
    /signInWithGoogle\(\{\s*idToken,\s*intent:\s*'LOGIN'\s*\}\)/,
    'Mobile login must send the ID token with an explicit LOGIN intent (and no other credentials).',
  );
  // The API does not provision accounts from sign-in. Offer its trusted linking
  // guidance in place so returning and new users can choose their own next step.
  const googleLoginHandler = loginSource.slice(
    loginSource.indexOf('const handleGoogleSignIn'),
    loginSource.indexOf('const requestPasswordSetupCode'),
  );
  assert.match(googleLoginHandler, /GOOGLE_LINK_REQUIRED[\s\S]{0,120}setFlowError\(error.message\)/);
  assert.doesNotMatch(googleLoginHandler, /router.replace\(/);
  assert.match(loginSource, /accessibilityLabel="Create an account"/);
  assert.doesNotMatch(loginSource, /onChangeText=\{(?:(?!\n\s*\})[\s\S])*getLoginOptions/, 'Mobile login must not call login-options while typing.');
  assert.doesNotMatch(loginSource, /console\.(log|warn|error).*token/, 'Mobile login must not log raw Google/password setup tokens.');

  const signupSource = fs.readFileSync(signupPath, 'utf8');
  assert.match(signupSource, /signup-google-button/, 'Mobile signup must render a Google signup action.');
  assert.match(signupSource, /signInWithGoogle\(\{\s*idToken,/s, 'Mobile signup must send Google ID token to backend auth.');
  assert.match(signupSource, /brandFullName: trimmedBrandName/, 'Mobile Google brand signup must send brand full name.');
  // Signup still directs already-registered users to login.
  assert.match(
    signupSource,
    /EMAIL_ALREADY_EXISTS[\s\S]{0,240}\(auth\)\/login/,
    'Mobile signup must route an already-registered Google account to login.',
  );

  // Neither screen may toast a raw `error.message`: that is how "Google did not
  // return an ID token." reached a user. Copy comes from `getAuthErrorMessage`,
  // which falls back to a generic line for anything unvetted.
  for (const [label, source] of [['login', loginSource], ['signup', signupSource]]) {
    assert.match(
      source,
      /getAuthErrorMessage\(error\)/,
      `Mobile ${label} must render Google failures through getAuthErrorMessage.`,
    );
    assert.match(
      source,
      /reason === 'cancelled'/,
      `Mobile ${label} must stay silent when the user backs out of Google sign-in.`,
    );
  }

  const googleMarkSource = fs.readFileSync(googleMarkPath, 'utf8');
  assert.match(googleMarkSource, /react-native-svg/, 'Mobile Google social mark must use an SVG component.');
  assert.match(googleMarkSource, /fill="#1976D2"/, 'Mobile Google social mark must use brand-color SVG paths.');
  for (const [label, source] of [['login', loginSource], ['signup', signupSource]]) {
    assert.match(
      source,
      /import \{ GoogleSignInButton \} from '@\/components\/auth\/GoogleSignInButton';/,
      `Mobile ${label} must use the shared accessible Google button.`,
    );
    const tree = ts.createSourceFile(`${label}.tsx`, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let rendersGoogleButton = false;
    const visit = (node) => {
      if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
        node.tagName.getText(tree) === 'GoogleSignInButton') {
        rendersGoogleButton ||= node.attributes.properties.some((property) =>
          ts.isJsxAttribute(property) && property.name.getText(tree) === 'testID' &&
          property.initializer && ts.isStringLiteral(property.initializer) &&
          property.initializer.text === `${label}-google-button`);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    assert.ok(rendersGoogleButton,
      `Mobile ${label} must render its Google action through the shared button.`);
  }
  assert.doesNotMatch(
    [loginSource, signupSource, googleMarkSource].join('\n'),
    /\u{1F34E}/u,
    'Mobile auth social buttons must not use the Apple emoji.',
  );

  const googleHookSource = fs.readFileSync(googleHookPath, 'utf8');
  assert.match(googleHookSource, /expo-auth-session\/providers\/google/, 'Mobile Google auth must use Expo AuthSession Google provider.');
  assert.match(googleHookSource, /useIdTokenAuthRequest/, 'Mobile Google auth must request ID tokens.');
  // On native, `useIdTokenAuthRequest` falls back to the PKCE code flow, so
  // `promptAsync` resolves with an authorization code and NEVER an id_token —
  // the provider's auto-exchange publishes on a later render and cannot reach
  // that promise. Reading `id_token` off it broke every Android sign-in before
  // the API was ever called. The exchange has to be explicit.
  assert.match(
    googleHookSource,
    /exchangeCodeAsync\(/,
    'Mobile Google auth must exchange the authorization code for an ID token itself.',
  );
  assert.match(
    googleHookSource,
    /code_verifier:\s*codeVerifier/,
    'Mobile Google auth must send the PKCE verifier on the code exchange.',
  );
  // Toast copy is owned by `authErrors`; a bare `throw new Error(...)` here is
  // how engineer-facing strings reach users.
  assert.doesNotMatch(
    googleHookSource,
    /throw new Error\(/,
    'Mobile Google auth must throw typed GoogleSignInError values, not bare Errors.',
  );
  assert.match(
    googleHookSource,
    /UNCONFIGURED_GOOGLE_CLIENT_ID/,
    'Mobile Google auth must provide a safe placeholder client id so missing platform config does not crash route mount.',
  );
  assert.doesNotMatch(
    googleHookSource,
    /usableClientId\(env\.google\.iosClientId\)\s*\|\|\s*webClientId/,
    'Mobile Google auth must not treat the web Google client ID as an iOS client ID.',
  );
  assert.doesNotMatch(
    googleHookSource,
    /usableClientId\(env\.google\.androidClientId\)\s*\|\|\s*webClientId/,
    'Mobile Google auth must not treat the web Google client ID as an Android client ID.',
  );
  assert.doesNotMatch(
    [mobileEnvExampleSource, authApiSource, loginSource, signupSource, googleHookSource, googleMarkSource].join('\n'),
    /GOOGLE_CLIENT_SECRET|google-client-secret|client_secret/i,
    'Mobile source and env example must not contain a Google client secret.',
  );
  assert.match(
    googleHookSource,
    /beginGoogleAuthRedirectRecovery\(/,
    'Mobile Google auth must persist state-bound PKCE recovery before opening Android OAuth.',
  );
  assert.match(
    googleHookSource,
    /state:\s*request\.state/,
    'Mobile Google auth recovery must retain the AuthSession state for callback validation.',
  );
  assert.match(
    googleHookSource,
    /createTask:\s*false/,
    'Android Google auth must keep the Custom Tab in the current app task.',
  );
  assert.match(
    googleHookSource,
    /Application\.applicationId/,
    'Native Google auth must build its redirect from the installed application id.',
  );
  assert.match(
    googleHookSource,
    /redirectUri:\s*nativeGoogleRedirectUri/,
    'A development build must pass that redirect explicitly, or Google returns to the Expo launcher.',
  );
  assert.match(
    googleHookSource,
    /clearGoogleAuthRedirectRecovery\(\)/,
    'Mobile Google auth must remove transient PKCE recovery after its live result settles.',
  );

  const googleRecoverySource = fs.readFileSync(googleRecoveryPath, 'utf8');
  assert.match(googleRecoverySource, /GOOGLE_REDIRECT_RECOVERY_MAX_AGE_MS\s*=\s*10 \* 60 \* 1000/, 'Google redirect recovery must expire quickly.');
  assert.match(googleRecoverySource, /returnedState !== pending\.state/, 'Google redirect recovery must reject mismatched OAuth state.');
  assert.match(googleRecoverySource, /exchangeCodeAsync\(/, 'Google redirect recovery must exchange the one-time PKCE code.');
  assert.match(googleRecoverySource, /finally[\s\S]{0,240}clearGoogleAuthRedirectRecovery\(\)/, 'Google redirect recovery must delete one-time PKCE material after every callback outcome.');
  assert.doesNotMatch(googleRecoverySource, /setItemAsync\([^\n]+idToken/, 'Google redirect recovery must never persist a Google ID token.');

  const rootLayoutSource = fs.readFileSync(rootLayoutPath, 'utf8');
  assert.match(rootLayoutSource, /function GoogleAuthRedirectRecoveryGate\(/, 'The root layout must install the cold-relaunch Google callback handler.');
  assert.match(rootLayoutSource, /recoverGoogleAuthRedirect\(/, 'The root layout must consume a recovered Google callback.');
  assert.match(rootLayoutSource, /Linking\.getInitialURL\(\)/, 'The root layout must handle a Google callback that cold-started the app.');
  assert.match(rootLayoutSource, /<GoogleAuthRedirectRecoveryGate\s*\/>/, 'The cold-relaunch Google handler must be mounted inside authenticated app providers.');
  assert.match(rootLayoutSource, /<AuthLinkGate\s*\/>/, 'AuthLinkGate must be mounted outside the boot gate.');
  assert.match(rootLayoutSource, /<RouteRestorationGate\s*\/>/, 'The root must restore the route after Android kills the app in the background.');
  assert.match(rootLayoutSource, /claimFreshLaunchUrl\(/, 'The deep-link fallback must ignore a launch URL Android is replaying.');

  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  assert.ok(
    packageJson.dependencies?.['expo-auth-session'],
    'Mobile package must include expo-auth-session for Google ID-token auth.',
  );

  const { resolveMobileAuthRoute } = loadAuthLinkRouting();
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('threadlymobile://reset-password?token=%20abc123%20')),
    {
      pathname: '/(auth)/reset-password',
      params: { token: 'abc123' },
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('threadlymobile:///reset-password?token=abc123')),
    {
      pathname: '/(auth)/reset-password',
      params: { token: 'abc123' },
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('https://threadly.example/reset-password?token=web-token')),
    {
      pathname: '/(auth)/reset-password',
      params: { token: 'web-token' },
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('threadlymobile://reset-password')),
    {
      pathname: '/(auth)/reset-password',
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('threadlymobile://verify-email?token=%20abc123%20')),
    {
      pathname: '/(auth)/verify-email',
      params: { token: 'abc123' },
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('threadlymobile:///verify-email?token=abc123')),
    {
      pathname: '/(auth)/verify-email',
      params: { token: 'abc123' },
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('https://threadly.example/verify-email?token=web-token')),
    {
      pathname: '/(auth)/verify-email',
      params: { token: 'web-token' },
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('threadlymobile://verify-email')),
    {
      pathname: '/(auth)/verify-email',
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('threadlymobile://verify-email/abc123')),
    {
      pathname: '/(auth)/verify-email',
      params: { token: 'abc123' },
    },
    'An Android intent drops ?token=, so the token in the path must still verify.',
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('threadlymobile://verify-email/abc123?token=from-query')),
    {
      pathname: '/(auth)/verify-email',
      params: { token: 'from-query' },
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('arumobile://reset-password/abc123')),
    {
      pathname: '/(auth)/reset-password',
      params: { token: 'abc123' },
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('aru://reset-password/abc123')),
    {
      pathname: '/(auth)/reset-password',
      params: { token: 'abc123' },
    },
  );
  assert.deepEqual(
    toJson(resolveMobileAuthRoute('wiezmobile://reset-password/abc123')),
    {
      pathname: '/(auth)/reset-password',
      params: { token: 'abc123' },
    },
  );
  assert.match(
    profileTabSource,
    /drainPendingEmailVerification\(\)[\s\S]{0,180}validateToken\(\{ forceRefresh: true \}\)/,
    'A profile refresh must read the current account after processing a legacy email link.',
  );
  assert.doesNotMatch(
    profileTabSource,
    /updateUser\(\{ isEmailVerified: true \}/,
    'A verification link result cannot alter the current profile unless the server says so.',
  );
  assert.equal(resolveMobileAuthRoute('threadlymobile://settings?tab=account-security&emailChangeToken=abc123'), null);
  assert.equal(resolveMobileAuthRoute('threadlymobile://change-email/confirm?token=abc123'), null);
  assert.equal(resolveMobileAuthRoute('threadlymobile://admin/reset-password?token=abc123'), null);
  assert.equal(resolveMobileAuthRoute('threadlymobile://brand/staff/invite?token=abc123'), null);

  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  // Phase 4: `scheme` registers ARU primary custom schemes alongside legacy scheme:
  // ["arumobile", "aru", "wiezmobile", "com.wiez.wiez"]
  const declaredSchemes = Array.isArray(appJson.expo.scheme)
    ? appJson.expo.scheme
    : [appJson.expo.scheme];
  assert.equal(declaredSchemes[0], 'arumobile', 'Expo primary scheme must be arumobile.');
  assert.ok(declaredSchemes.includes('aru'), 'Expo schemes must include aru.');
  assert.ok(declaredSchemes.includes('wiezmobile'), 'Expo schemes must include legacy wiezmobile.');
  assert.ok(
    declaredSchemes.includes(appJson.expo.android?.package),
    'Expo schemes must include the Android package so the Google OAuth redirect can reach the app.',
  );
  // `com.wiez.wiez` is the only package the Google Android OAuth client is
  // registered for. `com.sotheriahq.wiez` is the retired pre-rename package; a
  // build carrying it sends a redirect Google will not accept.
  assert.equal(appJson.expo.android?.package, 'com.wiez.wiez', 'Android package must be com.wiez.wiez.');
  const appConfigSource = fs.readFileSync(appConfigPath, 'utf8');
  assert.match(
    appConfigSource,
    /com\.wiez\.wiez/,
    'The dynamic Expo config must default to the com.wiez.wiez Android package.',
  );
  assert.doesNotMatch(
    `${appConfigSource}\n${JSON.stringify(appJson)}`,
    /sotheriahq/,
    'The retired com.sotheriahq.wiez package must not return to the Expo config.',
  );
  assert.equal(
    appJson.expo.ios?.associatedDomains,
    undefined,
    'Universal Links must not be claimed without associated domains.',
  );
  assert.equal(
    appJson.expo.android?.intentFilters,
    undefined,
    'Android App Links must not be claimed without intent filters.',
  );
}

main();
