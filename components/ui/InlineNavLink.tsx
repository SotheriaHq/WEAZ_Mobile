import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { QuickPressable } from '@/components/ui/QuickPressable';
import { tokens } from '@/src/styles/tokens';


const POINTER_BACK = String.fromCodePoint(0x2190);
const POINTER_FORWARD = String.fromCodePoint(0x2192);

interface InlineNavLinkProps {
  label: string;
  onPress: () => void;
  direction?: 'back' | 'forward';
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}

export function InlineNavLink({
  label,
  onPress,
  direction,
  accessibilityLabel,
  style,
  disabled = false,
}: InlineNavLinkProps) {
  const glyph = direction === 'back' ? POINTER_BACK : direction === 'forward' ? POINTER_FORWARD : null;
  const text = direction === 'back' && glyph ? `${glyph} ${label}` : glyph ? `${label} ${glyph}` : label;

  return (
    <QuickPressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={tokens.spacing.sm}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [styles.link, pressed && styles.pressed, style]}
    >
      <AppText
        variant="captionBold"
        tone={disabled ? 'disabled' : 'primary'}
        numberOfLines={1}
        style={styles.label}
      >
        {text}
      </AppText>
    </QuickPressable>
  );
}

export function SeeMoreLink({
  onPress,
  ofWhat,
  label,
  style,
}: {
  onPress: () => void;
  ofWhat?: string;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const displayLabel = label ?? (ofWhat ? `Explore ${ofWhat}` : 'See more');
  return (
    <InlineNavLink
      label={displayLabel}
      direction="forward"
      onPress={onPress}
      accessibilityLabel={ofWhat ? `Explore ${ofWhat}` : 'See more'}
      style={style}
    />
  );
}

export function BackLink({
  label,
  onPress,
  style,
}: {
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return <InlineNavLink label={label} direction="back" onPress={onPress} style={style} />;
}

const styles = StyleSheet.create({
  link: {
    alignSelf: 'flex-start',
    paddingVertical: tokens.spacing.xs,
  },
  label: {
    fontStyle: 'italic',
  },
  pressed: {
    opacity: 0.6,
  },
});
