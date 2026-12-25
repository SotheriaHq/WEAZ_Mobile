import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AruIcon } from '@/components/icons/AruIcon';

export type BagPulseStatus =
  | 'not_bagged'
  | 'previously_bagged'
  | 'currently_bagged'
  | 'bagging'
  | 'disabled';

export type BagPulseContext = 'single' | 'multi' | 'multi_card' | 'rail' | 'detail';

type Props = {
  status: BagPulseStatus;
  context?: BagPulseContext;
  mode?: 'standard' | 'custom';
  size?: number;
  style?: StyleProp<ViewStyle>;
  /**
   * `bare` drops the plate behind the glyph and keeps the heartbeat.
   *
   * On a card the icon sits directly on the photograph, where a filled chip
   * reads as a button pasted onto the image. The motion is what says "this is
   * live and tappable"; the plate only added a second rectangle to look at. The
   * glyph carries a shadow instead, so it stays legible over any photo.
   */
  surface?: 'filled' | 'bare';
  /**
   * `false` renders the mark still. For a host that carries the heartbeat
   * itself (the Bag It button), so the glyph does not beat against it. Every
   * existing caller keeps the default and its bounded pulse.
   */
  animated?: boolean;
  /** Contrast-safe glyph on a solid primary action; rail remains bare. */
  onBrand?: boolean;
};

const resolveScale = (status: BagPulseStatus, context: BagPulseContext) => {
  if (status === 'disabled') return 1;
  if (status === 'bagging') return context === 'single' ? 1.16 : 1.08;
  if (context === 'multi' || context === 'multi_card') {
    if (status === 'not_bagged') return 1.06;
    if (status === 'previously_bagged') return 1.04;
    return 1.025;
  }
  if (status === 'not_bagged') return 1.18;
  if (status === 'previously_bagged') return 1.1;
  return 1.04;
};

export function BagPulseIcon({
  status,
  context = 'single',
  size = 42,
  style,
  surface = 'filled',
  animated = true,
  onBrand = false,
}: Props) {
  const pulse = useRef(new Animated.Value(0)).current;
  const maxScale = useMemo(() => resolveScale(status, context), [context, status]);

  useEffect(() => {
    if (status === 'disabled' || !animated) {
      pulse.setValue(0);
      return undefined;
    }

    /*
      A few heartbeats, then rest — only an in-flight bag pulses until done.

      This loop ran forever on every product card with a bag button, hidden
      tabs included (a frozen React tree does not stop a native-driven
      animation). On Android each looping view rebuilds its props map every
      frame on the UI thread: with a Market/Runway grid mounted that was a
      24MB Java GC every ~1.3s for the whole session (device log 2026-10-17,
      17:05-17:08, while idle in Studio) and a UI thread too busy to answer
      taps promptly. Three beats still say "live and tappable".
    */
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: status === 'bagging' ? 360 : context === 'multi' || context === 'multi_card' ? 980 : 720,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: status === 'bagging' ? 360 : context === 'multi' || context === 'multi_card' ? 1280 : 820,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
          isInteraction: false,
        }),
      ]),
      { iterations: status === 'bagging' ? -1 : 3 },
    );

    loop.start();
    return () => loop.stop();
  }, [animated, context, pulse, status]);

  const scale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, maxScale],
  });

  const active = status === 'currently_bagged' || status === 'bagging';
  const bare = surface === 'bare';
  const glyphSize = Math.max(14, Math.round(size * (bare ? 0.88 : 0.78)));

  return (
    <View style={[styles.wrap, { width: size, height: size }, style]} pointerEvents="none">

      <Animated.View
        style={[
          styles.iconWrap,
          {
            width: size,
            height: size,
            backgroundColor: 'transparent',
            opacity: status === 'disabled' ? 0.52 : 1,
            transform: [{ scale }],
          },
        ]}
      >
        <AruIcon
          name="bag-it"
          size={glyphSize}
          active={active}
          onBrand={onBrand}
          theme={bare ? 'dark' : undefined}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default BagPulseIcon;
