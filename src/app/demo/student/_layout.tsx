import { Tabs } from 'expo-router';

import { AppTabIcon } from '@/components/app-tab-icon';
import { demoTabScreenOptions } from '@/navigation/demo-tabs';

export default function DemoStudentLayout() {
  return (
    <Tabs screenOptions={demoTabScreenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Hoje', tabBarLabel: 'Hoje', tabBarIcon: ({ color, focused }) => <AppTabIcon name="home" color={color} focused={focused} /> }} />
      <Tabs.Screen name="training" options={{ title: 'Treinos', tabBarLabel: 'Treinos', tabBarIcon: ({ color, focused }) => <AppTabIcon name="training" color={color} focused={focused} /> }} />
      <Tabs.Screen name="progress" options={{ title: 'Evolução', tabBarLabel: 'Evolução', tabBarIcon: ({ color, focused }) => <AppTabIcon name="progress" color={color} focused={focused} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Perfil', tabBarLabel: 'Perfil', tabBarIcon: ({ color, focused }) => <AppTabIcon name="profile" color={color} focused={focused} /> }} />
    </Tabs>
  );
}
