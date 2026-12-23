import React, { useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { tokens } from '@/src/styles/tokens';

type AccountType = 'REGULAR' | 'BRAND' | null;

interface AccountTypeSelectorProps {
  value: AccountType;
  disabled?: boolean;
  onChange: (type: 'REGULAR' | 'BRAND') => void;
}

interface TypeCardProps {
  type: 'REGULAR' | 'BRAND';
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  emoji: string;
  title: string;
}

function TypeCard({ type, selected, disabled, onSelect, emoji, title }: TypeCardProps) {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.96,
      useNativeDriver: true,
      isInteraction: false,
      damping: 15,
      stiffness: 300,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      isInteraction: false,
      damping: 8,
      stiffness: 200,
    }).start();
  };

  return (
    <Animated.View
      style={[
        styles.cardWrapper,
        { transform: [{ scale: scaleAnim }] },
      ]}
    >
      <Pressable
        onPress={onSelect}
        disabled={disabled}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={styles.pressable}
        accessibilityRole="button"
        accessibilityLabel={`${title} account type`}
        accessibilityState={{ selected, disabled }}
      >
        <View style={styles.card}>
          <LiquidGlassFill glassRole={selected ? 'brandSoft' : 'control'} borderRadius={tokens.radius.lg} />
          <AppText style={styles.cardEmoji}>{emoji}</AppText>
          <AppText
            variant="caption"
            tone={selected ? 'primary' : 'muted'}
            style={styles.cardTitle}
          >
            {title}
          </AppText>
          <AppText variant="captionBold" accessibilityElementsHidden importantForAccessibility="no" style={{ opacity: selected ? 1 : 0 }}>✓</AppText>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export function AccountTypeSelector({ value, onChange, disabled = false }: AccountTypeSelectorProps) {
  return (
    <View style={styles.row}>
      <TypeCard
        type="REGULAR"
        selected={value === 'REGULAR'}
        disabled={disabled}
        onSelect={() => onChange('REGULAR')}
        emoji="🛍️"
        title="Shopper"
      />
      <TypeCard
        type="BRAND"
        selected={value === 'BRAND'}
        disabled={disabled}
        onSelect={() => onChange('BRAND')}
        emoji="✨"
        title="Brand"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: tokens.spacing.md,
    marginBottom: tokens.spacing.xl,
  },
  cardWrapper: {
    flex: 1,
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
  },
  pressable: {
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
  },
  // Borderless Strong Lens glass; the selected type is brand-tinted glass.
  card: {
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
    minHeight: 48,
    paddingVertical: tokens.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.sm,
    gap: tokens.spacing.sm,
  },
  cardEmoji: {
    fontSize: 17,
  },
  cardTitle: {
    flexShrink: 1,
    fontWeight: '600',
  },
});
