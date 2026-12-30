import { useWindowDimensions } from 'react-native';
import { Tabs } from 'expo-router';

import { colors } from '@/constants/theme';
import { ProtectedArea } from '@/features/auth/protected-area';

export default function CoachLayout() {
  const { width } = useWindowDimensions();
  return (
    <ProtectedArea expected="coach"><Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.purpleDark,
        tabBarInactiveTintColor: colors.muted,
        tabBarHideOnKeyboard: true,
        tabBarLabelPosition: 'below-icon',
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, minHeight: 72, paddingTop: 5, paddingHorizontal: 4 },
        tabBarItemStyle: { minHeight: 56 },
        tabBarLabelStyle: { fontSize: width <= 360 ? 11 : 12, fontWeight: '600' },
        tabBarAllowFontScaling: true,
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
