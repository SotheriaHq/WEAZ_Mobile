import React from 'react';
import {
  Platform,
  StyleSheet,
  View,
  findNodeHandle,
  type AccessibilityProps,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import {
  getWiezLiquidGlassBackdropNativeView,
  getWiezLiquidGlassDiagnostics,
  getWiezLiquidGlassLensNativeView,
  isWiezLiquidGlassNativeAvailable,
  supportsWiezLiquidGlassRenderEffectBlur,
  supportsWiezLiquidGlassRefraction,
  toAndroidColorInt,
} from '@/modules/wiez-liquid-glass/src';
import { tokens, type ThemeScheme } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

const ANDROID_HARDWARE_BLUR_MIN_API = 31;
const ANDROID_AGSL_REFRACTION_MIN_API = 33;


const DEFAULT_CURVATURE = tokens.liquidGlass.optics.curvature;
const DEFAULT_OPTICAL_THICKNESS = tokens.liquidGlass.optics.opticalThickness;
const DEFAULT_CHROMA = tokens.liquidGlass.optics.chromaticAberration;

export type WiezLiquidGlassMode = 'lightweight' | 'enhanced';
export type WiezLiquidGlassIntensityPreset = 'subtle' | 'regular' | 'prominent';
export type WiezLiquidGlassIntensity = WiezLiquidGlassIntensityPreset | number;
export type WiezLiquidGlassTintMode = 'auto' | ThemeScheme;

export type WiezLiquidGlassSize = {
  width: number;
  height: number;
};

export type WiezLiquidGlassProps = AccessibilityProps & {
  children?: React.ReactNode;
  mode?: WiezLiquidGlassMode;
  intensity?: WiezLiquidGlassIntensity;
  borderRadius?: number;
  highlightIntensity?: number | false;
  tintMode?: WiezLiquidGlassTintMode;
  refraction?: boolean;
  refractionStrength?: number;
  curvature?: number;
  opticalThickness?: number;
  blurRadius?: number;
  fresnelIntensity?: number;
  reflectionIntensity?: number;
  tintAlpha?: number;
  fallbackTintAlpha?: number;
  tintColor?: string;
  chromaticAberration?: number;
  blurTarget?: React.RefObject<View | null>;
  initialSize?: WiezLiquidGlassSize;
  pressed?: boolean;
  pointerEvents?: ViewProps['pointerEvents'];
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

export type WiezLiquidGlassBackdropProps = ViewProps & {
  targetRef: React.RefObject<View | null>;
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function getAndroidApiLevel(): number | null {
  if (Platform.OS !== 'android') return null;
  if (typeof Platform.Version === 'number') {
    return Number.isFinite(Platform.Version) ? Platform.Version : null;
  }
  const parsed = Number.parseInt(String(Platform.Version), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function supportsEnhancedLiquidGlass(): boolean {
  if (Platform.OS === 'ios') return true;
  const apiLevel = getAndroidApiLevel();
  return apiLevel !== null && apiLevel >= ANDROID_HARDWARE_BLUR_MIN_API;
}

export function supportsNativeLiquidGlassRefraction(): boolean {
  if (Platform.OS !== 'android') return false;
  const apiLevel = getAndroidApiLevel();
  if (apiLevel === null || apiLevel < ANDROID_AGSL_REFRACTION_MIN_API) return false;
  return supportsWiezLiquidGlassRefraction();
}

export function getLiquidGlassCapabilities() {
  const apiLevel = getAndroidApiLevel();
  const diagnostics = getWiezLiquidGlassDiagnostics();
  return {
    platform: Platform.OS,
    apiLevel,
    enhancedSupported: supportsEnhancedLiquidGlass(),
    agslRefractionSupported: supportsNativeLiquidGlassRefraction(),
    ...diagnostics,
  };
}

export function useLiquidGlassBlurTarget() {
  const targetRef = React.useRef<View | null>(null);
  const [attachedTarget, setAttachedTarget] = React.useState<View | null>(null);

  const syncTarget = React.useCallback(() => {
    const node = targetRef.current;
    setAttachedTarget((current) => (current === node ? current : node));
  }, []);

  React.useLayoutEffect(() => {
    syncTarget();
  });

  React.useEffect(
    () => () => {
      setAttachedTarget(null);
    },
    [],
  );

  const blurTargetRef = React.useMemo<React.RefObject<View | null>>(
    () => ({ current: attachedTarget }),
    [attachedTarget],
  );

  return {
    targetRef,
    blurTargetRef,
    onTargetLayout: syncTarget,
  };
}

export const WiezLiquidGlassBackdrop = React.memo(function WiezLiquidGlassBackdrop({
  targetRef,
  collapsable = false,
  children,
  ...rest
}: WiezLiquidGlassBackdropProps) {
  const NativeBackdrop =
    Platform.OS === 'android' &&
    supportsEnhancedLiquidGlass() &&
    isWiezLiquidGlassNativeAvailable()
      ? getWiezLiquidGlassBackdropNativeView()
      : null;

  if (NativeBackdrop) {
    return (
      <NativeBackdrop ref={targetRef} collapsable={collapsable} {...rest}>
        {children}
      </NativeBackdrop>
    );
  }

  return (
    <View ref={targetRef} collapsable={collapsable} {...rest}>
      {children}
    </View>
  );
});

function lerpRounded(min: number, max: number, normalized: number, precision = 1000): number {
  return Math.round((min + (max - min) * clamp(normalized, 0, 1)) * precision) / precision;
}

function resolveTransmissionColor(
  scheme: ThemeScheme,
  intensity: WiezLiquidGlassIntensity,
  liveBlurEnabled: boolean,
  tintAlphaOverride?: number,
): string {
  if (typeof tintAlphaOverride === 'number' && Number.isFinite(tintAlphaOverride)) {
    const clampedAlpha = Math.round(clamp(tintAlphaOverride, 0, 0.6) * 1000) / 1000;
    return tokens.liquidGlass.tintForScheme(scheme, clampedAlpha);
  }
  const palette = tokens.liquidGlass[scheme];
  const bucket = liveBlurEnabled ? palette.transmission.enhanced : palette.transmission.lightweight;

  if (typeof intensity === 'string') {
    return bucket[intensity] ?? bucket.regular;
  }

  const alphaScale = liveBlurEnabled ? palette.tintAlpha : palette.lightweightTintAlpha;
  const alpha = lerpRounded(alphaScale.subtle, alphaScale.prominent, intensity);
  return tokens.liquidGlass.tintForScheme(scheme, alpha);
}

function resolveTintAlpha(
  scheme: ThemeScheme,
  intensity: WiezLiquidGlassIntensity,
  tintAlphaOverride?: number,
): number {
  if (typeof tintAlphaOverride === 'number' && Number.isFinite(tintAlphaOverride)) {
    return clamp(tintAlphaOverride, 0, 0.92);
  }
  const palette = tokens.liquidGlass[scheme];
  if (typeof intensity === 'string') {
    return palette.tintAlpha[intensity] ?? palette.tintAlpha.regular;
  }
  return lerpRounded(palette.tintAlpha.subtle, palette.tintAlpha.prominent, intensity);
}

function resolveOpticalBlurDp(
  scheme: ThemeScheme,
  intensity: WiezLiquidGlassIntensity,
  blurRadiusOverride?: number,
): number {
  if (typeof blurRadiusOverride === 'number' && Number.isFinite(blurRadiusOverride)) {
    return clamp(blurRadiusOverride, 0, 24);
  }
  const palette = tokens.liquidGlass[scheme];
  if (typeof intensity === 'string') {
    return palette.opticalBlurDp[intensity] ?? palette.opticalBlurDp.regular;
  }
  return 0;
}

function resolveIosBlurIntensity(
  scheme: ThemeScheme,
  intensity: WiezLiquidGlassIntensity,
): number {
  const palette = tokens.liquidGlass[scheme];
  if (typeof intensity === 'string') {
    return palette.blurIntensity[intensity] ?? palette.blurIntensity.regular;
  }
  return Math.round(
    palette.blurIntensity.subtle +
      clamp(intensity, 0, 1) * (palette.blurIntensity.prominent - palette.blurIntensity.subtle),
  );
}

function resolveRenderEffectBlurDp(
  scheme: ThemeScheme,
  intensity: WiezLiquidGlassIntensity,
  blurRadiusOverride?: number,
): number {
  if (typeof blurRadiusOverride === 'number' && Number.isFinite(blurRadiusOverride)) {
    return clamp(blurRadiusOverride, 0, 24);
  }
  const palette = tokens.liquidGlass[scheme];
  const baseBlur = resolveIosBlurIntensity(scheme, intensity);
  const reductionFactor =
    typeof palette.blurReductionFactor === 'number' && palette.blurReductionFactor > 0
      ? palette.blurReductionFactor
      : 3;
  return clamp(Math.round((baseBlur / reductionFactor) * 10) / 10, 0, 24);
}

function resolveRefractionAmount(refractionStrengthOverride?: number): number {
  if (typeof refractionStrengthOverride === 'number' && Number.isFinite(refractionStrengthOverride)) {
    return clamp(refractionStrengthOverride, 0, 2);
  }
  return tokens.liquidGlass.optics.refractionStrength;
}

export const WiezLiquidGlass = React.memo(function WiezLiquidGlass({
  children,
  mode = 'lightweight',
  intensity = 'regular',
  borderRadius = tokens.radius.full,
  highlightIntensity = 1,
  tintMode = 'auto',
  refraction = true,
  refractionStrength,
  curvature = DEFAULT_CURVATURE,
  opticalThickness = DEFAULT_OPTICAL_THICKNESS,
  blurRadius,
  fresnelIntensity,
  reflectionIntensity,
  tintAlpha,
  fallbackTintAlpha,
  tintColor,
  chromaticAberration = DEFAULT_CHROMA,
  blurTarget,
  initialSize,
  pressed = false,
  pointerEvents,
  style,
  contentStyle,
  testID,
  ...accessibilityProps
}: WiezLiquidGlassProps) {
  const { scheme } = useTheme();
  const effectiveScheme: ThemeScheme = tintMode === 'auto' ? scheme : tintMode;
  const palette = tokens.liquidGlass[effectiveScheme];

  const instanceId = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const rimGradientId = `wlg-rim-${instanceId}`;

  const flattenedStyle = React.useMemo(() => StyleSheet.flatten(style) ?? {}, [style]);
  const styleWidth =
    typeof flattenedStyle.width === 'number' && flattenedStyle.width > 0
      ? flattenedStyle.width
      : 0;
  const styleHeight =
    typeof flattenedStyle.height === 'number' && flattenedStyle.height > 0
      ? flattenedStyle.height
      : 0;
  const seedWidth =
    typeof initialSize?.width === 'number' && initialSize.width > 0 ? initialSize.width : 0;
  const seedHeight =
    typeof initialSize?.height === 'number' && initialSize.height > 0 ? initialSize.height : 0;

  const [layoutSize, setLayoutSize] = React.useState<WiezLiquidGlassSize | null>(null);

  const handleLayout = React.useCallback(
    (event: LayoutChangeEvent) => {
      if (styleWidth > 0 && styleHeight > 0) return;
      const nextWidth = Math.round(event.nativeEvent.layout.width * 10) / 10;
      const nextHeight = Math.round(event.nativeEvent.layout.height * 10) / 10;
      if (nextWidth <= 0 || nextHeight <= 0) return;

      setLayoutSize((previous) =>
        previous &&
        Math.abs(previous.width - nextWidth) < 0.5 &&
        Math.abs(previous.height - nextHeight) < 0.5
          ? previous
          : { width: nextWidth, height: nextHeight },
      );
    },
    [styleWidth, styleHeight],
  );

  const surfaceWidth = styleWidth > 0 ? styleWidth : (layoutSize?.width ?? seedWidth);
  const surfaceHeight = styleHeight > 0 ? styleHeight : (layoutSize?.height ?? seedHeight);

  const hasBlurTarget = Boolean(blurTarget?.current);
  const canUseEnhancedPlatform =
    mode === 'enhanced' &&
    supportsEnhancedLiquidGlass() &&
    (Platform.OS === 'ios' || hasBlurTarget);

  const androidTargetHandle =
    Platform.OS === 'android' && canUseEnhancedPlatform && blurTarget?.current
      ? findNodeHandle(blurTarget.current)
      : null;

  const NativeLensView =
    Platform.OS === 'android' &&
    canUseEnhancedPlatform &&
    androidTargetHandle != null &&
    isWiezLiquidGlassNativeAvailable()
      ? getWiezLiquidGlassLensNativeView()
      : null;

  const androidNativeLensActive =
    NativeLensView != null && supportsWiezLiquidGlassRenderEffectBlur();
  const androidAgslActive = androidNativeLensActive && supportsNativeLiquidGlassRefraction();
  const useIosNativeBlur = Platform.OS === 'ios' && canUseEnhancedPlatform;

  const liveOpticalBackdropActive = androidNativeLensActive || useIosNativeBlur;

  const hasExplicitTint = typeof tintAlpha === 'number' && Number.isFinite(tintAlpha);
  const nonRefractingTint = hasExplicitTint ? tintAlpha : fallbackTintAlpha;
  const neutralTransmission = resolveTransmissionColor(
    effectiveScheme,
    intensity,
    liveOpticalBackdropActive,
    nonRefractingTint,
  );
  const transmissionColor = tintColor
    ? (tokens.withAlpha(tintColor, resolveTintAlpha(effectiveScheme, intensity, nonRefractingTint)) ??
      neutralTransmission)
    : neutralTransmission;
  const tintAlphaValue =
    androidAgslActive && !hasExplicitTint
      ? tokens.liquidGlass.optics.lensTintAlpha
      : resolveTintAlpha(effectiveScheme, intensity, nonRefractingTint);
  const opticalBlurDp = resolveOpticalBlurDp(effectiveScheme, intensity, blurRadius);
  const renderEffectBlurDp = resolveRenderEffectBlurDp(effectiveScheme, intensity, blurRadius);
  const iosBlurIntensityValue = resolveIosBlurIntensity(effectiveScheme, intensity);
  const refractionAmount = resolveRefractionAmount(refractionStrength);
  const highlightScalar = highlightIntensity === false ? 0 : clamp(highlightIntensity, 0, 1.5);
  const effectiveRimStrength =
    typeof fresnelIntensity === 'number' && Number.isFinite(fresnelIntensity)
      ? clamp(fresnelIntensity, 0, 1.5)
      : highlightScalar;
  const effectiveReflectionStrength =
    typeof reflectionIntensity === 'number' && Number.isFinite(reflectionIntensity)
      ? clamp(reflectionIntensity, 0, 1.5)
      : highlightScalar;
  const effectiveCurvature = clamp(curvature, 0, 1);
  const effectiveThickness = clamp(opticalThickness, 0, 1);
  const effectiveChroma = clamp(chromaticAberration, 0, 1);
  const lensReflectionScale = androidAgslActive ? tokens.liquidGlass.optics.reflectionStrength : 1;
  const nativeRimStrength =
    typeof fresnelIntensity === 'number' && Number.isFinite(fresnelIntensity)
      ? effectiveRimStrength
      : highlightScalar * lensReflectionScale;
  const nativeReflectionStrength =
    typeof reflectionIntensity === 'number' && Number.isFinite(reflectionIntensity)
      ? effectiveReflectionStrength
      : highlightScalar * lensReflectionScale;

  const clampedBorderRadius =
    surfaceWidth > 0 && surfaceHeight > 0
      ? Math.min(Math.max(0, borderRadius), Math.min(surfaceWidth, surfaceHeight) / 2)
      : Math.max(0, borderRadius);

  const tintColorInt = toAndroidColorInt(tintColor ?? palette.tintHex);

  const renderJsGlassOverlays = !androidAgslActive;
  const canRenderMaterialSvg = renderJsGlassOverlays && surfaceWidth > 6 && surfaceHeight > 6 && effectiveReflectionStrength > 0;
  const material = tokens.liquidGlass.lensMaterial[effectiveScheme];
  const reflectionLevel = clamp(effectiveReflectionStrength, 0, 1.5);

  return (
    <View
      {...accessibilityProps}
      pointerEvents={pointerEvents}
      testID={testID}
      onLayout={handleLayout}
      style={[
        styles.root,
        { borderRadius: clampedBorderRadius },
        Platform.OS === 'ios'
          ? {
              shadowColor: palette.shadowColor,
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.28,
              shadowRadius: 6,
            }
          : styles.androidNoShadowArtifact,
        style,
      ]}
    >
      {/* Android API 31+ / 33+ native RenderNode optical lens */}
      {androidNativeLensActive && NativeLensView ? (
        <NativeLensView
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          targetViewId={androidTargetHandle ?? undefined}
          cornerRadius={clampedBorderRadius}
          blurRadius={
            androidAgslActive
              ? typeof blurRadius === 'number'
                ? opticalBlurDp
                : 0
              : renderEffectBlurDp
          }
          refractionStrength={androidAgslActive && refraction ? refractionAmount : 0}
          chromaticAberration={androidAgslActive ? effectiveChroma : 0}
          rimStrength={nativeRimStrength}
          reflectionStrength={nativeReflectionStrength}
          curvature={effectiveCurvature}
          opticalThickness={effectiveThickness}
          tintColor={tintColorInt}
          tintAlpha={tintAlphaValue}
          fallbackColor={0}
          isDark={effectiveScheme === 'dark'}
          pressed={pressed}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      {/* iOS native UIVisualEffectView backdrop blur */}
      {useIosNativeBlur ? (
        <BlurView
          tint={palette.blurTint}
          intensity={iosBlurIntensityValue}
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFill, { borderRadius: clampedBorderRadius }]}
        />
      ) : null}

      {renderJsGlassOverlays ? (
        <>
          {/* Sheer optical transmission fill */}
          <View
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: transmissionColor, borderRadius: clampedBorderRadius },
            ]}
          />

          {/* Interactive press sheen without opaque fill jumps */}
          {pressed ? (
            <View
              pointerEvents="none"
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: palette.pressedOverlay, borderRadius: clampedBorderRadius },
              ]}
            />
          ) : null}
        </>
      ) : null}

      {/* Strong Lens material (no refraction): key-light shoulder, exit caustic,
          inboard edge shade and Fresnel filament, all following the shape. */}
      {canRenderMaterialSvg ? (
        <View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
        >
          <Svg
            width={surfaceWidth}
            height={surfaceHeight}
            viewBox={`0 0 ${surfaceWidth} ${surfaceHeight}`}
            pointerEvents="none"
          >
            <Defs>
              <RadialGradient id={`${rimGradientId}-spec`} cx="26%" cy="8%" rx="64%" ry="80%">
                <Stop offset="0" stopColor={palette.specularHex} stopOpacity={clamp(material.specular * reflectionLevel, 0, 1)} />
                <Stop offset="0.45" stopColor={palette.specularHex} stopOpacity={clamp(material.specular * 0.28 * reflectionLevel, 0, 1)} />
                <Stop offset="1" stopColor={palette.specularHex} stopOpacity={0} />
              </RadialGradient>
              <RadialGradient id={`${rimGradientId}-caustic`} cx="80%" cy="96%" rx="46%" ry="58%">
                <Stop offset="0" stopColor={palette.specularHex} stopOpacity={clamp(material.caustic * reflectionLevel, 0, 1)} />
                <Stop offset="1" stopColor={palette.specularHex} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            {reflectionLevel > 0 ? (
              <>
                <Rect
                  width={surfaceWidth}
                  height={surfaceHeight}
                  rx={clampedBorderRadius}
                  ry={clampedBorderRadius}
                  fill={`url(#${rimGradientId}-spec)`}
                />
                <Rect
                  width={surfaceWidth}
                  height={surfaceHeight}
                  rx={clampedBorderRadius}
                  ry={clampedBorderRadius}
                  fill={`url(#${rimGradientId}-caustic)`}
                />
              </>
            ) : null}
            {/* No edge line or edge shade: glass reads by tint and soft highlight, never by an outline. */}
          </Svg>
        </View>
      ) : null}

      {/* Foreground icons, labels, and interactive children */}
      {children != null ? (
        <View style={[styles.content, contentStyle]}>
          {children}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    position: 'relative',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  androidNoShadowArtifact: {
    elevation: 0,
  },
  content: {
    position: 'relative',
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default WiezLiquidGlass;
