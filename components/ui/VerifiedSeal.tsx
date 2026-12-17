/**
 * Canonical Phase 5 Trust & Storefront Availability Seals.
 *
 * Keeps direct structural & token parity with Web (`VerifiedBrandBadge.tsx` and
 * `StoreStatusBadge.tsx`) by rendering canonical 40-icon registry artwork via `<AruIcon>`.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AruIcon } from '@/components/icons/AruIcon';
import { useTheme } from '@/src/theme/ThemeProvider';

/** Under this threshold seal details lose legibility across screens. */
export const MIN_LEGIBLE_SIZE = 20;

export type VerifiedSealTone = 'brand' | 'store';

export function VerifiedSeal({
  size = 24,
  tone = 'brand',
  label = 'Verified brand',
  active = true,
  style,
}: {
  size?: number;
  tone?: VerifiedSealTone;
  label?: string;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const rendered = Math.max(MIN_LEGIBLE_SIZE, size);

  return (
    <View
      style={[{ width: rendered, height: rendered }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID={`verified-seal-${tone}`}
    >
      <AruIcon name="verification-seal" size={rendered} active={active} />
    </View>
  );
}

export type StoreSealStatus = 'open' | 'closed' | 'limited';

export function StoreStatusSeal({
  status,
  size = 24,
  label,
  active = true,
  style,
}: {
  status: StoreSealStatus;
  size?: number;
  label?: string;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const rendered = Math.max(MIN_LEGIBLE_SIZE, size);
  const iconName =
    status === 'open'
      ? 'store-open'
      : status === 'closed'
        ? 'store-closed'
        : 'store-limited';

  return (
    <View
      style={[{ width: rendered, height: rendered }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label ?? `Store ${status}`}
      testID={`store-status-seal-${status}`}
    >
      <AruIcon name={iconName} size={rendered} active={active} monochrome={!active} />
    </View>
  );
}

/**
 * Email verification is a TICK, not a brand badge.
 * Preserved deliberately separate from `VerifiedSeal`.
 */
export function EmailVerifiedTick({ size = 14 }: { size?: number }) {
  const { theme } = useTheme();
  return (
    <View accessibilityRole="image" accessibilityLabel="Email verified">
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
          d="M9.7 17.3 4 11.6l1.9-1.9 3.8 3.8L18.1 5.2 20 7.1z"
          fill={theme.colors.success}
        />
      </Svg>
    </View>
  );
}

/** Brand header size matching Web's header prominence. */
export const SEAL_HEADER_SIZE = 26;

export default VerifiedSeal;
