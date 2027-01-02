const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const React=require('react'),{create,act}=require('react-test-renderer');
const {createScriptRequire}=require('./helpers/mobile-script-require');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
let frameId=0,frames=new Map(),keyboardListeners=new Map(),dimListeners=[],windowSize={width:360,height:800},metrics=null,focused=null,measureCallbacks=[],scrolls=[],spacers=[];
const requestAnimationFrame=fn=>{frames.set(++frameId,fn);return frameId};
const cancelAnimationFrame=id=>frames.delete(id);
const flushFrames=async()=>act(async()=>{const pending=[...frames.values()];frames.clear();for(const run of pending)run()});
const scroll=React.forwardRef((props,ref)=>{React.useImperativeHandle(ref,()=>({scrollTo:options=>scrolls.push(options)}),[]);return React.createElement('ScrollView',props,props.children)});
const input=React.forwardRef((props,ref)=>React.createElement('TextInput',props));input.State={currentlyFocusedInput:()=>focused};
const native={View:'View',Animated:{Value:class{constructor(v){this.value=v}interpolate(config){return config}},timing:()=>({start(){},stop(){}}),View:'AnimatedView'},StyleSheet:{create:x=>x,absoluteFill:{}},TextInput:input,Platform:{OS:'android'},
  Dimensions:{get:()=>windowSize,addEventListener:(name,fn)=>{dimListeners.push(fn);return{remove:()=>{dimListeners=dimListeners.filter(x=>x!==fn)}}}},
  Keyboard:{metrics:()=>metrics,addListener:(name,fn)=>{keyboardListeners.set(name,fn);return{remove:()=>keyboardListeners.delete(name)}}}};
const colors={danger:'#f00',primary:'#9333ea',border:'#aaa',surfaceRecessed:'#eee',textPrimary:'#111',text:'#111',textMuted:'#888',textPlaceholder:'#888',textSecondary:'#888'};
const fixture=createScriptRequire({repoRoot:root,globals:{requestAnimationFrame,cancelAnimationFrame},mocks:{react:React,'react-native':native,
 'react-native-reanimated':{__esModule:true,default:{ScrollView:scroll,View:({style})=>{spacers.push(style);return React.createElement('Spacer',{style})}},useSharedValue:v=>{const r=React.useRef({value:v});return r.current},useAnimatedStyle:fn=>fn()},
 '@/components/ui/AppText':{AppText:'AppText'},'@/src/theme/ThemeProvider':{useTheme:()=>({theme:{colors}})},
 '@/src/styles/tokens':{tokens:{spacing:{xs:4,sm:8,md:12,lg:16,'2xl':24},radius:{lg:8},fontFamily:{semiBold:'fixture'},typography:{body:{size:16,lineHeight:22}},}},
}});
const {Input}=fixture('@/components/ui/Input'),{KeyboardAwareFormScroll}=fixture('@/components/ui/KeyboardAwareFormScroll');
const {NotificationCount}=fixture('@/components/navigation/NotificationCount');
const mockFocus=()=>({measureInWindow:cb=>measureCallbacks.push(cb)});
const hasScale=tree=>tree.root.findAllByType('View').some(x=>Array.isArray(x.props.style)&&x.props.style.some(s=>s&&Array.isArray(s.transform)&&s.transform.some(t=>t.scale===1.015)));
const editable=tree=>tree.root.findByType('TextInput');
(async()=>{
 assert.match(fs.readFileSync(path.join(root,'app/(tabs)/me-edit.tsx'),'utf8'),/<KeyboardAwareFormScroll\s+stableFocusGeometry/);
 let tree,changes=[];
 await act(async()=>{tree=create(React.createElement(KeyboardAwareFormScroll,{stableFocusGeometry:true,bottomOffset:24},React.createElement(Input,{label:'First Name',value:'Fixture',variant:'bare',onChangeText:v=>changes.push(v)})))});
 focused=mockFocus();await act(async()=>editable(tree).props.onFocus({}));assert(!hasScale(tree),'Profile input focus must not transform native caret geometry');assert.equal(editable(tree).props.value,'Fixture');assert.equal(changes.length,0);assert.equal(frames.size,0,'no measure while IME closed');
 // Android adjustResize can shrink viewport BEFORE didShow; event reports actual
 // screen keyboard boundary, so one clearance frame must not double-subtract.
 windowSize={width:360,height:500};await act(async()=>dimListeners.forEach(fn=>fn({window:windowSize})));
 metrics={height:300,screenY:524};await act(async()=>keyboardListeners.get('keyboardDidShow')({endCoordinates:metrics}));
 await act(async()=>editable(tree).props.onFocus({}));assert.equal(frames.size,1,'duplicate focus and keyboard events coalesce');await flushFrames();assert.equal(measureCallbacks.length,1);
 await act(async()=>measureCallbacks.shift()(0,420,200,52));assert.equal(scrolls.length,1);assert.equal(scrolls[0].y,8,'uses resized visible boundary, not height minus keyboard twice');assert.equal(scrolls[0].animated,true);
 await act(async()=>editable(tree).props.onFocus({}));await flushFrames();assert.equal(measureCallbacks.length,1);
 focused=mockFocus();await act(async()=>editable(tree).props.onFocus({}));await act(async()=>measureCallbacks.shift()(0,430,200,52));assert.equal(scrolls.length,1,'stale delayed measure cannot move new focused field');
 await flushFrames();assert.equal(measureCallbacks.length,1);await act(async()=>measureCallbacks.shift()(0,180,200,52));assert.equal(scrolls.length,1,'already visible field receives no scroll');
 await act(async()=>editable(tree).props.onFocus({}));assert.equal(frames.size,1);await act(async()=>keyboardListeners.get('keyboardDidHide')());assert.equal(frames.size,0,'hide cancels pending focus');
 await act(async()=>editable(tree).props.onBlur({}));assert(!hasScale(tree));assert.equal(changes.length,0,'focus/blur never triggers editing');await act(async()=>tree.unmount());
 // Other forms and composer keep the approved default 1.015 focus semantic.
 await act(async()=>{tree=create(React.createElement(Input,{label:'Other field',value:'Fixture'}))});await act(async()=>editable(tree).props.onFocus({}));assert(hasScale(tree),'Default field focus behavior unchanged');await act(async()=>tree.unmount());
 await act(async()=>{tree=create(React.createElement(NotificationCount,{count:7}))});assert.equal(tree.root.findByType('AppText').props.tone,'primary');assert.equal(tree.root.findByType('AppText').props.children,7);await act(async()=>tree.update(React.createElement(NotificationCount,{count:7,inverse:true})));assert.equal(tree.root.findByType('AppText').props.tone,'inverse','explicit contrast exception unchanged');await act(async()=>tree.unmount());
 console.log('Mounted profile keyboard geometry: no caret-scale, coalesced single resize clearance, stale focus/visible field/hide cancellation, default focus and notification token preserved.');
})().catch(e=>{console.error(e);process.exitCode=1});
