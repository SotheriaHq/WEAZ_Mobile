import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  useExclusiveGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { StableImage } from '@/components/ui/StableImage';
import { WiezLiquidGlass } from '@/components/ui/WiezLiquidGlass';
import { useAndroidOverlaySystemBars } from '@/src/system/AndroidSystemBars';
import { useTheme } from '@/src/theme/ThemeProvider';
import { tokens } from '@/src/styles/tokens';

export type MessageViewerImage = {
  key: string;
  uri: string;
};

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const ZOOM_TIMING = { duration: 200, reduceMotion: ReduceMotion.System } as const;
const CLOSE_SIZE = 44;
const CLOSE_GLASS_SIZE = { width: CLOSE_SIZE, height: CLOSE_SIZE } as const;

function ZoomableImage({
  image,
  width,
  height,
  label,
  onZoomChange,
}: {
  image: MessageViewerImage;
  width: number;
  height: number;
  label: string;
  onZoomChange: (zoomed: boolean) => void;
}) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);
  const [zoomed, setZoomed] = useState(false);

  const reportZoom = useCallback(
    (next: boolean) => {
      setZoomed(next);
      onZoomChange(next);
    },
    [onZoomChange],
  );

  const pinch = usePinchGesture({
    onUpdate: (event) => {
      'worklet';
      scale.value = Math.min(MAX_SCALE, Math.max(1, savedScale.value * event.scale));
    },
    onDeactivate: () => {
      'worklet';
      if (scale.value < 1.05) {
        scale.value = withTiming(1, ZOOM_TIMING);
        translateX.value = withTiming(0, ZOOM_TIMING);
        translateY.value = withTiming(0, ZOOM_TIMING);
        savedScale.value = 1;
        savedTranslateX.value = 0;
        savedTranslateY.value = 0;
        scheduleOnRN(reportZoom, false);
        return;
      }
      savedScale.value = scale.value;
      scheduleOnRN(reportZoom, true);
    },
  });

  const pan = usePanGesture({
    enabled: zoomed,
    onUpdate: (event) => {
      'worklet';
      const maxX = ((scale.value - 1) * width) / 2;
      const maxY = ((scale.value - 1) * height) / 2;
      translateX.value = Math.min(maxX, Math.max(-maxX, savedTranslateX.value + event.translationX));
      translateY.value = Math.min(maxY, Math.max(-maxY, savedTranslateY.value + event.translationY));
    },
    onDeactivate: () => {
      'worklet';
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      'worklet';
      const next = scale.value > 1 ? 1 : DOUBLE_TAP_SCALE;
      scale.value = withTiming(next, ZOOM_TIMING);
      savedScale.value = next;
      translateX.value = withTiming(0, ZOOM_TIMING);
      translateY.value = withTiming(0, ZOOM_TIMING);
      savedTranslateX.value = 0;
      savedTranslateY.value = 0;
      scheduleOnRN(reportZoom, next > 1);
    },
  });

  const transform = useSimultaneousGestures(pinch, pan);
  const gesture = useExclusiveGestures(doubleTap, transform);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  return (
    <View style={{ width, height }}>
      <GestureDetector gesture={gesture}>
        <Animated.View
          style={[styles.page, { width, height }, animatedStyle]}
          accessible
          accessibilityRole="image"
          accessibilityLabel={label}
          accessibilityHint="Pinch or double tap to zoom"
        >
          <StableImage
            uri={image.uri}
            resizeMode="contain"
            containerStyle={styles.fill}
            imageStyle={styles.fill}
            fallback={<View style={styles.fallback} />}
            fadeDuration={120}
          />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export function MessageImageViewer({
  images,
  initialIndex,
  onClose,
}: {
  images: MessageViewerImage[];
  initialIndex: number | null;
  onClose: () => void;
}) {
  const { scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const visible = initialIndex !== null && images.length > 0;
  const startIndex = Math.min(Math.max(initialIndex ?? 0, 0), Math.max(images.length - 1, 0));
  const [index, setIndex] = useState(startIndex);
  const [zoomed, setZoomed] = useState(false);

  useAndroidOverlaySystemBars(visible, scheme, 'message-image-viewer');

  useEffect(() => {
    if (!visible) return;
    setIndex(startIndex);
    setZoomed(false);
  }, [startIndex, visible]);

  const getItemLayout = useCallback(
    (_: ArrayLike<MessageViewerImage> | null | undefined, itemIndex: number) => ({
      length: width,
      offset: width * itemIndex,
      index: itemIndex,
    }),
    [width],
  );

  const handleMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1));
      setIndex(Math.min(Math.max(next, 0), images.length - 1));
    },
    [images.length, width],
  );

  const renderItem = useCallback(
    ({ item, index: itemIndex }: ListRenderItemInfo<MessageViewerImage>) => (
      <ZoomableImage
        image={item}
        width={width}
        height={height}
        label={images.length > 1 ? `Photo ${itemIndex + 1} of ${images.length}` : 'Photo'}
        onZoomChange={setZoomed}
      />
    ),
    [height, images.length, width],
  );

  const keyExtractor = useCallback((item: MessageViewerImage) => item.key, []);
  const counter = useMemo(
    () => (images.length > 1 ? `${index + 1} / ${images.length}` : null),
    [images.length, index],
  );

  if (!visible) return null;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
      presentationStyle="overFullScreen"
      statusBarTranslucent
      navigationBarTranslucent
    >
      <GestureHandlerRootView style={styles.root}>
        <FlatList
          data={images}
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed && images.length > 1}
          initialScrollIndex={startIndex}
          getItemLayout={getItemLayout}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handleMomentumEnd}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          windowSize={3}
          initialNumToRender={1}
          maxToRenderPerBatch={1}
        />
        <View
          pointerEvents="box-none"
          style={[styles.chrome, { paddingTop: insets.top + tokens.spacing.sm }]}
        >
          {counter ? (
            <AppText variant="smallBold" tone="inverse" accessibilityLiveRegion="polite">
              {counter}
            </AppText>
          ) : (
            <View />
          )}
          <Pressable
            onPress={onClose}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            hitSlop={8}
          >
            <WiezLiquidGlass
              mode="lightweight"
              intensity="regular"
              tintMode="dark"
              tintAlpha={tokens.liquidGlass.fallbackTint.modalSoft}
              borderRadius={CLOSE_SIZE / 2}
              initialSize={CLOSE_GLASS_SIZE}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
            <AppText variant="smallBold" tone="inverse">✖️</AppText>
          </Pressable>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: tokens.scrim(0.94),
  },
  page: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  fallback: {
    ...StyleSheet.absoluteFill,
    backgroundColor: tokens.tintLight(0.06),
  },
  chrome: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spacing.lg,
  },
  closeButton: {
    width: CLOSE_SIZE,
    height: CLOSE_SIZE,
    borderRadius: CLOSE_SIZE / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default MessageImageViewer;
