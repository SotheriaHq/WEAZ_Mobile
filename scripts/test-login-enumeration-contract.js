/**
 * Sign-in no longer reveals whether an account exists.
 *
 * The server now gives every address the same sign-in options and the same
 * failed-sign-in body (no remaining-attempt count). The login screen must still
 * reach every sign-in method from that uniform answer:
 *   - password help is only Forgot password; explicit email-code recovery
 *     remains available from that recovery screen, using the original request purpose;
 *   - password setup is offered from the code sign-in step;
 *   - the code step and its toast do not claim a code was sent, since the
 *     server sends one only to an eligible account;
 *   - account-state hints stay out of public sign-in.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.resolve(__dirname, '..', 'app', '(auth)', 'login.tsx'), 'utf8');

assert.doesNotMatch(source, /Trouble signing in|Email me a code|signInHelpExpanded|startCodeLogin/);
assert.match(source, /if \(await sendDirectLoginCode\(normalizedEmail, options\.requestId\)\) \{\s*setLoginStep\('code-login'\);/);
assert.match(source, /purpose: 'DIRECT_LOGIN'/, 'existing server-selected code method keeps correct purpose');
assert.match(source, /label="Forgot password"\s+readable\s+wrap[\s\S]{0,180}pathname: '\/forgot-password'/);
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
assert.match(forgot,/label="Sign in with an email code"[\s\S]{0,300}router\.replace\(\{[\s\S]{0,150}recovery: 'email-code'/);
assert.match(source,/const recoveryEntry = params\.recovery === 'email-code'/);
assert.match(source,/title=\{recoveryEntry \? 'SEND SIGN-IN CODE' : 'CONTINUE'\}/);
assert.match(source,/authFlow\.run\('email-continue', recoveryEntry \? sendRecoveryCode : continueWithEmail\)/);
const recoverySend=source.slice(source.indexOf('const sendRecoveryCode ='),source.indexOf('const confirmDirectLoginCodeFn'));
assert.match(recoverySend,/isValidEmail\(normalizedEmail\)/);
assert.match(recoverySend,/const revision = emailRevision\.current;[\s\S]*?getLoginOptions\(normalizedEmail\);\s*if \(!isCurrentEmailRequest\(revision\)\) return;[\s\S]*?sendDirectLoginCode\(normalizedEmail, options\.requestId\)[\s\S]*?isCurrentEmailRequest\(revision\)/);
assert.equal((source.match(/sendRecoveryCode/g)||[]).length,2,'only explicit CTA references recovery send, no effect/auto-send');

assert.match(reset, /Invalid reset link[\s\S]*?title="Request new link"[\s\S]*?onPress=\{goToForgotPassword\}/);
assert.match(reset, /submitError[\s\S]*?<InlineNavLink label="Request new link" onPress=\{goToForgotPassword\}/);

console.log('login enumeration and only-Forgot-password contracts passed');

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
assert.match(authContext, /recoverScopedSession\(\{[\s\S]{0,300}rejected:wasRefreshTokenRejected,[\s\S]{0,120}signOut:\(\)=>signOut\(\{notifyServer:false\}\)/);
const recovery=fs.readFileSync(path.resolve(__dirname,'..','src','auth','sessionRecoveryPolicy.ts'),'utf8');
assert.match(recovery, /if\(!access\)\{[\s\S]{0,200}after.scope===before.scope && after.refresh===before.refresh && !after.access && deps.rejected\(\)\) await deps.signOut\(\);/);
assert.match(client, /if \(stillCurrent\(\) && \(refreshStatus === 401 \|\| refreshStatus === 403\)\)/);

const googleLogin = source.slice(source.indexOf('const handleGoogleSignIn'), source.indexOf('const requestPasswordSetupCode'));
assert.match(googleLogin, /GOOGLE_LINK_REQUIRED[\s\S]*setFlowError\(error.message\)/);
assert.doesNotMatch(googleLogin, /router.replace\(/, 'Google link guidance must not force signup');

// Mount the actual LoginScreen and global auth lock. Native visual widgets
// and the transport are deterministic test doubles; no network is available.
;(async function mountedRecoveryEntry() {
  const React = require('react');
  const renderer = require('react-test-renderer');
  const ts = require('typescript');
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const root = path.resolve(__dirname, '..');
  const cache = new Map();
  const fail = () => assert.fail('unexpected account action');
  let params, focused, calls, getOptions, sendCode, mode;
  const genericOptions = { methods: { password: true, google: true, passwordSetupAvailable: false }, requestId: 'fixture-request-id' };
  const native = { View:'View', Pressable:'Pressable', StyleSheet:{ create: v=>v, absoluteFill:{} }, Easing:{out:v=>v,cubic:v=>v}, Animated:{View:'View',Value:class{},timing:()=>({}),parallel:()=>({start(){}})} };
  const host = type => props => React.createElement(type,props,props.children);
  function load(file) {
    file=path.resolve(file);
    if(cache.has(file))return cache.get(file);
    const mod={exports:{}};cache.set(file,mod.exports);
    const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,jsx:ts.JsxEmit.React,esModuleInterop:true},fileName:file}).outputText;
    const localRequire = name => {
      const mocks={react:React,'react-native':native,'expo-linear-gradient':{LinearGradient:'View'},'expo-router':{Redirect:fail,router:{replace:fail,push:fail},useLocalSearchParams:()=>params,useNavigation:()=>({isFocused:()=>focused})},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'@/src/utils/mobileNavigation':{drillDownPush:fail},'@/components/ui/KeyboardAwareFormScroll':{KeyboardAwareFormScroll:host('View')},'@/components/auth/FloatingLabelInput':{FloatingLabelInput:host('TextInput')},'@/components/auth/GoogleSignInButton':{GoogleSignInButton:host('GoogleButton')},'@/components/auth/PrimaryAuthButton':{PrimaryAuthButton:host('PrimaryButton')},'@/components/ui/AppText':{AppText:host('Text')},'@/components/ui/Button':{Button:host('ActionButton')},'@/components/ui/InlineNavLink':{InlineNavLink:host('Link')},'@/src/brand/AruMark':{__esModule:true,default:host('View')},'@/src/auth/AuthContext':{useAuth:()=>({status:'unauthenticated',sessionSettled:true,user:null,signIn:fail,signInWithGoogle:fail})},'@/src/auth/brandAccess':{isBrandAccount:fail},'@/src/auth/useGoogleIdTokenRequest':{useGoogleIdTokenRequest:()=>({configured:true,requestGoogleIdToken:fail})},'@/src/toast/ToastContext':{useToast:()=>({success:()=>{},error:()=>{}})},'@/src/theme/ThemeProvider':{useTheme:()=>({theme:tokens.themes[mode]})},'@/src/api/AuthApi':{getLoginOptions:email=>{calls.push(['options',email]);return getOptions();},requestEmailLoginCode:body=>{calls.push(['code',body]);return sendCode();},confirmEmailLoginCode:fail,confirmDirectLoginCode:fail,setupPassword:fail}};
      if(Object.prototype.hasOwnProperty.call(mocks,name))return mocks[name];
      const base=name.startsWith('@/')?path.join(root,name.slice(2)):path.resolve(path.dirname(file),name);
      for(const suffix of ['.ts','.tsx','/index.ts'])if(fs.existsSync(base+suffix))return load(base+suffix);
      throw Error('Unexpected test import: '+name);
    };
    new Function('module','exports','require',code)(mod,mod.exports,localRequire);
    return mod.exports;
  }
  const tokens=load(path.join(root,'src/styles/tokens.ts')).tokens;
  const Login=load(path.join(root,'app/(auth)/login.tsx')).default;
  const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}};
  const email='recovery@example.invalid';
  let tree;
  const input=id=>tree.root.findAll(node=>node.type==='TextInput'&&node.props.testID===id)[0];
  const button=title=>tree.root.findAll(node=>node.type==='PrimaryButton'&&node.props.title===title)[0];
  const mount=async (p)=>{params=p;focused=true;calls=[];getOptions=async()=>genericOptions;sendCode=async()=>({});await renderer.act(()=>{tree=renderer.create(React.createElement(Login))});};
  const unmount=async()=>renderer.act(()=>tree.unmount());
  const codeBody={email,purpose:'DIRECT_LOGIN',requestId:genericOptions.requestId};
  for(mode of ['light','dark']) {
    await mount({recovery:'email-code',email:'  Recovery@example.invalid  '});
    assert.equal(input('login-email-input').props.value,'  Recovery@example.invalid  ');
    assert.ok(button('SEND SIGN-IN CODE'));assert.equal(button('CONTINUE'),undefined);assert.deepEqual(calls,[]);
    const press=button('SEND SIGN-IN CODE').props.onPress;
    await renderer.act(async()=>{await Promise.all([press(),press()])});
    assert.deepEqual(calls,[['options',email],['code',codeBody]],'exact one explicit request despite duplicate tap');
    assert.ok(input('direct-login-code-input'));assert.equal(input('login-password-input'),undefined);await unmount();

    for(const stale of ['edit','blur']) {
      await mount({recovery:'email-code',email});
      const pending=deferred();getOptions=()=>pending.promise;let work;
      await renderer.act(()=>{work=button('SEND SIGN-IN CODE').props.onPress()});
      await renderer.act(()=>{if(stale==='edit')input('login-email-input').props.onChangeText('other@example.invalid');else focused=false;});
      await renderer.act(async()=>{pending.resolve(genericOptions);await work});
      assert.deepEqual(calls,[['options',email]],'stale '+stale+' must not request code');assert.equal(input('direct-login-code-input'),undefined);await unmount();
    }
    await mount({recovery:'email-code',email});sendCode=async()=>{throw Error('synthetic denied')};
    await renderer.act(async()=>{await button('SEND SIGN-IN CODE').props.onPress()});
    assert.deepEqual(calls,[['options',email],['code',codeBody]]);assert.equal(input('direct-login-code-input'),undefined);assert.ok(button('SEND SIGN-IN CODE'));await unmount();
    await mount({recovery:'email-code',email});const codePending=deferred();sendCode=()=>codePending.promise;let work;
    await renderer.act(async()=>{work=button('SEND SIGN-IN CODE').props.onPress();await Promise.resolve()});
    assert.deepEqual(calls,[['options',email],['code',codeBody]]);focused=false;
    await renderer.act(async()=>{codePending.resolve({});await work});assert.equal(input('direct-login-code-input'),undefined);await unmount();
    await mount({});assert.ok(button('CONTINUE'));assert.equal(button('SEND SIGN-IN CODE'),undefined);assert.deepEqual(calls,[]);
    await renderer.act(()=>input('login-email-input').props.onChangeText(email));
    await renderer.act(async()=>{await button('CONTINUE').props.onPress()});assert.deepEqual(calls,[['options',email]]);assert.ok(input('login-password-input'));assert.ok(button('SIGN IN'));assert.equal(input('direct-login-code-input'),undefined);await unmount();
  }
  console.log('Mounted actual LoginScreen: 12 light/dark entry, duplicate-press, stale edit/blur, denial and password-path scenarios; no network.');
})().catch(error=>{console.error(error);process.exitCode=1});
