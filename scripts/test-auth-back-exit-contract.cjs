const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createScriptRequire } = require('./helpers/mobile-script-require');

const repoRoot = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

const backListeners = [];
const routerCalls = [];
let authSession;
let platformOs = 'android';
let navigationState = { index: 0 };
let navigationFocused = true;

const reactMock = {
  createElement: (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children } }),
  useEffect: (effect) => {
    effect();
  },
};
reactMock.default = reactMock;

const scriptRequire = createScriptRequire({
  repoRoot,
  mocks: {
    react: reactMock,
    '@/src/auth/AuthContext': { useAuthSession: () => authSession },
    'react-native': {
      Platform: {
        get OS() {
          return platformOs;
        },
      },
      BackHandler: {
        addEventListener: (eventName, handler) => {
          assert.equal(eventName, 'hardwareBackPress');
          backListeners.push(handler);
          return { remove: () => backListeners.splice(backListeners.indexOf(handler), 1) };
        },
      },
    },
    'expo-router': {
      Redirect: 'Redirect',
      router: {
        dismissTo: (href) => routerCalls.push(['dismissTo', href]),
      },
      useNavigation: () => ({
        isFocused: () => navigationFocused,
        getState: () => navigationState,
      }),
    },
  },
});

const authBackExit = scriptRequire('@/src/navigation/authBackExit');

assert.equal(authBackExit.SIGNED_OUT_SAFE_HREF, '/');
assert.equal(authBackExit.resolveAuthBackDecision(0), 'exit-to-public');
assert.equal(authBackExit.resolveAuthBackDecision(undefined), 'exit-to-public');
assert.equal(authBackExit.resolveAuthBackDecision(1), 'pop-auth-stack');

const screen = { type: 'LoginScreen', props: {} };
const layer = authBackExit.authBackExitLayout({ children: screen });
const rendered = layer.type(layer.props);
assert.equal(rendered, screen);
assert.equal(backListeners.length, 1);
const pressBack = backListeners[0];

navigationState = { index: 0 };
navigationFocused = true;
assert.equal(pressBack(), true);
assert.deepEqual(routerCalls, [['dismissTo', '/']]);

routerCalls.length = 0;
navigationState = { index: 1 };
assert.equal(pressBack(), false);
assert.deepEqual(routerCalls, []);

navigationState = { index: 0 };
navigationFocused = false;
assert.equal(pressBack(), false);
assert.deepEqual(routerCalls, []);

backListeners.length = 0;
platformOs = 'ios';
layer.type(layer.props);
assert.equal(backListeners.length, 0);

const authLayout = read('app/(auth)/_layout.tsx');
assert.match(authLayout, /screenLayout=\{authBackExitLayout\}/);
const authScreens = fs
  .readdirSync(path.join(repoRoot, 'app/(auth)'))
  .filter((file) => file.endsWith('.tsx') && file !== '_layout.tsx')
  .map((file) => file.replace(/\.tsx$/, ''));
assert.ok(authScreens.length >= 5);
for (const screenName of authScreens) {
  assert.match(authLayout, new RegExp(`<Stack.Screen name="${screenName}"`), `${screenName} must sit inside the guarded auth stack`);
}

const { SignedInScreenGuard } = scriptRequire('@/src/auth/SignedInScreenGuard');
const renderGuard = () => SignedInScreenGuard({ children: screen });
authSession = { status: 'loading', userId: 'cached-user', sessionSettled: false };
assert.equal(renderGuard(), null);
authSession.status = 'authenticated';
assert.equal(renderGuard(), null);
authSession.sessionSettled = true;
assert.equal(renderGuard().props.children, screen);
assert.equal(renderGuard().props.key, 'cached-user');
authSession.userId = null;
assert.equal(renderGuard().type, 'Redirect');
authSession.status = 'unauthenticated';
authSession.userId = 'stale-user';
assert.equal(renderGuard().props.href, '/');
assert.notEqual(renderGuard().props.children, screen);

const catalog = read('app/(tabs)/catalog/index.tsx');
assert.match(catalog, /const routeName = useRoute\(\)\.name;/);
assert.match(catalog, /ownerCatalogRoot = !standaloneVisitor && routeName !== '\[brandId\]'/);
assert.match(read('app/brand-catalog/[brandId].tsx'), /<CatalogScreen standaloneVisitor \/>/);
assert.match(catalog, /<SignedInScreenGuard>\s*<OwnerCatalog \/>\s*<\/SignedInScreenGuard>/);
assert.match(catalog, /if \(!isBrandAccount\(user\)\) return <Redirect/);

for (const relativePath of [
  'app/(tabs)/me-edit.tsx',
  'app/(tabs)/catalog/edit-profile.tsx',
  'app/(tabs)/catalog/create-collection.tsx',
]) {
  assert.match(read(relativePath), /export default withSignedInScreen\(/, `${relativePath} must be guarded`);
}
for (const relativePath of ['app/(tabs)/studio/_layout.tsx', 'app/(tabs)/catalog/create-design/_layout.tsx']) {
  assert.match(read(relativePath), /<SignedInScreenGuard>/, `${relativePath} must be guarded`);
}

const login = read('app/(auth)/login.tsx');
assert.doesNotMatch(login,/Trouble signing in|Email me a code|startCodeLogin|signInHelpExpanded/);
assert.match(login, /if \(await sendDirectLoginCode\(normalizedEmail, options\.requestId\)\) \{\s*setLoginStep\('code-login'\);/);
const directSend = login.slice(login.indexOf('const sendDirectLoginCode ='), login.indexOf('const confirmDirectLoginCodeFn ='));
assert.match(directSend, /const revision = emailRevision\.current;[\s\S]*?await requestEmailLoginCode\(\{\s*email: emailToUse,\s*purpose: 'DIRECT_LOGIN',\s*requestId,\s*\}\);\s*if \(!isCurrentEmailRequest\(revision\)\) return false;[\s\S]*?return true;\s*\} catch \(error\) \{\s*if \(!isCurrentEmailRequest\(revision\)\) return false;[\s\S]*?return false;\s*\} finally \{/);
assert.doesNotMatch(login, /setLoginStep\('code-login'\);\s*void sendDirectLoginCode/);
assert.doesNotMatch(login, /setLoginStep\('code-login'\);\s*await sendDirectLoginCode/);

console.log('auth back exit contract passed');
