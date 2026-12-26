const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const ts=require('typescript');
const React=require('react');const Renderer=require('react-test-renderer');const {act}=Renderer;
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
function load(file,requires){const mod={exports:{}};const source=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true,jsx:ts.JsxEmit.React},fileName:file}).outputText;vm.runInNewContext(source,{module:mod,exports:mod.exports,require:key=>{if(key in requires)return requires[key];if(key==='react') return React;throw new Error('Unexpected dependency '+key);},AbortController,URLSearchParams,console});return mod.exports;}
const calls=[];const notifications=[];let alertOptions=[];
let user='actor-a',identity='actor-a:session-a:1:User',scope=1;
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}
const apiClient={get(url,config){const d=deferred();calls.push({method:'get',url,config,...d});return d.promise;},patch(url,body,config){const d=deferred();calls.push({method:'patch',url,body,config,...d});return d.promise;},post(url,body,config){const d=deferred();calls.push({method:'post',url,body,config,...d});return d.promise;}};
const http={apiClient,getApiSecurityIdentity:()=>identity,getApiSessionScope:()=>scope};
const api=load('src/api/NotificationsApi.ts',{'@/src/api/httpClient':http});
const authority=load('src/notifications/emailPreferenceAuthority.ts',{'@/src/api/httpClient':http});
const host=name=>(props)=>React.createElement(name,props,props.children);
const theme={colors:{bg:'#fff',surfaceAlt:'#eee',warning:'#ff0'}};
const tokens={spacing:new Proxy({}, {get:()=>8}),radii:new Proxy({}, {get:()=>8})};
const Screen=load('app/settings/email-preferences.tsx',{
  'react-native':{Alert:{alert:(_title,_body,options)=>{alertOptions=options;}},StyleSheet:{create:x=>x},View:host('View')},
  'react-native-safe-area-context':{SafeAreaView:host('SafeAreaView'),useSafeAreaInsets:()=>({bottom:0})},
  'expo-router':{router:{push(){}},useFocusEffect:cb=>React.useEffect(cb,[cb])},
  '@/src/utils/mobileNavigation':{drillDownPush(){}},'@/src/api/NotificationsApi':api,
  '@/src/api/httpClient':http,'@/src/notifications/emailPreferenceAuthority':authority,
  '@/src/auth/AuthContext':{useAuth:()=>({user:{id:user},status:'authenticated',isAuthenticated:true})},
  '@/components/ui/AppText':{AppText:host('Text')},'@/components/ui/Button':{Button:host('Button')},
  '@/components/settings/SettingsPrimitives':{SettingsPanel:host('Panel'),SettingsHeader:host('Header'),SettingsSection:host('Section'),SettingsStateCard:host('StateCard'),SettingsToggleRow:host('Toggle')},
  '@/components/ui/Input':{Input:host('Input')},'@/components/ui/KeyboardAwareFormScroll':{KeyboardAwareFormScroll:host('Scroll')},
  '@/src/styles/tokens':{tokens},'@/src/theme/ThemeProvider':{useTheme:()=>({theme})},
  '@/src/toast/ToastContext':{useToast:()=>({success:m=>notifications.push(m),error:m=>notifications.push(m)})},
  '@/components/ui/MuseLoader':{MuseLoader:host('Loader')},
}).default;
const settings=(globalEnabled=true)=>({globalEnabled,securityCriticalEnabled:true,scenarios:{'auth.password.changed':true},securityCriticalScenarios:['auth.password.changed']});
const response=data=>({data:{data}});
function assertConfig(call,expected,version){assert.equal(call.config._securityIdentity,expected);assert.equal(call.config._authScope,version);assert.equal(call.config.signal.aborted,false);}
async function main(){let mounted;const find=(name,title)=>mounted.root.findAllByType(name).find(n=>n.props.title===title);const only=(name)=>mounted.root.findByType(name);const patchCount=()=>calls.filter(c=>c.method==='patch').length;
  await act(async()=>{mounted=Renderer.create(React.createElement(Screen));});
  const first=calls[0];assert.equal(first.method,'get');assertConfig(first,identity,1);
  user='actor-b';identity='actor-b:session-b:1:User';scope=2;
  await act(async()=>mounted.update(React.createElement(Screen)));
  const second=calls[1];assertConfig(second,identity,2);assert.equal(first.config.signal.aborted,true);
  await act(async()=>second.resolve(response({...settings(false),securityCriticalScenarios:[]})));
  await act(async()=>first.resolve(response(settings(true))));
  assert.equal(find('Toggle','General email updates').props.value,false,'prior account read cannot overwrite new settings');
  await act(async()=>find('Toggle','Password changed').props.onChange(false));
  assert.equal(patchCount(),0,'known critical scenario still prompts under stale server list');assert.equal(only('Input').props.secureTextEntry,true);
  await act(async()=>only('Input').props.onChangeText('synthetic-proof'));
  const oldConfirm=find('Button','Confirm').props.onPress;
  identity='actor-b:session-b-new:2:User';scope=3;
  // A transport session change even before React remount must reject a retained callback.
  await act(async()=>oldConfirm());assert.equal(patchCount(),0);
  await act(async()=>mounted.update(React.createElement(Screen)));
  const third=calls[2];assertConfig(third,identity,3);await act(async()=>third.resolve(response(settings(true))));
  await act(async()=>find('Toggle','Password changed').props.onChange(false));
  await act(async()=>only('Input').props.onChangeText('synthetic-proof'));
  await act(async()=>find('Button','Confirm').props.onPress());
  const sent=calls[3];assert.equal(sent.method,'patch');assertConfig(sent,identity,3);
  assert.deepEqual(JSON.parse(JSON.stringify(sent.body)),{complianceAcknowledged:true,stepUpPassword:'synthetic-proof',scenarios:{'auth.password.changed':false}});
  assert.equal(find('Toggle','Password changed').props.value,true,'critical value remains enabled until confirmed');
  user='actor-c';identity='actor-c:session-c:1:User';scope=4;
  await act(async()=>mounted.update(React.createElement(Screen)));assert.equal(sent.config.signal.aborted,true);
  const fourth=calls[4];await act(async()=>fourth.resolve(response(settings(true))));
  await act(async()=>sent.resolve(response({...settings(true),scenarios:{'auth.password.changed':false}})));
  assert.equal(find('Toggle','Password changed').props.value,true);assert.equal(notifications.length,0,'prior actor write cannot show toast');
  await act(async()=>find('Button','Restore recommended defaults').props.onPress());
  const staleRestore=alertOptions.find(x=>x.text==='Restore').onPress;
  user='actor-d';identity='actor-d:session-d:1:User';scope=5;
  await act(async()=>mounted.update(React.createElement(Screen)));const fifth=calls[5];await act(async()=>fifth.resolve(response(settings(true))));
  await act(async()=>staleRestore());assert.equal(calls.filter(c=>c.method==='post').length,0,'stale alert cannot reset new account');
  await act(async()=>find('Toggle','General email updates').props.onChange(false));
  const ordinary=calls[6];assertConfig(ordinary,identity,5);assert.deepEqual(JSON.parse(JSON.stringify(ordinary.body)),{globalEnabled:false});
  await act(async()=>ordinary.resolve(response(settings(false))));assert.equal(find('Toggle','General email updates').props.value,false);
  await act(async()=>mounted.unmount());
  // Wrong actor identity must not admit private reads at all.
  user='actor-e';identity='actor-other:session:1:User';scope=6;
  await act(async()=>{mounted=Renderer.create(React.createElement(Screen));});assert.equal(calls.length,7);
  assert.equal(only('StateCard').props.title,'Could not load preferences');
  identity='actor-e:session:1:User';scope=7;await act(async()=>only('StateCard').props.onAction());
  const retry=calls[7];assertConfig(retry,identity,7);await act(async()=>retry.resolve(response(settings(true))));
  assert.equal(find('Toggle','Password changed').props.value,true);await act(async()=>mounted.unmount());
  console.log('Native email preference authority: current actor reads, protected proof, stale callbacks, restore and ordinary toggles passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
