import { Tabs } from 'expo-router';

import { colors } from '@/constants/theme';
import { ProtectedArea } from '@/features/auth/protected-area';

export default function StudentLayout() {
  return (
    <ProtectedArea expected="student"><Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.purpleDark,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        sceneStyle: { backgroundColor: colors.canvas },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Hoje', tabBarLabel: 'Hoje' }} />
      <Tabs.Screen name="training" options={{ title: 'Treinos', tabBarLabel: 'Treinos' }} />
      <Tabs.Screen name="progress" options={{ title: 'Evolução', tabBarLabel: 'Evolução' }} />
      <Tabs.Screen name="profile" options={{ title: 'Perfil', tabBarLabel: 'Perfil' }} />
    </Tabs></ProtectedArea>
  );
}
