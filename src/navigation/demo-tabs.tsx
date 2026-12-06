import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router';

import { colors } from '@/constants/theme';

type TabScreenOptions = NonNullable<ComponentProps<typeof Tabs>['screenOptions']>;

export const demoTabScreenOptions: TabScreenOptions = {
  headerShown: false,
  tabBarActiveTintColor: colors.purpleDark,
  tabBarInactiveTintColor: colors.muted,
  tabBarHideOnKeyboard: true,
  tabBarStyle: {
    width: '100%',
    maxWidth: 760,
    minHeight: 68,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopColor: colors.line,
    borderTopWidth: 1,
    paddingTop: 5,
    paddingHorizontal: 4,
  },
  tabBarItemStyle: { minHeight: 56, paddingTop: 1, paddingBottom: 2 },
  tabBarLabelStyle: { fontSize: 10, lineHeight: 12, fontWeight: '600', marginTop: 2, flexShrink: 1, textAlign: 'center' },
  sceneStyle: { backgroundColor: colors.canvas },
};
