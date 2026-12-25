const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const renderer = require('react-test-renderer');
const ts = require('typescript');
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '..');
const modules = new Map();
let scheme = 'light', epoch = 1;
let resolutions = [], refreshes = [], pending = new Map(), recoveries = new Map();
function mockAsset({src, fileId, enabled}) {
  const key = enabled ? (fileId || src || 'none') : 'disabled';
  const [state, setState] = React.useState({key: '', uri: null, loading: false});
  React.useEffect(() => {
    if (!enabled || key === 'none') return;
    if (src) return;
    let active = true;
    resolutions.push({src,fileId,enabled});
    setState({key,uri:null,loading:true});
    const promise = new Promise(resolve => pending.set(key, resolve));
    void promise.then(uri => { if (active) setState({key,uri,loading:false}); });
    return () => { active = false; };
  }, [key, enabled, src, fileId]);
  const refreshUri = React.useCallback(async () => {
    refreshes.push(key);
    const uri = recoveries.get(key) ?? null;
    setState({key,uri,loading:false});
    return uri;
  }, [key]);
  return {uri: enabled ? (src || (state.key === key ? state.uri : null)) : null,
    loading: enabled && !src && fileId ? (state.key !== key || state.loading) : false,
    refreshUri};
}
function load(file) {
  file = path.resolve(file);
  if (modules.has(file)) return modules.get(file);
  const code = ts.transpileModule(fs.readFileSync(file,'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, jsx: ts.JsxEmit.React, esModuleInterop: true
  },fileName:file}).outputText;
  const module = {exports:{}};
  modules.set(file,module.exports);
  const localRequire = name => {
    if (name === 'react') return React;
    if (name === 'react-native') return {
      View:'View', Pressable:'Pressable', ScrollView:'ScrollView',
      Modal: ({visible,children,...props}) => visible ? React.createElement('Modal',props,children) : null,
      StyleSheet:{create:x=>x,absoluteFill:{position:'absolute',top:0,right:0,bottom:0,left:0}},
      useWindowDimensions:()=>({width:390,height:800}),
    };
    if (name === 'expo-router') return {router:{replace(){}}};
    if (name === 'react-native-safe-area-context') return {useSafeAreaInsets:()=>({top:24,bottom:24})};
    if (name === '@/components/ui/AppText') return {AppText:props=>React.createElement('Text',props,props.children)};
    if (name === '@/components/icons/AruIcon') return {AruIcon:props=>React.createElement('Icon',props)};
    if (name === '@/components/ui/AppFloatingMenu') return {getProfileMenuWidth:()=>274};
    if (name === '@/components/ui/AppQrSheet') return {AppQrSheet:()=>null};
    if (name === '@/src/hooks/usePublicOwnerMedia') return {usePublicOwnerMedia:({fallbackUri})=>({uri:fallbackUri,cacheKey:null,renderKey:'test',denied:false})};
    if (name === '@/components/ui/PublicOwnerMediaImage') return {PublicOwnerMediaImage:props=>React.createElement('PublicOwnerMediaImage',props)};
    if (name === '@/components/ui/StableImage') return {StableImage:props=>React.createElement('StableImage',props,props.uri ? null : props.fallback)};
    if (name === '@/src/auth/AuthContext') return {useAuth:()=>({user:null,status:'authenticated',signOut(){}})};
    if (name === '@/src/system/AndroidSystemBars') return {useAndroidOverlaySystemBars:()=>undefined};
    if (name === '@/src/hooks/useResolvedImageUri') return {useResolvedImageAsset:mockAsset};
    if (name === '@/src/utils/mediaUrlSession') return {getMediaSessionEpoch:()=>epoch};
    if (name === '@/src/utils/mediaUrlPolicy') return {getMediaUrlIdentity:uri=>uri.split('?')[0]};
    if (name === '@/src/utils/mobileNavigation') return {drillDownPush:()=>undefined};
    if (name === '@/src/auth/brandAccess') return {getActiveBrandId:()=>null};
    if (name === '@/src/config/env') return {env:{webAppUrl:'https://synthetic.invalid'}};
    if (name === '@/src/hooks/useBrandCommerceAccess') return {useBrandCommerceAccess:()=>({data:null})};
    if (name === '@/src/theme/ThemeProvider') return {useTheme:()=>({theme:tokens.themes[scheme],scheme})};
    const base = name.startsWith('@/') ? path.join(root,name.slice(2)) : path.resolve(path.dirname(file),name);
    for(const suffix of ['.ts','.tsx','/index.ts']) if(fs.existsSync(base+suffix)) return load(base+suffix);
    throw new Error('Unexpected import '+name);
  };
  new Function('module','exports','require',code)(module,module.exports,localRequire);
  return module.exports;
}
const {tokens} = load(path.join(root,'src/styles/tokens.ts'));
const {StudioHeaderActions, StudioProfileMenu, useStudioProfileAvatar} = load(path.join(root,'components/studio/StudioHeaderProfile.tsx'));
let lastAvatar;
function Surface({user, visible, compact=true}) {
  const avatar = useStudioProfileAvatar(user);
  lastAvatar = avatar;
  return React.createElement(React.Fragment, null,
    React.createElement(StudioHeaderActions,{avatar,compact,onProfilePress(){}}),
    React.createElement(StudioProfileMenu,{avatar,user,visible,onClose(){},onOpenProfile(){},onOpenNotifications(){},onOpenSearch(){},onOpenHelp(){},onSignOut(){}})
  );
}
const syntheticA = {id:'owner-a',type:'BRAND',brandFullName:'Maison Vant',username:'maison',profileImageFile:{id:'a-file',url:'https://synthetic.invalid/a.png'}};
const missing = {id:'owner-b',type:'BRAND',brandFullName:'Brand Example',username:'brand'};
const fileOnly = {id:'owner-c',type:'BRAND',brandFullName:'Other Brand',username:'other',profileImageId:'c-file'};
const images = tree => tree.root.findAllByType('StableImage');
async function run() {
  for (const theme of ['light','dark']) {
    scheme=theme; let tree;
    await renderer.act(async()=>{tree=renderer.create(React.createElement(Surface,{user:syntheticA,visible:false}));});
    assert.equal(images(tree).length,1);
    assert.equal(images(tree)[0].props.uri,'https://synthetic.invalid/a.png');
    assert.deepEqual(images(tree)[0].props.containerStyle,{width:34,height:34});
    assert.equal(images(tree)[0].props.fadeDuration,0);
    const actorAKey=lastAvatar.imageKey;
    await renderer.act(async()=>{tree.update(React.createElement(Surface,{user:syntheticA,visible:true,compact:false}));});
    assert.deepEqual(images(tree).map(n=>n.props.uri),['https://synthetic.invalid/a.png','https://synthetic.invalid/a.png']);
    assert.deepEqual(images(tree).map(n=>n.props.containerStyle),[{width:40,height:40},{width:44,height:44}]);
    assert.equal(lastAvatar.imageKey,actorAKey,'menu open does not change resolved avatar');
    await renderer.act(async()=>{tree.update(React.createElement(Surface,{user:missing,visible:true}));});
    assert.notEqual(lastAvatar.imageKey,actorAKey,'never carry another actor image');
    assert.deepEqual(images(tree).map(n=>n.props.uri),[undefined,undefined]);
    for(const image of images(tree)){
      assert.equal(image.findByType('Text').props.children,'BE');
      assert.equal(image.props.fallback.props.style[2].backgroundColor,tokens.themes[theme].colors.primarySoft);
    }
    epoch++;
    await renderer.act(async()=>{tree.update(React.createElement(Surface,{user:missing,visible:true}));});
    assert.ok(lastAvatar.imageKey.startsWith(String(epoch)+':'));
    await renderer.act(async()=>tree.unmount());
  }
  resolutions=[]; refreshes=[]; pending.clear(); recoveries.set('c-file','https://synthetic.invalid/recovered.png');
  let tree;
  await renderer.act(async()=>{tree=renderer.create(React.createElement(Surface,{user:fileOnly,visible:false}));});
  assert.equal(images(tree)[0].props.uri,undefined);
  assert.deepEqual(resolutions,[{src:null,fileId:'c-file',enabled:true}]);
  await renderer.act(async()=>{pending.get('c-file')(null);});
  assert.equal(images(tree)[0].props.uri,'https://synthetic.invalid/recovered.png','header recovers without opening menu');
  assert.deepEqual(refreshes,['c-file']);
  await renderer.act(async()=>{tree.update(React.createElement(Surface,{user:fileOnly,visible:true}));});
  assert.deepEqual(images(tree).map(n=>n.props.uri),['https://synthetic.invalid/recovered.png','https://synthetic.invalid/recovered.png']);
  assert.equal(resolutions.length,1,'opening dropdown never launches second resolver');
  await renderer.act(async()=>tree.unmount());
  const webview=fs.readFileSync(path.join(root,'app/(tabs)/studio/webview.tsx'),'utf8');
  const finance=fs.readFileSync(path.join(root,'app/(tabs)/studio/finance.tsx'),'utf8');
  assert.equal((webview.match(/avatar=\{studioAvatar\}/g)||[]).length,2);
  assert.equal((finance.match(/avatar=\{profileMenu\.avatar\}/g)||[]).length,4);
  console.log('Studio avatar mounted: shared eager canonical image, 34/40/44dp dimensions, both themes, missing/account-change fallback and pre-menu retry passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
