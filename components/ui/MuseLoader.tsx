import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';

import { BRAND_ASPECT } from '@/src/brand/assetSizes';
import { useTheme } from '@/src/theme/ThemeProvider';


const MARK_ASPECT_RATIO = BRAND_ASPECT.loaderMark;

const MARK_LIGHT = require('@/assets/images/wiez-loader-mark-light.png');
const MARK_DARK = require('@/assets/images/wiez-loader-mark-dark.png');

const MIN_FILL = 0.12;

type MuseLoaderProps = {
  size?: number;
  style?: StyleProp<ViewStyle>;
  label?: string;
};

export function MuseLoader({ size = 32, style, label = 'Loading' }: MuseLoaderProps) {
  const { theme, scheme } = useTheme();
  const fill = useSharedValue(MIN_FILL);
  const reduceMotion = useReducedMotion();

  const width = useMemo(() => Math.round(size * MARK_ASPECT_RATIO), [size]);
  const source = scheme === 'dark' ? MARK_DARK : MARK_LIGHT;

  useEffect(() => {
    if (reduceMotion) {
      fill.value = withRepeat(
        withTiming(0.72, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      );
      return () => cancelAnimation(fill);
    }

    fill.value = withRepeat(
      withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
    return () => cancelAnimation(fill);
  }, [fill, reduceMotion]);

  const fillStyle = useAnimatedStyle(() => ({
    height: size * fill.value,
  }));

  return (
    <View
      style={[{ width, height: size }, style]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
    >
      {/* The empty vessel: the whole silhouette, holding nothing. */}
      <Image
        source={source}
        style={[StyleSheet.absoluteFill, styles.track]}
        contentFit="contain"
        cachePolicy="memory-disk"
        transition={0}
        tintColor={theme.colors.primary}
      />
      {/* The window grows from the bottom; the mark inside it stays put, so the
          level rises rather than the shape moving. */}
      <Animated.View style={[styles.window, fillStyle]}>
        <Image
          source={source}
          style={{ width, height: size }}
          contentFit="contain"
          cachePolicy="memory-disk"
          transition={0}
          tintColor={theme.colors.primary}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    opacity: 0.2,
  },
  window: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
});

export default MuseLoader;
