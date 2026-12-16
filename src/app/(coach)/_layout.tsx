import { Tabs } from 'expo-router';

import { colors } from '@/constants/theme';
import { ProtectedArea } from '@/features/auth/protected-area';

export default function CoachLayout() {
  return (
    <ProtectedArea expected="coach"><Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.purpleDark,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        sceneStyle: { backgroundColor: colors.canvas },
      }}>
      <Tabs.Screen name="painel" options={{ title: 'Painel', tabBarLabel: 'Painel' }} />
      <Tabs.Screen name="students" options={{ title: 'Alunos', tabBarLabel: 'Alunos' }} />
      <Tabs.Screen name="library" options={{ title: 'Biblioteca', tabBarLabel: 'Biblioteca' }} />
      <Tabs.Screen name="feedbacks" options={{ title: 'Feedbacks', tabBarLabel: 'Feedbacks' }} />
      <Tabs.Screen name="more" options={{ title: 'Mais', tabBarLabel: 'Mais' }} />
    </Tabs></ProtectedArea>
  );
}
