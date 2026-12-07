import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { tokens } from '@/src/styles/tokens';


export type ScrimEdge = 'top' | 'bottom';

const EDGE_ALPHA = {
  light: 0.42,
  standard: 0.62,
  strong: 0.78,
} as const;

export type ScrimStrength = keyof typeof EDGE_ALPHA;

type MediaScrimProps = {
  edges: ScrimEdge[];
  reach?: number;
  strength?: ScrimStrength;
  style?: StyleProp<ViewStyle>;
};

function ramp(alpha: number, fromEdge: boolean): [string, string, string] {
  const stops: [string, string, string] = [
    tokens.scrim(alpha),
    tokens.scrim(alpha * 0.32),
    tokens.scrim(0),
  ];
  return fromEdge ? stops : ([stops[2], stops[1], stops[0]] as [string, string, string]);
}

export function MediaScrim({
  edges,
  reach = 0.34,
  strength = 'standard',
  style,
}: MediaScrimProps) {
  const alpha = EDGE_ALPHA[strength];
  const band = `${Math.round(Math.max(0, Math.min(1, reach)) * 100)}%` as const;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      {edges.includes('top') ? (
        <LinearGradient
          pointerEvents="none"
          colors={ramp(alpha, true)}
          locations={[0, 0.55, 1]}
          style={[styles.edge, styles.top, { height: band }]}
        />
      ) : null}
      {edges.includes('bottom') ? (
        <LinearGradient
          pointerEvents="none"
          colors={ramp(alpha, false)}
          locations={[0, 0.45, 1]}
          style={[styles.edge, styles.bottom, { height: band }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  edge: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  top: { top: 0 },
  bottom: { bottom: 0 },
});

export default MediaScrim;
