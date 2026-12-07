import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { AruIcon } from '@/components/icons/AruIcon';
import { AppText } from '@/components/ui/AppText';
import { LiquidGlassFill } from '@/components/ui/LiquidGlassFill';
import { tokens } from '@/src/styles/tokens';

type ThreadRailActionProps = {
  threaded: boolean;
  count: string;
  onPress: () => void;
};

const DISC_SIZE = 44;

const WIND_DURATION_MS = 420;
const ACTIVE_TIMING = { duration: 200, easing: Easing.out(Easing.cubic) };

function splitThreadCountLabel(count: string): { value: string; caption: string } {
  const leading = count.trim().split(/\s+/)[0] || '0';
  return {
    value: leading,
    caption: leading === '1' ? 'thread' : 'threads',
  };
}

export default function ThreadRailAction({
  threaded,
  count,
  onPress,
}: ThreadRailActionProps) {
  const [reduceMotion, setReduceMotion] = useState(false);

  const pressScale = useSharedValue(1);
  const feedbackScale = useSharedValue(1);
  const turns = useSharedValue(0);
  const active = useSharedValue(threaded ? 1 : 0);

  const previousThreadedRef = useRef(threaded);

  useEffect(() => {
    active.value = withTiming(threaded ? 1 : 0, ACTIVE_TIMING);
  }, [active, threaded]);

  useEffect(() => {
    let mounted = true;

    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(Boolean(enabled));
    });

    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  const popScale = useCallback(() => {
    cancelAnimation(feedbackScale);
    feedbackScale.value = withSequence(
      withTiming(1.22, { duration: 130, easing: Easing.bezier(0.16, 0.95, 0.28, 1.12) }),
      withTiming(1, { duration: 190, easing: Easing.out(Easing.quad) }),
    );
  }, [feedbackScale]);

  useEffect(() => {
    const wasThreaded = previousThreadedRef.current;
    previousThreadedRef.current = threaded;
    if (wasThreaded === threaded) return;
    popScale();
    if (!threaded || reduceMotion) return;
    cancelAnimation(turns);
    turns.value = withTiming(Math.round(turns.value) + 1, {
      duration: WIND_DURATION_MS,
      easing: Easing.out(Easing.cubic),
    });
  }, [popScale, reduceMotion, threaded, turns]);

  useEffect(
    () => () => {
      cancelAnimation(pressScale);
      cancelAnimation(feedbackScale);
      cancelAnimation(turns);
      cancelAnimation(active);
    },
    [active, feedbackScale, pressScale, turns],
  );

  const handlePressIn = useCallback(() => {
    pressScale.value = withTiming(0.92, { duration: 70, easing: Easing.out(Easing.quad) });
  }, [pressScale]);

  const handlePressOut = useCallback(() => {
    pressScale.value = withTiming(1, { duration: 90, easing: Easing.out(Easing.quad) });
  }, [pressScale]);

  const countLabel = splitThreadCountLabel(count);

  const discStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));
  const activeGlassStyle = useAnimatedStyle(() => ({ opacity: active.value }));
  const iconStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: feedbackScale.value },
      { rotate: `${turns.value * 360}deg` },
    ],
  }));

  return (
    <View style={styles.item}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        hitSlop={8}
        style={({ pressed }) => [
          styles.button,
          pressed && styles.buttonPressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={threaded ? 'Remove thread' : 'Thread this design'}
        accessibilityState={{ selected: threaded }}
      >
        <Animated.View style={[styles.disc, discStyle]}>
          <LiquidGlassFill glassRole="stageGhost" borderRadius={tokens.radius.full} />
          <Animated.View style={[StyleSheet.absoluteFill, activeGlassStyle]} pointerEvents="none">
            <LiquidGlassFill glassRole="brandSoft" borderRadius={tokens.radius.full} />
          </Animated.View>
          <Animated.View style={[styles.iconWrap, iconStyle]}>
            <AruIcon name="threads" size={24} active={false} theme="dark" />
            <Animated.View style={[StyleSheet.absoluteFill, styles.iconCenter, activeGlassStyle]} pointerEvents="none">
              <AruIcon name="threads" size={24} active theme="dark" />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </Pressable>
      {/*
        Straight from props. There is no local mirror of the count and no timer
        gating it, so it changes the instant the parent's optimistic update or
        the server response lands — which is what "real time" has to mean here.
      */}
      {/*
        White text and a shadow, not a plate and not a tint.

        The plate this replaces was a rounded scrim behind the count. It made
        the number legible, but it also drew a small grey tile onto the artwork
        that never belonged there, and it read as a chip on bright stages. The
        threaded state additionally switched the text to brand purple, which is
        the least reliable colour available for this job: it pops on a dark
        jacket and vanishes on a lilac dress, and it changed the count colour
        for a state the emoji above already reports.

        The rail sits over arbitrary photography, so the count now carries its
        own contrast the way rail glyphs do everywhere else — white, with a
        shadow dark and wide enough to hold an edge against a white background.
        One colour in both states, nothing painted onto the image.
      */}
      <View style={styles.countBlock}>
        <AppText variant="bodyBold" tone="inverse" style={styles.count}>
          {countLabel.value}
        </AppText>
        <AppText variant="navLabel" tone="inverse" style={styles.count}>
          {countLabel.caption}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    width: 56,
    alignItems: 'center',
    gap: 2,
  },
  button: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  buttonPressed: {
    opacity: 0.88,
  },
  disc: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    borderRadius: tokens.radius.full,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBlock: {
    alignItems: 'center',
    width: 56,
  },
  count: {
    width: 56,
    textAlign: 'center',
    textShadowColor: tokens.scrim(0.92),
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  /*
   * `countActive` is gone. It set `color` on an AppText, which is stripped, so
   * the threaded state never actually tinted the count — threaded and
   * unthreaded rendered identically and the only cue left was the emoji's
   * glow. The state now comes through `tone`, which is where colour is allowed
   * to come from.
   */
});
