import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, ClipPath, Defs, FeGaussianBlur, Filter, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';
import { StatusBar } from 'expo-status-bar';
import Animated, { Extrapolation, interpolate, useAnimatedProps, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { ARU_STARTUP_STROKES, ARU_STARTUP_WORDMARK_PATH, STARTUP_FLOOR_PROJECTION, STARTUP_SPLASH_SIZE, STARTUP_MARK_WIDTH, STARTUP_INK_POINT, STARTUP_TRACE_DURATION_MS, startupBackground, startupTraceProgress } from './startupWordmarkGeometry';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const [mainOutline,uOutline] = ARU_STARTUP_WORDMARK_PATH.split(' M').map((part,index)=>index ? 'M'+part : part);
// Font/local auth readiness can unmount and remount the fallback in one cold
// launch. The stroke clock starts once at the first visible JS layout.
let startupStartedAt: number | null = null;
const elapsedMsAt = () => startupStartedAt === null ? 0 : Math.max(0,Date.now()-startupStartedAt);
const elapsedAt = () => Math.min(1,elapsedMsAt()/STARTUP_TRACE_DURATION_MS);

function Stroke({ stroke, progress, clipPath }: { stroke: typeof ARU_STARTUP_STROKES[number]; progress: SharedValue<number>; clipPath?: string }) {
  const animatedProps = useAnimatedProps(() => ({
    opacity: progress.value > stroke.start ? 1 : 0,
    strokeDashoffset: interpolate(progress.value, [stroke.start, stroke.end], [stroke.length + 2, 0], Extrapolation.CLAMP),
  }));
  return <AnimatedPath d={stroke.d} stroke="white" fill="none" strokeWidth={stroke.width}
    clipPath={clipPath} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={[stroke.length+2, stroke.length+2]} animatedProps={animatedProps} />;
}

export function StartupWordmark({ onVisible }: { onVisible: () => void }) {
  const reduced = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(STARTUP_MARK_WIDTH, Math.max(1, screenWidth - 48));
  const height = width * 272 / 720;
  const progress = useSharedValue(reduced ? 1 : startupTraceProgress(elapsedAt()));
  const [staticComplete, setStaticComplete] = useState(reduced === true);
  useEffect(() => {
    if (reduced) { setStaticComplete(true); return; }
    const timer = setTimeout(() => setStaticComplete(true), STARTUP_TRACE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [reduced]);
  const laidOut = useRef(false);
  const layout = useCallback(() => {
    if (laidOut.current) return;
    laidOut.current = true;
    if (startupStartedAt === null) startupStartedAt = Date.now();
    onVisible(); // native splash disappears only after this matching JS frame
    const elapsedMs = elapsedMsAt();
    const elapsed = Math.min(1,elapsedMs/STARTUP_TRACE_DURATION_MS);
    const start = reduced ? 1 : startupTraceProgress(elapsed);
    progress.value = start;
    if (start < 1) progress.value = withTiming(1, {
      duration: STARTUP_TRACE_DURATION_MS * (1 - elapsed),
      easing: (t) => {
        'worklet';
        return (startupTraceProgress(elapsed+(1-elapsed)*t)-start)/(1-start);
      },
    });
  }, [onVisible, progress, reduced]);
  const finalMaskProps = useAnimatedProps(() => ({ opacity: progress.value === 1 ? 1 : 0 }));
  const floor=STARTUP_FLOOR_PROJECTION;
  const shadow=floor.light;
  const point=STARTUP_INK_POINT;
  // Native splash is a centered square. Keep the exact same seed visible in
  // JS immediately, even before the vector renderer presents its first frame.
  const seedRadius=point.radius*width/720;
  const mask=reduced ? undefined : 'url(#startupStrokeMask)';
  return <View style={[styles.root,{backgroundColor:startupBackground()}]} onLayout={layout} testID="startup-wordmark" accessible accessibilityLabel="ARU, powered by Soteria Genesis">
    <StatusBar style="dark" />
    <View style={[styles.logoStage,{width,height:STARTUP_SPLASH_SIZE}]} pointerEvents="none">
      {/* Independent raster layer: the native SVG mask cannot hide the logo.
          Animation is optional enhancement, never the only visible brand. */}
      <Image source={require('../../assets/images/aru-wordmark-light.png')} resizeMode="contain"
        testID="startup-static-wordmark" style={{position:'absolute',width,height,top:(STARTUP_SPLASH_SIZE-height)/2, opacity: staticComplete || reduced ? 1 : 0.55}} />
      {!staticComplete && !reduced ? <>
      <View testID="startup-ink-seed" style={{position:'absolute',left:point.x*width/720-seedRadius,top:(STARTUP_SPLASH_SIZE-height)/2+point.y*width/720-seedRadius,width:2*seedRadius,height:2*seedRadius,borderRadius:seedRadius,backgroundColor:point.color}} />
      <Svg width={width*floor.width/720} height={width*floor.height/720} viewBox={floor.viewBox}
        style={{position:'absolute',left:-width*floor.leftPad/720,top:(STARTUP_SPLASH_SIZE-height)/2}}>
        <Defs>
          <Filter id="startupFloorBlur" x={-floor.leftPad} y={0} width={floor.width} height={floor.height} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse">
            <FeGaussianBlur stdDeviation={floor.blur} />
          </Filter>
          <ClipPath id="startupMainOutline"><Path d={mainOutline} fill="white" /></ClipPath>
          <ClipPath id="startupUOutline"><Path d={uOutline} fill="white" /></ClipPath>
          <LinearGradient id="startupInk" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#7908BC" />
            <Stop offset="100%" stopColor="#63029F" />
          </LinearGradient>
          <Mask id="startupStrokeMask" x={0} y={0} width={720} height={272} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse">
            <Circle cx={point.x} cy={point.y} r={point.radius} fill="white" clipPath="url(#startupMainOutline)" />
            {ARU_STARTUP_STROKES.map((stroke,index)=><Stroke key={index} stroke={stroke} progress={progress} clipPath={index===1 ? undefined : index===4 ? 'url(#startupUOutline)' : 'url(#startupMainOutline)'}/>)}
            <AnimatedRect x={0} y={0} width={720} height={272} fill="white" animatedProps={finalMaskProps} />
          </Mask>
        </Defs>
        {/* Project only the revealed silhouette onto an invisible, foreshortened floor.
            The upright glyph is untouched; no filter or duplicate stroke on its edges. */}
        <G filter="url(#startupFloorBlur)" opacity={shadow.opacity}>
          <G transform={floor.transform}>
            <Path d={ARU_STARTUP_WORDMARK_PATH} fill={shadow.fill} fillRule="evenodd" mask={mask} />
          </G>
        </G>
        <Path d={ARU_STARTUP_WORDMARK_PATH} fill="url(#startupInk)" fillRule="evenodd" mask={mask} />
      </Svg>
      </> : null}

    </View>
    <View style={styles.attribution} testID="startup-attribution" accessible={false}>
      <Text style={[styles.powered,{color:'#6B6275'}]}>Powered by</Text>
      <View style={styles.soteriaName}>
        <Text style={[styles.soteria,{color:'#104537'}]}>Soteria</Text>
        <Text style={[styles.soteria,{color:'#766044'}]}>Genesis</Text>
      </View>
    </View>
  </View>
}
const styles=StyleSheet.create({
  root:{flex:1,alignItems:'center',justifyContent:'center'},
  logoStage:{alignItems:'center',justifyContent:'center'},
  // Official Soteria Genesis site forest and warm-gold palette, not ARU purple.
  attribution:{position:'absolute',bottom:42,alignItems:'center',gap:3},
  powered:{fontSize:11,fontWeight:'500',letterSpacing:.2},
  soteriaName:{flexDirection:'row',alignItems:'center',gap:4},
  soteria:{fontSize:16,fontWeight:'500',letterSpacing:.15},
});
