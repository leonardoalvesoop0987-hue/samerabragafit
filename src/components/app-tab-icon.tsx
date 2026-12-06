import { StyleSheet, View, type ColorValue } from 'react-native';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';

import { colors } from '@/constants/theme';

export type AppTabIconName = 'home' | 'training' | 'progress' | 'profile' | 'students' | 'library' | 'more';

const symbols = {
  home: { ios: 'house.fill', android: 'home', web: 'home' },
  training: { ios: 'figure.run', android: 'fitness_center', web: 'fitness_center' },
  progress: { ios: 'chart.bar.fill', android: 'monitoring', web: 'monitoring' },
  profile: { ios: 'person.fill', android: 'person', web: 'person' },
  students: { ios: 'person.2.fill', android: 'groups', web: 'groups' },
  library: { ios: 'books.vertical.fill', android: 'library_books', web: 'library_books' },
  more: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' },
} satisfies Record<AppTabIconName, SymbolViewProps['name']>;

export function AppTabIcon({ name, color, focused }: { name: AppTabIconName; color?: ColorValue | null; focused: boolean }) {
  const tintColor = color ?? colors.ink;
  return (
    <View style={styles.iconColumn}>
      <SymbolView name={symbols[name]} tintColor={tintColor} size={20} weight="regular" />
      <View style={[styles.marker, { backgroundColor: tintColor }, !focused && styles.markerHidden]} />
    </View>
  );
}

const styles = StyleSheet.create({
  iconColumn: { height: 28, alignItems: 'center', justifyContent: 'flex-start' },
  marker: { width: 16, height: 3, borderRadius: 2, marginTop: 3 },
  markerHidden: { opacity: 0 },
});
