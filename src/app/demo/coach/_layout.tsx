import { Tabs } from 'expo-router';

import { AppTabIcon } from '@/components/app-tab-icon';
import { demoTabScreenOptions } from '@/navigation/demo-tabs';

export default function DemoCoachLayout() {
  return (
    <Tabs screenOptions={demoTabScreenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Painel', tabBarLabel: 'Painel', tabBarIcon: ({ color, focused }) => <AppTabIcon name="home" color={color} focused={focused} /> }} />
      <Tabs.Screen name="students" options={{ title: 'Alunos', tabBarLabel: 'Alunos', tabBarIcon: ({ color, focused }) => <AppTabIcon name="students" color={color} focused={focused} /> }} />
      <Tabs.Screen name="library" options={{ title: 'Biblioteca', tabBarLabel: 'Biblioteca', tabBarIcon: ({ color, focused }) => <AppTabIcon name="library" color={color} focused={focused} /> }} />
      <Tabs.Screen name="more" options={{ title: 'Mais', tabBarLabel: 'Mais', tabBarIcon: ({ color, focused }) => <AppTabIcon name="more" color={color} focused={focused} /> }} />
    </Tabs>
  );
}
