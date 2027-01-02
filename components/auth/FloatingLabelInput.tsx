import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { useKeyboardFormField } from '@/components/ui/KeyboardAwareFormScroll';
import { useTheme } from '@/src/theme/ThemeProvider';
import { tokens } from '@/src/styles/tokens';

interface FloatingLabelInputProps {
  label: string;
  compactFeedback?: boolean;
  error?: string;
  isPassword?: boolean;
  icon?: string;
  value?: string;
  onChangeText?: (value: string) => void;
  onFocus?: TextInputProps['onFocus'];
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoCorrect?: boolean;
  editable?: TextInputProps['editable'];
  placeholder?: string;
  hideLabel?: boolean;
  visibleBoundary?: boolean;
  testID?: string;
  returnKeyType?: 'done' | 'go' | 'next' | 'search' | 'send';
}

export function FloatingLabelInput({
  label,
  error,
  isPassword = false,
  icon,
  value,
  onChangeText,
  onFocus,
  hideLabel = false,
  visibleBoundary = false,
  compactFeedback = false,
  placeholder,
  ...rest
}: FloatingLabelInputProps) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const { theme } = useTheme();
  const keyboardForm = useKeyboardFormField();
  const hasError = Boolean(error);

  return (
    <View style={styles.container}>
      {!hideLabel ? (
        <AppText variant="caption" tone="muted" style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <View
        style={[
          styles.field,
          {
            backgroundColor: theme.colors.surfaceAlt,
            borderColor: hasError ? theme.colors.danger : visibleBoundary ? (focused ? theme.colors.text : theme.colors.textPlaceholder) : 'transparent',
          },
        ]}
      >
        {icon && (
          <View style={styles.leading}>
            <AppText variant="subtitle">{icon}</AppText>
          </View>
        )}
        <TextInput
          {...rest}
          underlineColorAndroid="transparent"
          value={value}
          onChangeText={onChangeText}
          onFocus={(event) => {
            if (visibleBoundary) setFocused(true);
            onFocus?.(event);
            keyboardForm?.onFieldFocus();
          }}
          onBlur={() => { if (visibleBoundary) setFocused(false); }}
          accessibilityLabel={label}
          placeholder={placeholder ?? (hideLabel ? label : undefined)}
          secureTextEntry={isPassword && !passwordVisible}
          style={[
            styles.input,
            {
              color: theme.colors.text,
              paddingLeft: icon ? 44 : tokens.spacing.lg,
              paddingRight: isPassword ? 64 : tokens.spacing.lg,
              // Typed text matches the body tier (SemiBold) — see AppText.
              fontFamily: tokens.fontFamily.semiBold,
              fontSize: tokens.typography.body.size,
              lineHeight: tokens.typography.body.lineHeight,
            },
          ]}
          placeholderTextColor={theme.colors.textPlaceholder}
        />
        {isPassword && (
          <Pressable
            style={styles.trailing}
            onPress={() => setPasswordVisible(!passwordVisible)}
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? `Hide ${label}` : `Show ${label}`}
            accessibilityState={{ expanded: passwordVisible }}
            hitSlop={8}
          >
            <AppText variant="captionBold" tone="primary">
              {passwordVisible ? 'Hide' : 'Show'}
            </AppText>
          </Pressable>
        )}
      </View>
      <View style={[styles.feedbackRow, compactFeedback ? styles.compactFeedbackRow : null]}>
        {hasError ? (
          <AppText variant="caption" tone="danger" accessibilityRole="alert">
            {error}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  label: {
    marginBottom: tokens.spacing.xs,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  field: {
    minHeight: 52,
    borderRadius: tokens.radius.lg,
    borderWidth: 2,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  input: {
    flex: 1,
    minHeight: 52,
  },
  leading: {
    position: 'absolute',
    left: tokens.spacing.lg,
    zIndex: 2,
    justifyContent: 'center',
  },
  trailing: {
    position: 'absolute',
    right: tokens.spacing.md,
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spacing.xs,
    height: '100%',
  },
  message: {
    marginTop: tokens.spacing.xs,
  },
  compactFeedbackRow: {
    minHeight: 16,
    marginTop: 0,
  },
  feedbackRow: {
    minHeight: 18,
    marginTop: 2,
    justifyContent: 'center',
  },
});

export default FloatingLabelInput;
