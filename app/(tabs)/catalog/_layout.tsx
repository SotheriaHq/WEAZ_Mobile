
import { Stack } from 'expo-router';

export default function CatalogLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[brandId]" />
      <Stack.Screen name="create-design" />
      <Stack.Screen name="create-collection" />
    </Stack>
  );
}
