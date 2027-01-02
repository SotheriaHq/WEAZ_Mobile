import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, ClipPath, Defs, FeGaussianBlur, Filter, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';
import { StatusBar } from 'expo-status-bar';
import Animated, { cancelAnimation, Extrapolation, interpolate, runOnJS, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { ARU_STARTUP_STROKES, ARU_STARTUP_WORDMARK_PATH, STARTUP_FLOOR_PROJECTION, STARTUP_SPLASH_SIZE, STARTUP_MARK_WIDTH, STARTUP_INK_POINT, STARTUP_TRACE_DURATION_MS, startupBackground, startupTraceProgress } from './startupWordmarkGeometry';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const [mainOutline,uOutline] = ARU_STARTUP_WORDMARK_PATH.split(' M').map((part,index)=>index ? 'M'+part : part);
// Native hide normally completes immediately. A bounded recovery gives a stalled
// bridge one chance to hide synchronously without holding routed work forever.
export const STARTUP_NATIVE_HIDE_TIMEOUT_MS = 350;
export const STARTUP_TRACE_WATCHDOG_MS = STARTUP_TRACE_DURATION_MS + 200;
export const STARTUP_ATTRIBUTION_HOLD_MS = 900;

function Stroke({ stroke, progress, clipPath }: { stroke: typeof ARU_STARTUP_STROKES[number]; progress: SharedValue<number>; clipPath?: string }) {
  const animatedProps = useAnimatedProps(() => ({
    opacity: progress.value > stroke.start ? 1 : 0,
    strokeDashoffset: interpolate(progress.value, [stroke.start, stroke.end], [stroke.length + 2, 0], Extrapolation.CLAMP),
  }));
  return <AnimatedPath d={stroke.d} stroke="white" fill="none" strokeWidth={stroke.width}
    clipPath={clipPath} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={[stroke.length+2, stroke.length+2]} animatedProps={animatedProps} />;
}

export function StartupWordmark({ hideNative, recoverNativeHide, onDrawingComplete, onTraceComplete, loading }: {
  hideNative: () => Promise<void>;
  recoverNativeHide: () => void;
  onDrawingComplete?: () => void;
  onTraceComplete: () => void;
  loading: boolean;
}) {
  const reduced = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(STARTUP_MARK_WIDTH, Math.max(1, screenWidth - 48));
  const height = width * 272 / 720;
  const progress = useSharedValue(0);
  const loadingScale = useSharedValue(1);
  const [phase, setPhase] = useState<'handoff' | 'trace' | 'attribution' | 'complete'>('handoff');
  const laidOut = useRef(false);
  const alive = useRef(true);
  const handedOff = useRef(false);
  const finished = useRef(false);
  const traceFinished = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const completeDrawing = useCallback(() => {
    if (traceFinished.current) return;
    traceFinished.current = true;
    progress.value = 1;
    onDrawingComplete?.();
  }, [progress,onDrawingComplete]);
  const finish = useCallback(() => {
    if (!alive.current || finished.current) return;
    finished.current = true;
    completeDrawing(); // failed native bridge also releases the shell
    setPhase('complete');
    onTraceComplete();
  }, [completeDrawing,onTraceComplete]);
  const completeTrace = useCallback(() => {
    if (!alive.current || traceFinished.current || finished.current) return;
    completeDrawing();
    setPhase('attribution');
  }, [completeDrawing]);
  useEffect(() => {
    if (phase !== 'attribution') return;
    // The completed mark and attribution must get a visible dwell even when
    // the shell was already ready before the drawing finished.
    let second: number | undefined;
    let hold: ReturnType<typeof setTimeout> | undefined;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (alive.current) hold = setTimeout(finish, STARTUP_ATTRIBUTION_HOLD_MS);
      });
    });
    return () => {
      cancelAnimationFrame(first);
      if (second !== undefined) cancelAnimationFrame(second);
      if (hold !== undefined) clearTimeout(hold);
    };
  }, [phase, finish]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (hideTimer.current !== null) clearTimeout(hideTimer.current);
      cancelAnimation(progress);
    };
  }, [progress]);
  const handoff = useCallback((ready: boolean) => {
    if (!alive.current || handedOff.current) return;
    handedOff.current = true;
    if (hideTimer.current !== null) clearTimeout(hideTimer.current);
    if (!ready) {
      // Do not spend a hidden animation clock behind the native splash.
      try { recoverNativeHide(); } catch { finish(); return; /* route readiness remains independent */ }
    }
    // Native hide acknowledged: do not queue an extra seed-only frame.
    // The layout effect of this next commit starts the already-mounted SVG.
    if (reduced) completeTrace();
    else setPhase('trace');
  }, [completeTrace, finish, recoverNativeHide, reduced]);
  const layout = useCallback(() => {
    if (laidOut.current) return;
    laidOut.current = true;
    hideTimer.current = setTimeout(() => handoff(false), STARTUP_NATIVE_HIDE_TIMEOUT_MS);
    try { void hideNative().then(() => handoff(true), () => handoff(false)); }
    catch { handoff(false); }
  }, [handoff, hideNative]);
  useLayoutEffect(() => {
    if (phase !== 'trace') return;
    if (reduced) { completeTrace(); return; }
    progress.value = 0;
    // No extra rAF after the native handoff. The UI thread owns the original
    // 2.6-second one-pen reveal; the watchdog is only a fallback.
    const watchdog = setTimeout(completeTrace, STARTUP_TRACE_WATCHDOG_MS);
    progress.value = withTiming(1, {
      duration: STARTUP_TRACE_DURATION_MS,
      easing: startupTraceProgress,
    }, (completed) => {
      'worklet';
      if (completed) runOnJS(completeTrace)();
    });
    return () => {clearTimeout(watchdog);cancelAnimation(progress);};
  }, [completeTrace, phase, progress, reduced]);
  // Additional shell wait only, after the attribution has been displayed
  // for its full dwell. Do not overlay text or animate the attribution itself.
  const pulseActive = loading && phase === 'complete' && !reduced;
  useEffect(() => {
    cancelAnimation(loadingScale); loadingScale.value = 1;
    if (pulseActive) loadingScale.value = withRepeat(withTiming(1.025, { duration: 1100 }), -1, true);
    return () => { cancelAnimation(loadingScale); loadingScale.value = 1; };
  }, [pulseActive, loadingScale]);
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: loadingScale.value }] }));
  const finalMaskProps = useAnimatedProps(() => ({ opacity: progress.value === 1 ? 1 : 0 }));
  const floor=STARTUP_FLOOR_PROJECTION;
  const shadow=floor.light;
  const point=STARTUP_INK_POINT;
  // Native splash and the FIRST React frame share the same seed. Keep the
  // SVG mounted through handoff, drawing and attribution; no full-logo flash.
  const seedRadius=point.radius*width/720;
  const mask='url(#startupStrokeMask)';
  const attributionVisible = reduced || phase === 'attribution' || phase === 'complete';
  return <View style={[styles.root,{backgroundColor:startupBackground()}]} onLayout={layout} testID="startup-wordmark" accessible accessibilityLiveRegion={loading && attributionVisible ? 'polite' : 'none'} accessibilityLabel={attributionVisible ? (loading ? 'ARU, Powered by Soteria Genesis, Loading' : 'ARU, Powered by Soteria Genesis') : 'ARU, Starting'}>
    <StatusBar style="dark" />
    <Animated.View testID={pulseActive ? "startup-wait-pulse" : "startup-logo-stage"} style={[styles.logoStage,{width,height:STARTUP_SPLASH_SIZE},pulseActive ? pulseStyle : null]} pointerEvents="none">
      {reduced ? <Image source={require('../../assets/images/aru-wordmark-light.png')} resizeMode="contain"
        testID="startup-static-wordmark" style={{position:'absolute',width,height,top:(STARTUP_SPLASH_SIZE-height)/2, opacity:1}} /> : <>
      <View testID="startup-ink-seed" style={{position:'absolute',left:point.x*width/720-seedRadius,top:(STARTUP_SPLASH_SIZE-height)/2+point.y*width/720-seedRadius,width:2*seedRadius,height:2*seedRadius,borderRadius:seedRadius,backgroundColor:point.color}} />
      <Svg width={width*floor.width/720} height={width*floor.height/720} viewBox={floor.viewBox}
        style={{position:'absolute',left:-width*floor.leftPad/720,top:(STARTUP_SPLASH_SIZE-height)/2,opacity:phase==='handoff'?0:1}}>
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
      </>}

    </Animated.View>
    {attributionVisible ? <View style={styles.attribution} testID="startup-attribution" accessible={false}>
      <Text style={[styles.powered,{color:'#6B6275'}]}>Powered by</Text>
      <View style={styles.soteriaName}>
        <Text style={[styles.soteria,{color:'#104537'}]}>Soteria</Text>
        <Text style={[styles.soteria,{color:'#766044'}]}>Genesis</Text>
      </View>
    </View> : null}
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
