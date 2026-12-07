import React, { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { GoogleMark } from '@/components/auth/GoogleMark';
import { MuseLoader } from '@/components/ui/MuseLoader';
import { useTheme } from '@/src/theme/ThemeProvider';


const SIZE = 56;

type Props = {
  onPress: () => void | Promise<unknown>;
  loading?: boolean;
  disabled?: boolean;
  label?: string;
  testID?: string;
};

export function GoogleSignInButton({
  onPress,
  loading = false,
  disabled = false,
  label = 'Continue with Google',
  testID,
}: Props) {
  const { theme } = useTheme();
  const lastPressRef = useRef(0);

  const handlePress = useCallback(() => {
    const now = Date.now();
    if (now - lastPressRef.current < 650) return;
    lastPressRef.current = now;
    void onPress();
  }, [onPress]);

  const inert = disabled || loading;

  return (
    <View style={styles.row}>
      <Pressable
        testID={testID}
        onPress={handlePress}
        disabled={inert}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: inert, busy: loading }}
        hitSlop={8}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: pressed ? theme.colors.surfaceAlt : theme.colors.surface,
            borderColor: disabled ? theme.colors.disabledBorder : theme.colors.border,
            opacity: disabled ? 0.5 : 1,
          },
        ]}
      >
        {loading ? <MuseLoader size={24} /> : <GoogleMark size={26} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default GoogleSignInButton;
