import React from 'react';
import {
  StyleSheet,
  Text,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';

import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';
import { getFontFallbackMode, subscribeToFontMode } from '@/src/styles/FontMode';

function useFontFallbackMode(): boolean {
  return React.useSyncExternalStore(
    subscribeToFontMode,
    getFontFallbackMode,
    getFontFallbackMode,
  );
}

type Variant =
  | 'display'
  | 'title'
  | 'subtitle'
  | 'body'
  | 'caption'
  | 'captionRegular'
  | 'captionBold'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bodyBold'
  | 'bodyRegular'
  | 'bodyStrong'
  | 'small'
  | 'smallBold'
  | 'screenTitle'
  | 'profileName'
  | 'brandName'
  | 'sectionTitle'
  | 'cardTitle'
  | 'bodyReadable'
  | 'actionLabel'
  | 'buttonLabel'
  | 'badgeLabel'
  | 'navLabel'
  | 'meta'
  | 'statValue'
  | 'statLabel'
  | 'money'
  | 'moneyLarge'
  | 'moneySmall'
  /**
   * Notification copy: 15px at a light 400, with names at 600. The owner found
   * the bell list "so bold and boring" at 17px/600–700 (Nov 2026); messages
   * are skimmed, so a quieter face with italic titles reads faster. Scoped to
   * notifications — the heavier ladder stays everywhere else.
   */
  | 'notification'
  | 'notificationStrong';

type Tone ='default' | 'secondary' | 'muted' | 'inverse' | 'primary' | 'danger' | 'success' | 'warning' | 'disabled';
type TypographyTokenKey =
  | 'display'
  | 'title'
  | 'subtitle'
  | 'body'
  | 'caption'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bodyBold'
  | 'small'
  | 'smallBold'
  | 'screenTitle'
  | 'profileName'
  | 'brandName'
  | 'sectionTitle'
  | 'cardTitle'
  | 'bodyReadable'
  | 'actionLabel'
  | 'buttonLabel'
  | 'badgeLabel'
  | 'navLabel'
  | 'meta'
  | 'statValue'
  | 'statLabel'
  | 'money'
  | 'moneyLarge'
  | 'moneySmall';

type Props = Omit<TextProps, 'style'> & {
  variant?: Variant;
  tone?: Tone;
  muted?: boolean;
  onDarkStage?: boolean;
  italic?: boolean;
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
};

const FORBIDDEN_STYLE_KEYS: Array<keyof TextStyle> = [
  'fontSize',
  'fontWeight',
  'lineHeight',
  'color',
  'fontFamily',
];

const warnedOverrides = new Set<string>();
const warnedMissingVariant = new Set<string>();

const DARK_STAGE_THEME = { colors: tokens.themes.dark.colors } as ReturnType<
  typeof useTheme
>['theme'];

const VARIANT_MAP: Record<Variant, TypographyTokenKey> = {
  display: 'display',
  title: 'title',
  subtitle: 'subtitle',
  body: 'body',
  caption: 'caption',
  captionRegular: 'caption',
  captionBold: 'caption',
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  bodyBold: 'bodyBold',
  bodyRegular: 'body',
  bodyStrong: 'body',
  small: 'small',
  smallBold: 'smallBold',
  screenTitle: 'screenTitle',
  profileName: 'profileName',
  brandName: 'brandName',
  sectionTitle: 'sectionTitle',
  cardTitle: 'cardTitle',
  bodyReadable: 'bodyReadable',
  actionLabel: 'actionLabel',
  buttonLabel: 'buttonLabel',
  badgeLabel: 'badgeLabel',
  navLabel: 'navLabel',
  meta: 'meta',
  statValue: 'statValue',
  statLabel: 'statLabel',
  money: 'money',
  moneyLarge: 'moneyLarge',
  moneySmall: 'moneySmall',
  notification: 'bodyReadable',
  notificationStrong: 'bodyReadable',
};

const ITALIC_FAMILY: Record<string, string> = {
  [tokens.fontFamily.regular]: tokens.fontFamily.regularItalic,
  [tokens.fontFamily.semiBold]: tokens.fontFamily.semiBoldItalic,
};

const TABULAR_TIERS: ReadonlySet<TypographyTokenKey> = new Set([
  'money',
  'moneyLarge',
  'moneySmall',
  'statValue',
]);

const FONT_FAMILY_MAP: Record<TypographyTokenKey, string> = {
  display: tokens.fontFamily.extraBold,
  title: tokens.fontFamily.extraBold,
  subtitle: tokens.fontFamily.bold,
  body: tokens.fontFamily.semiBold,
  caption: tokens.fontFamily.semiBold,
  h1: tokens.fontFamily.extraBold,
  h2: tokens.fontFamily.bold,
  h3: tokens.fontFamily.bold,
  bodyBold: tokens.fontFamily.bold,
  small: tokens.fontFamily.semiBold,
  smallBold: tokens.fontFamily.bold,
  screenTitle: tokens.fontFamily.extraBold,
  profileName: tokens.fontFamily.bold,
  brandName: tokens.fontFamily.bold,
  sectionTitle: tokens.fontFamily.bold,
  cardTitle: tokens.fontFamily.bold,
  bodyReadable: tokens.fontFamily.semiBold,
  actionLabel: tokens.fontFamily.bold,
  buttonLabel: tokens.fontFamily.bold,
  badgeLabel: tokens.fontFamily.bold,
  navLabel: tokens.fontFamily.bold,
  meta: tokens.fontFamily.semiBold,
  statValue: tokens.fontFamily.extraBold,
  statLabel: tokens.fontFamily.bold,
  money: tokens.fontFamily.extraBold,
  moneyLarge: tokens.fontFamily.extraBold,
  moneySmall: tokens.fontFamily.bold,
};

const FONT_WEIGHT_BY_FAMILY: Record<string, TextStyle['fontWeight']> = {
  [tokens.fontFamily.regular]: '400',
  [tokens.fontFamily.medium]: '500',
  [tokens.fontFamily.semiBold]: '600',
  [tokens.fontFamily.bold]: '700',
  [tokens.fontFamily.extraBold]: '800',
};

function getToneColor(tone: Tone, theme: ReturnType<typeof useTheme>['theme']) {
  switch (tone) {
    case 'secondary':
      return theme.colors.textSecondary;
    case 'muted':
      return theme.colors.textMuted;
    case 'inverse':
      return theme.colors.textInverse;
    case 'primary':
      return theme.colors.primary;
    case 'danger':
      return theme.colors.danger;
    case 'success':
      return theme.colors.success;
    case 'warning':
      return theme.colors.warning;
    case 'disabled':
      return theme.colors.textDisabled;
    case 'default':
    default:
      return theme.colors.text;
  }
}

function sanitizeStyle(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  const flattened = StyleSheet.flatten(style);
  if (!flattened) return undefined;

  const textStyle = flattened as TextStyle;
  const safeStyle: TextStyle = {};

  for (const [key, value] of Object.entries(textStyle)) {
    if (FORBIDDEN_STYLE_KEYS.includes(key as keyof TextStyle)) {
      if (__DEV__) {
        const cacheKey = `${key}:${String(value)}`;
        if (!warnedOverrides.has(cacheKey)) {
          warnedOverrides.add(cacheKey);
          console.warn(
            `[AppText] Ignored forbidden style override "${key}". Typography and color must come from variant/tone only.`,
          );
        }
      }
      continue;
    }

    (safeStyle as Record<string, unknown>)[key] = value;
  }

  return safeStyle;
}

export function AppText({
  variant: providedVariant,
  tone = 'default',
  muted = false,
  onDarkStage = false,
  italic = false,
  style,
  children,
  ...rest
}: Props) {
  const { theme: activeTheme } = useTheme();
  const theme = onDarkStage ? DARK_STAGE_THEME : activeTheme;
  const fontFallbackMode = useFontFallbackMode();
  const variant = providedVariant ?? 'body';

  if (__DEV__ && !providedVariant) {
    const cacheKey = rest.testID ?? 'default';
    if (!warnedMissingVariant.has(cacheKey)) {
      warnedMissingVariant.add(cacheKey);
      console.warn('[AppText] Missing explicit variant; defaulting to body. Use explicit variants for structural text.');
    }
  }

  const tokenKey = VARIANT_MAP[variant];
  const tier = tokens.typography[tokenKey];
  const resolvedTone = muted && tone === 'default' ? 'muted' : tone;
  const intendedFamily =
    variant === 'captionRegular'
      ? tokens.fontFamily.medium
      : variant === 'captionBold'
        ? tokens.fontFamily.bold
        : variant === 'bodyRegular'
          ? tokens.fontFamily.medium
          : variant === 'bodyStrong'
            ? tokens.fontFamily.bold
            : variant === 'notification'
              ? tokens.fontFamily.regular
              : variant === 'notificationStrong'
                ? tokens.fontFamily.semiBold
                : FONT_FAMILY_MAP[tokenKey];
  const italicFamily = italic ? ITALIC_FAMILY[intendedFamily] : undefined;
  const fontFamily = fontFallbackMode ? undefined : italicFamily ?? intendedFamily;
  const fontWeight = FONT_WEIGHT_BY_FAMILY[intendedFamily] ?? tier.weight;
  const fontVariant = TABULAR_TIERS.has(tokenKey)
    ? (['tabular-nums'] as TextStyle['fontVariant'])
    : undefined;

  let defaultMaxFontSizeMultiplier: number | undefined = undefined;
  if (['navLabel', 'badgeLabel', 'actionLabel', 'meta', 'caption', 'small', 'smallBold'].includes(variant)) {
    defaultMaxFontSizeMultiplier = 1.2;
  } else if (['screenTitle', 'profileName', 'brandName', 'display', 'title', 'h1'].includes(variant)) {
    defaultMaxFontSizeMultiplier = 1.4;
  } else {
    defaultMaxFontSizeMultiplier = 1.6;
  }

  const { maxFontSizeMultiplier = defaultMaxFontSizeMultiplier, ...restProps } = rest;

  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      {...restProps}
      style={[
        {
          ...(fontFamily ? { fontFamily } : {}),
          ...(italic ? { fontStyle: 'italic' as const } : {}),
          fontSize: tier.size,
          fontWeight,
          lineHeight: tier.lineHeight,
          ...(tier.letterSpacing != null ? { letterSpacing: tier.letterSpacing } : {}),
          ...(fontVariant ? { fontVariant } : {}),
          color: getToneColor(resolvedTone, theme),
        },
        sanitizeStyle(style),
      ]}
    >
      {children}
    </Text>
  );
}

export function DisplayText(props: Omit<Props, 'variant'>) {
  return <AppText variant="display" {...props} />;
}

export function TitleText(props: Omit<Props, 'variant'>) {
  return <AppText variant="title" {...props} />;
}

export function SubtitleText(props: Omit<Props, 'variant'>) {
  return <AppText variant="subtitle" {...props} />;
}

export function BodyText(props: Omit<Props, 'variant'>) {
  return <AppText variant="body" {...props} />;
}

export function CaptionText(props: Omit<Props, 'variant'>) {
  return <AppText variant="caption" {...props} />;
}

export default AppText;
