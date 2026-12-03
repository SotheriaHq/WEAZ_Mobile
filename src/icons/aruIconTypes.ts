import { iconColorPrimitives, type IconColorPrimitiveKey } from '@/src/styles/design-tokens/primitives';
import type { AruSharedGradientKey } from './sharedGradients';
export type { IconColorPrimitiveKey };

export type IconThemeMode = 'light' | 'dark';

export type IconGradientRef = `grad:${AruSharedGradientKey}`;

/**
 * 4-state tuple [lightNeutral, lightActive, darkNeutral, darkActive] referencing
 * canonical color primitives or shared named gradients. Zero hex literals live here.
 */
export type IconColorEntry = IconColorPrimitiveKey | IconGradientRef | 'none';

export type IconColor =
  | IconColorEntry
  | readonly [IconColorEntry, IconColorEntry, IconColorEntry, IconColorEntry];

export interface IconPrimitiveBase {
  fill?: IconColor;
  fillOpacity?: number | readonly [number, number, number, number];
  stroke?: IconColor;
  strokeWidth?: number;
  strokeLinecap?: 'butt' | 'round' | 'square';
  strokeLinejoin?: 'miter' | 'round' | 'bevel';
  strokeDasharray?: string;
  opacity?: number;
}

export type IconPrimitive =
  | (IconPrimitiveBase & { kind: 'path'; d: string })
  | (IconPrimitiveBase & { kind: 'rect'; x: number; y: number; width: number; height: number; rx?: number; ry?: number })
  | (IconPrimitiveBase & { kind: 'circle'; cx: number; cy: number; r: number })
  | (IconPrimitiveBase & { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number })
  | (IconPrimitiveBase & { kind: 'line'; x1: number; y1: number; x2: number; y2: number })
  | (IconPrimitiveBase & { kind: 'polygon'; points: string })
  | {
      kind: 'g';
      transform?: string;
      clipPath?: string;
      opacity?: number;
      children: readonly IconPrimitive[];
    };

export interface IconClipPathDef {
  key: string;
  primitives: readonly IconPrimitive[];
}

export type AruIconCategory = 'Shopper' | 'Utilities' | 'Engagement' | 'Studio' | 'Finance' | 'Verification' | 'Membership';

export interface AruIconDefinition {
  id: number;
  name: string;
  label: string;
  category: AruIconCategory;
  phase: 3 | 4 | 5;
  viewBox: '0 0 120 120';
  gradientsUsed: readonly AruSharedGradientKey[];
  clipPaths?: readonly IconClipPathDef[];
  primitives: readonly IconPrimitive[];
}

export function resolveIconColor(
  token: IconColor | undefined,
  mode: IconThemeMode,
  active: boolean,
  gradientIdMap?: Readonly<Record<string, string>>,
): string | undefined {
  if (!token) return undefined;
  const resolved = typeof token === 'string' ? token : token[(mode === 'dark' ? 2 : 0) + (active ? 1 : 0)];
  if (resolved === 'none') return 'none';
  if (resolved.startsWith('grad:') && gradientIdMap) {
    const id = gradientIdMap[resolved.slice(5)];
    return id ? `url(#${id})` : undefined;
  }
  return iconColorPrimitives[resolved as IconColorPrimitiveKey];
}

export function resolveIconOpacity(
  token: number | readonly [number, number, number, number] | undefined,
  mode: IconThemeMode,
  active: boolean,
): number | undefined {
  if (token === undefined) return undefined;
  if (typeof token === 'number') return token;
  return token[(mode === 'dark' ? 2 : 0) + (active ? 1 : 0)];
}
