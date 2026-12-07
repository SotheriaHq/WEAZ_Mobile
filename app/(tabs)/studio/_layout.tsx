import { Stack } from 'expo-router';

export default function StudioLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'none',
        freezeOnBlur: false,
      }}
    >
      <Stack.Screen
        name="index"
        dangerouslySingular={() => 'studio-webview'}
        options={{ animation: 'none' }}
      />
      <Stack.Screen
        name="webview"
        dangerouslySingular={() => 'studio-webview'}
        options={{ animation: 'none' }}
      />
      {/* 150ms fade, not the 400ms slide — see RootStack in app/_layout.tsx. */}
      <Stack.Screen name="finance" options={{ animation: 'fade' }} />
      <Stack.Screen name="staff" options={{ animation: 'fade' }} />
      <Stack.Screen name="resolve-alias" options={{ animation: 'fade' }} />
    </Stack>
  );
}
