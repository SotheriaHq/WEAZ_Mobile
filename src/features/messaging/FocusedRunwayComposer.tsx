import React, { useCallback, useRef } from 'react';
import { Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { AppText } from '@/components/ui/AppText';
import { Input } from '@/components/ui/Input';
import { tokens } from '@/src/styles/tokens';
import { useTheme } from '@/src/theme/ThemeProvider';

type Props = {
  value: string;
  referenceLabel: string | null;
  disabledReason?: string | null;
  canSend: boolean;
  sendDisabled: boolean;
  bottomInset: number;
  onChangeText: (value: string) => void;
  onSend: () => void;
};

/** Presentation only. The owning chat screen still resolves and sends messages. */
export function FocusedRunwayComposer({ value, referenceLabel, disabledReason, canSend, sendDisabled, bottomInset, onChangeText, onSend }: Props) {
  const { theme } = useTheme();
  const input = useRef<TextInput>(null);
  useFocusEffect(useCallback(() => {
    if (!canSend) return;
    // Focus the actual editable native input once when this authorized route is
    // ready. An additional accessibility-focus command can displace the IME
    // focus; the labelled TextInput itself is the accessible focus target.
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      input.current?.blur();
      Keyboard.dismiss();
    };
  }, [canSend]));
  const disabled = sendDisabled || !canSend;
  return (
    <View
      testID="runway-focused-composer"
      style={[styles.shell, {
        backgroundColor: theme.colors.surface,
        borderTopColor: theme.colors.border,
        paddingBottom: Math.max(bottomInset, tokens.spacing.sm),
      }]}
    >
      <AppText variant="captionRegular" tone="muted" numberOfLines={1}>
        {disabledReason || (referenceLabel ? `About: ${referenceLabel}` : 'Next message has no design reference')}
      </AppText>
      <View style={styles.row}>
        {/* Same compact bare input inside a pill as ordinary Messages.
            The recessed fill and stronger neutral outline stay visible in
            light/dark; no layout transform or separate sticky keyboard layer. */}
        <View testID="runway-focused-message-pill" style={[styles.pill, {
          backgroundColor: theme.colors.surfaceRecessed,
          borderColor: theme.colors.textSecondary,
        }]}>
          <Input
            ref={input}
            testID="runway-focused-message-input"
            label="Message Brand"
            hideLabel
            accessibilityHint="Type your message, then press Send message."
            variant="bare"
            density="compact"
            stableFocusGeometry
            editable={canSend}
            value={value}
            onChangeText={canSend ? onChangeText : undefined}
            multiline
            scrollEnabled
            blurOnSubmit={false}
            autoCorrect
            placeholder="Write a message"
            placeholderTextColor={theme.colors.textMuted}
            containerStyle={styles.input}
          />
        </View>
        <Pressable
          testID="runway-focused-message-send"
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={() => { if (!disabled) onSend(); }}
          style={[styles.send, { backgroundColor: disabled ? theme.colors.disabledSurface : theme.colors.primary }]}
        >
          <AppText variant="subtitle" tone={disabled ? 'disabled' : 'inverse'}>➤</AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flexShrink: 0, paddingHorizontal: tokens.spacing.md, paddingTop: tokens.spacing.sm, borderTopWidth: 2, gap: tokens.spacing.sm },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: tokens.spacing.sm },
  pill: { flex: 1, minWidth: 0, minHeight: 44, borderWidth: 2, borderRadius: tokens.radius.xl, paddingHorizontal: tokens.spacing.md },
  input: { flex: 1, minWidth: 0, justifyContent: 'center' },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
