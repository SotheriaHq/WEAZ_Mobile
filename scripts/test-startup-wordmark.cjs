const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),React=require('react');
const {act,create}=require('react-test-renderer');
const {createScriptRequire}=require('./helpers/mobile-script-require');
global.IS_REACT_ACT_ENVIRONMENT=true;
const root=path.resolve(__dirname,'..');
let reduced=false,theme='light',timings=[];
// The module VM does not inherit Node timers. Inject a deterministic native
// timer boundary so a stalled trace must still reveal static branding.
let nextTimer=0;
const fallbackTimers=new Map();
const fallbackClock={
 setTimeout(callback,delay){const id=++nextTimer;fallbackTimers.set(id,{callback,delay});return id;},
 clearTimeout(id){fallbackTimers.delete(id);},
};
const host=x=>x;
const native={View:host('View'),Text:host('Text'),Image:host('Image'),StyleSheet:{create:x=>x},useColorScheme:()=>theme,useWindowDimensions:()=>({width:390,height:800})};
const animated={
 createAnimatedComponent:component=>component,View:host('AnimatedView'),
 useReducedMotion:()=>reduced,useSharedValue:value=>React.useRef({value}).current,
 useAnimatedProps:fn=>fn(),useAnimatedStyle:fn=>fn(),
 withTiming:(value,options,callback)=>{timings.push({value,options,callback});return value},
 Easing:{bezier:()=>x=>x},Extrapolation:{CLAMP:'clamp'},
 interpolate:(value,input,output)=>value<=input[0]?output[0]:value>=input.at(-1)?output.at(-1):output[0],
};
const svg={__esModule:true,default:host('Svg'),Circle:host('Circle'),ClipPath:host('ClipPath'),Defs:host('Defs'),FeGaussianBlur:host('FeGaussianBlur'),Filter:host('Filter'),G:host('G'),LinearGradient:host('Gradient'),Mask:host('Mask'),Path:host('Path'),Rect:host('Rect'),Stop:host('Stop')};
const fixture=createScriptRequire({repoRoot:root,globals:fallbackClock,mocks:{
 react:React,'react-native':native,'react-native-reanimated':{__esModule:true,default:animated,...animated},
 'react-native-svg':svg,'expo-status-bar':{StatusBar:host('StatusBar')},'expo-image':{Image:host('Image')},
 '../../assets/images/aru-wordmark-light.png':'full-wordmark-asset',
}});
const {StartupWordmark}=fixture('@/src/brand/StartupWordmark');
const model=fixture('@/src/brand/startupWordmarkGeometry');
async function main(){
 const configured=JSON.parse(fs.readFileSync(path.join(root,'app.json'),'utf8')).expo.plugins.find(p=>Array.isArray(p)&&p[0]==='expo-splash-screen')[1];
 assert.equal(configured.image,'./assets/images/aru-wordmark-light.png');assert.equal(configured.dark.image,configured.image);
 const seedAsset=fs.readFileSync(path.join(root,'assets/images/aru-wordmark-light.png'));
 assert.equal(seedAsset.readUInt32BE(16),720);assert.equal(seedAsset.readUInt32BE(20),272);
 assert.equal(seedAsset[24],8);assert.equal(seedAsset[25],6,'RGBA native complete mark');
 const zlib=require('node:zlib');let chunks=[];for(let at=8;at<seedAsset.length;){const len=seedAsset.readUInt32BE(at);if(seedAsset.toString('ascii',at+4,at+8)==='IDAT')chunks.push(seedAsset.subarray(at+8,at+8+len));at+=12+len;}
 const raw=zlib.inflateSync(Buffer.concat(chunks)),stride=720*4;let prev=Buffer.alloc(stride),bounds=[720,272,-1,-1];
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0,at=0;y<272;y++){const filter=raw[at++],line=Buffer.alloc(stride);for(let x=0;x<stride;x++){const a=x>=4?line[x-4]:0,b=prev[x],c=x>=4?prev[x-4]:0;const pred=filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):filter===4?paeth(a,b,c):0;line[x]=(raw[at++]+pred)&255;if(x%4===3&&line[x]>=128){const i=(x-3)/4;bounds=[Math.min(bounds[0],i),Math.min(bounds[1],y),Math.max(bounds[2],i),Math.max(bounds[3],y)];}}prev=line;}
 assert.ok(bounds[2]-bounds[0]>600&&bounds[3]-bounds[1]>200,'native PNG contains the complete ARU silhouette, not a dot');
 assert.ok(Math.hypot(720,272)*model.STARTUP_MARK_WIDTH/(2*720)<96,'complete logo fits Android center safe circle');assert.equal(configured.imageWidth,model.STARTUP_MARK_WIDTH);assert.equal(configured.backgroundColor,model.startupBackground('light'));assert.equal(configured.dark.backgroundColor,model.startupBackground('dark'));
 assert.equal(model.ARU_STARTUP_STROKES.length,5);assert.ok(model.ARU_STARTUP_STROKES[0].d.startsWith('M94 176'),'bottom endpoint leads to apex, not two limbs');assert.equal(model.ARU_STARTUP_STROKES[0].start,0);assert.equal(model.ARU_STARTUP_STROKES.at(-1).end,1);
 assert.ok((model.ARU_STARTUP_WORDMARK_PATH.match(/C/g)||[]).length>100,'smooth traced curves, not typed or rectangular text');
 const duration=model.STARTUP_TRACE_DURATION_MS;
 let visible=0,screen;
 await act(async()=>{screen=create(React.createElement(StartupWordmark,{onVisible:()=>visible++}))});
 assert.equal(visible,0);assert.equal(fallbackTimers.size,1,'one bounded static fallback timer');assert.equal(screen.root.findByProps({testID:'startup-attribution'}).props.style.opacity,undefined,'attribution visible from first frame');assert.equal(screen.root.findAllByType('Image').length,1,'complete independent raster behind the optional trace');assert.ok(screen.root.findByProps({testID:'startup-static-wordmark'}).props.style.opacity>0);
 assert.equal(screen.root.findAllByType('Svg').length,1);
 assert.equal(model.ARU_STARTUP_STROKES[0].start,0);assert.ok(model.ARU_STARTUP_STROKES[0].end>0);
 for(let index=1;index<model.ARU_STARTUP_STROKES.length;index++) assert.equal(model.ARU_STARTUP_STROKES[index].start,model.ARU_STARTUP_STROKES[index-1].end,'one sequential front');
 assert.equal(duration,1000,'bounded trace cannot delay boot');
 assert.equal(model.startupTraceProgress(0),0);assert.equal(model.startupTraceProgress(1),1);
 assert.ok(model.startupTraceProgress(.2)<.2 && model.startupTraceProgress(.8)>.8);
 assert.ok(Math.abs(model.startupTraceProgress(.5)-.5)<1e-5);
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
 assert.deepEqual(screen.root.findAllByType('Text').map(x=>x.props.children),['Powered by','Soteria','Genesis']);
 assert.equal(screen.root.findAllByType('Text')[1].props.style[1].color,'#104537');
 assert.equal(screen.root.findAllByType('Text')[2].props.style[1].color,'#766044');
 assert.equal(screen.root.findAllByType('Text')[1].props.style[0].fontWeight,'500');
 assert.equal(screen.root.findAllByType('Text')[2].props.style[0].fontWeight,'500');
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 assert.equal(visible,1);assert.equal(timings.length,1);assert.ok(timings[0].options.duration<=duration);
 const [fallbackId,fallback]=[...fallbackTimers.entries()][0];assert.equal(fallback.delay,duration);
 await act(async()=>{fallbackTimers.delete(fallbackId);fallback.callback();});assert.equal(screen.root.findByProps({testID:'startup-static-wordmark'}).props.style.opacity,1,'static fallback completes even without an animation callback');assert.equal(screen.root.findAllByType('Svg').length,0);assert.equal(timings.length,1);
 await act(async()=>screen.unmount());assert.equal(fallbackTimers.size,0);
 // Fast boot may unmount before the animation or timer. Cleanup is mandatory;
 // no artificial minimum splash dwell and no late state write.
 await act(async()=>{screen=create(React.createElement(StartupWordmark,{onVisible:()=>visible++}))});
 assert.equal(fallbackTimers.size,1);await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 await act(async()=>screen.unmount());assert.equal(fallbackTimers.size,0,'fast boot cancels fallback timer');
 reduced=true;theme='dark';timings=[];
 await act(async()=>{screen=create(React.createElement(StartupWordmark,{onVisible:()=>visible++}))});
 assert.equal(fallbackTimers.size,0,'reduced motion needs no fallback timer');assert.equal(screen.root.findAllByType('Image').length,1,'reduced motion paints complete raster directly');assert.equal(screen.root.findAllByType('Svg').length,0);assert.equal(screen.root.findByProps({testID:'startup-static-wordmark'}).props.style.opacity,1);
 assert.equal(screen.root.findByProps({testID:'startup-attribution'}).props.style.opacity,undefined,'reduced motion shows full mark and attribution immediately');
 assert.equal(screen.root.findAllByType('Text')[1].props.style[1].color,'#104537');
 assert.equal(screen.root.findAllByType('Text')[2].props.style[1].color,'#766044');
 assert.equal(screen.root.findByProps({testID:'startup-wordmark'}).props.style[1].backgroundColor,'#FFFFFF','startup stays light even if device is dark');
 await act(async()=>screen.root.findByProps({testID:'startup-wordmark'}).props.onLayout());
 assert.equal(timings.length,0);await act(async()=>screen.unmount());
 const rootLayout=fs.readFileSync(path.join(root,'app/_layout.tsx'),'utf8');
 assert.match(rootLayout,/hideNativeSplashOnce\('startup-fallback-layout'\)/);
 assert.match(rootLayout,/AndroidSystemBarsRouteSync scheme="light" bootReady=\{false\}/);
 assert.match(rootLayout,/AndroidSystemBarsRouteSync scheme=\{scheme\} bootReady/,'actual app theme resumes after handoff');
 assert.match(rootLayout,/if \(!fontsReady\)\s*\{\s*return <StartupFallback/);
 assert.ok(!/STARTUP_TRACE_DURATION_MS/.test(rootLayout),'startup drawing never delays root readiness');
 console.log('PASS startup-only exact branded vector, native splash geometry, system light/dark, reduced motion, no readiness wait');
}
main().catch(e=>{console.error(e);process.exitCode=1});
