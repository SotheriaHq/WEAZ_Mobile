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
  /** Profile editor opts out of transform-based focus cosmetics. */
  stableFocusGeometry?: boolean;
};

const KeyboardFormContext = createContext<KeyboardFormApi | null>(null);

/** Report field focus so the form can scroll the caret clear of the keyboard. */
export function useKeyboardFormField() {
  return useContext(KeyboardFormContext);
}

export type KeyboardAwareFormScrollProps = Omit<ScrollViewProps, 'children'> & {
  bottomOffset?: number;
  extraKeyboardSpace?: number;
  /** Opt-in for forms where a native caret must never be moved by focus décor. */
  stableFocusGeometry?: boolean;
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

/**
 * Keyboard-aware form scroller — pure JS + Reanimated (no native rebuild).
 *
 * Smoothness rules, learned the hard way:
 *
 * - The clearance spacer is resized in ONE step, never animated. `height` is a
 *   layout property: easing it over 250ms asked Yoga to re-lay-out the entire
 *   form — and these forms are big — on every frame of the keyboard
 *   transition. That per-frame layout is the “cracked” feel; it is also
 *   exactly what the React Native animation guidance says not to do (animate
 *   transform and opacity, never layout). Setting it once costs one layout
 *   pass, and the keyboard's own motion is what the eye actually tracks.
 * - The scroll-to-focused runs WITH the keyboard, not after it. It used to be
 *   deferred by a setTimeout tuned to land once the keyboard had settled,
 *   which by construction made two sequential movements out of one gesture:
 *   keyboard up, pause, content jumps. Issuing an animated `scrollTo` in the
 *   same event lets the two glide together.
 * - Both the spacer and the caret position are seeded from
 *   `Keyboard.metrics()` at mount, so a form that opens under an already-raised
 *   keyboard is correct on its first frame instead of waiting for an event that
 *   has already been and gone.
 * - No Keyboard.scheduleLayoutAnimation (fights Reanimated)
 */
export const KeyboardAwareFormScroll = forwardRef<
  KeyboardAwareFormScrollHandle,
  KeyboardAwareFormScrollProps
>(function KeyboardAwareFormScroll(
  {
    bottomOffset = tokens.spacing['2xl'],
    extraKeyboardSpace = 0,
    stableFocusGeometry = false,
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
  // Seeded from the live keyboard so a form mounted under an open keyboard is
  // right on frame one, rather than waiting for a show event that already fired.
  const baseWindowHeightRef = useRef(Dimensions.get('window').height);
  const keyboardHeightRef = useRef(currentKeyboardHeight());
  const stableWindowWidth = useRef(Dimensions.get('window').width);
  const stableKeyboardTop = useRef(Keyboard.metrics?.()?.screenY ?? null);
  const stableFrame = useRef<number|null>(null);
  const stableGeneration = useRef(0);
  const initialWinHeight = Dimensions.get('window').height;
  const initialResizedBySystem =
    Platform.OS === 'android' &&
    keyboardHeightRef.current > 0 &&
    (stableFocusGeometry && stableKeyboardTop.current != null && stableKeyboardTop.current > 0
      ? initialWinHeight <= stableKeyboardTop.current + 2
      : baseWindowHeightRef.current - initialWinHeight > keyboardHeightRef.current * 0.5);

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
    const generation = stableGeneration.current;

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

    // When the Android window is resized by the system (adjustResize), windowHeight is ALREADY
    // bounded by the keyboard top. Subtracting kb again would double-count the keyboard.
    const reportedTop = stableKeyboardTop.current;
    // Android's event reports the keyboard top in screen coordinates. The
    // visible window is already shorter when adjustResize is active; take
    // the nearer boundary instead of subtracting the IME height twice.
    const keyboardTop = stableFocusGeometry && reportedTop != null && Number.isFinite(reportedTop) && reportedTop > 0
      ? Math.min(windowHeight, reportedTop)
      : resizedBySystem ? windowHeight : windowHeight - kb;

    (focused as {
      measureInWindow: (
        cb: (x: number, y: number, width: number, height: number) => void,
      ) => void;
    }).measureInWindow((_x, y, _w, height) => {
      if (stableFocusGeometry && (generation !== stableGeneration.current || keyboardHeightRef.current <= 0 ||
        TextInput.State?.currentlyFocusedInput?.() !== focused)) return;
      const fieldBottom = y + height;
      const targetBottom = keyboardTop - (bottomOffset + tokens.spacing.md);
      if (fieldBottom <= targetBottom + 2) return;

      const delta = fieldBottom - targetBottom;
      const nextY = Math.max(0, scrollOffsetY.current + delta);
      scrollRef.current?.scrollTo({ y: nextY, animated: true });
    });
  }, [bottomOffset, stableFocusGeometry]);

  const cancelStableFocus = useCallback(() => {
    stableGeneration.current += 1;
    if (stableFrame.current != null) cancelAnimationFrame(stableFrame.current);
    stableFrame.current = null;
  }, []);
  const scheduleStableFocus = useCallback(() => {
    cancelStableFocus();
    if (keyboardHeightRef.current <= 0) return;
    stableFrame.current = requestAnimationFrame(() => {
      stableFrame.current = null;
      scrollToFocused();
    });
  }, [cancelStableFocus, scrollToFocused]);

  const onFieldFocus = useCallback(() => {
    if (stableFocusGeometry) { scheduleStableFocus(); return; }
    // Keyboard already open: the layout is settled, so scroll straight away.
    if (keyboardHeightRef.current > 0) {
      scrollToFocused();
      setTimeout(scrollToFocused, 80);
    }
  }, [scrollToFocused, stableFocusGeometry, scheduleStableFocus]);

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => {
      if (stableFocusGeometry) {
        // adjustResize can shrink window before keyboardDidShow fires. Never
        // overwrite the pre-IME baseline with that transient smaller height.
        if (stableWindowWidth.current !== window.width) {
          stableWindowWidth.current = window.width;
          baseWindowHeightRef.current = window.height;
        } else if (keyboardHeightRef.current <= 0 && window.height > baseWindowHeightRef.current) {
          baseWindowHeightRef.current = window.height;
        }
      } else if (keyboardHeightRef.current <= 0) {
        baseWindowHeightRef.current = window.height;
      }
    });
    return () => sub?.remove();
  }, [stableFocusGeometry]);

  useEffect(() => {
    // Keep the spacer floor in sync when sticky-footer clearance changes.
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
        (stableFocusGeometry && stableKeyboardTop.current != null && stableKeyboardTop.current > 0
          ? currentWinHeight <= stableKeyboardTop.current + 2
          : baseWindowHeightRef.current - currentWinHeight > height * 0.5);

      // When the Android window is already resized by the system, we do not add a duplicate height spacer
      bottomSpacer.value =
        height > 0
          ? (resizedBySystem ? bottomOffset + extraKeyboardSpace : height + bottomOffset + extraKeyboardSpace)
          : extraKeyboardSpace;
    };

    const onShow = (event: KeyboardEvent) => {
      if (stableFocusGeometry) stableKeyboardTop.current = event.endCoordinates?.screenY ?? null;
      applyKeyboardHeight(Math.max(0, event.endCoordinates?.height ?? 0));
      if (stableFocusGeometry) { scheduleStableFocus(); return; }
      // Same tick as the keyboard, so the caret travels WITH it. On iOS this
      // rides `keyboardWillShow`, which fires before the IME moves at all.
      scrollToFocused();
      // Post-animation settle check ensures any layout reflow keeps the field clearly visible.
      setTimeout(scrollToFocused, 100);
    };

    const onHide = () => {
      if (stableFocusGeometry) { cancelStableFocus(); stableKeyboardTop.current = null; }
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
      // iOS reports a resize of an already-open keyboard (emoji panel, hardware
      // keyboard attach, split/floating, rotation) only through this event.
      // Android re-emits `keyboardDidShow` with the new height instead.
      ...(isIOS ? [Keyboard.addListener('keyboardWillChangeFrame', onShow)] : []),
    ];

    return () => {
      subs.forEach((sub) => sub.remove());
      if (stableFocusGeometry) cancelStableFocus();
    };
  }, [bottomOffset, bottomSpacer, extraKeyboardSpace, scrollToFocused, stableFocusGeometry, scheduleStableFocus, cancelStableFocus]);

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
    () => ({ onFieldFocus, stableFocusGeometry }),
    [onFieldFocus, stableFocusGeometry],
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
