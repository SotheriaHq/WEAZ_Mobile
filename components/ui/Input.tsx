import React from 'react';
import { Animated, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { useKeyboardFormField } from '@/components/ui/KeyboardAwareFormScroll';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

export type InputProps = Omit<TextInputProps, 'style'> & {
  label: string;
  hideLabel?: boolean;
  floatingLabel?: boolean;
  /**
   * Marks the field itself, with the `*` beside its label.
   *
   * Required-ness belongs ON the field. The alternative — a roll-call of field
   * names in a banner or footer — asks the reader to match names against fields
   * they cannot see, which is how a form ends up reporting a problem the user
   * cannot find. The mark is state-aware: brand colour at rest, danger once the
   * field is actually blocking.
   */
  required?: boolean;
  error?: string;
  helperText?: string;
  reserveFeedbackSpace?: boolean;
  leading?: React.ReactNode;
  /** Custom left padding to clear wider leading elements (e.g. dial codes). */
  leadingWidth?: number;
  trailing?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  /**
   * `default` — filled, rounded box.
   * `bare` — no chrome at all; the parent draws the container.
   * `underline` — legacy transparent profile-field layout. Despite the
   *   compatibility name, focus uses a complete non-layout-shifting outline,
   *   never a bottom-only line.
   */
  variant?: 'default' | 'bare' | 'underline';
  /** Compatibility option: show a neutral complete outline when resting. */
  restingUnderline?: boolean;
  /** Only dark My Fittings numeric fields use a quieter neutral well. */
  quietMeasurementSurface?: boolean;
  /**
   * `comfortable` — a form field: 52pt tall, or 104 when multiline.
   * `compact` — a field inside another control, where the control around it
   *   supplies the touch target and the padding. The chat composer is the
   *   case: at form height it made the message bar taller than the messages,
   *   and a multiline composer that opens 104pt tall is a text editor, not a
   *   place to write one line. Compact starts at one line and grows.
   */
  density?: 'comfortable' | 'compact';
  /** Opt-in for an IME-sensitive composer: do not transform its focused native input wrapper. */
  stableFocusGeometry?: boolean;
};

/** Tallest a compact multiline field grows before it scrolls internally. */
const COMPACT_MULTILINE_MAX_HEIGHT = 112;

export const Input = React.forwardRef<TextInput, InputProps>(function Input({
  label,
  hideLabel = false,
  floatingLabel = false,
  required = false,
  error,
  helperText,
  reserveFeedbackSpace = true,
  leading,
  leadingWidth,
  trailing,
  containerStyle,
  variant = 'default',
  restingUnderline = false,
  quietMeasurementSurface = false,
  density = 'comfortable',
  stableFocusGeometry = false,
  multiline,
  onFocus,
  ...rest
}, ref) {
  const { theme } = useTheme();
  const keyboardForm = useKeyboardFormField();
  const hasError = Boolean(error);
  const isBare = variant === 'bare';
  const isUnderline = variant === 'underline';
  const isPlain = isBare || isUnderline;
  const [isFocused, setIsFocused] = React.useState(false);
  const activeBorderColor = hasError
    ? theme.colors.danger
    : isFocused
      ? theme.colors.primary
      : theme.colors.border;
  const showsFocus = isFocused && rest.editable !== false;
  const restingOutline = isUnderline && restingUnderline && rest.editable !== false;
  // No highlight on focus: only an error draws a ring. The field scales up slightly instead.
  const showFieldRing = !isBare && hasError;
  void restingOutline;
  const activeBorderWidth = 2;
  const floats = floatingLabel && !hideLabel && !isPlain && !leading && !trailing && density === 'comfortable';
  const [uncontrolledValue, setUncontrolledValue] = React.useState(rest.defaultValue ?? '');
  const hasValue = Boolean((rest.value ?? uncontrolledValue).length);
  const raised = isFocused || hasValue;
  const labelProgress = React.useRef(new Animated.Value(raised ? 1 : 0)).current;
  React.useEffect(() => {
    if (!floats) return;
    const animation = Animated.timing(labelProgress, { toValue: raised ? 1 : 0, duration: 140, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [floats, labelProgress, raised]);
  const isCompact = density === 'compact';
  const fieldMinHeight = isCompact ? 40 : multiline ? 104 : 52;

  return (
    <View style={containerStyle}>
      {!hideLabel && !floats ? (
        <View style={styles.labelRow}>
          <AppText
            variant="smallBold"
            tone={hasError ? 'danger' : isFocused ? 'default' : 'secondary'}
            style={styles.label}
          >
            {label}
          </AppText>
          {required ? (
            <AppText variant="smallBold" tone={hasError ? 'danger' : 'primary'}>
              *
            </AppText>
          ) : null}
        </View>
      ) : null}
      <View
        style={[
          styles.field,
          {
            minHeight: fieldMinHeight,
            ...(isCompact && multiline ? { maxHeight: COMPACT_MULTILINE_MAX_HEIGHT } : null),
            backgroundColor: isPlain ? 'transparent' : quietMeasurementSurface ? theme.colors.semantic.surface.stage : theme.colors.surfaceRecessed,
            borderColor: 'transparent',
            borderWidth: 0,
            ...(isUnderline ? { paddingBottom: 2 } : null),
          },
          showsFocus && !stableFocusGeometry && !keyboardForm?.stableFocusGeometry ? { transform: [{ scale: 1.015 }] } : null,
        ]}
      >
        {leading ? <View style={styles.leading}>{leading}</View> : null}
        {showFieldRing || (quietMeasurementSurface && !isPlain) ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fieldRing, { borderColor: showFieldRing ? activeBorderColor : theme.colors.semantic.border.input, borderWidth: activeBorderWidth }]} />
        ) : null}
        <TextInput
          ref={ref}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          {...rest}
          multiline={multiline}
          placeholder={floats && !raised ? undefined : rest.placeholder}
          onChangeText={(value) => {
            if (floats && rest.value === undefined) setUncontrolledValue(value);
            rest.onChangeText?.(value);
          }}
          onBlur={(event) => {
            setIsFocused(false);
            rest.onBlur?.(event);
          }}
          onFocus={(event) => {
            setIsFocused(true);
            onFocus?.(event);
            // Scroll the caret clear of the keyboard when nested in KeyboardAwareFormScroll.
            keyboardForm?.onFieldFocus();
          }}
          style={[
            styles.input,
            {
              minHeight: fieldMinHeight,
              ...(isCompact && multiline ? { maxHeight: COMPACT_MULTILINE_MAX_HEIGHT } : null),
              color: rest.editable === false ? theme.colors.textMuted : (theme.colors.textPrimary ?? theme.colors.text),
              paddingLeft: isPlain
                ? 0
                : leadingWidth != null
                  ? leadingWidth
                  : leading
                    ? 44
                    : tokens.spacing.lg,
              paddingRight: isPlain ? 0 : trailing ? 44 : tokens.spacing.lg,
              paddingTop: floats ? 27 : multiline ? (isCompact ? tokens.spacing.sm : tokens.spacing.lg) : 0,
              paddingBottom: multiline ? (isCompact ? tokens.spacing.sm : tokens.spacing.lg) : 0,
              textAlignVertical: floats || multiline ? 'top' : 'center',
              // Medium, not regular. What the user types is the content of the
              // screen and was rendering one weight lighter than the body text
              // around it — the field read as a disabled preview of itself.
              // Typed text matches the body tier (SemiBold) — see AppText.
              fontFamily: tokens.fontFamily.semiBold,
              fontWeight: '500',
              fontSize: tokens.typography.body.size,
              lineHeight: tokens.typography.body.lineHeight,
            },
          ]}
          underlineColorAndroid="transparent"
          placeholderTextColor={rest.placeholderTextColor ?? theme.colors.textPlaceholder ?? theme.colors.textSecondary}
        />
        {floats ? (
          <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.floatingLabel, {
            transform: [
              { translateY: labelProgress.interpolate({ inputRange: [0, 1], outputRange: [11, 0] }) },
              { scale: labelProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] }) },
            ],
          }]}>
            <AppText variant="smallBold" tone={hasError ? 'danger' : isFocused ? 'default' : 'secondary'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.label}>{label}</AppText>
            {required ? <AppText variant="smallBold" tone={hasError ? 'danger' : 'primary'}>*</AppText> : null}
          </Animated.View>
        ) : null}
        {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      </View>
      {isCompact ? (
        error ? (
          <AppText variant="caption" tone="danger" accessibilityRole="alert" style={styles.message}>
            {error}
          </AppText>
        ) : helperText ? (
          <AppText variant="caption" tone="muted" style={styles.message}>
            {helperText}
          </AppText>
        ) : null
      ) : reserveFeedbackSpace || error || helperText ? (
        <View style={styles.feedbackRow}>
          {error ? (
            <AppText variant="caption" tone="danger" accessibilityRole="alert">
              {error}
            </AppText>
          ) : helperText ? (
            <AppText variant="caption" tone="muted">
              {helperText}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

Input.displayName = 'Input';

const styles = StyleSheet.create({
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    marginBottom: tokens.spacing.sm,
    minHeight: 20,
  },
  label: {
    // Vertical rhythm moved to `labelRow`, which now owns the row the label and
    // the required mark share.
    flexShrink: 1,
    letterSpacing: 0,
    textTransform: 'none',
  },
  field: {
    borderRadius: tokens.radius.md,
    justifyContent: 'center',
  },
  fieldRing: { borderRadius: tokens.radius.md, zIndex: 1 },
  floatingLabel: {
    position: 'absolute',
    top: 6,
    left: tokens.spacing.lg,
    right: tokens.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    transformOrigin: 'left center',
  },
  input: {
    minHeight: 52,
  },
  leading: {
    position: 'absolute',
    left: tokens.spacing.lg,
    zIndex: 2,
  },
  trailing: {
    position: 'absolute',
    right: tokens.spacing.lg,
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    marginTop: tokens.spacing.xs,
  },
  feedbackRow: {
    minHeight: 20,
    marginTop: tokens.spacing.xs,
    justifyContent: 'center',
  },
});

export default Input;
