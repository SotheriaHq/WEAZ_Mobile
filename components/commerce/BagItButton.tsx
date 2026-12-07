import React, { memo } from 'react';
import { Animated, StyleSheet } from 'react-native';

import { Button } from '@/components/ui/Button';
import { BagPulseIcon, type BagPulseStatus } from '@/components/ui/BagPulseIcon';
import { BAG_IT_LABEL } from '@/src/constants/bagging';
import { bagHeartbeatScale, useBagHeartbeat } from '@/src/features/bagging/bagHeartbeat';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

type BagItButtonProps = {
  onPress?: () => void | Promise<unknown>;
  label?: string;
  busy?: boolean;
  disabled?: boolean;
  status?: BagPulseStatus;
  mode?: 'standard' | 'custom';
  accessibilityLabel?: string;
};

export const BagItButton = memo(function BagItButton({
  onPress,
  label = BAG_IT_LABEL,
  busy = false,
  disabled = false,
  mode = 'standard',
  accessibilityLabel,
}: BagItButtonProps) {
  const { theme } = useTheme();
  const live = !disabled && !busy && Boolean(onPress);
  const beating = useBagHeartbeat(live);

  return (
    <Animated.View style={beating ? { transform: [{ scale: bagHeartbeatScale }] } : null}>
      <Button
        title={label}
        size="xs"
        variant="ghost"
        disabled={disabled || !onPress}
        loading={busy}
        onPress={onPress}
        accessibilityLabel={accessibilityLabel ?? label}
        style={[styles.pill, { backgroundColor: theme.colors.primarySoft }]}
        left={
          <BagPulseIcon
            status={disabled ? 'disabled' : 'not_bagged'}
            context="multi_card"
            mode={mode}
            size={18}
            surface="bare"
            animated={false}
          />
        }
      />
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-end',
    minWidth: 0,
    height: tokens.button.xs.height,
    borderWidth: 0,
    borderRadius: tokens.radius.full,
    paddingHorizontal: tokens.spacing.sm,
  },
});

export default BagItButton;
