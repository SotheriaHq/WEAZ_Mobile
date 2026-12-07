import React, { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  StyleSheet,
  type KeyboardEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

export type KeyboardStickyFooterProps = {
  offset?: { closed?: number; opened?: number };
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  hideWhileKeyboardOpen?: boolean;
};

export function KeyboardStickyFooter({
  children,
  offset = { closed: 0, opened: 0 },
  style,
  hideWhileKeyboardOpen = false,
}: KeyboardStickyFooterProps) {
  const closedOffset = offset.closed ?? 0;
  const openedOffset = offset.opened ?? 0;
  const keyboard = useAnimatedKeyboard();

  const baseWindowHeightRef = useRef(Dimensions.get('window').height);
  const initialMetrics = Keyboard.metrics?.();
  const initialKbHeight = Math.max(0, initialMetrics?.height ?? 0);
  const isKeyboardVisible = useSharedValue(initialKbHeight > 0);
  const isResizedBySystem = useSharedValue(false);
  const [keyboardOpen, setKeyboardOpen] = useState(initialKbHeight > 0);

  useEffect(() => {
    const isIOS = Platform.OS === 'ios';

    const onShow = (event: KeyboardEvent) => {
      isKeyboardVisible.value = true;
      setKeyboardOpen(true);
      if (!isIOS) {
        const kbHeight = Math.max(0, event?.endCoordinates?.height ?? 0);
        const currentWinHeight = Dimensions.get('window').height;
        if (kbHeight > 0 && baseWindowHeightRef.current - currentWinHeight > kbHeight * 0.5) {
          isResizedBySystem.value = true;
        } else {
          isResizedBySystem.value = false;
        }
      }
    };

    const onHide = () => {
      isKeyboardVisible.value = false;
      setKeyboardOpen(false);
      isResizedBySystem.value = false;
      const currentWinHeight = Dimensions.get('window').height;
      if (currentWinHeight > baseWindowHeightRef.current) {
        baseWindowHeightRef.current = currentWinHeight;
      }
    };

    const showSub = Keyboard.addListener(isIOS ? 'keyboardWillShow' : 'keyboardDidShow', onShow);
    const hideSub = Keyboard.addListener(isIOS ? 'keyboardWillHide' : 'keyboardDidHide', onHide);

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [isKeyboardVisible, isResizedBySystem]);

  const animatedStyle = useAnimatedStyle(() => {
    if (!isKeyboardVisible.value || isResizedBySystem.value) {
      return {
        transform: [{ translateY: -closedOffset }],
      };
    }

    const height = Math.max(0, keyboard.height.value);
    return {
      transform: [
        { translateY: height > 0 ? -(height + openedOffset) : -closedOffset },
      ],
    };
  });

  const collapsed = hideWhileKeyboardOpen && keyboardOpen;

  return (
    <Animated.View
      pointerEvents={collapsed ? 'none' : 'auto'}
      style={[style, collapsed ? styles.collapsed : animatedStyle]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  collapsed: {
    height: 0,
    opacity: 0,
    overflow: 'hidden',
  },
});

export default KeyboardStickyFooter;
