const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const React=require('react');
const {create,act}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
global.requestAnimationFrame=callback=>setTimeout(callback,0);
global.cancelAnimationFrame=clearTimeout;
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const flatten=value=>Object.assign({},...(Array.isArray(value)?value.flat(Infinity).filter(Boolean):[value||{}]));
const orderId='10000000-0000-4000-8000-000000000001';
const threadId='20000000-0000-4000-8000-000000000002';
const actorId='30000000-0000-4000-8000-000000000003';
const tokens={colors:{neutralWash:'#eee'},scrim:()=> '#333',spacing:{xs:4,sm:8,md:12,lg:16,xl:20},radius:{sm:4,md:8,lg:12,xl:18,full:999},typography:{body:{size:16,lineHeight:22}},fontFamily:{semiBold:'medium'}};
const themes={
  light:{bg:'#fff',surface:'#fff',surfaceAlt:'#fff',surfaceRecessed:'#f1f5f9',border:'#e2e8f0',text:'#111',textPrimary:'#111',primary:'#721bc4',primarySoft:'#ece1fd',disabledSurface:'#ddd',textMuted:'#334155',textSecondary:'#1e293b',danger:'#b00'},
  dark:{bg:'#000',surface:'#111620',surfaceAlt:'#1a2230',surfaceRecessed:'#110a20',border:'#1f2733',text:'#fff',textPrimary:'#fff',primary:'#9333ea',primarySoft:'#302340',disabledSurface:'#171e29',textMuted:'#b6c2d2',textSecondary:'#e2e8f0',danger:'#f88'}
};
function harness(os, initialStatus='OPEN',scheme='light'){
  const colors=themes[scheme];
  let winHeight=800, status=initialStatus;
  const listeners=new Map(), calls=[];
  const subscribe=(key,fn)=>{const group=listeners.get(key)||new Set();group.add(fn);listeners.set(key,group);return {remove:()=>group.delete(fn)};};
  const keyboard={metrics:()=>null,addListener:subscribe,dismiss:()=>calls.push('dismiss')};
  const native={View:'View',TextInput:'TextInput',ActivityIndicator:'ActivityIndicator',FlatList:'FlatList',Pressable:'Pressable',TouchableOpacity:'TouchableOpacity',RefreshControl:'RefreshControl',
    Platform:{OS:os},useWindowDimensions:()=>({width:360,height:winHeight}),Keyboard:keyboard,
    AppState:{addEventListener:()=>({remove(){}})},PanResponder:{create:()=>({panHandlers:{}})},
    StyleSheet:{create:styles=>styles,absoluteFill:{position:'absolute',top:0,left:0,right:0,bottom:0},hairlineWidth:1},
    Animated:{View:'AnimatedView',Value:class{interpolate(){return 0;}},timing:()=>({start(){},stop(){}}),spring:()=>({start(){}})}};
  const params={threadId:'resolve',orderId};
  const router={canGoBack:()=>true,back:()=>calls.push('back:exact-order'),navigate:()=>calls.push('wrong-fallback')};
  const io={openOrderConversation:async input=>{calls.push(['resolve',input]);return {threadId,context:{orderId}};},
    resolveConversationFromContext:async input=>{calls.push(['resolve-context',input.brandId]);return {threadId,context:{brandId:input.brandId}};},
    getConversationThread:async()=>({threadId,status,messages:[],endCursor:null,hasNextPage:false}),
    listThreadOrders:async()=>({items:[]}),markConversationRead:async()=>{},sendMessage:()=>{throw Error('No message send');}};
  const fail=()=>{throw Error('Unexpected action');};
  const mock={
    react:React,'react-native':native,
    'react-native-reanimated':{__esModule:true,default:{View:'KeyboardAvoidedView'},Easing:{out:x=>x,cubic:x=>x},useAnimatedStyle:fn=>fn(),useSharedValue:initial=>React.useRef({value:initial}).current,withTiming:v=>v},
    'expo-router':{router,useLocalSearchParams:()=>params,useFocusEffect:cb=>React.useEffect(cb,[cb])},
    'react-native-safe-area-context':{SafeAreaView:'SafeAreaView',useSafeAreaInsets:()=>({top:24,bottom:16})},
    '@/src/styles/tokens':{tokens},'@/src/theme/ThemeProvider':{useTheme:()=>({theme:{colors}})},
    '@/components/ui/AppText':{AppText:'AppText'},'@/components/ui/KeyboardAwareFormScroll':{useKeyboardFormField:()=>null},
    '@/components/ui/IconButton':{IconButton:'IconButton'},'@/components/ui/Button':{Button:'Button'},'@/components/ui/Header':{Header:({left,right,...p})=>React.createElement('Header',p,left,right)},
    '@/components/ui/Skeleton':{Skeleton:'Skeleton'},'@/components/ui/StableImage':{StableImage:'StableImage'},'@/components/ui/AppFloatingMenu':{AppFloatingMenu:()=>null},
    '@/components/messaging/EmojiPickerPanel':{__esModule:true,default:()=>null},'@/components/messaging/MessageReceiptTicks':{MessageReceiptTicks:()=>null},
    '@/components/messaging/MessageImageViewer':{MessageImageViewer:()=>null},'@/components/ui/MuseLoader':{MuseLoader:()=>null},
    '@/src/hooks/useScopedMediaPicker':{useScopedMediaPicker:()=>({pick:fail})},'@/src/hooks/useResolvedImageUri':{useResolvedImageUri:()=>null},
    '@/src/features/messaging/FocusedRunwayComposer':{FocusedRunwayComposer:()=>React.createElement('FocusedRunwayComposer')},
    '@/src/features/messaging/pendingSend':{attachmentsAwaitingUpload:()=>false,composerHasSendableContent:text=>Boolean(text.trim())},
    '@/src/features/messaging/contentReference':{contentReferenceFromParams:()=>null,contentReferenceFromMetadata:()=>null,contentReferenceLabel:()=>'',contentReferenceRoute:fail,contentReferenceToSendFields:()=>({})},
    '@/src/api/MessagingApi':{MessagingApi:io,createMessageClientId:fail},'@/src/api/httpClient':{getApiSessionScope:()=>1},
    '@/src/api/BrandApi':{brandApi:{getProfileById:async()=>null}},'@/src/utils/imageCompression':{compressPickedImage:fail},'@/src/utils/uploadValidation':{getMobileUploadValidationMessage:fail},
    '@/src/auth/AuthContext':{useAuth:()=>({status:'authenticated',user:{id:actorId},token:'fixture'})},
    '@/src/realtime/messaging':{refreshUnreadMessageCount:async()=>{},setActiveMessageThreadId:()=>{},useMessagingRealtimeChannel:()=>{}},
    '@/src/utils/mobileNavigation':{backOrNavigate:fallback=>calls.push(['back-to-exact-runway',fallback]),drillDownPush:fail},
    '@/src/toast/ToastContext':{useToast:()=>({error:fail,info:fail,success:fail})},
    '@/src/utils/navPerf':{navPerf:new Proxy({},{get:()=>()=>{}})},
  };
  const load=(rel)=>{const mod={exports:{}};new Function('module','exports','require',ts.transpileModule(read(rel),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText)(mod,mod.exports,id=>{if(!(id in mock))throw Error('Unexpected dependency '+id);return mock[id];});return mod.exports;};
  mock['@/components/ui/Input']=load('components/ui/Input.tsx');
  mock['@/components/ui/KeyboardAvoider']=load('components/ui/KeyboardAvoider.tsx');
  mock['@/components/ui/AppBackButton']=load('components/ui/AppBackButton.tsx');
  mock['@/src/features/messaging/FocusedRunwayComposer']=load('src/features/messaging/FocusedRunwayComposer.tsx');
  const Screen=load('app/messages/[threadId].tsx').default;
  return {Screen,listeners,calls,params,setHeight:h=>{winHeight=h;},emit:(key,height)=>{for(const cb of listeners.get(key)||[])cb({endCoordinates:{height},duration:200});}};
}
for(const os of ['android','ios']){
  test('actual order conversation keeps same draft and native input through '+os+' keyboard transitions and Back',async()=>{
    const h=harness(os);let tree;
    await act(async()=>{tree=create(React.createElement(h.Screen));});
    const field=()=>tree.root.findByType('TextInput');
    assert.deepEqual(h.calls,[['resolve',{orderId}]]);
    assert.equal(field().props.editable,true);assert.equal(field().props.multiline,true);assert.equal(field().props.blurOnSubmit,false);
    await act(async()=>field().props.onFocus({}));
    assert.ok(tree.root.findAllByType('View').every(v=>!flatten(v.props.style).transform),'ordinary focused input must not transform its geometry');
    const nativeNode=field();
    if(os==='android'){
      assert.equal(tree.root.findAllByType('KeyboardAvoidedView').length,0,'system adjustResize owns Android inset');
      assert.equal(h.listeners.get('keyboardDidShow')?.size,1,'only emoji height observer; no full extra padding listener');
    }else{
      assert.equal(tree.root.findAllByType('KeyboardAvoidedView').length,1,'existing iOS keyboard avoider retained');
    }
    await act(async()=>{h.setHeight(480);h.emit(os==='android'?'keyboardDidShow':'keyboardWillShow',320);if(os==='ios')h.emit('keyboardWillChangeFrame',320);});
    assert.equal(field(),nativeNode,'same native input survives keyboard height change');
    assert.equal(field().props.editable,true);
    await act(async()=>field().props.onChangeText('unsent fixture draft'));
    assert.equal(field().props.value,'unsent fixture draft');
    await act(async()=>{h.setHeight(800);h.emit(os==='android'?'keyboardDidHide':'keyboardWillHide',0);});
    assert.equal(field(),nativeNode);
    assert.equal(field().props.value,'unsent fixture draft');
    const back=tree.root.findAllByType('IconButton').find(x=>x.props.testID==='app-back-button');
    assert.ok(back,'existing actual Back pointer remains mounted');
    await act(async()=>back.props.onPress());
    assert.deepEqual(h.calls,[['resolve',{orderId}],'back:exact-order']);
    await act(async()=>tree.unmount());
  });
  test(os+' read-only ordinary thread cannot edit',async()=>{
    const h=harness(os,'READ_ONLY');let tree;
    await act(async()=>{tree=create(React.createElement(h.Screen));});
    assert.equal(tree.root.findByType('TextInput').props.editable,false);
    await act(async()=>tree.unmount());
  });
}
for (const os of ['android','ios']) for (const scheme of ['light','dark']) {
  test('focused Runway real route '+os+' '+scheme+' keeps native input, visible pill and separate Back through IME',async()=>{
    const h=harness(os,'OPEN',scheme);
    Object.assign(h.params,{threadId:'resolve',orderId:undefined,brandId:actorId,runwayComposer:'focused',refKind:'DESIGN',refId:orderId});
    let tree, focus=0, blur=0;
    const flush=()=>new Promise(resolve=>setTimeout(resolve,15));
    await act(async()=>{tree=create(React.createElement(h.Screen),{createNodeMock:node=>node.type==='TextInput'?{focus:()=>focus++,blur:()=>blur++}:null});});
    await act(async()=>flush());
    const field=()=>tree.root.findByType('TextInput');
    const composer=tree.root.findByProps({testID:'runway-focused-composer'});
    const pill=tree.root.findByProps({testID:'runway-focused-message-pill'});
    const back=tree.root.findAllByType('IconButton').find(node=>node.props.testID==='app-back-button');
    const send=()=>tree.root.findByProps({testID:'runway-focused-message-send'});
    assert.equal(focus,1,'one native autofocus on resolved route');
    assert.equal(field().props.editable,true);assert.equal(field().props.accessibilityLabel,'Message Brand');
    assert.equal(field().props.placeholderTextColor,themes[scheme].textMuted);
    assert.equal(flatten(pill.props.style).borderColor,themes[scheme].textSecondary);
    assert.equal(flatten(pill.props.style).backgroundColor,themes[scheme].surfaceRecessed);
    assert.equal(flatten(pill.props.style).minHeight,44);
    assert.equal(flatten(composer.props.style).flexShrink,0);
    assert.equal(back.props.variant,'solid');assert.equal(back.props.size,44);
    assert.equal(composer.findAllByProps({testID:'app-back-button'}).length,0,'Back not nested in composer');
    const header=tree.root.findByType('Header');
    assert.ok(header.findByProps({testID:'app-back-button'}));
    assert.equal(header.props.singleRow,true);
    assert.equal(flatten(header.props.style).flexShrink,0);
    assert.equal(tree.root.findByType('FlatList').props.scrollEnabled,false);
    assert.equal(tree.root.findByType('FlatList').props.pointerEvents,'none');
    assert.equal(tree.root.findAllByType('KeyboardAvoidedView').length,os==='ios'?1:0);
    assert.deepEqual(h.calls,[['resolve-context',actorId]]);
    assert.equal(send().props.disabled,true);
    const nativeNode=field();
    await act(async()=>field().props.onFocus({}));
    await act(async()=>{h.setHeight(330);h.emit(os==='android'?'keyboardDidShow':'keyboardWillShow',470);if(os==='ios')h.emit('keyboardWillChangeFrame',470);});
    assert.equal(field(),nativeNode);assert.equal(focus,1);
    await act(async()=>field().props.onChangeText('unsent fixture'));
    assert.equal(field().props.value,'unsent fixture');
    assert.equal(send().props.disabled,false);assert.equal(focus,1);
    assert.equal(field().props.blurOnSubmit,false);
    assert.equal(field().props.onSubmitEditing,undefined);
    await act(async()=>{h.setHeight(800);h.emit(os==='android'?'keyboardDidHide':'keyboardWillHide',0);});
    assert.equal(field(),nativeNode);assert.equal(field().props.value,'unsent fixture');
    assert.equal(composer.findAllByProps({testID:'app-back-button'}).length,0);
    await act(async()=>back.props.onPress());
    assert.deepEqual(h.calls,[['resolve-context',actorId],'dismiss',['back-to-exact-runway','/']]);
    await act(async()=>tree.unmount());
    assert.deepEqual(h.calls,[['resolve-context',actorId],'dismiss',['back-to-exact-runway','/'],'dismiss']);
    assert.equal(focus,1,'route cleanup never refocuses an unmounted input');
  });
}
test('focused Runway read-only route cannot autofocus, edit or send',async()=>{
  const h=harness('android','READ_ONLY');Object.assign(h.params,{threadId:'resolve',orderId:undefined,brandId:actorId,runwayComposer:'focused',refKind:'DESIGN',refId:orderId});
  let tree,focus=0;
  await act(async()=>{tree=create(React.createElement(h.Screen),{createNodeMock:node=>node.type==='TextInput'?{focus:()=>focus++,blur:()=>{}}:null});});
  assert.equal(focus,0);
  const field=tree.root.findByType('TextInput');assert.equal(field.props.editable,false);
  await act(async()=>field.props.onChangeText('blocked'));assert.equal(field.props.value,'');
  const send=tree.root.findByProps({testID:'runway-focused-message-send'});assert.equal(send.props.disabled,true);
  await act(async()=>send.props.onPress());
  assert.deepEqual(h.calls,[['resolve-context',actorId]]);
  await act(async()=>tree.unmount());
});
