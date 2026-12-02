import { Tabs } from 'expo-router';

import { colors } from '@/constants/theme';

export default function DemoCoachLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.purpleDark,
      tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
      sceneStyle: { backgroundColor: colors.canvas },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Painel', tabBarLabel: 'Painel' }} />
      <Tabs.Screen name="students" options={{ title: 'Alunos', tabBarLabel: 'Alunos' }} />
      <Tabs.Screen name="library" options={{ title: 'Biblioteca', tabBarLabel: 'Biblioteca' }} />
      <Tabs.Screen name="more" options={{ title: 'Mais', tabBarLabel: 'Mais' }} />
    </Tabs>
  );
}
