import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';


export type SelectFieldProps = {
  label: string;
  hideLabel?: boolean;
  value?: string | null;
  placeholder: string;
  required?: boolean;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  loading?: boolean;
  leading?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  variant?: 'default' | 'bare' | 'underline';
  compact?: boolean;
  onPress: () => void;
  testID?: string;
};

export function SelectField({
  label,
  hideLabel = false,
  value,
  placeholder,
  required = false,
  error,
  helperText,
  disabled = false,
  loading = false,
  leading,
  containerStyle,
  variant = 'default',
  compact = false,
  onPress,
  testID,
}: SelectFieldProps) {
  const { theme } = useTheme();
  const hasError = Boolean(error);
  const isBare = variant === 'bare';
  const isUnderline = variant === 'underline';
  const isPlain = isBare || isUnderline;
  const hasValue = Boolean(String(value ?? '').trim());

  const borderColor = hasError ? theme.colors.danger : theme.colors.border;
  const borderWidth = hasError ? 1.5 : 1;

  return (
    <View style={containerStyle}>
      {!hideLabel ? (
        <View style={styles.labelRow}>
          {/* One line: in half-width layouts a three-word label used to split
              across two, which pushed its field out of line with the one
              beside it. Shrinks to fit instead. */}
          <AppText
            variant="smallBold"
            tone={hasError ? 'danger' : 'secondary'}
            style={styles.label}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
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

      <Pressable
        onPress={onPress}
        disabled={disabled || loading}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: hasValue ? String(value) : placeholder }}
        accessibilityState={{ disabled: disabled || loading }}
        testID={testID}
        style={({ pressed }) => [
          styles.field,
          isUnderline && styles.fieldUnderline,
          {
            backgroundColor: isPlain ? 'transparent' : theme.colors.surface,
            borderColor: isBare
              ? 'transparent'
              : pressed && !disabled
                ? theme.colors.primary
                : borderColor,
            borderWidth: isPlain ? 0 : borderWidth,
            ...(isUnderline
              ? {
                  borderBottomWidth: borderWidth,
                  borderBottomColor:
                    pressed && !disabled ? theme.colors.primary : borderColor,
                }
              : null),
            paddingHorizontal: isPlain
              ? 0
              : compact
                ? tokens.spacing.sm
                : tokens.spacing.lg,
            gap: compact ? tokens.spacing.xs : tokens.spacing.sm,
          },
          disabled && styles.disabled,
        ]}
      >
        {leading ? <View style={styles.leading}>{leading}</View> : null}
        <AppText
          variant={compact ? 'smallBold' : 'body'}
          tone={hasValue ? 'default' : 'muted'}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={styles.value}
        >
          {hasValue ? String(value) : placeholder}
        </AppText>
        {/*
          A chevron, not the word "Choose". Every platform picker uses a
          disclosure marker here; spelling out the verb on every field is noise
          the reader has to get past on the way to the value.
        */}
        <AppText variant="subtitle" tone={disabled ? 'muted' : 'secondary'} style={styles.chevron}>
          ›
        </AppText>
      </Pressable>

      {compact ? (
        error ? (
          <AppText variant="caption" tone="danger" accessibilityRole="alert" style={styles.message}>
            {error}
          </AppText>
        ) : helperText ? (
          <AppText variant="caption" tone="muted" style={styles.message}>
            {helperText}
          </AppText>
        ) : null
      ) : (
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
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    marginBottom: tokens.spacing.sm,
  },
  label: {
    flexShrink: 1,
    letterSpacing: 0,
    textTransform: 'none',
  },
  field: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    borderRadius: tokens.radius.lg,
    overflow: 'hidden',
  },
  fieldUnderline: {
    borderRadius: 0,
  },
  leading: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    flex: 1,
    minWidth: 0,
  },
  chevron: {
    marginTop: -2,
  },
  disabled: {
    opacity: 0.55,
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

export default SelectField;
