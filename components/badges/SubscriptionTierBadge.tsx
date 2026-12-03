import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

export type SubscriptionTierIconName = 'creative-free' | 'aso-oke' | 'aru' | 'igwe';

export interface SubscriptionTierBadgeMeta {
  normalizedKey: string;
  iconName: SubscriptionTierIconName | null;
  tierLabel: string;
  chipLabel: string;
}

const TIER_MAP: Record<string, SubscriptionTierBadgeMeta> = {
  FREE: {
    normalizedKey: 'CREATIVE_FREE',
    iconName: 'creative-free',
    tierLabel: 'ARU Creative Free',
    chipLabel: 'ACTIVE FREE TIER',
  },
  CREATIVE_FREE: {
    normalizedKey: 'CREATIVE_FREE',
    iconName: 'creative-free',
    tierLabel: 'ARU Creative Free',
    chipLabel: 'ACTIVE FREE TIER',
  },
  CREATIVE: {
    normalizedKey: 'CREATIVE_FREE',
    iconName: 'creative-free',
    tierLabel: 'ARU Creative Free',
    chipLabel: 'ACTIVE FREE TIER',
  },
  ASO_OKE: {
    normalizedKey: 'ASO_OKE',
    iconName: 'aso-oke',
    tierLabel: 'Aso-oke',
    chipLabel: 'ASO-OKE',
  },
  ARU: {
    normalizedKey: 'ARU',
    iconName: 'aru',
    tierLabel: 'Aru',
    chipLabel: 'POPULAR',
  },
  IGWE: {
    normalizedKey: 'IGWE',
    iconName: 'igwe',
    tierLabel: 'Igwe',
    chipLabel: 'COUTURE',
  },
  THREAD: {
    normalizedKey: 'THREAD',
    iconName: null,
    tierLabel: 'Thread',
    chipLabel: 'ESSENTIAL',
  },
};

export function resolveSubscriptionTierBadge(tierKey?: string | null): SubscriptionTierBadgeMeta {
  const normalized = typeof tierKey === 'string'
    ? tierKey.trim().toUpperCase().replace(/[\s-]+/g, '_')
    : '';

  if (normalized && Object.prototype.hasOwnProperty.call(TIER_MAP, normalized)) {
    return TIER_MAP[normalized];
  }

  return {
    normalizedKey: normalized || 'UNKNOWN',
    iconName: null,
    tierLabel: normalized ? normalized.replace(/_/g, ' ') : 'Standard',
    chipLabel: normalized ? normalized.replace(/_/g, ' ') : 'STANDARD',
  };
}

export function SubscriptionTierBadge({
  tierKey,
  size = 18,
  variant = 'pill',
  labelOverride,
  showLabel = true,
  active = true,
  style,
}: {
  tierKey?: string | null;
  size?: number;
  variant?: 'pill' | 'icon' | 'inline';
  labelOverride?: string;
  showLabel?: boolean;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const meta = resolveSubscriptionTierBadge(tierKey);
  const label = labelOverride ?? (variant === 'pill' ? meta.chipLabel : meta.tierLabel);

  if (variant === 'icon') {
    if (!meta.iconName) return null;
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${meta.tierLabel} tier`}
        style={[{ width: size, height: size }, styles.iconWrap, style]}
      >
        <AruIcon name={meta.iconName} size={size} active={active} />
      </View>
    );
  }

  if (variant === 'inline') {
    return (
      <View style={[styles.inlineWrap, style]}>
        {meta.iconName ? <AruIcon name={meta.iconName} size={size} active={active} /> : null}
        {showLabel ? <AppText variant="captionBold">{label}</AppText> : null}
      </View>
    );
  }

  const borderColor =
    meta.normalizedKey === 'CREATIVE_FREE'
      ? theme.colors.success
      : meta.normalizedKey === 'IGWE'
        ? theme.colors.warning
        : meta.normalizedKey === 'ARU'
          ? theme.colors.primary
          : theme.colors.border;

  const textTone =
    meta.normalizedKey === 'CREATIVE_FREE'
      ? 'success'
      : meta.normalizedKey === 'IGWE'
        ? 'warning'
        : meta.normalizedKey === 'ARU'
          ? 'primary'
          : 'secondary';

  return (
    <View
      accessible
      accessibilityLabel={`${meta.tierLabel} membership tier: ${label}`}
      style={[
        styles.pill,
        {
          borderColor,
          backgroundColor: theme.colors.surface,
        },
        style,
      ]}
    >
      {meta.iconName ? <AruIcon name={meta.iconName} size={Math.max(14, size)} active={active} /> : null}
      {showLabel ? (
        <AppText variant="captionBold" tone={textTone} style={styles.pillText}>
          {label}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  pill: {
    minHeight: 28,
    borderRadius: tokens.radius.md,
    borderWidth: 2,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    flexShrink: 1,
  },
  pillText: {
    flexShrink: 1,
  },
});

export default SubscriptionTierBadge;
