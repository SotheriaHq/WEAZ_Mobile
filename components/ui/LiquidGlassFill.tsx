import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { WiezLiquidGlass, type WiezLiquidGlassProps } from '@/components/ui/WiezLiquidGlass';
import { tokens, type ThemeScheme } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

export type GlassRole =
  | 'control'
  | 'ghost'
  | 'ink'
  | 'brand'
  | 'brandSoft'
  | 'danger'
  | 'warningSoft'
  | 'stage'
  | 'stageGhost'
  | 'disabled';

type ThemeColors = ReturnType<typeof useTheme>['theme']['colors'];

export interface GlassRoleProps {
  tintColor?: string;
  fallbackTintAlpha: number;
  tintMode: ThemeScheme | 'auto';
}

export function glassRoleProps(role: GlassRole, colors: ThemeColors, scheme: ThemeScheme): GlassRoleProps {
  const t = tokens.liquidGlass.fallbackTint;
  const dark = scheme === 'dark';
  switch (role) {
    case 'ink':
      return { tintColor: colors.actionPrimary, fallbackTintAlpha: t.tintedStrong, tintMode: 'auto' };
    case 'brand':
      return { tintColor: colors.primary, fallbackTintAlpha: t.tintedStrong, tintMode: 'auto' };
    case 'brandSoft':
      return { tintColor: colors.primary, fallbackTintAlpha: t.tintedSoft, tintMode: 'auto' };
    case 'danger':
      return { tintColor: colors.button.surface.danger, fallbackTintAlpha: t.tintedStrong, tintMode: 'auto' };
    case 'warningSoft':
      return { tintColor: colors.warning, fallbackTintAlpha: t.tintedSoft, tintMode: 'auto' };
    case 'stage':
      return { fallbackTintAlpha: t.stageChrome, tintMode: 'dark' };
    case 'stageGhost':
      return { fallbackTintAlpha: t.ghostDark, tintMode: 'dark' };
    case 'ghost':
      return dark
        ? { fallbackTintAlpha: t.ghostDark, tintMode: 'auto' }
        : { tintColor: colors.text, fallbackTintAlpha: t.ghostLightInk, tintMode: 'auto' };
    case 'disabled':
      return { tintColor: colors.disabledSurface, fallbackTintAlpha: t.tintedStrong, tintMode: 'auto' };
    case 'control':
    default:
      return dark
        ? { fallbackTintAlpha: t.controlDark, tintMode: 'auto' }
        : { tintColor: colors.text, fallbackTintAlpha: t.controlLightInk, tintMode: 'auto' };
  }
}

export type LiquidGlassFillProps = Omit<
  WiezLiquidGlassProps,
  'children' | 'style' | 'tintColor' | 'fallbackTintAlpha' | 'tintMode' | 'role'
> & {
  glassRole: GlassRole;
  inset?: number;
  style?: StyleProp<ViewStyle>;
};

export const LiquidGlassFill = React.memo(function LiquidGlassFill({
  glassRole,
  inset = 0,
  style,
  mode = 'lightweight',
  ...rest
}: LiquidGlassFillProps) {
  const { theme, scheme } = useTheme();
  const roleProps = glassRoleProps(glassRole, theme.colors, scheme);
  return (
    <WiezLiquidGlass
      mode={mode}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      {...roleProps}
      {...rest}
      style={[styles.fill, inset ? { top: -inset, left: -inset, right: -inset, bottom: -inset } : null, style]}
    />
  );
});

const styles = StyleSheet.create({
  fill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
});

export default LiquidGlassFill;
