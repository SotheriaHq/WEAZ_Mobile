import type { ResolvedTheme } from '@/src/types/theme';
import {
  brandPrimitives,
  neutralPrimitives,
  feedbackPrimitives,
  spacingPrimitives,
  radiusPrimitives,
  motionPrimitives,
  elevationPrimitives,
  lightSemanticTokens,
  darkSemanticTokens,
  type SemanticColors,
} from './design-tokens';

export * from './design-tokens';


export type ThemeScheme = ResolvedTheme;


export const LAYOUT = {
  TAB_BAR_HEIGHT: 68,
  HEADER_HEIGHT: 100,
  STATUS_BAR_HEIGHT: 44,
  FEED_BOTTOM_PADDING: 80,
  RAIL_BOTTOM_OFFSET: 180,
  META_BOTTOM: 80,
} as const;

type Theme = {
  colors: {
    semantic: SemanticColors;
    surfacePage: string;
    surfaceCard: string;
    surfaceRecessed: string;
    surfaceSubtle: string;
    textPrimary: string;
    borderDefault: string;
    actionBrand: string;
    actionPrimary: string;
    button: SemanticColors['button'];

    bg: string;
    runwayStage: string;
    surface: string;
    surfaceAlt: string;
    surfaceOverlay: string;
    overlay: string;
    text: string;
    textSecondary: string;
    textMuted: string;
    textPlaceholder: string;
    disabledSurface: string;
    disabledBorder: string;
    textDisabled: string;
    textInverse: string;
    border: string;
    primary: string;
    primaryActive: string;
    primaryDark: string;
    primarySoft: string;
    navActiveSurface: string;
    navActiveGlass: string;
    surfaceTintGradient: readonly [string, string, ...string[]];
    surfaceTintLocations?: readonly [number, number, ...number[]];
    focusRing: string;
    onPrimary: string;
    danger: string;
    onDanger: string;
    success: string;
    warning: string;
    badgeRed: string;
    skeletonBase: string;
    skeletonHighlight: string;
    backdrop: string;
    backdropStrong: string;
    bottomSheetSurface: string;
    bottomSheetHandle: string;
    mutedSurface: string;
    controlSurface: string;
    controlSurfaceActive: string;
    glassSurfaceSoft: string;
    glassSurface: string;
    glassSurfaceStrong: string;
    glassBorder: string;
    glassBlur: number;
    lightRayGradient: readonly [string, string, string];
  };
};

export const tokens = {
  motion: motionPrimitives,
  primitives: {
    brand: brandPrimitives,
    neutral: neutralPrimitives,
    feedback: feedbackPrimitives,
    spacing: spacingPrimitives,
    radius: radiusPrimitives,
    motion: motionPrimitives,
    elevation: elevationPrimitives,
  },
  semantic: {
    light: lightSemanticTokens,
    dark: darkSemanticTokens,
  },

  themes: {
    light: {
      colors: {
        semantic: lightSemanticTokens,
        surfacePage: lightSemanticTokens.surface.page,
        surfaceCard: lightSemanticTokens.surface.card,
        surfaceRecessed: lightSemanticTokens.surface.recessed,
        surfaceSubtle: lightSemanticTokens.surface.subtle,
        textPrimary: lightSemanticTokens.text.primary,
        borderDefault: lightSemanticTokens.border.default,
        actionBrand: lightSemanticTokens.action.brand,
        actionPrimary: lightSemanticTokens.action.primary,
        button: lightSemanticTokens.button,

        bg: '#F8FAFC',
        runwayStage: '#E9EEF5',
        surface: '#FFFFFF',
        surfaceAlt: '#FFFFFF',
        surfaceOverlay: '#FFFFFF',
        overlay: 'rgba(255,255,255,0.75)',
        text: '#050914',
        textSecondary: '#1E293B',
        textMuted: '#334155',
        textPlaceholder: '#5E6B7E',
        disabledSurface: '#EDF0F5',
        disabledBorder: '#DCE2EC',
        textDisabled: '#9AA5B5',
        textInverse: '#ffffff',
        border: '#E2E8F0',
        primary: '#9333EA',
        primaryActive: '#7E22CE',
        primaryDark: '#7E22CE',
        primarySoft: '#F3E8FF',
        navActiveSurface: '#E4D2FA',
        navActiveGlass: 'rgba(228,210,250,0.72)',
        surfaceTintGradient: [
          '#ffffff',
          '#faf7fe',
          '#f6f0fd',
          '#f3e8fc',
          '#efe3fb',
          '#ecdefa',
          '#f3e8fc',
          '#ffffff',
        ] as readonly [string, string, ...string[]],
        surfaceTintLocations: [0, 0.14, 0.28, 0.42, 0.56, 0.70, 0.84, 1.0] as readonly [number, number, ...number[]],
        focusRing: '#9333EA',
        onPrimary: '#ffffff',
        danger: '#ef4444',
        onDanger: '#ffffff',
        success: '#22c55e',
        warning: '#f59e0b',
        badgeRed: '#ef4444',
        skeletonBase: 'rgba(0,0,0,0.02)',
        skeletonHighlight: 'rgba(255,255,255,0.9)',
        backdrop: 'rgba(8,15,26,0.22)',
        backdropStrong: 'rgba(8,15,26,0.4)',
        bottomSheetSurface: '#ffffff',
        bottomSheetHandle: 'rgba(0,0,0,0.06)',
        mutedSurface: '#F1F5F9',
        controlSurface: '#ffffff',
        controlSurfaceActive: 'rgba(17,24,39,0.08)',
        glassSurfaceSoft: 'rgba(255,255,255,0.45)',
        glassSurface: 'rgba(255,255,255,0.70)',
        glassSurfaceStrong: 'rgba(255,255,255,0.85)',
        glassBorder: 'rgba(255,255,255,0.45)',
        glassBlur: 32,
        lightRayGradient: ['rgba(255,255,255,0.70)', 'rgba(243,232,255,0.35)', 'transparent'] as readonly [string, string, string],
      },
    } satisfies Theme,
    dark: {
      colors: {
        semantic: darkSemanticTokens,
        surfacePage: darkSemanticTokens.surface.page,
        surfaceCard: darkSemanticTokens.surface.card,
        surfaceRecessed: darkSemanticTokens.surface.recessed,
        surfaceSubtle: darkSemanticTokens.surface.subtle,
        textPrimary: darkSemanticTokens.text.primary,
        borderDefault: darkSemanticTokens.border.default,
        actionBrand: darkSemanticTokens.action.brand,
        actionPrimary: darkSemanticTokens.action.primary,
        button: darkSemanticTokens.button,

        bg: '#000000',
        runwayStage: '#000000',
        surface: '#111620',
        surfaceAlt: '#1A2230',
        surfaceOverlay: '#202938',
        overlay: 'rgba(8,10,15,0.58)',
        text: '#FFFFFF',
        textSecondary: '#E2E8F0',
        textMuted: '#B6C2D2',
        textPlaceholder: '#69758A',
        disabledSurface: '#171E29',
        disabledBorder: '#232C3A',
        textDisabled: '#6B7789',
        textInverse: '#ffffff',
        border: '#1F2733',
        primary: '#9333EA',
        primaryActive: '#7E22CE',
        primaryDark: '#7E22CE',
        primarySoft: '#2B1742',
        navActiveSurface: '#3B2260',
        navActiveGlass: 'rgba(167,112,247,0.34)',
        surfaceTintGradient: [
          '#341d5e',
          '#29164c',
          '#21113e',
          '#1a0d33',
          '#15092a',
          '#110622',
          '#0d041a',
          '#0a0214',
        ] as readonly [string, string, ...string[]],
        surfaceTintLocations: [0, 0.14, 0.28, 0.42, 0.56, 0.70, 0.84, 1.0] as readonly [number, number, ...number[]],
        focusRing: '#C084FC',
        onPrimary: '#ffffff',
        danger: '#ef4444',
        onDanger: '#ffffff',
        success: '#22c55e',
        warning: '#f59e0b',
        badgeRed: '#ef4444',
        skeletonBase: 'rgba(255,255,255,0.04)',
        skeletonHighlight: 'rgba(255,255,255,0.04)',
        backdrop: 'rgba(0,0,0,0.58)',
        backdropStrong: 'rgba(0,0,0,0.8)',
        bottomSheetSurface: '#111620',
        bottomSheetHandle: 'rgba(255,255,255,0.08)',
        mutedSurface: 'rgba(255,255,255,0.07)',
        controlSurface: 'rgba(255,255,255,0.08)',
        controlSurfaceActive: 'rgba(255,255,255,0.14)',
        glassSurfaceSoft: 'rgba(255,255,255,0.08)',
        glassSurface: 'rgba(255,255,255,0.15)',
        glassSurfaceStrong: 'rgba(255,255,255,0.22)',
        glassBorder: 'rgba(255,255,255,0.25)',
        glassBlur: 24,
        lightRayGradient: ['rgba(233,213,255,0.22)', 'rgba(192,132,252,0.08)', 'transparent'] as readonly [string, string, string],
      },
    } satisfies Theme,
  } as const,

  colors: {
    dark: '#000000',
    lightGray: '#f0f2f5',
    primary: '#9333EA',
    wiezRingLight: '#6015e2',
    wiezRingDark: '#af87f4',
    aruRingLight: '#6015e2',
    aruRingDark: '#af87f4',
    loaderBackdropDark: '#0b0710',
    loaderOrbPrimaryDark: 'rgba(96,21,226,0.20)',
    loaderOrbSecondaryDark: 'rgba(175,135,244,0.14)',
    loaderOrbPrimaryLight: 'rgba(96,21,226,0.12)',
    loaderOrbSecondaryLight: 'rgba(169,126,243,0.12)',
    shadow: '#4c1d95',
    neutralWash: 'rgba(128,128,128,0.15)',
    scrim: 'rgba(0,0,0,0.5)',
    bootBackground: '#FFFFFF',
    light: '#FFFFFF',
    glassPlateDark: 'rgba(255, 255, 255, 0.16)',
    inkWash: 'rgba(8,10,18,0.08)',
    qrForeground: '#6d28d9',
    qrBackground: '#ffffff',
    threadBurstDeep: '#0F766E',
    threadBurstSoft: '#CCFBF1',
    threadRailGlow: 'rgba(126, 34, 206, 0.55)',
  },

  scrim: (opacity: number): string => `rgba(0,0,0,${opacity})`,

  tintLight: (opacity: number): string => `rgba(255,255,255,${opacity})`,

  withAlpha: (color: string, opacity: number): string | null => {
    const a = Math.round(Math.min(1, Math.max(0, opacity)) * 1000) / 1000;
    const value = color.trim();
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value);
    if (hex) {
      let digits = hex[1];
      if (digits.length === 3) digits = digits.split('').map((d) => d + d).join('');
      const r = Number.parseInt(digits.slice(0, 2), 16);
      const g = Number.parseInt(digits.slice(2, 4), 16);
      const b = Number.parseInt(digits.slice(4, 6), 16);
      return `rgba(${r},${g},${b},${a})`;
    }
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(value);
    return rgb ? `rgba(${rgb[1]},${rgb[2]},${rgb[3]},${a})` : null;
  },

  socialBrand: {
    instagram: '#E1306C',
    facebook: '#1877F2',
    twitter: '#1DA1F2',
  },

  toast: {
    successFill: 'rgba(16, 185, 129, 0.95)',
    successEdge: '#10B981',
    errorFill: 'rgba(239, 68, 68, 0.95)',
    errorEdge: '#EF4444',
    infoFill: 'rgba(59, 130, 246, 0.95)',
    infoEdge: '#3B82F6',
    warningFill: 'rgba(245, 158, 11, 0.95)',
    warningEdge: '#F59E0B',
  },

  island: {
    blurDark: 'rgba(10,12,20,0.58)',
    blurLight: 'rgba(255,255,255,0.66)',
    solidDark: 'rgba(12,14,22,0.62)',
    androidSheenDark: [
      'rgba(28,32,46,0.70)',
      'rgba(12,14,22,0.58)',
      'rgba(8,10,16,0.72)',
    ] as readonly [string, string, string],
    solidLight: 'rgba(248,250,255,0.64)',
    androidSheenLight: [
      'rgba(255,255,255,0.76)',
      'rgba(248,250,255,0.60)',
      'rgba(245,247,252,0.72)',
    ] as readonly [string, string, string],
    shadowDark: '#000000',
    shadowLight: 'rgba(15, 23, 42, 0.14)',
    specularRimDark: 'transparent',
    specularRimLight: 'transparent',
    glyphHaloDark: 'rgba(255,255,255,0.10)',
    glyphHaloLight: 'rgba(147,51,234,0.14)',
  },

  liquidGlass: {
    menuGlyphFill: '#FFFFFF',
    menuGlyphStroke: 'rgba(20,20,22,0.82)',
    optics: {
      curvature: 1,
      opticalThickness: 0.75,
      chromaticAberration: 0,
      refractionStrength: 1.25,
      reflectionStrength: 0.6,
      lensTintAlpha: 0.14,
      lens: {
        falloffK: 1.7,
        depthFrac: 0.55,
        stretchLimit: 0.7,
        magnify: 0.1,
        maxTiltDeg: 70,
        fresnelGain: 0.7,
        specGain: 0.35,
        shininess: 30,
        saturation: 1.15,
        bezelMaxDp: 36,
      },
    },
    fallbackTint: {
      stageChrome: 0.34,
      mediaPill: 0.36,
      modalSoft: 0.28,
      cardLight: 0.56,
      cardDark: 0.28,
      viewerLight: 0.6,
      viewerDark: 0.56,
      islandLight: 0.58,
      islandDark: 0.56,
      surfaceHighlight: 0.85,
      controlLight: 0.5,
      controlDark: 0.4,
      ghostLight: 0.2,
      ghostDark: 0.18,
      controlLightInk: 0.07,
      ghostLightInk: 0.045,
      tintedStrong: 0.86,
      tintedSoft: 0.24,
    },
    lensMaterial: {
      light: { specular: 0.3, caustic: 0.14 },
      dark: { specular: 0.22, caustic: 0.1 },
    },    /** Label halo under a refracting lens (tint is only `optics.lensTintAlpha`). */
    lensLegibility: {
      light: { textShadowColor: 'rgba(255,255,255,0.82)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 } },
      dark: { textShadowColor: 'rgba(0,0,0,0.72)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
    },
    light: {
      transmission: {
        lightweight: {
          subtle: 'rgba(255,255,255,0.045)',
          regular: 'rgba(255,255,255,0.07)',
          prominent: 'rgba(255,255,255,0.10)',
        },
        enhanced: {
          subtle: 'rgba(255,255,255,0.015)',
          regular: 'rgba(255,255,255,0.02)',
          prominent: 'rgba(255,255,255,0.04)',
        },
      },
      lightweightTintAlpha: {
        subtle: 0.045,
        regular: 0.07,
        prominent: 0.1,
      },
      tintHex: '#FFFFFF',
      tintAlpha: {
        subtle: 0.015,
        regular: 0.02,
        prominent: 0.04,
      },
      opticalBlurDp: {
        subtle: 0,
        regular: 0,
        prominent: 0,
      },
      pressedOverlay: 'rgba(255,255,255,0.12)',
      outerFresnelHex: '#141416',
      outerFresnelOpacity: 0.16,
      outerFresnelStroke: 'rgba(20,20,22,0.16)',
      specularHex: '#FFFFFF',
      rimStops: [
        { offset: '0%', opacity: 0.56 },
        { offset: '26%', opacity: 0.16 },
        { offset: '52%', opacity: 0.04 },
        { offset: '78%', opacity: 0.14 },
        { offset: '100%', opacity: 0.30 },
      ] as const,
      reflectionColors: [
        'rgba(255,255,255,0.18)',
        'rgba(255,255,255,0.03)',
        'rgba(255,255,255,0)',
      ] as readonly [string, string, string],
      depthColors: [
        'rgba(255,255,255,0.015)',
        'rgba(20,20,22,0)',
        'rgba(20,20,22,0)',
        'rgba(20,20,22,0.012)',
      ] as readonly [string, string, string, string],
      shadowColor: 'rgba(20,20,22,0.14)',
      blurTint: 'default' as const,
      blurIntensity: {
        subtle: 8,
        regular: 12,
        prominent: 16,
      },
      blurReductionFactor: 3.0,
    },
    dark: {
      transmission: {
        lightweight: {
          subtle: 'rgba(20,20,22,0.05)',
          regular: 'rgba(20,20,22,0.085)',
          prominent: 'rgba(20,20,22,0.12)',
        },
        enhanced: {
          subtle: 'rgba(20,20,22,0.02)',
          regular: 'rgba(20,20,22,0.03)',
          prominent: 'rgba(20,20,22,0.055)',
        },
      },
      lightweightTintAlpha: {
        subtle: 0.05,
        regular: 0.085,
        prominent: 0.12,
      },
      tintHex: '#141416',
      tintAlpha: {
        subtle: 0.02,
        regular: 0.03,
        prominent: 0.055,
      },
      opticalBlurDp: {
        subtle: 0,
        regular: 0,
        prominent: 0,
      },
      pressedOverlay: 'rgba(255,255,255,0.11)',
      outerFresnelHex: '#FFFFFF',
      outerFresnelOpacity: 0.14,
      outerFresnelStroke: 'rgba(255,255,255,0.14)',
      specularHex: '#FFFFFF',
      rimStops: [
        { offset: '0%', opacity: 0.48 },
        { offset: '26%', opacity: 0.14 },
        { offset: '52%', opacity: 0.04 },
        { offset: '78%', opacity: 0.12 },
        { offset: '100%', opacity: 0.24 },
      ] as const,
      reflectionColors: [
        'rgba(255,255,255,0.14)',
        'rgba(255,255,255,0.02)',
        'rgba(255,255,255,0)',
      ] as readonly [string, string, string],
      depthColors: [
        'rgba(255,255,255,0.02)',
        'rgba(20,20,22,0)',
        'rgba(20,20,22,0)',
        'rgba(0,0,0,0.02)',
      ] as readonly [string, string, string, string],
      shadowColor: 'rgba(0,0,0,0.28)',
      blurTint: 'systemUltraThinMaterialDark' as const,
      blurIntensity: {
        subtle: 8,
        regular: 12,
        prominent: 16,
      },
      blurReductionFactor: 3.0,
    },
    transparent: 'rgba(255,255,255,0)',
    tintForScheme: (scheme: ThemeScheme, alpha: number): string =>
      scheme === 'dark' ? `rgba(20,20,22,${alpha})` : `rgba(255,255,255,${alpha})`,
  },

  viewer: {
    backdrop: '#06060b',
    surface: '#0b0b12',
    surfaceAlt: '#111',
    plate: '#121826',
    plateDeep: '#0B0F17',
    accent: '#9333EA',
    accentEdge: '#C084FC',
    muted: '#64748B',
    hairline: '#273244',
  },


  lumina: {
    brandPrimary: {
      colors: [
        '#4c0519',
        '#3b0764',
        '#581c87',
        '#6b21a8',
        '#7e22ce',
        '#9333ea',
        '#a855f7',
        '#b86cf9',
        '#c084fc',
        '#d8b4fe',
        '#e9d5ff',
        '#faf5ff',
      ] as const,
      locations: [0, 0.08, 0.18, 0.28, 0.39, 0.50, 0.61, 0.72, 0.82, 0.91, 0.97, 1.0] as const,
    },
    activeIndicator: {
      colors: [
        'rgba(88, 28, 135, 0.38)',
        'rgba(107, 33, 168, 0.32)',
        'rgba(126, 34, 206, 0.28)',
        'rgba(147, 51, 234, 0.24)',
        'rgba(168, 85, 247, 0.20)',
        'rgba(192, 132, 252, 0.17)',
        'rgba(216, 180, 254, 0.13)',
        'rgba(233, 213, 255, 0.09)',
        'rgba(243, 232, 255, 0.05)',
        'rgba(255, 255, 255, 0.02)',
      ] as const,
      locations: [0, 0.12, 0.24, 0.36, 0.48, 0.60, 0.72, 0.84, 0.94, 1.0] as const,
    },
    cardElevatedDark: {
      colors: [
        '#171026',
        '#160f24',
        '#140d21',
        '#130c1f',
        '#110a1c',
        '#10091a',
        '#0e0817',
        '#0c0714',
        '#0a0512',
      ] as const,
      locations: [0, 0.14, 0.28, 0.42, 0.56, 0.70, 0.84, 0.94, 1.0] as const,
    },
    cardLiveDark: {
      colors: [
        '#1b122f',
        '#19102b',
        '#170e28',
        '#150c24',
        '#130a20',
        '#11081c',
        '#0e0717',
        '#0b0512',
      ] as const,
      locations: [0, 0.16, 0.32, 0.48, 0.64, 0.78, 0.90, 1.0] as const,
    },
  },

  auth: {
    screenGradientDark: [
      '#090510',
      '#0c0714',
      '#110a1c',
      '#150c24',
      '#180a2b',
      '#1a0a2e',
      '#180a2b',
      '#150c24',
      '#110a1c',
      '#0c0714',
      '#090510',
    ] as const,
    screenGradientLight: [
      '#faf9fb',
      '#f7f6f8',
      '#f2edf9',
      '#ede8f5',
      '#e8e0f2',
      '#ede8f5',
      '#f2edf9',
      '#f7f6f8',
      '#faf9fb',
    ] as const,
    cardGradientDark: [
      '#2B1742',
      '#271a3f',
      '#231d3b',
      '#201e38',
      '#1E293B',
      '#192334',
      '#141d2c',
      '#101825',
      '#0F172A',
    ] as const,
    cardGradientLight: [
      '#EDE9FE',
      '#F4ECFD',
      '#FAF0F5',
      '#FEF3C7',
      '#FCF6DC',
      '#FAF9ED',
      '#F8FAFC',
    ] as const,
    ambientGradientDark: [
      '#090510',
      '#0c0714',
      '#110a1c',
      '#150e24',
      '#170f28',
      '#1a1122',
      '#170f28',
      '#150e24',
      '#110a1c',
      '#0c0714',
      '#090510',
    ] as const,
    ambientGradientLight: [
      '#faf9fb',
      '#f7f6f8',
      '#f3edf9',
      '#eee9f6',
      '#ede9f5',
      '#eee9f6',
      '#f3edf9',
      '#f7f6f8',
      '#faf9fb',
    ] as const,
    ambientOrbPrimaryDark: 'rgba(147, 51, 234, 0.25)',
    ambientOrbPrimaryLight: 'rgba(147, 51, 234, 0.15)',
    ambientOrbSecondaryDark: 'rgba(212, 175, 55, 0.20)',
    ambientOrbSecondaryLight: 'rgba(212, 175, 55, 0.12)',
    ambientOrbAccentDark: 'rgba(6, 182, 212, 0.15)',
    ambientOrbAccentLight: 'rgba(6, 182, 212, 0.10)',
    gold: '#D4AF37',
    plate: '#2B1742',
    edge: '#9333EA',
    noticeGoldBorder: 'rgba(212,175,55,0.35)',
    noticeGoldFill: 'rgba(212,175,55,0.08)',
    noticeInfoBorder: 'rgba(147,51,234,0.3)',
    noticeInfoFill: 'rgba(147,51,234,0.08)',
    noticeSuccessBorder: 'rgba(34,197,94,0.35)',
    noticeSuccessFill: 'rgba(34,197,94,0.08)',
    noticeDangerBorder: 'rgba(239,68,68,0.35)',
    noticeDangerFill: 'rgba(239,68,68,0.08)',
  },

  fontFamily: {
    regular: 'Roboto_400Regular',
    medium: 'Roboto_500Medium',
    semiBold: 'Roboto_600SemiBold',
    bold: 'Roboto_700Bold',
    extraBold: 'Roboto_800ExtraBold',
    regularItalic: 'Roboto_400Regular_Italic',
    semiBoldItalic: 'Roboto_600SemiBold_Italic',
    stack: 'Roboto_400Regular, Roboto, system-ui, -apple-system, sans-serif',
  },

  typography: {
    display: { size: 34, weight: '800' as const, lineHeight: 38, letterSpacing: -0.8 },
    screenTitle: { size: 26, weight: '800' as const, lineHeight: 30, letterSpacing: -0.5 },
    title: { size: 26, weight: '800' as const, lineHeight: 30, letterSpacing: -0.5 },
    profileName: { size: 23, weight: '700' as const, lineHeight: 28, letterSpacing: -0.4 },
    brandName: { size: 23, weight: '700' as const, lineHeight: 28, letterSpacing: -0.4 },
    sectionTitle: { size: 19, weight: '700' as const, lineHeight: 24, letterSpacing: -0.3 },
    subtitle: { size: 19, weight: '700' as const, lineHeight: 24, letterSpacing: -0.3 },
    cardTitle: { size: 18, weight: '700' as const, lineHeight: 23, letterSpacing: -0.2 },
    body: { size: 17, weight: '500' as const, lineHeight: 24, letterSpacing: -0.1 },
    bodyReadable: { size: 15, weight: '500' as const, lineHeight: 22, letterSpacing: -0.05 },
    buttonLabel: { size: 17, weight: '700' as const, lineHeight: 21, letterSpacing: -0.2 },
    actionLabel: { size: 17, weight: '700' as const, lineHeight: 21, letterSpacing: -0.2 },
    caption: { size: 13, weight: '500' as const, lineHeight: 17, letterSpacing: 0 },
    meta: { size: 14, weight: '600' as const, lineHeight: 18, letterSpacing: 0 },
    badgeLabel: { size: 13, weight: '700' as const, lineHeight: 17, letterSpacing: 0.3 },
    navLabel: { size: 13, weight: '700' as const, lineHeight: 16, letterSpacing: 0.2 },
    statValue: { size: 15, weight: '700' as const, lineHeight: 19, letterSpacing: -0.2 },

    money: { size: 18, weight: '800' as const, lineHeight: 23, letterSpacing: -0.3 },
    moneyLarge: { size: 24, weight: '800' as const, lineHeight: 28, letterSpacing: -0.5 },
    moneySmall: { size: 14, weight: '700' as const, lineHeight: 18, letterSpacing: -0.2 },
    statLabel: { size: 12, weight: '700' as const, lineHeight: 15, letterSpacing: 0.6 },

    h1: { size: 26, weight: '800' as const, lineHeight: 32, letterSpacing: -0.5 },
    h2: { size: 21, weight: '700' as const, lineHeight: 27, letterSpacing: -0.4 },
    h3: { size: 19, weight: '700' as const, lineHeight: 25, letterSpacing: -0.3 },
    bodyBold: { size: 17, weight: '700' as const, lineHeight: 23, letterSpacing: -0.2 },
    small: { size: 14, weight: '500' as const, lineHeight: 19, letterSpacing: 0 },
    smallBold: { size: 14, weight: '700' as const, lineHeight: 19, letterSpacing: -0.1 },

    title_px: 24,
    body_px: 17,
    small_px: 15,
    xs:     13,
  },

  spacing: {
    0: 0,
    xs:  4,
    sm:  8,
    md:  12,
    lg:  16,
    xl2: 20,
    xl:  24,
    '2xl': 32,
    '3xl': 40,
    '4xl': 48,
  },

  radius: {
    none: radiusPrimitives.none,
    xs:   radiusPrimitives.xs,
    modal: radiusPrimitives.modal,
    sm:   8,
    md:   12,
    lg:   16,
    xl:   24,
    full: 9999,
  },

  elevation: {
    sm: {
      shadowColor: '#4c1d95',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.1,
      shadowRadius: 2,
      elevation: 2,
    },
    md: {
      shadowColor: '#4c1d95',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.15,
      shadowRadius: 8,
      elevation: 6,
    },
    lg: {
      shadowColor: '#4c1d95',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.2,
      shadowRadius: 16,
      elevation: 12,
    },
  },

  button: {
    xs: { height: 32, paddingHorizontal: 12 },
    sm: { height: 38, paddingHorizontal: 16 },
    md: { height: 44, paddingHorizontal: 20 },
    lg: { height: 52, paddingHorizontal: 24 },
  },
} as const;

export type AppTheme = (typeof tokens.themes)[ThemeScheme];
