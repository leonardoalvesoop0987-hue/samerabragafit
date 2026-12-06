import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getSupabaseClient } from '@/lib/supabase';

import {
  listCoachTrainingFeedback,
  updateTrainingSessionFeedback,
  type TrainingFeedbackInboxEntry,
} from './training-history-service';

type Filter = 'new' | 'resolved';

function formatDate(value: string) {
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível concluir esta ação. Tente novamente.';
}

export function CoachFeedbackScreen() {
  const { session } = useAuth();
  const [filter, setFilter] = useState<Filter>('new');
  const [entries, setEntries] = useState<TrainingFeedbackInboxEntry[]>([]);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) {
      setEntries([]);
      setError('Conecte o ambiente Supabase para abrir os feedbacks.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const nextEntries = await listCoachTrainingFeedback(client, session.user.id, filter);
    setEntries(nextEntries);
    setResponses((current) => Object.fromEntries(nextEntries.map((entry) => [entry.id, current[entry.id] ?? entry.coach_response])));
  }, [filter, session?.user.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void reload()
      .catch((loadError: unknown) => { if (active) setError(errorMessage(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function refresh() {
    setNotice('');
    try {
      await reload();
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }

  async function save(entry: TrainingFeedbackInboxEntry, resolve: boolean) {
    const client = getSupabaseClient();
    if (!client) {
      setError('Conecte o ambiente Supabase para salvar a resposta.');
      return;
    }
    setSavingId(entry.id);
    setError('');
    setNotice('');
    try {
      await updateTrainingSessionFeedback(client, entry.id, responses[entry.id] ?? entry.coach_response, resolve);
      setNotice(resolve ? 'Feedback resolvido.' : 'Resposta salva.');
      await reload();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSavingId('');
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>ACOMPANHAMENTO</Text>
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.kicker}>Treinos dos alunos</Text>
            <Text style={styles.title}>Feedbacks</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.refresh}>
            <Text style={styles.refreshText}>Atualizar</Text>
          </Pressable>
        </View>
        <View style={styles.filters}>
          {(['new', 'resolved'] as const).map((status) => (
            <Pressable
              key={status}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === status }}
              onPress={() => { setNotice(''); setFilter(status); }}
              style={[styles.filter, filter === status && styles.filterSelected]}
            >
              <Text style={[styles.filterText, filter === status && styles.filterTextSelected]}>
                {status === 'new' ? 'Novos' : 'Resolvidos'}
              </Text>
            </Pressable>
          ))}
        </View>
        {loading ? <ActivityIndicator accessibilityLabel="Carregando feedbacks" color={colors.purple} style={styles.loader} /> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {!loading && !error && entries.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.cardTitle}>{filter === 'new' ? 'Nenhum feedback novo' : 'Nenhum feedback resolvido'}</Text>
            <Text style={styles.body}>Os comentários enviados no fechamento dos treinos aparecerão nesta caixa.</Text>
          </View>
        ) : null}
        {entries.map((entry) => (
          <View key={entry.id} style={styles.card}>
            <View style={styles.entryHeader}>
              <View style={styles.entryCopy}>
                <Text style={styles.cardTitle}>{entry.student_name}</Text>
                <Text style={styles.muted}>{formatDate(entry.ended_at)} · {entry.status === 'completed' ? 'Treino concluído' : 'Treino parcial'}</Text>
              </View>
              {entry.effort_score ? <Text style={styles.effort}>{entry.effort_score}/8</Text> : null}
            </View>
            <Text style={styles.studentNote}>{entry.student_note}</Text>
            <TextInput
              accessibilityLabel={`Resposta para ${entry.student_name}`}
              maxLength={2000}
              multiline
              onChangeText={(value) => setResponses((current) => ({ ...current, [entry.id]: value }))}
              placeholder="Escreva uma resposta para o aluno"
              placeholderTextColor={colors.muted}
              style={styles.replyInput}
              value={responses[entry.id] ?? entry.coach_response}
            />
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={savingId === entry.id} onPress={() => void save(entry, entry.feedback_status === 'resolved')} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>{savingId === entry.id ? 'Salvando…' : 'Salvar resposta'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={savingId === entry.id} onPress={() => void save(entry, filter === 'new')} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>{filter === 'new' ? 'Resolver' : 'Reabrir'}</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: spacing.lg },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  eyebrow: { color: colors.purpleDark, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  headerCopy: { flex: 1, gap: 4 },
  kicker: { color: colors.muted, fontSize: 13 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  refresh: { minHeight: 40, justifyContent: 'center', borderRadius: radius.sm, paddingHorizontal: spacing.md, backgroundColor: '#F1E9FA' },
  refreshText: { color: colors.purpleDark, fontSize: 13, fontWeight: '700' },
  filters: { flexDirection: 'row', gap: spacing.sm },
  filter: { minHeight: 42, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  filterSelected: { borderColor: colors.purple, backgroundColor: '#F7F0FF' },
  filterText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  filterTextSelected: { color: colors.purpleDark },
  loader: { padding: spacing.md },
  notice: { color: colors.success, fontSize: 14, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  emptyCard: { gap: spacing.xs, padding: spacing.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md },
  card: { gap: spacing.md, padding: spacing.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md },
  entryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  entryCopy: { flex: 1, gap: 4 },
  cardTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  effort: { color: colors.purpleDark, fontSize: 13, fontWeight: '700' },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  studentNote: { color: colors.ink, fontSize: 14, lineHeight: 21, padding: spacing.md, backgroundColor: '#F7F0FF', borderRadius: radius.sm },
  replyInput: { minHeight: 88, paddingHorizontal: spacing.md, paddingTop: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 14, textAlignVertical: 'top' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
  secondaryButton: { minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.sm, backgroundColor: '#F1E9FA' },
  secondaryButtonText: { color: colors.purpleDark, fontSize: 13, fontWeight: '700' },
  primaryButton: { minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.sm, backgroundColor: colors.purple },
  primaryButtonText: { color: colors.surface, fontSize: 13, fontWeight: '700' },
});
