import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { useAuthSession } from '@/src/auth/AuthContext';
import { useTheme } from '@/src/theme/ThemeProvider';

/** A cold device has credentials, but no locally verifiable user snapshot.
 * Never route it into empty private data or pretend it explicitly logged out. */
export function SessionRecoveryGate() {
  const { sessionSettled, retrySessionRecovery, signOut } = useAuthSession();
  const { theme } = useTheme();
  return <View style={[styles.root, { backgroundColor: theme.colors.bg }]} testID="session-recovery">
    <View style={styles.content}>
      <AppText variant="subtitle">Reconnect to your account</AppText>
      <AppText variant="bodyRegular" tone="muted">We couldn't check your sign-in. Your saved session has not been removed. Check your connection and retry.</AppText>
      <Button title="Retry" disabled={!sessionSettled} onPress={retrySessionRecovery} />
      <Button title="Sign out" variant="ghost" onPress={signOut} />
    </View>
  </View>;
}
const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
  content: { gap: 12, width: '100%', maxWidth: 420, alignSelf: 'center' },
});
