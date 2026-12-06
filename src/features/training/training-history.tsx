import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';

import { colors, radius, spacing } from '@/constants/theme';

import {
  countSessionsInLastDays,
  listMyTrainingSessionHistory,
  type TrainingSessionHistoryEntry,
} from './training-history-service';

type Props = {
  client: SupabaseClient | null;
  userId: string;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível carregar o histórico. Tente novamente.';
}

function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function summarizeSets(entry: TrainingSessionHistoryEntry) {
  const exercises = new Map<string, { sets: number; loads: string[] }>();
  for (const set of entry.training_session_sets) {
    const exercise = exercises.get(set.exercise_name) ?? { sets: 0, loads: [] };
    if (set.completed) exercise.sets += 1;
    if (set.actual_load.trim() && !exercise.loads.includes(set.actual_load.trim())) exercise.loads.push(set.actual_load.trim());
    exercises.set(set.exercise_name, exercise);
  }
  return [...exercises.entries()].map(([name, summary]) => ({ name, ...summary }));
}

export function StudentTrainingHistory({ client, userId }: Props) {
  const [sessions, setSessions] = useState<TrainingSessionHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!client || !userId) {
      return () => { active = false; };
    }

    void listMyTrainingSessionHistory(client, userId)
      .then((result) => { if (active) setSessions(result); })
      .catch((loadError: unknown) => { if (active) setError(errorMessage(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [client, userId]);

  const weeklyCount = countSessionsInLastDays(sessions);
  const unavailable = !client || !userId;

  return (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        <Text style={styles.title}>Histórico de treinos</Text>
        <Text style={styles.frequency}>{weeklyCount} nos últimos 7 dias</Text>
      </View>
      {loading && !unavailable ? <ActivityIndicator accessibilityLabel="Carregando histórico" color={colors.purple} /> : null}
      {unavailable ? <Text style={styles.muted}>O histórico ficará disponível quando a sessão estiver conectada.</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.muted}>{error}</Text> : null}
      {!loading && !error && !unavailable && sessions.length === 0 ? (
        <View style={styles.emptyCard}><Text style={styles.muted}>As sessões sincronizadas aparecerão aqui com duração, esforço e cargas realizadas.</Text></View>
      ) : null}
      {sessions.map((entry) => (
        <View key={entry.id} style={styles.card}>
          <View style={styles.headingRow}>
            <View style={styles.sessionHeading}>
              <Text style={styles.title}>{entry.title}</Text>
              <Text style={styles.muted}>{formatDate(entry.ended_at)} · {entry.status === 'completed' ? 'Concluído' : 'Parcial'}</Text>
            </View>
            <Text style={styles.duration}>{formatDuration(entry.duration_seconds)}</Text>
          </View>
          {entry.effort_score ? <Text style={styles.body}>Esforço percebido: {entry.effort_score}/8</Text> : null}
          {summarizeSets(entry).map((exercise) => (
            <Text key={exercise.name} style={styles.body}>
              {exercise.name}: {exercise.sets} séries concluídas{exercise.loads.length ? ` · cargas ${exercise.loads.join(', ')}` : ''}
            </Text>
          ))}
          {entry.student_note ? <Text style={styles.note}>Seu feedback: {entry.student_note}</Text> : null}
          {entry.coach_response ? <Text style={styles.reply}>Resposta da personal: {entry.coach_response}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  sessionHeading: { flex: 1, gap: 4 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  frequency: { color: colors.purpleDark, fontSize: 12, fontWeight: '700' },
  duration: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  card: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.md },
  emptyCard: { padding: spacing.md, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.md },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  body: { color: colors.ink, fontSize: 13, lineHeight: 19 },
  note: { color: colors.ink, fontSize: 13, lineHeight: 20, padding: spacing.sm, backgroundColor: '#F7F0FF', borderRadius: radius.sm },
  reply: { color: colors.purpleDark, fontSize: 13, lineHeight: 20, padding: spacing.sm, backgroundColor: '#F1E9FA', borderRadius: radius.sm },
});
