import React from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AruIcon } from '@/components/icons/AruIcon';
import { bagHeartbeatScale, useBagHeartbeat } from '@/src/features/bagging/bagHeartbeat';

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
   * existing caller keeps the shared clock while eligible and focused.
   */
  animated?: boolean;
  /** Contrast-safe glyph on a solid primary action; rail remains bare. */
  onBrand?: boolean;
};

export function BagPulseIcon({
  status,
  size = 42,
  style,
  surface = 'filled',
  animated = true,
  onBrand = false,
}: Props) {
  // Every focused, enabled bag mark uses the same intermittent clock. No
  // per-view perpetual native loops, and in-flight/disabled controls are still.
  const beating = useBagHeartbeat(animated && status !== 'disabled' && status !== 'bagging');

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
            transform: [{ scale: beating ? bagHeartbeatScale : 1 }],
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
