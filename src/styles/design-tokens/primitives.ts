/**
 * ARU Design Foundation — Primitive Tokens (Native)
 *
 * Primitive tokens represent raw design values (colors, spacing, typography, radius, motion).
 */

export const brandPrimitives = {
  violet: {
    50: '#faf5ff',
    100: '#f3e8ff',
    200: '#e9d5ff',
    300: '#d8b4fe',
    400: '#c084fc',
    500: '#af87f4', // Canonical On-Dark Brand Identity Mark (contrast 7.1:1 on #0c0b11)
    600: '#9333ea', // Established Interactive Component Accent (Tailwind purple-600)
    700: '#7e22ce', // Interactive hover state
    750: '#6b21a8', // Interactive pressed state (Tailwind purple-800)
    800: '#6015e2', // Canonical Light-Ground Brand Identity Mark (contrast 7.8:1 on #ffffff)
    900: '#4e11b8', // Strong / deep variant for canonical light mark (contrast 9.8:1 on #ffffff)
    950: '#1e0836', // Deep plum surface
  },
  // Lagoon: ARU's calm second colour. Selection, links, focus and secondary
  // actions; purple stays for the brand mark and main actions.
  lagoon: {
    50: '#f1f8f7',
    100: '#e8f2f0', // Light tint (selected backgrounds)
    200: '#cfe5e1',
    300: '#a9d2cb', // Light border / dark hover
    400: '#8cc5bd', // On-dark calm (9.5:1 on #141414)
    500: '#4f9690',
    600: '#2b6e6a', // On-light calm (5.9:1 on #ffffff)
    700: '#235b58', // Light hover and calm text (7.7:1 on #ffffff)
    800: '#1c4846', // Dark border
    900: '#132826', // Dark tint (selected backgrounds)
    950: '#0c1a19',
  },
  gold: {
    400: '#facc15',
    500: '#d4af37', // ARU Luxury/Auth Gold Accent
    600: '#b5952f',
  },
  ink: {
    900: '#0c0b11', // Canonical ARU Brand Ground (AMOLED night base)
    950: '#080a0f', // Deepest runway stage matte
  },
} as const;

export const neutralPrimitives = {
  0: '#ffffff',
  50: '#f8fafc',
  100: '#f1f5f9',
  200: '#e2e8f0',
  300: '#cbd5e1',
  400: '#94a3b8',
  500: '#64748b',
  600: '#475569',
  700: '#334155',
  800: '#1e293b',
  900: '#0f172a',
  950: '#0a0a0a',
  1000: '#000000',
} as const;

export const feedbackPrimitives = {
  success: {
    light: '#22c55e',
    dark: '#16a34a',
    subtleLight: '#f0fdf4',
    subtleDark: 'rgba(34, 197, 94, 0.12)',
  },
  warning: {
    light: '#f59e0b',
    dark: '#d97706',
    subtleLight: '#fffbeb',
    subtleDark: 'rgba(245, 158, 11, 0.12)',
  },
  error: {
    light: '#ef4444',
    dark: '#dc2626',
    subtleLight: '#fef2f2',
    subtleDark: 'rgba(239, 68, 68, 0.12)',
  },
  info: {
    light: '#3b82f6',
    dark: '#2563eb',
    subtleLight: '#eff6ff',
    subtleDark: 'rgba(59, 130, 246, 0.12)',
  },
} as const;

export const spacingPrimitives = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
  20: 80,
  24: 96,
} as const;

export const radiusPrimitives = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  modal: 28, // Standardized modal container radius (replaces arbitrary 26-30px)
  full: 9999,
} as const;

export const motionPrimitives = {
  duration: {
    instant: 0,
    fast: 150,
    normal: 250,
    slow: 400,
  },
  easing: {
    standard: 'cubic-bezier(0.16, 1, 0.3, 1)',
    enter: 'cubic-bezier(0, 0, 0.2, 1)',
    exit: 'cubic-bezier(0.4, 0, 1, 1)',
    linear: 'linear',
  },
} as const;

export const elevationPrimitives = {
  levels: ['none', 'sm', 'md', 'lg', 'modal', 'recessed'] as const,
} as const;

/**
 * Canonical ARU Custom Icon Palette Primitives (Web & Native parity).
 * Derived from the authoritative 40-icon ARU handover system so zero literal
 * hex colors exist inside icon definitions or component renderers.
 */
export const iconColorPrimitives = {
  voidObsidian: '#0c0b11',
  voidObsidian27: '#0c0b1144',
  emeraldOpen: '#16a34a',
  purpleShadow: '#1e0836',
  slate800: '#1e293b',
  blue800: '#1e40af',
  tealDeepMuted: '#29494e',
  slate700: '#334155',
  sky400: '#38bdf8',
  blue500: '#3b82f6',
  slate600: '#475569',
  purpleDeep: '#4e11b8',
  tealMuted: '#526e72',
  purplePrimary: '#6015e2',
  slate500: '#64748b',
  red900: '#7f1d1d',
  bronze800: '#80641e',
  sageOpen: '#86b89b',
  bronze750: '#8c641e',
  purple600: '#9333ea',
  blue300: '#93c5fd',
  slate400: '#94a3b8',
  red800: '#991b1b',
  goldDeep: '#a47a24',
  gold600: '#b5952f',
  sky200: '#bae6fd',
  blue200: '#bfdbfe',
  purple400: '#c084fc',
  slate300: '#cbd5e1',
  goldMetallic: '#d4af37',
  champagneGold: '#d6ad65',
  purple300: '#d8b4fe',
  amber600: '#d97706',
  slate200: '#e2e8f0',
  sandChampagne: '#e8c7a2',
  purple200: '#e9d5ff',
  red500: '#ef4444',
  sky50: '#f0f9ff',
  slate100: '#f1f5f9',
  slate50: '#f8fafc',
  rose300: '#fda4af',
  white: '#ffffff',
  champagne: '#fff3c6',
  champagne20: '#fff3c633',
  white13: '#ffffff22',
  white15: '#ffffff25',
  white21: '#ffffff35',
  white27: '#ffffff45',
  white40: '#ffffff66',
  white53: '#ffffff88',
} as const;

export type IconColorPrimitiveKey = keyof typeof iconColorPrimitives;
