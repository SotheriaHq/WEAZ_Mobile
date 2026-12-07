import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';

import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/src/theme/ThemeProvider';
import { tokens } from '@/src/styles/tokens';
import { useAndroidOverlaySystemBars } from '@/src/system/AndroidSystemBars';
import { useRegisterOpenOverlay } from '@/src/navigation/openOverlays';

type Props = {
  visible: boolean;
  title?: string;
  subtitle?: string;
  children: React.ReactNode | (() => React.ReactNode);
  onClose: () => void;
  showCloseButton?: boolean;
  onDone?: () => void;
  doneLabel?: string;
  doneDisabled?: boolean;
  loading?: boolean;
  scrollable?: boolean;
  footer?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  keyboardBehavior?: 'auto' | 'none';
  keyboardActive?: boolean;
  headerMeta?: string;
  onDismiss?: () => void;
};

export function AppBottomSheet({
  visible,
  title,
  subtitle,
  children,
  onClose,
  showCloseButton = false,
  onDone,
  doneLabel = 'Done',
  doneDisabled,
  loading,
  scrollable = true,
  footer,
  style,
  keyboardBehavior = 'auto',
  keyboardActive,
  headerMeta,
  onDismiss,
}: Props) {
  const { theme, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const translateY = useSharedValue(28);
  const opacity = useSharedValue(0);
  const sheetOpacity = useSharedValue(0);
  const dragExitRef = useRef(false);
  const [mounted, setMounted] = useState(
    visible && (keyboardBehavior !== 'none' || !Keyboard.isVisible()),
  );
  const onDismissRef = useRef(onDismiss);
  const keyboardInset = useSharedValue(0);
  const [keyboardEventHeight, setKeyboardEventHeight] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const baseWindowHeightRef = useRef(windowHeight);
  const isDark = scheme === 'dark';
  const sheetPaddingBottom = Math.max(
    tokens.spacing.xl,
    insets.bottom + tokens.spacing.sm,
  );

  useAndroidOverlaySystemBars(visible, scheme, 'bottom-sheet');
  useRegisterOpenOverlay(mounted);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const dismissCompletedRef = useRef(false);
  const suppressDismissUntilRef = useRef(0);
  const wasVisibleRef = useRef(false);
  const getExitTranslateRef = useRef<() => number>(() => EXIT_TRAVEL_FALLBACK);
  const finishDismiss = React.useCallback(() => {
    if (dismissCompletedRef.current) return;
    dismissCompletedRef.current = true;
    setMounted(false);
    onDismissRef.current?.();
  }, []);

  const bodyScrollYRef = React.useRef(0);

  const [bodyViewportHeight, setBodyViewportHeight] = React.useState(0);
  const [bodyContentHeight, setBodyContentHeight] = React.useState(0);
  const bodyOverflows =
    bodyViewportHeight <= 0 || bodyContentHeight > bodyViewportHeight + 1;

  const sheetHeightRef = React.useRef(EXIT_TRAVEL_FALLBACK);

  React.useEffect(() => {
    if (mounted) return;
    bodyScrollYRef.current = 0;
    setBodyViewportHeight(0);
    setBodyContentHeight(0);
  }, [mounted]);

  const getExitTranslate = React.useCallback(
    () => Math.max(EXIT_TRAVEL_FALLBACK, sheetHeightRef.current + insets.bottom),
    [insets.bottom],
  );

  const dragHandlers = React.useMemo(
    () => ({
      onPanResponderMove: (_: unknown, gestureState: { dy: number }) => {
        const nextY = Math.max(0, gestureState.dy);
        translateY.value = nextY;
        opacity.value = Math.max(0.35, 1 - nextY / 420);
      },
      onPanResponderRelease: (
        _: unknown,
        gestureState: { dy: number; vy: number },
      ) => {
        if (Date.now() < suppressDismissUntilRef.current) {
          translateY.value = withTiming(0, {
            duration: 140,
            easing: Easing.out(Easing.cubic),
          });
          opacity.value = withTiming(1, {
            duration: 120,
            easing: Easing.out(Easing.cubic),
          });
          return;
        }
        if (gestureState.dy > 48 || gestureState.vy > 0.8) {
          Keyboard.dismiss();
          const exitTranslate = getExitTranslate();
          const remaining = Math.max(0, exitTranslate - Math.max(0, gestureState.dy));
          const flickSpeed = Math.max(0.9, Math.min(gestureState.vy, 3));
          const duration = Math.round(
            Math.max(130, Math.min(260, remaining / flickSpeed)),
          );
          dragExitRef.current = true;
          translateY.value = withTiming(
            exitTranslate,
            { duration, easing: Easing.out(Easing.cubic) },
            () => {
              runOnJS(finishDismiss)();
            },
          );
          opacity.value = withTiming(0, {
            duration,
            easing: Easing.out(Easing.cubic),
          });
          onClose();
          return;
        }
        translateY.value = withTiming(0, {
          duration: 140,
          easing: Easing.out(Easing.cubic),
        });
        opacity.value = withTiming(1, {
          duration: 120,
          easing: Easing.out(Easing.cubic),
        });
      },
      onPanResponderTerminate: () => {
        translateY.value = withTiming(0, {
          duration: 140,
          easing: Easing.out(Easing.cubic),
        });
        opacity.value = withTiming(1, {
          duration: 120,
          easing: Easing.out(Easing.cubic),
        });
      },
    }),
    [finishDismiss, getExitTranslate, onClose, opacity, translateY],
  );

  const dragCloseResponder = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) =>
          gestureState.dy > 8 &&
          Math.abs(gestureState.dy) > Math.abs(gestureState.dx),
        ...dragHandlers,
      }),
    [dragHandlers],
  );

  const sheetDragResponder = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, gestureState) =>
          bodyScrollYRef.current <= 1 &&
          gestureState.dy > 3 &&
          gestureState.dy > Math.abs(gestureState.dx),
        onPanResponderTerminationRequest: () => false,
        ...dragHandlers,
      }),
    [dragHandlers],
  );

  const backdropDragResponder = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, gestureState) =>
          gestureState.dy > 4 && gestureState.dy > Math.abs(gestureState.dx),
        onPanResponderTerminationRequest: () => false,
        ...dragHandlers,
      }),
    [dragHandlers],
  );

  useEffect(() => {
    if (!visible) return;

    if (keyboardBehavior !== 'none' || !Keyboard.isVisible()) {
      setMounted(true);
      return;
    }

    Keyboard.dismiss();
    const hiddenSubscription = Keyboard.addListener('keyboardDidHide', () =>
      setMounted(true),
    );
    const fallbackTimer = setTimeout(() => setMounted(true), 320);

    return () => {
      hiddenSubscription.remove();
      clearTimeout(fallbackTimer);
    };
  }, [keyboardBehavior, visible]);

  useEffect(() => {
    if (!visible || keyboardBehavior !== 'auto') {
      setKeyboardVisible(false);
      setKeyboardEventHeight(0);
      return;
    }

    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardEventHeight(event.endCoordinates.height);
      setKeyboardVisible(true);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false);
      setKeyboardEventHeight(0);
    });

    return () => {
      show.remove();
      hide.remove();
    };
  }, [keyboardBehavior, visible]);

  useEffect(() => {
    if (!keyboardVisible && windowHeight > baseWindowHeightRef.current) {
      baseWindowHeightRef.current = windowHeight;
    }

    const resizedBySystem =
      Platform.OS === 'android' &&
      keyboardVisible &&
      keyboardEventHeight > 0 &&
      baseWindowHeightRef.current - windowHeight > keyboardEventHeight * 0.5;
    const shouldApplyInset =
      visible &&
      keyboardBehavior === 'auto' &&
      keyboardVisible &&
      (keyboardActive ?? true) &&
      !resizedBySystem;

    keyboardInset.value = withTiming(
      shouldApplyInset ? keyboardEventHeight : 0,
      {
        duration: shouldApplyInset ? 180 : 140,
        easing: Easing.out(Easing.cubic),
      },
    );
  }, [
    keyboardActive,
    keyboardBehavior,
    keyboardEventHeight,
    keyboardInset,
    keyboardVisible,
    visible,
    windowHeight,
  ]);

  getExitTranslateRef.current = getExitTranslate;

  useEffect(() => {
    if (!mounted) return;

    if (visible) {
      if (wasVisibleRef.current) return;
      wasVisibleRef.current = true;
      dismissCompletedRef.current = false;
      dragExitRef.current = false;
      suppressDismissUntilRef.current = Date.now() + HANDOFF_DISMISS_SUPPRESS_MS;
      translateY.value = 28;
      opacity.value = 0;
      sheetOpacity.value = 0;
      translateY.value = withTiming(0, { duration: SHEET_OPEN_MS, easing: Easing.out(Easing.cubic) });
      opacity.value = withTiming(1, { duration: SHEET_OPEN_MS, easing: Easing.out(Easing.cubic) });
      sheetOpacity.value = withTiming(1, { duration: 160, easing: Easing.out(Easing.cubic) });
      return;
    }

    wasVisibleRef.current = false;

    if (!dragExitRef.current) {
      translateY.value = withTiming(
        getExitTranslateRef.current(),
        { duration: SHEET_CLOSE_MS, easing: Easing.in(Easing.quad) },
        () => {
          runOnJS(finishDismiss)();
        },
      );
      opacity.value = withTiming(0, { duration: SHEET_CLOSE_MS, easing: Easing.in(Easing.quad) });
    }

    const forceUnmount = setTimeout(() => {
      finishDismiss();
    }, SHEET_CLOSE_FALLBACK_MS);
    return () => clearTimeout(forceUnmount);
  }, [finishDismiss, mounted, opacity, sheetOpacity, translateY, visible]);

  const sheetStyle = useAnimatedStyle(() => ({
    opacity: sheetOpacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const keyboardWrapStyle = useAnimatedStyle(() => ({
    paddingBottom: keyboardBehavior === 'auto' ? keyboardInset.value : 0,
  }));

  const Body = scrollable ? ScrollView : View;
  const bodyProps = scrollable
    ? {
        showsVerticalScrollIndicator: false,
        keyboardShouldPersistTaps: 'handled' as const,
        keyboardDismissMode: 'interactive' as const,
        automaticallyAdjustKeyboardInsets: false,
        style: { flexShrink: 1 },
        scrollEnabled: bodyOverflows,
        onLayout: (event: { nativeEvent: { layout: { height: number } } }) => {
          const height = event.nativeEvent.layout.height;
          if (height > 0) setBodyViewportHeight(height);
        },
        onContentSizeChange: (_width: number, height: number) => {
          setBodyContentHeight(height);
        },
        scrollEventThrottle: 16,
        onScroll: (event: {
          nativeEvent: { contentOffset: { y: number } };
        }) => {
          bodyScrollYRef.current = event.nativeEvent.contentOffset.y;
        },
        contentContainerStyle: [
          styles.bodyContent,
          keyboardBehavior === 'auto'
            ? keyboardVisible
              ? [
                  styles.bodyContentKeyboard,
                  {
                    paddingBottom: Math.max(
                      240,
                      keyboardEventHeight + tokens.spacing.xl,
                    ),
                  },
                ]
              : styles.bodyContentKeyboard
            : null,
        ],
      }
    : { style: [styles.bodyContent, { flexShrink: 1 }] };

  if (!mounted) return null;

  return (
    <Modal
      transparent
      visible={mounted}
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (Date.now() < suppressDismissUntilRef.current) return;
        onClose();
      }}
    >
      <View style={styles.root}>
        {/*
          The keyboard goes on touch-down; the sheet goes on RELEASE.

          These were one `onPressIn` handler doing both, and each half wants a
          different moment.

          Dismissing the keyboard early is why `onPressIn` was used: it makes the
          backdrop respond on the first touch rather than swallowing it, and the
          shopper-settings contract pins that behaviour.

          Closing the sheet early is a data-loss bug. `onPressIn` fires the
          instant a finger lands, so the backdrop becomes an uncancellable
          dismiss — a thumb that catches the edge of the sheet, or lands just
          outside one the keyboard has pushed to an unfamiliar height, closes it
          before the user can slide off to abort. On a sheet holding typed input
          (the bag fittings measurements) that discards the values with no
          warning and no undo: "I entered my fittings, closed the form, and
          nothing was saved."

          Split, both hold. `onPress` completes on lift and is cancelled if the
          finger leaves the bounds, so the tap can be taken back.
        */}
        {/* Drag-down on the dimmed area moves the sheet — `backdropDragResponder`. */}
        <View style={StyleSheet.absoluteFill} {...backdropDragResponder.panHandlers}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPressIn={() => {
              Keyboard.dismiss();
            }}
            onPress={() => {
              if (Date.now() < suppressDismissUntilRef.current) return;
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="Close sheet"
          >
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                backdropStyle,
                { backgroundColor: theme.colors.backdrop },
              ]}
            />
          </Pressable>
        </View>
        {/*
          `box-none` is load-bearing.

          This wrapper is `flex: 1` so it can pad the sheet up over the
          keyboard, which means it covers the whole screen — including the empty
          area above the sheet that the user reads as "outside". With the
          default `pointerEvents="auto"` it was the hit-test winner there and
          the backdrop `Pressable` behind it never received the tap, so tapping
          off the sheet did nothing at all. `box-none` makes the wrapper itself
          transparent to touches while its children stay interactive.
        */}
        <Animated.View
          pointerEvents="box-none"
          style={[styles.keyboardWrap, keyboardWrapStyle]}
        >
          <Animated.View
            {...sheetDragResponder.panHandlers}
            onLayout={(event) => {
              const height = event.nativeEvent.layout.height;
              if (height > 0) sheetHeightRef.current = height;
            }}
            style={[
              styles.sheet,
              {
                backgroundColor: theme.colors.surfaceCard ?? theme.colors.bottomSheetSurface,
                borderColor: 'transparent',
                borderWidth: 0,
                paddingBottom: sheetPaddingBottom,
              },
              sheetStyle,
              style,
            ]}
          >
            <View {...dragCloseResponder.panHandlers} style={styles.dragArea}>
              <View style={[styles.handle, { backgroundColor: theme.colors.bottomSheetHandle }]} />

              {(title || subtitle || headerMeta || onDone) ? (
                <View style={styles.header}>
                <View style={styles.titleWrap}>
                  {title || headerMeta ? (
                    <View style={styles.titleRow}>
                      {title ? <AppText variant="title" style={styles.title}>{title}</AppText> : null}
                      {headerMeta ? (
                        <View
                          style={[
                            styles.headerMeta,
                            {
                              backgroundColor: theme.colors.primarySoft,
                              borderColor: theme.colors.focusRing,
                            },
                          ]}
                        >
                          <AppText variant="captionBold" tone="primary">{headerMeta}</AppText>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                  {subtitle ? <AppText variant="body" tone="muted">{subtitle}</AppText> : null}
                </View>
                {/*
                  One primary confirm, never a bare "X".

                  The close control was an unstyled glyph and Done was a
                  `secondary` button, so the sheet's only two exits both read as
                  flat text — nothing in the header looked like the thing to
                  press to commit. A sheet that has an `onDone` now shows a
                  solid primary button and no X, because Done IS the close. A
                  sheet with only `showCloseButton` gets a real Done-shaped
                  button rather than a glyph, since dismissing these sheets
                  keeps the selection anyway.

                  ...but NOT when the sheet draws its own `footer`. A footer is
                  always the sheet's real actions (Cancel / Save / Remove), so
                  synthesizing a header confirm on top of it gave five sheets
                  two "Done" buttons that did different things — the header one
                  dismissed, the footer one committed — with nothing to tell
                  them apart. The footer wins: it is the one the author wrote.
                */}
                <View style={styles.headerActions}>
                  {onDone ? (
                    <Button
                      title={doneLabel}
                      size="sm"
                      onPress={onDone}
                      disabled={doneDisabled}
                      loading={loading}
                      style={styles.doneButton}
                    />
                  ) : showCloseButton && !footer ? (
                    <Button
                      title={doneLabel}
                      size="sm"
                      onPress={onClose}
                      style={styles.doneButton}
                    />
                  ) : null}
                </View>
                </View>
              ) : null}
            </View>

            <Body {...bodyProps}>
              {typeof children === 'function' ? children() : children}
            </Body>

            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const EXIT_TRAVEL_FALLBACK = 420;
const SHEET_OPEN_MS = 240;
const HANDOFF_DISMISS_SUPPRESS_MS = 600;
const SHEET_CLOSE_MS = 230;
const SHEET_CLOSE_FALLBACK_MS = 450;

export const SHEET_MOTION = {
  openMs: SHEET_OPEN_MS,
  closeMs: SHEET_CLOSE_MS,
} as const;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  keyboardWrap: {
    justifyContent: 'flex-end',
    flex: 1,
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: tokens.radius.xl,
    borderTopRightRadius: tokens.radius.xl,
    borderWidth: 2,
    borderBottomWidth: 0,
    paddingTop: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  sheetKeyboardOpen: {
    maxHeight: '100%',
  },
  handle: {
    width: 46,
    height: 4,
    borderRadius: tokens.radius.full,
    alignSelf: 'center',
  },
  dragArea: {
    gap: tokens.spacing.md,
    paddingBottom: tokens.spacing.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.md,
  },
  titleWrap: {
    flex: 1,
    gap: tokens.spacing.xs,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  title: {
    flexShrink: 1,
  },
  headerMeta: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.sm,
    borderWidth: 2,
    borderRadius: tokens.radius.full,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  doneButton: {
    minWidth: 78,
    height: 44,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: tokens.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
  bodyContent: {
    gap: tokens.spacing.md,
  },
  bodyContentKeyboard: {
    paddingBottom: tokens.spacing.lg,
  },
  footer: {
    flexShrink: 0,
    flexGrow: 0,
    flexBasis: 'auto',
    paddingTop: tokens.spacing.sm,
  },
});

export default AppBottomSheet;
