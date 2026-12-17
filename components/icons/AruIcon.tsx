import React, { useId, useMemo } from 'react';
import { type StyleProp, type ViewStyle, View } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  Rect,
  Stop,
} from 'react-native-svg';

import {
  resolveIconColor,
  resolveIconOpacity,
  type AruIconDefinition,
  type IconPrimitive,
  type IconThemeMode,
} from '@/src/icons/aruIconTypes';
import { getAruIconDefinition, type AruIconLookupName } from '@/src/icons/aruIconRegistry';
import { ARU_SHARED_GRADIENTS } from '@/src/icons/sharedGradients';
import { toMonochromePaint, toOnBrandPaint } from '@/src/icons/monochromePaint';
import { useTheme } from '@/src/theme/ThemeProvider';

export interface AruIconBaseProps {
  /** Logical edge size in dp. */
  size?: number;
  /** Selected / active visual state. */
  active?: boolean;
  /** Opt-in neutral paint for an inactive store-status seal. */
  monochrome?: boolean;
  /** Light, high-contrast paint for icons on a solid brand action. */
  onBrand?: boolean;
  /** Optional explicit theme override; otherwise tracks ThemeProvider scheme. */
  theme?: IconThemeMode;
  /** Accessibility label; omit when wrapper control supplies it. */
  label?: string;
  style?: StyleProp<ViewStyle>;
}

export interface AruIconGlyphProps extends AruIconBaseProps {
  def: AruIconDefinition;
}

export interface AruIconProps extends AruIconBaseProps {
  name: AruIconLookupName;
}

function renderMobilePrimitive(
  p: IconPrimitive,
  idx: number,
  mode: IconThemeMode,
  active: boolean,
  paint: (color: string | undefined) => string | undefined,
  gradientIdMap: Readonly<Record<string, string>> | undefined,
  clipIdMap: Readonly<Record<string, string>> | undefined,
): React.ReactNode {
  if (p.kind === 'g') {
    const clipUrl = p.clipPath && clipIdMap?.[p.clipPath] ? `url(#${clipIdMap[p.clipPath]})` : undefined;
    return (
      <G key={idx} transform={p.transform} clipPath={clipUrl} opacity={p.opacity}>
        {p.children.map((child, childIdx) =>
          renderMobilePrimitive(child, childIdx, mode, active, paint, gradientIdMap, clipIdMap),
        )}
      </G>
    );
  }

  const resolvedFill = resolveIconColor(p.fill, mode, active, gradientIdMap) ?? 'none';
  const fill = paint(resolvedFill);
  const fillOpacity = resolveIconOpacity(p.fillOpacity, mode, active);
  const resolvedStroke = resolveIconColor(p.stroke, mode, active, gradientIdMap);
  const stroke = paint(resolvedStroke);
  const common = {
    fill,
    fillOpacity,
    stroke,
    strokeWidth: p.strokeWidth,
    strokeLinecap: p.strokeLinecap,
    strokeLinejoin: p.strokeLinejoin,
    strokeDasharray: p.strokeDasharray,
    opacity: p.opacity,
  };

  switch (p.kind) {
    case 'path':
      return <Path key={idx} d={p.d} {...common} />;
    case 'rect':
      return (
        <Rect
          key={idx}
          x={p.x}
          y={p.y}
          width={p.width}
          height={p.height}
          rx={p.rx}
          ry={p.ry}
          {...common}
        />
      );
    case 'circle':
      return <Circle key={idx} cx={p.cx} cy={p.cy} r={p.r} {...common} />;
    case 'ellipse':
      return <Ellipse key={idx} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} {...common} />;
    case 'line':
      return <Line key={idx} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} {...common} />;
    case 'polygon':
      return <Polygon key={idx} points={p.points} {...common} />;
    default:
      return null;
  }
}

/**
 * Low-level canonical ARU native vector glyph renderer backed by react-native-svg.
 * Consumes the exact geometric definitions shared with Web (`AruIconDefinition`).
 */
export const AruIconGlyph = React.memo(function AruIconGlyph({
  def,
  size = 22,
  active = false,
  monochrome = false,
  onBrand = false,
  theme,
  label,
  style,
}: AruIconGlyphProps) {
  const { scheme, theme: activeTheme } = useTheme();
  const paint = onBrand ? toOnBrandPaint : monochrome ? toMonochromePaint : (color: string | undefined) => color;
  const resolvedMode: IconThemeMode = theme ?? scheme;
  const rawUid = useId();
  const safeUid = rawUid.replace(/:/g, '_');

  const gradientIdMap = useMemo(() => {
    if (!def.gradientsUsed.length) return undefined;
    const map: Record<string, string> = {};
    for (const gradKey of def.gradientsUsed) {
      map[gradKey] = `aru_icon_${def.name}_${gradKey}_${safeUid}`;
    }
    return map;
  }, [def.gradientsUsed, def.name, safeUid]);

  const clipIdMap = useMemo(() => {
    if (!def.clipPaths?.length) return undefined;
    const map: Record<string, string> = {};
    for (const cp of def.clipPaths) {
      map[cp.key] = `aru_icon_${def.name}_clip_${cp.key}_${safeUid}`;
    }
    return map;
  }, [def.clipPaths, def.name, safeUid]);

  const isDecorative = !label;

  return (
    <View
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
      accessible={!isDecorative}
      accessibilityRole={isDecorative ? undefined : 'image'}
      accessibilityLabel={isDecorative ? undefined : label}
      importantForAccessibility={isDecorative ? 'no-hide-descendants' : 'yes'}
      pointerEvents="none"
    >
      <Svg width={size} height={size} viewBox={def.viewBox} fill="none">
        {(def.gradientsUsed.length > 0 && gradientIdMap) || (def.clipPaths?.length && clipIdMap) ? (
          <Defs>
            {def.gradientsUsed.map((gradKey) => {
              const grad = ARU_SHARED_GRADIENTS[gradKey];
              const id = gradientIdMap?.[gradKey];
              if (!grad || !id) return null;
              return (
                <LinearGradient key={gradKey} id={id} x1={grad.x1} y1={grad.y1} x2={grad.x2} y2={grad.y2}>
                  {grad.stops.map((stop, idx) => (
                    <Stop
                      key={`${gradKey}-${idx}`}
                      offset={stop.offset}
                      stopColor={paint(resolveIconColor(stop.color, resolvedMode, active) ?? activeTheme.colors.text)}
                      stopOpacity={1}
                    />
                  ))}
                </LinearGradient>
              );
            })}
            {def.clipPaths?.map((cp) => {
              const id = clipIdMap?.[cp.key];
              if (!id) return null;
              return (
                <ClipPath key={cp.key} id={id}>
                  {cp.primitives.map((child, childIdx) =>
                    renderMobilePrimitive(child, childIdx, resolvedMode, active, paint, gradientIdMap, clipIdMap),
                  )}
                </ClipPath>
              );
            })}
          </Defs>
        ) : null}

        {def.primitives.map((p, idx) =>
          renderMobilePrimitive(p, idx, resolvedMode, active, paint, gradientIdMap, clipIdMap),
        )}
      </Svg>
    </View>
  );
});

export const AruIcon = React.memo(function AruIcon({ name, ...rest }: AruIconProps) {
  return <AruIconGlyph def={getAruIconDefinition(name)} {...rest} />;
});

export default AruIcon;
