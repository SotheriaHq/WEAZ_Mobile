import React, {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  TextInput,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { tokens } from '@/src/styles/tokens';

type KeyboardFormApi = {
  onFieldFocus: () => void;
};

const KeyboardFormContext = createContext<KeyboardFormApi | null>(null);

export function useKeyboardFormField() {
  return useContext(KeyboardFormContext);
}

export type KeyboardAwareFormScrollProps = Omit<ScrollViewProps, 'children'> & {
  bottomOffset?: number;
  extraKeyboardSpace?: number;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
};

export type KeyboardAwareFormScrollHandle = {
  scrollToFocused: () => void;
  scrollTo: Animated.ScrollView['scrollTo'];
};

function currentKeyboardHeight(): number {
  const metrics = Keyboard.metrics?.();
  return Math.max(0, metrics?.height ?? 0);
}

export const KeyboardAwareFormScroll = forwardRef<
  KeyboardAwareFormScrollHandle,
  KeyboardAwareFormScrollProps
>(function KeyboardAwareFormScroll(
  {
    bottomOffset = tokens.spacing['2xl'],
    extraKeyboardSpace = 0,
    keyboardShouldPersistTaps = 'handled',
    keyboardDismissMode = 'interactive',
    showsVerticalScrollIndicator = false,
    contentContainerStyle,
    style,
    children,
    onScroll,
    ...rest
  },
  ref,
) {
  const scrollRef = useRef<Animated.ScrollView>(null);
  const scrollOffsetY = useRef(0);
  const baseWindowHeightRef = useRef(Dimensions.get('window').height);
  const keyboardHeightRef = useRef(currentKeyboardHeight());
  const initialWinHeight = Dimensions.get('window').height;
  const initialResizedBySystem =
    Platform.OS === 'android' &&
    keyboardHeightRef.current > 0 &&
    baseWindowHeightRef.current - initialWinHeight > keyboardHeightRef.current * 0.5;

  const bottomSpacer = useSharedValue(
    keyboardHeightRef.current > 0
      ? (initialResizedBySystem
          ? bottomOffset + extraKeyboardSpace
          : keyboardHeightRef.current + bottomOffset + extraKeyboardSpace)
      : extraKeyboardSpace,
  );

  const scrollToFocused = useCallback(() => {
    const kb = keyboardHeightRef.current;
    if (kb <= 0) return;

    const focused =
      typeof TextInput.State?.currentlyFocusedInput === 'function'
        ? TextInput.State.currentlyFocusedInput()
        : null;

    if (
      !focused ||
      typeof (focused as { measureInWindow?: unknown }).measureInWindow !== 'function'
    ) {
      return;
    }

    const windowHeight = Dimensions.get('window').height;
    const isAndroid = Platform.OS === 'android';
    const resizedBySystem =
      isAndroid &&
      kb > 0 &&
      baseWindowHeightRef.current - windowHeight > kb * 0.5;

    const keyboardTop = resizedBySystem ? windowHeight : windowHeight - kb;

    (focused as {
      measureInWindow: (
        cb: (x: number, y: number, width: number, height: number) => void,
      ) => void;
    }).measureInWindow((_x, y, _w, height) => {
      const fieldBottom = y + height;
      const targetBottom = keyboardTop - (bottomOffset + tokens.spacing.md);
      if (fieldBottom <= targetBottom + 2) return;

      const delta = fieldBottom - targetBottom;
      const nextY = Math.max(0, scrollOffsetY.current + delta);
      scrollRef.current?.scrollTo({ y: nextY, animated: true });
    });
  }, [bottomOffset]);

  const onFieldFocus = useCallback(() => {
    if (keyboardHeightRef.current > 0) {
      scrollToFocused();
      setTimeout(scrollToFocused, 80);
    }
  }, [scrollToFocused]);

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => {
      if (keyboardHeightRef.current <= 0) {
        baseWindowHeightRef.current = window.height;
      }
    });
    return () => sub?.remove();
  }, []);

  useEffect(() => {
    if (keyboardHeightRef.current <= 0) {
      bottomSpacer.value = extraKeyboardSpace;
    }
  }, [bottomSpacer, extraKeyboardSpace]);

  useEffect(() => {
    const isIOS = Platform.OS === 'ios';

    const applyKeyboardHeight = (height: number) => {
      keyboardHeightRef.current = height;
      const isAndroid = Platform.OS === 'android';
      const currentWinHeight = Dimensions.get('window').height;
      const resizedBySystem =
        isAndroid &&
        height > 0 &&
        baseWindowHeightRef.current - currentWinHeight > height * 0.5;

      bottomSpacer.value =
        height > 0
          ? (resizedBySystem ? bottomOffset + extraKeyboardSpace : height + bottomOffset + extraKeyboardSpace)
          : extraKeyboardSpace;
    };

    const onShow = (event: KeyboardEvent) => {
      applyKeyboardHeight(Math.max(0, event.endCoordinates?.height ?? 0));
      scrollToFocused();
      setTimeout(scrollToFocused, 100);
    };

    const onHide = () => {
      keyboardHeightRef.current = 0;
      bottomSpacer.value = extraKeyboardSpace;
      const currentWinHeight = Dimensions.get('window').height;
      if (currentWinHeight > baseWindowHeightRef.current) {
        baseWindowHeightRef.current = currentWinHeight;
      }
    };

    const subs = [
      Keyboard.addListener(isIOS ? 'keyboardWillShow' : 'keyboardDidShow', onShow),
      Keyboard.addListener(isIOS ? 'keyboardWillHide' : 'keyboardDidHide', onHide),
      ...(isIOS ? [Keyboard.addListener('keyboardWillChangeFrame', onShow)] : []),
    ];

    return () => {
      subs.forEach((sub) => sub.remove());
    };
  }, [bottomOffset, bottomSpacer, extraKeyboardSpace, scrollToFocused]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToFocused,
      scrollTo: (options) => {
        scrollRef.current?.scrollTo(options);
      },
    }),
    [scrollToFocused],
  );

  const formApi = useMemo<KeyboardFormApi>(
    () => ({ onFieldFocus }),
    [onFieldFocus],
  );

  const spacerStyle = useAnimatedStyle(() => ({
    height: bottomSpacer.value,
    width: '100%',
  }));

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollOffsetY.current = event.nativeEvent.contentOffset.y;
      onScroll?.(event);
    },
    [onScroll],
  );

  return (
    <KeyboardFormContext.Provider value={formApi}>
      <Animated.ScrollView
        ref={scrollRef}
        style={style}
        contentContainerStyle={contentContainerStyle}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        keyboardDismissMode={keyboardDismissMode}
        showsVerticalScrollIndicator={showsVerticalScrollIndicator}
        automaticallyAdjustKeyboardInsets={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        {...rest}
      >
        {children}
        {/* Animated keyboard clearance — smooth height, no layout thrash/shake */}
        <Animated.View style={spacerStyle} pointerEvents="none" />
      </Animated.ScrollView>
    </KeyboardFormContext.Provider>
  );
});

KeyboardAwareFormScroll.displayName = 'KeyboardAwareFormScroll';

export default KeyboardAwareFormScroll;
