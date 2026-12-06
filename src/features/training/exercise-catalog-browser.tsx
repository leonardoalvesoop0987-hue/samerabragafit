import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { ExerciseDemonstration } from './exercise-demonstration';
import { muscleGroups, searchExerciseCatalog, type CatalogExercise, type MuscleGroup } from './exercise-gif-catalog';

const PAGE_SIZE = 10;

type Props = {
  onSelect?: (exercise: CatalogExercise) => void;
  actionLabel?: string;
  savedLabel?: string;
  isSaved?: (exercise: CatalogExercise) => boolean;
  pendingName?: string;
  disabled?: boolean;
};

export function ExerciseCatalogBrowser({ onSelect, actionLabel = 'Adicionar', savedLabel = 'Salvo', isSaved, pendingName, disabled }: Props) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup>();
  const [count, setCount] = useState(PAGE_SIZE);
  const [expanded, setExpanded] = useState('');
  const results = useMemo(() => searchExerciseCatalog(query, group), [query, group]);

  return (
    <View style={styles.catalog}>
      <Text style={styles.label}>Buscar exercícios</Text>
      <TextInput
        accessibilityLabel="Buscar exercícios"
        autoCorrect={false}
        value={query}
        onChangeText={(value) => { setQuery(value); setCount(PAGE_SIZE); setExpanded(''); }}
        placeholder="Nome, músculo ou equipamento"
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
      <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.filters}>
        {[undefined, ...muscleGroups].map((value) => (
          <Pressable
            key={value ?? 'all'}
            accessibilityRole="button"
            accessibilityLabel={value ? `Filtrar por ${value}` : 'Todos os grupos musculares'}
            aria-pressed={group === value}
            onPress={() => { setGroup(value); setCount(PAGE_SIZE); setExpanded(''); }}
            style={[styles.filter, group === value && styles.selected]}
          >
            <Text style={styles.actionText}>{value ?? 'Todos'}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Text accessibilityRole="status" style={styles.detail}>
        {results.length ? `${results.length} ${results.length === 1 ? 'exercício' : 'exercícios'}` : 'Nenhum exercício encontrado. Tente outro termo ou grupo muscular.'}
      </Text>
      {results.slice(0, count).map((exercise) => {
        const saved = isSaved?.(exercise);
        const action = saved ? savedLabel : pendingName === exercise.name ? 'Salvando…' : actionLabel;
        return (
          <View key={exercise.name} style={styles.row}>
            <View style={styles.top}>
              <View style={styles.description}>
                <Text style={styles.title}>{exercise.name}</Text>
                <Text style={styles.detail}>{exercise.group} · {exercise.equipment}</Text>
              </View>
              {onSelect ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${action} ${exercise.name}`}
                  disabled={Boolean(disabled || pendingName || saved)}
                  onPress={() => onSelect(exercise)}
                  style={[styles.button, (disabled || saved) && styles.disabled]}
                >
                  <Text style={styles.actionText}>{action}</Text>
                </Pressable>
              ) : null}
            </View>
            <ExerciseDemonstration
              name={exercise.name}
              expanded={expanded === exercise.name}
              onToggle={() => setExpanded(expanded === exercise.name ? '' : exercise.name)}
            />
          </View>
        );
      })}
      {results.length > count ? (
        <Pressable accessibilityRole="button" onPress={() => setCount(count + PAGE_SIZE)} style={styles.button}>
          <Text style={styles.actionText}>Mostrar mais exercícios</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  catalog: { gap: spacing.sm, minWidth: 0 },
  label: { fontSize: 14, color: colors.ink, fontWeight: '700' },
  input: { minHeight: 46, paddingHorizontal: spacing.sm, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  filters: { gap: spacing.xs, paddingBottom: spacing.xs },
  filter: { minHeight: 44, paddingHorizontal: spacing.sm, justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line },
  selected: { borderColor: colors.purple, backgroundColor: colors.canvas },
  row: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.sm },
  top: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'space-between' },
  description: { flex: 1, minWidth: 0, gap: spacing.xs },
  title: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  detail: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  button: { minHeight: 44, paddingHorizontal: spacing.sm, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: colors.canvas, borderRadius: radius.sm },
  actionText: { color: colors.purpleDark, fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.6 },
});
