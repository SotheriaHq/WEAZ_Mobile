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
import { useTheme } from '@/src/theme/ThemeProvider';

type ThreadRailActionProps = {
  threaded: boolean;
  count: string;
  stacked?: boolean;
  onPress: () => void;
};

/** Inside the 52pt touch target, so the glass sits clear of its neighbours. */
const DISC_SIZE = 44;

/** One wind of the spool when a thread is made. */
const WIND_DURATION_MS = 420;
/** The threaded glass fading in or out. */
const ACTIVE_TIMING = { duration: 200, easing: Easing.out(Easing.cubic) };

/**
 * The spool answers the tap itself, and the count is live.
 *
 * It used to spin for as long as the request took and lock the button
 * meanwhile, so a slow network left a spool spinning for up to the 15-second
 * request timeout, and the count only moved when the server answered — the
 * "spinning, count never registers" report. The parent now flips `threaded`
 * and the count on the tap (see `handleThreadPress` in RunwayFeedScreen) and
 * sends the final state once the taps stop, so this component has no busy
 * state at all: threading winds the spool one whole turn with a small pop,
 * unthreading winds in reverse. Reduce Motion skips winding.
 *
 * Non-Runway placements retain their glass. The stacked Runway action instead
 * shows the active glyph itself, without a disc behind the spool.
 */
export default function ThreadRailAction({
  threaded,
  count,
  stacked = false,
  onPress,
}: ThreadRailActionProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const { scheme } = useTheme();
  const stageLabelShadow = scheme === 'dark' ? tokens.scrim(0.95) : tokens.themes.light.colors.textInverse;

  const pressScale = useSharedValue(1);
  const feedbackScale = useSharedValue(1);
  // Whole turns, not degrees — so the spool always rests upright.
  const turns = useSharedValue(0);
  const active = useSharedValue(threaded ? 1 : 0);

  const previousThreadedRef = useRef(threaded);

  // Follows the state in every case, including a recycled row receiving a
  // different item, where there is no tap and so no pop.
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

  // Feedback on a CHANGE of state (never on mount, and not on a recycled row
  // that merely receives a different item's value without a tap).
  useEffect(() => {
    const wasThreaded = previousThreadedRef.current;
    previousThreadedRef.current = threaded;
    if (wasThreaded === threaded) return;
    if (reduceMotion) return;
    popScale();
    cancelAnimation(turns);
    turns.value = withTiming(Math.round(turns.value) + (threaded ? 1 : -1), {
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

  const countLabel = count;

  // The disc gives under the finger; the spool alone pops and winds, so the
  // glass highlight never spins with it.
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
        accessibilityValue={{ text: countLabel }}
      >
        <Animated.View style={[stacked ? styles.bareDisc : styles.disc, discStyle]}>
          {!stacked ? (
            <>
              <LiquidGlassFill glassRole="stageGhost" borderRadius={tokens.radius.full} />
              <Animated.View style={[StyleSheet.absoluteFill, activeGlassStyle]} pointerEvents="none">
                <LiquidGlassFill glassRole="brandSoft" borderRadius={tokens.radius.full} />
              </Animated.View>
            </>
          ) : null}
          <Animated.View style={[styles.iconWrap, iconStyle]}>
            <AruIcon name="threads" size={24} active={false} theme="dark" />
            <Animated.View style={[StyleSheet.absoluteFill, styles.iconCenter, activeGlassStyle]} pointerEvents="none">
              <AruIcon name="threads" size={24} active theme="dark" />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </Pressable>
      <View style={stacked ? styles.countBlockStacked : styles.countBlock} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <AppText variant="navLabel" tone={stacked ? "default" : "inverse"} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={stacked ? 0.65 : 0.75} style={[styles.count, stacked && styles.countStacked, stacked && { textShadowColor: stageLabelShadow }]}>
          {countLabel}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  /**
   * Column width, not inset, is what set this rail off the screen edge.
   *
   * A 52pt control centred in an 88pt column left 18pt of empty column on each
   * side, so every glyph floated ~30pt in from the edge no matter what `right`
   * the rail used. Matches `railItem` in RunwayFeedScreen — the two have to
   * agree or the thread action sits out of line with its neighbours.
   */
  item: {
    width: 56,
    alignItems: 'center',
    position: 'relative',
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
  /** Borderless glass disc; clips both glass layers to the circle. */
  disc: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    borderRadius: tokens.radius.full,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bareDisc: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    overflow: 'visible',
    backgroundColor: 'transparent',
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
    position: 'absolute',
    right: 54,
    top: 0,
    bottom: 0,
    width: 86,
    justifyContent: 'center',
  },
  countBlockStacked: {
    marginTop: -10,
    width: 68,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countStacked: {
    width: 68,
    textAlign: 'center',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 0 },
  },
  count: {
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    textShadowColor: tokens.scrim(0.92),
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
});
