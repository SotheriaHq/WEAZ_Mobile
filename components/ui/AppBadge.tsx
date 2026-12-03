import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

export type AppBadgeTone = 'primary' | 'success' | 'warning' | 'muted' | 'verified' | 'neutral';

export type StoreBadgeState =
  | 'open_verified'
  | 'open_unverified'
  | 'closed_verified'
  | 'closed_unverified'
  | 'pending_verification'
  | 'not_verified';

export type AppBadgeProps = {
  label: string;
  icon?: string | null;
  iconNode?: React.ReactNode;
  tone?: AppBadgeTone;
  compact?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export type StoreBadgeModel = {
  state: StoreBadgeState;
  label: string;
  icon: string;
  iconNode?: React.ReactNode;
  tone: AppBadgeTone;
  accessibilityLabel: string;
};

const SHOP_ICON = String.fromCodePoint(0x1f6cd, 0xfe0f);
const VERIFIED_ICON = String.fromCodePoint(0x2726);
const PENDING_ICON = String.fromCodePoint(0x23f3);

const getToneColors = (tone: AppBadgeTone, theme: ReturnType<typeof useTheme>['theme']) => {
  switch (tone) {
    case 'success':
      return {
        border: theme.colors.success,
        background: theme.colors.surface,
        iconBackground: theme.colors.success,
        textTone: 'success' as const,
      };
    case 'warning':
      return {
        border: theme.colors.warning,
        background: theme.colors.surface,
        iconBackground: theme.colors.warning,
        textTone: 'warning' as const,
      };
    case 'muted':
      return {
        border: theme.colors.border,
        background: theme.colors.surface,
        iconBackground: theme.colors.textMuted,
        textTone: 'muted' as const,
      };
    case 'neutral':
      return {
        border: theme.colors.border,
        background: theme.colors.surface,
        iconBackground: theme.colors.textMuted,
        textTone: 'secondary' as const,
      };
    case 'verified':
    case 'primary':
    default:
      return {
        border: theme.colors.primary,
        background: theme.colors.surface,
        iconBackground: theme.colors.primary,
        textTone: 'primary' as const,
      };
  }
};

export function getStoreBadgeModel({
  isOpen,
  verified,
  pending,
}: {
  isOpen?: boolean | null;
  verified?: boolean | null;
  pending?: boolean | null;
}): StoreBadgeModel {
  if (pending) {
    return {
      state: 'pending_verification',
      label: 'Pending',
      icon: PENDING_ICON,
      iconNode: <AruIcon name="store-limited" size={16} active />,
      tone: 'neutral',
      accessibilityLabel: 'Verification pending',
    };
  }

  if (isOpen === true && verified) {
    return {
      state: 'open_verified',
      label: 'Open',
      icon: VERIFIED_ICON,
      iconNode: <AruIcon name="store-open" size={16} active />,
      tone: 'verified',
      accessibilityLabel: 'Verified store open',
    };
  }

  if (isOpen === true) {
    return {
      state: 'open_unverified',
      label: 'Open',
      icon: SHOP_ICON,
      iconNode: <AruIcon name="store-open" size={16} active />,
      tone: 'success',
      accessibilityLabel: 'Store open',
    };
  }

  if (isOpen === false && verified) {
    return {
      state: 'closed_verified',
      label: 'Closed',
      icon: VERIFIED_ICON,
      iconNode: <AruIcon name="store-closed" size={16} active />,
      tone: 'muted',
      accessibilityLabel: 'Verified store closed',
    };
  }

  if (isOpen === false) {
    return {
      state: 'closed_unverified',
      label: 'Closed',
      icon: SHOP_ICON,
      iconNode: <AruIcon name="store-closed" size={16} active />,
      tone: 'neutral',
      accessibilityLabel: 'Store closed',
    };
  }

  return {
    state: 'not_verified',
    label: 'Not verified',
    icon: SHOP_ICON,
    iconNode: <AruIcon name="store-limited" size={16} active={false} />,
    tone: 'neutral',
    accessibilityLabel: 'Store not verified',
  };
}

export function AppBadge({
  label,
  icon,
  iconNode,
  tone = 'primary',
  compact = false,
  accessibilityLabel,
  style,
}: AppBadgeProps) {
  const { theme } = useTheme();
  const colors = getToneColors(tone, theme);

  return (
    <View
      style={[
        styles.badge,
        compact ? styles.compactBadge : null,
        {
          backgroundColor: colors.background,
          borderColor: colors.border,
        },
        style,
      ]}
      accessible
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {iconNode ? (
        <View style={styles.vectorBox}>{iconNode}</View>
      ) : icon ? (
        <View style={[styles.iconBox, { backgroundColor: colors.iconBackground }]}>
          <AppText variant="captionBold" tone="inverse" style={styles.iconText}>
            {icon}
          </AppText>
        </View>
      ) : null}
      {!compact ? (
        <AppText variant="captionBold" tone={colors.textTone} style={styles.labelText}>
          {label}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minHeight: 30,
    borderRadius: tokens.radius.md,
    borderWidth: 2,
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    flexShrink: 1,
  },
  compactBadge: {
    minHeight: 24,
    paddingHorizontal: tokens.spacing.xs,
  },
  vectorBox: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconBox: {
    width: 18,
    height: 18,
    borderRadius: tokens.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconText: {
    textAlign: 'center',
  },
  labelText: {
    flexShrink: 1,
  },
});

export default AppBadge;
