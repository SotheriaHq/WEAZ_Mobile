import type { IconColorPrimitiveKey } from './aruIconTypes';

export type AruSharedGradientKey = 'm' | 's' | 'gState' | 'bState' | 'g' | 'b' | 'r' | 'i' | 'steel';

export interface SharedGradientStopSpec {
  offset: string;
  /** [lightNeutral, lightActive, darkNeutral, darkActive] */
  color:
    | IconColorPrimitiveKey
    | readonly [IconColorPrimitiveKey, IconColorPrimitiveKey, IconColorPrimitiveKey, IconColorPrimitiveKey];
}

export interface SharedGradientSpec {
  key: AruSharedGradientKey;
  x1: string;
  y1: string;
  x2: string;
  y2: string;
  stops: readonly SharedGradientStopSpec[];
}

export const ARU_SHARED_GRADIENTS: Readonly<Record<AruSharedGradientKey, SharedGradientSpec>> = {
  m: {
    key: 'm',
    x1: '0%',
    y1: '0%',
    x2: '90%',
    y2: '100%',
    stops: [
      { offset: '0.0', color: ['slate100', 'purple400', 'slate100', 'purple300'] },
      { offset: '0.5', color: ['slate400', 'purplePrimary', 'slate400', 'purple600'] },
      { offset: '1.0', color: ['slate600', 'purpleDeep', 'slate600', 'purpleDeep'] },
    ],
  },
  s: {
    key: 's',
    x1: '0%',
    y1: '0%',
    x2: '90%',
    y2: '100%',
    stops: [
      { offset: '0.0', color: ['slate400', 'purplePrimary', 'slate400', 'purple600'] },
      { offset: '1.0', color: ['slate700', 'purpleShadow', 'slate700', 'purpleShadow'] },
    ],
  },
  gState: {
    key: 'gState',
    x1: '0%',
    y1: '0%',
    x2: '90%',
    y2: '100%',
    stops: [
      { offset: '0.0', color: ['slate50', 'champagne', 'slate50', 'champagne'] },
      { offset: '0.5', color: ['slate200', 'goldMetallic', 'slate200', 'goldMetallic'] },
      { offset: '1.0', color: ['slate400', 'goldDeep', 'slate400', 'goldDeep'] },
    ],
  },
  bState: {
    key: 'bState',
    x1: '0%',
    y1: '0%',
    x2: '90%',
    y2: '100%',
    stops: [
      { offset: '0.0', color: ['slate300', 'blue200', 'slate300', 'blue200'] },
      { offset: '0.5', color: ['slate500', 'blue500', 'slate500', 'blue500'] },
      { offset: '1.0', color: ['slate700', 'blue800', 'slate700', 'blue800'] },
    ],
  },
  g: {
    key: 'g',
    x1: '0%',
    y1: '0%',
    x2: '90%',
    y2: '100%',
    stops: [
      { offset: '0.0', color: 'champagne' },
      { offset: '0.5', color: 'goldMetallic' },
      { offset: '1.0', color: 'goldDeep' },
    ],
  },
  b: {
    key: 'b',
    x1: '0%',
    y1: '0%',
    x2: '90%',
    y2: '100%',
    stops: [
      { offset: '0.0', color: 'blue200' },
      { offset: '0.5', color: 'blue500' },
      { offset: '1.0', color: 'blue800' },
    ],
  },
  r: {
    key: 'r',
    x1: '0%',
    y1: '0%',
    x2: '90%',
    y2: '100%',
    stops: [
      { offset: '0.0', color: 'rose300' },
      { offset: '0.5', color: 'red500' },
      { offset: '1.0', color: 'red800' },
    ],
  },
  i: {
    key: 'i',
    x1: '0%',
    y1: '0%',
    x2: '90%',
    y2: '100%',
    stops: [
      { offset: '0.0', color: 'sky50' },
      { offset: '0.5', color: 'sky200' },
      { offset: '1.0', color: 'sky400' },
    ],
  },
  steel: {
    key: 'steel',
    x1: '0%',
    y1: '0%',
    x2: '90%',
    y2: '100%',
    stops: [
      { offset: '0.0', color: 'slate50' },
      { offset: '0.25', color: 'slate400' },
      { offset: '0.5', color: 'slate200' },
      { offset: '0.75', color: 'slate500' },
      { offset: '1.0', color: 'slate300' },
    ],
  },
} as const;
