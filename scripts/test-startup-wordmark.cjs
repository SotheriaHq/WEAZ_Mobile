const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),React=require('react');
const {act,create}=require('react-test-renderer');
const {createScriptRequire}=require('./helpers/mobile-script-require');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
let reduced=false,theme='light',timings=[];
// The module VM does not inherit Node timers. Inject a deterministic native
// timer boundary so a stalled trace must still reveal static branding.
let nextTimer=0,nextFrame=0;
const fallbackTimers=new Map(),frames=new Map();
const fallbackClock={
 setTimeout(callback,delay){const id=++nextTimer;fallbackTimers.set(id,{callback,delay});return id;},
 clearTimeout(id){fallbackTimers.delete(id);},
 requestAnimationFrame(callback){const id=++nextFrame;frames.set(id,callback);return id;},
 cancelAnimationFrame(id){frames.delete(id);},
};
async function frame(){const callbacks=[...frames.values()];frames.clear();await act(async()=>callbacks.forEach(cb=>cb()));}
async function fireTimer(delay){const entry=[...fallbackTimers].find(([,v])=>v.delay===delay);assert.ok(entry,'expected timer '+delay);fallbackTimers.delete(entry[0]);await act(async()=>entry[1].callback());}
const host=x=>x;
const native={View:host('View'),Text:host('Text'),Image:host('Image'),StyleSheet:{create:x=>x,absoluteFillObject:{position:'absolute',top:0,right:0,bottom:0,left:0}},useColorScheme:()=>theme,useWindowDimensions:()=>({width:390,height:800})};
const animated={
 createAnimatedComponent:component=>component,View:host('AnimatedView'),
 useReducedMotion:()=>reduced,useSharedValue:value=>React.useRef({value}).current,
 useAnimatedProps:fn=>fn(),useAnimatedStyle:fn=>fn(),
 withTiming:(value,options,callback)=>{timings.push({value,options,callback});return 0},
 cancelAnimation:()=>{},runOnJS:fn=>fn,withRepeat:(value,count,reverse)=>{assert.equal(count,-1);assert.equal(reverse,true);return value},
 Easing:{bezier:()=>x=>x},Extrapolation:{CLAMP:'clamp'},
 interpolate:(value,input,output)=>value<=input[0]?output[0]:value>=input.at(-1)?output.at(-1):output[0],
};
const svg={__esModule:true,default:host('Svg'),Circle:host('Circle'),ClipPath:host('ClipPath'),Defs:host('Defs'),FeGaussianBlur:host('FeGaussianBlur'),Filter:host('Filter'),G:host('G'),LinearGradient:host('Gradient'),Mask:host('Mask'),Path:host('Path'),Rect:host('Rect'),Stop:host('Stop')};
const newFixture=()=>createScriptRequire({repoRoot:root,globals:fallbackClock,mocks:{
 react:React,'react-native':native,'react-native-reanimated':{__esModule:true,default:animated,...animated},
 'react-native-svg':svg,'expo-status-bar':{StatusBar:host('StatusBar')},'expo-image':{Image:host('Image')},
 '../../assets/images/aru-wordmark-light.png':'full-wordmark-asset',
}});
const fixture=newFixture();
const {StartupWordmark,STARTUP_NATIVE_HIDE_TIMEOUT_MS,STARTUP_TRACE_WATCHDOG_MS,STARTUP_ATTRIBUTION_HOLD_MS}=fixture('@/src/brand/StartupWordmark');
const model=fixture('@/src/brand/startupWordmarkGeometry');
async function main(){
 const configured=JSON.parse(fs.readFileSync(path.join(root,'app.json'),'utf8')).expo.plugins.find(p=>Array.isArray(p)&&p[0]==='expo-splash-screen')[1];
 assert.equal(configured.image,'./assets/images/aru-startup-ink-point.png');assert.equal(configured.dark.image,configured.image);
 const seedAsset=fs.readFileSync(path.join(root,'assets/images/aru-startup-ink-point.png'));
 assert.equal(seedAsset.readUInt32BE(16),720);assert.equal(seedAsset.readUInt32BE(20),720);
 assert.equal(seedAsset[24],8);assert.equal(seedAsset[25],6,'RGBA native seed');
 const zlib=require('node:zlib');let chunks=[];for(let at=8;at<seedAsset.length;){const len=seedAsset.readUInt32BE(at);if(seedAsset.toString('ascii',at+4,at+8)==='IDAT')chunks.push(seedAsset.subarray(at+8,at+8+len));at+=12+len;}
 const raw=zlib.inflateSync(Buffer.concat(chunks)),stride=720*4;let prev=Buffer.alloc(stride),bounds=[720,720,-1,-1];
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0,at=0;y<720;y++){const filter=raw[at++],line=Buffer.alloc(stride);for(let x=0;x<stride;x++){const a=x>=4?line[x-4]:0,b=prev[x],c=x>=4?prev[x-4]:0;const pred=filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):filter===4?paeth(a,b,c):0;line[x]=(raw[at++]+pred)&255;if(x%4===3&&line[x]>=128){const i=(x-3)/4;bounds=[Math.min(bounds[0],i),Math.min(bounds[1],y),Math.max(bounds[2],i),Math.max(bounds[3],y)];}}prev=line;}
 assert.ok(bounds[2]-bounds[0]<14&&bounds[3]-bounds[1]<14,'native splash is ONLY one dot, not a logo');
 assert.ok(Math.abs((bounds[0]+bounds[2])/2-model.STARTUP_INK_POINT.x)<2);
 assert.ok(Math.abs((bounds[1]+bounds[3])/2-(model.STARTUP_INK_POINT.y+(720-272)/2))<2,'native and JS seed center agree');
 assert.ok((Math.hypot(model.STARTUP_INK_POINT.x-360,model.STARTUP_INK_POINT.y-136)+model.STARTUP_INK_POINT.radius)*model.STARTUP_MARK_WIDTH/720<96,'native seed fits Android center safe circle');assert.equal(configured.imageWidth,model.STARTUP_MARK_WIDTH);assert.equal(configured.backgroundColor,model.startupBackground('light'));assert.equal(configured.dark.backgroundColor,model.startupBackground('dark'));
 assert.equal(model.ARU_STARTUP_STROKES.length,5);assert.ok(model.ARU_STARTUP_STROKES[0].d.startsWith('M94 176'),'bottom endpoint leads to apex, not two limbs');assert.equal(model.ARU_STARTUP_STROKES[0].start,0);assert.equal(model.ARU_STARTUP_STROKES.at(-1).end,1);
 assert.ok((model.ARU_STARTUP_WORDMARK_PATH.match(/C/g)||[]).length>100,'smooth traced curves, not typed or rectangular text');
 const duration=model.STARTUP_TRACE_DURATION_MS;
 let visible=0,screen,hideCalls=0,recoverCalls=0,resolveHide;
 const hideNative=()=>{hideCalls++;return new Promise(resolve=>{resolveHide=resolve;});};
 const props={hideNative,recoverNativeHide:()=>recoverCalls++,onTraceComplete:()=>visible++,loading:true};
 await act(async()=>{screen=create(React.createElement(StartupWordmark,props))});
 assert.equal(visible,0);assert.equal(fallbackTimers.size,0,'no clock before actual JS layout');
 assert.equal(screen.root.findAllByProps({testID:'startup-attribution'}).length,0,'no attribution before the drawing');
 assert.equal(screen.root.findAllByProps({testID:'startup-static-wordmark'}).length,0,'no full raster at handoff');
 assert.equal(screen.root.findAllByProps({testID:'startup-ink-seed'}).length,1);
 const mountedSvg=screen.root.findByType('Svg');
 assert.equal(screen.root.findAllByProps({testID:'startup-loading'}).length,0);
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 assert.equal(hideCalls,1);assert.equal(timings.length,0,'no trace behind native splash');assert.equal(fallbackTimers.size,1);
 await act(async()=>resolveHide());
 assert.equal(timings.length,1,'trace starts in the first commit after hide acknowledgment, without waiting an extra frame');assert.equal(frames.size,0);assert.equal(fallbackTimers.size,1);assert.equal(timings[0].options.duration,duration);
 assert.equal(screen.root.findAllByType('Svg').length,1);
 assert.equal(screen.root.findByType('Svg'),mountedSvg,'same SVG before and during trace');
 assert.equal(screen.root.findAllByType('Image').length,0,'complete raster cannot obscure trace');
 assert.equal(model.ARU_STARTUP_STROKES[0].start,0);assert.ok(model.ARU_STARTUP_STROKES[0].end>0);
 for(let index=1;index<model.ARU_STARTUP_STROKES.length;index++) assert.equal(model.ARU_STARTUP_STROKES[index].start,model.ARU_STARTUP_STROKES[index-1].end,'one sequential front');
 assert.equal(duration,2600,'restore the pre-regression approved drawing timing');
 assert.equal(model.startupTraceProgress(0),0);assert.equal(model.startupTraceProgress(1),1);
 const totalLength=model.ARU_STARTUP_STROKES.reduce((sum,stroke)=>sum+stroke.length+2,0);
 for(const stroke of model.ARU_STARTUP_STROKES)assert.ok(Math.abs((stroke.end-stroke.start)-(stroke.length+2)/totalLength)<1e-10);
 for(const point of [.01,.2,.5,.8])assert.equal(model.startupTraceProgress(point),point,'steady nonzero trace velocity');
 for(let i=1;i<=100;i++) assert.ok(model.startupTraceProgress(i/100)>=model.startupTraceProgress((i-1)/100));
 assert.equal(screen.root.findByProps({testID:'startup-wordmark'}).props.style[1].backgroundColor,'#FFFFFF');
 const ink=screen.root.findByProps({testID:'startup-ink-seed'}).props.style;
 assert.equal(ink.backgroundColor,model.STARTUP_INK_POINT.color);assert.ok(ink.width>0&&ink.width<4);
 assert.equal(ink.left+ink.width/2,model.STARTUP_INK_POINT.x*model.STARTUP_MARK_WIDTH/720);
 assert.equal(screen.root.findAllByType('Mask').length,1);
 const silhouettes=screen.root.findAllByType('Path').filter(x=>x.props.d===model.ARU_STARTUP_WORDMARK_PATH);
 assert.equal(silhouettes.length,2);assert.equal(silhouettes[0].props.mask,silhouettes[1].props.mask,'same live mask for the projection');
 assert.equal(silhouettes[1].props.filter,undefined,'upright logo has no shadow/filter');
 assert.equal(screen.root.findAllByType('G')[1].props.transform,model.STARTUP_FLOOR_PROJECTION.transform);
 assert.equal(model.STARTUP_FLOOR_PROJECTION.transform,'matrix(.36 0 -.70 -.28 521.59 326.16)','A/R joint aligned broader floor projection casts rightward toward U, not three separated shapes');
 assert.equal(screen.root.findAllByType('Text').length,0,'no attribution during trace');
 // Rendering the final mask does not remove the drawing surface or gate yet.
 await act(async()=>timings[0].callback(true));
 assert.equal(visible,0,'attribution has a visible dwell before opening shell');
 assert.equal(screen.root.findByType('Svg'),mountedSvg,'no raster swap after drawing');
 assert.deepEqual(screen.root.findAllByType('Text').map(x=>x.props.children),['Powered by','Soteria','Genesis']);
 assert.equal(screen.root.findAllByType('Text')[1].props.style[1].color,'#104537');
 assert.equal(screen.root.findAllByType('Text')[2].props.style[1].color,'#766044');
 assert.equal(screen.root.findAllByType('Text')[1].props.style[0].fontWeight,'500');
 assert.equal(screen.root.findAllByType('Text')[2].props.style[0].fontWeight,'500');
 // Native callback then attribution dwell, no premature shell switch.
 await frame();await frame();await fireTimer(STARTUP_ATTRIBUTION_HOLD_MS);
 assert.equal(visible,1);assert.equal(screen.root.findAllByProps({testID:'startup-static-wordmark'}).length,0);
 assert.equal(screen.root.findAllByType('Svg').length,1);assert.equal(fallbackTimers.size,0);
 await act(async()=>timings[0].callback(true));assert.equal(visible,1,'duplicate native completion ignored');
 await act(async()=>screen.unmount());assert.equal(frames.size,0);
 // Native hide watchdog and animation watchdog recover a stalled bridge/UI callback.
 timings=[];await act(async()=>{screen=create(React.createElement(StartupWordmark,props))});
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 await fireTimer(STARTUP_NATIVE_HIDE_TIMEOUT_MS);assert.equal(recoverCalls,1);await frame();await frame();
 await fireTimer(STARTUP_TRACE_WATCHDOG_MS);assert.equal(visible,1);
 assert.equal(screen.root.findAllByType('Svg').length,1);
 await frame();await frame();await fireTimer(STARTUP_ATTRIBUTION_HOLD_MS);assert.equal(visible,2);
 await act(async()=>resolveHide());assert.equal(frames.size,0,'late native hide cannot restart trace');
 await act(async()=>screen.unmount());assert.equal(fallbackTimers.size,0);
 // Unmount before hide/paint cancels clocks; rejection invokes only supported fallback.
 await act(async()=>{screen=create(React.createElement(StartupWordmark,props))});
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 await act(async()=>screen.unmount());await act(async()=>resolveHide());
 assert.equal(fallbackTimers.size,0);assert.equal(frames.size,0);assert.equal(visible,2);
 await act(async()=>{screen=create(React.createElement(StartupWordmark,{...props,hideNative:()=>Promise.reject(new Error('mock bridge failure')),recoverNativeHide:()=>{throw new Error('mock native fallback failure')}}))});
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 assert.equal(visible,3,'failed native bridge does not hold route indefinitely');assert.equal(frames.size,0);assert.equal(fallbackTimers.size,0);
 await act(async()=>screen.unmount());
 // Reduced motion never starts native vector trace, even if boot is fast.
 reduced=true;theme='dark';timings=[];
 await act(async()=>{screen=create(React.createElement(StartupWordmark,props))});
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 await act(async()=>resolveHide());await frame();await frame();await frame();await frame();await fireTimer(STARTUP_ATTRIBUTION_HOLD_MS);assert.equal(visible,4);
 assert.equal(screen.root.findAllByType('Svg').length,0);
 assert.equal(screen.root.findByProps({testID:'startup-static-wordmark'}).props.style.opacity,1);
 assert.ok(screen.root.findByProps({testID:'startup-wordmark'}).props.accessibilityLabel.includes('Powered by Soteria Genesis'));
 assert.equal(screen.root.findByProps({testID:'startup-wordmark'}).props.style[1].backgroundColor,'#FFFFFF');
 assert.equal(timings.length,0);assert.equal(screen.root.findAllByProps({testID:'startup-wait-pulse'}).length,0);assert.equal(screen.root.findAllByProps({testID:'startup-loading'}).length,0);await act(async()=>screen.unmount());
 // Real mounted persistent gate: fast shell stays mounted underneath the same
 // introduction; slow readiness remains visibly loading after the UI callback.
 reduced=false;
 const gateFixture=newFixture(),{ColdStartupGate}=gateFixture('@/src/brand/ColdStartupGate');
 const gateProps={hideNative,recoverNativeHide:()=>recoverCalls++};
 const node=ready=>React.createElement(ColdStartupGate,{...gateProps,shellReady:ready},ready?React.createElement('View',{testID:'ready-shell'}):null);
 timings=[];await act(async()=>{screen=create(node(false))});
 const startup=screen.root.findByProps({testID:'startup-wordmark'});
 await act(async()=>startup.props.onLayout());
 await act(async()=>screen.update(node(true)));
 assert.equal(screen.root.findByProps({testID:'startup-wordmark'}),startup,'font and shell transition preserves same mounted wordmark');
 assert.equal(screen.root.findAllByProps({testID:'ready-shell'}).length,0,'heavy routed tree not mounted during first trace');
 assert.equal(screen.root.findAllByProps({testID:'startup-loading'}).length,0);
 await act(async()=>resolveHide());await frame();await frame();
 assert.equal(screen.root.findAllByProps({testID:'cold-startup-overlay'}).length,1);
 await act(async()=>timings[0].callback(true));assert.equal(screen.root.findAllByProps({testID:'cold-startup-overlay'}).length,1);
 assert.equal(screen.root.findAllByProps({testID:'ready-shell'}).length,0,'heavy shell cannot mount before visible attribution dwell');
 await frame();await frame();await fireTimer(STARTUP_ATTRIBUTION_HOLD_MS);assert.equal(screen.root.findAllByProps({testID:'cold-startup-overlay'}).length,0);
 await act(async()=>screen.unmount());
 await act(async()=>{screen=create(node(true))});
 assert.equal(screen.root.findAllByProps({testID:'cold-startup-overlay'}).length,0,'same process remount does not replay');
 await act(async()=>screen.unmount());
 const {ColdStartupGate:FreshGate}=newFixture()('@/src/brand/ColdStartupGate');
 const slow=ready=>React.createElement(FreshGate,{...gateProps,shellReady:ready},React.createElement('View',{testID:'slow-shell'}));
 timings=[];await act(async()=>{screen=create(slow(false))});
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 await act(async()=>resolveHide());await frame();await frame();
 await act(async()=>timings[0].callback(true));
 assert.equal(screen.root.findAllByProps({testID:'startup-loading'}).length,0,'no visible loading overlay during attribution');
 assert.equal(screen.root.findAllByProps({testID:'startup-wait-pulse'}).length,0,'do not pulse during attribution dwell');
 assert.ok(screen.root.findByProps({testID:'startup-ink-seed'}));
 await frame();await frame();await fireTimer(STARTUP_ATTRIBUTION_HOLD_MS);
 assert.equal(screen.root.findAllByProps({testID:'startup-wait-pulse'}).length,1);
 assert.equal(timings.at(-1).value,1.025);
 assert.ok(screen.root.findByProps({testID:'startup-attribution'}));
 assert.equal(screen.root.findAllByProps({testID:'startup-loading'}).length,0);
 assert.match(screen.root.findByProps({testID:'startup-wordmark'}).props.accessibilityLabel,/Loading/);
 await act(async()=>screen.update(slow(true)));
 assert.equal(screen.root.findAllByProps({testID:'cold-startup-overlay'}).length,0);
 await act(async()=>screen.unmount());assert.equal(fallbackTimers.size,0);assert.equal(frames.size,0);
 const rootLayout=fs.readFileSync(path.join(root,'app/_layout.tsx'),'utf8');
 assert.match(rootLayout,/<ColdStartupGate shellReady=\{shellReady\} hideNative=\{hideNativeSplashOnce\}/);
 assert.match(rootLayout,/onShellReady\(\);/);
 assert.match(rootLayout,/AndroidSystemBarsRouteSync scheme="light" bootReady=\{false\}/);
 assert.match(rootLayout,/AndroidSystemBarsRouteSync scheme=\{scheme\} bootReady/,'actual app theme resumes after handoff');
 assert.ok(!/return <StartupFallback/.test(rootLayout),'no readiness branch remounts intro');
 console.log('PASS startup geometry, full brand, actual mounted cold gate handoff/one-shot/watchdogs/reduced motion; physical UI-thread drawing remains a device gate');
}
main().catch(e=>{console.error(e);process.exitCode=1});
