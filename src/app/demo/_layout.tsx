import { Stack } from 'expo-router';

import { colors } from '@/constants/theme';

export default function DemoLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas }, animation: 'fade' }}>
      <Stack.Screen name="student" />
      <Stack.Screen name="coach" />
      <Stack.Screen name="routine" />
    </Stack>
  );
}
