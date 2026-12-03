import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

function resolveMicroBounceEasing() {
  if (typeof Easing?.bezier === 'function') {
    return Easing.bezier(0.35, 0, 0.2, 1);
  }
  return Easing.out(Easing.cubic);
}

/**
 * UI-thread micro-bounce feedback for Clip, Comments, and Bag actions, matching
 * the handover `380ms` (`1 -> 0.92 -> 1.13 -> 1`) timing while cancelling prior
 * runs on rapid taps and honoring system reduced-motion settings.
 */
export function useAruMicroBounce() {
  const scale = useSharedValue(1);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(
    () => () => {
      cancelAnimation(scale);
    },
    [scale],
  );

  const triggerBounce = useCallback(() => {
    cancelAnimation(scale);
    if (reduceMotion) {
      scale.value = 1;
      return;
    }
    const easing = resolveMicroBounceEasing();
    scale.value = withSequence(
      withTiming(0.92, { duration: 84, easing }),
      withTiming(1.13, { duration: 125, easing }),
      withTiming(1, { duration: 171, easing }),
    );
  }, [reduceMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return { triggerBounce, animatedStyle, reduceMotion };
}
