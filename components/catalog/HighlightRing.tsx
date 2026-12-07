import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/src/theme/ThemeProvider';
import { tokens } from '@/src/styles/tokens';

export function HighlightRing({ radius = tokens.radius.lg }: { radius?: number }) {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 1;
      return undefined;
    }
    opacity.value = withRepeat(
      withSequence(withTiming(1, { duration: 650 }), withTiming(0.2, { duration: 650 })),
      -1,
      false,
    );
    return () => cancelAnimation(opacity);
  }, [opacity, reducedMotion]);

  const ringStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      style={[
        StyleSheet.absoluteFill,
        styles.ring,
        { borderColor: theme.colors.primary, borderRadius: radius },
        ringStyle,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  ring: {
    borderWidth: 3,
  },
});
