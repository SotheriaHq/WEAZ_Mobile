import React, { useCallback, useRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { AppText } from '@/components/ui/AppText';
import { KeyboardStickyFooter } from '@/components/ui/KeyboardStickyFooter';
import { useTheme } from '@/src/theme/ThemeProvider';

type Props = {
  value: string;
  referenceLabel: string | null;
  disabledReason?:string|null;
  canSend: boolean;
  sendDisabled: boolean;
  bottomInset: number;
  onChangeText: (value: string) => void;
  onSend: () => void;
};

/** Presentation only. The owning chat screen still resolves and sends messages. */
export function FocusedRunwayComposer({value,referenceLabel,disabledReason,canSend,sendDisabled,bottomInset,onChangeText,onSend}:Props) {
  const { theme } = useTheme();
  const input = useRef<TextInput>(null);
  useFocusEffect(useCallback(() => {
    if (!canSend) return;
    const frame=requestAnimationFrame(()=>{
      const field=input.current;
      if (!field) return;
      field.focus();
      const handle=findNodeHandle(field);
      if (handle!=null) AccessibilityInfo.setAccessibilityFocus(handle);
    });
    return ()=>{
      cancelAnimationFrame(frame);
      input.current?.blur();
      Keyboard.dismiss();
    };
  },[canSend]));
  return (
    <KeyboardStickyFooter style={[styles.shell,{backgroundColor:theme.colors.surface,borderTopColor:theme.colors.border,paddingBottom:Math.max(bottomInset,8)}]}>
      <AppText variant="captionRegular" tone="muted" numberOfLines={1}>
        {disabledReason || (referenceLabel ? `About: ${referenceLabel}` : 'Next message has no design reference')}
      </AppText>
      <View style={styles.row}>
        <TextInput
          ref={input}
          testID="runway-focused-message-input"
          accessibilityLabel="Message Brand"
          accessibilityHint="Type your message, then press Send message."
          editable={canSend}
          value={value}
          onChangeText={canSend?onChangeText:undefined}
          multiline
          scrollEnabled
          blurOnSubmit={false}
          autoCorrect
          placeholder="Write a message"
          placeholderTextColor={theme.colors.textPlaceholder ?? theme.colors.textSecondary}
          style={[styles.input,{backgroundColor:theme.colors.surfaceAlt,borderColor:theme.colors.border,color:theme.colors.textPrimary ?? theme.colors.text}]}
        />
        <Pressable
          testID="runway-focused-message-send"
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{disabled:sendDisabled||!canSend}}
          disabled={sendDisabled||!canSend}
          onPress={()=>{if(canSend&&!sendDisabled)onSend();}}
          style={[styles.send,{backgroundColor:sendDisabled||!canSend?theme.colors.disabledSurface:theme.colors.primary}]}
        >
          <AppText variant="subtitle" tone={sendDisabled||!canSend?'disabled':'inverse'}>➤</AppText>
        </Pressable>
      </View>
    </KeyboardStickyFooter>
  );
}

const styles=StyleSheet.create({
  shell:{paddingHorizontal:12,paddingTop:8,borderTopWidth:2,gap:6},
  row:{flexDirection:'row',alignItems:'center',gap:8},
  input:{flex:1,minWidth:0,height:64,borderWidth:2,borderRadius:14,paddingHorizontal:12,paddingVertical:8,textAlignVertical:'top',fontSize:16},
  send:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center'},
});
