import { useCallback, useState } from 'react';
import { Alert, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { colors, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';
import { listCoachTrainingRoutines, trainingAction, type CoachRoutine, type TrainingDraftRecord } from './training-service';
import { trainingDayLabels } from './training-schedule';

export function CoachStudentTrainingScreen() {
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  const { session } = useAuth();
  const [name, setName] = useState('');
  const [routines, setRoutines] = useState<CoachRoutine[]>([]);
  const [drafts, setDrafts] = useState<TrainingDraftRecord[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id || !studentId) return;
    const ws = await getCoachWorkspaceId(client, session.user.id);
    const [{ data, error: studentError }, result] = await Promise.all([
      client.from('students').select('full_name').eq('workspace_id', ws).eq('id', studentId).eq('status','active').single(),
      listCoachTrainingRoutines(client, ws, studentId),
    ]);
    if (studentError || !data) throw new Error('Aluno indisponível.');
    setName(data.full_name as string); setRoutines(result.routines); setDrafts(result.drafts); setError('');
  }, [session?.user.id, studentId]);
  useFocusEffect(useCallback(() => {
    void reload().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Falha ao carregar treinos.'));
  }, [reload]));

  function edit(routineId?: string, duplicate = false, draftId?: string) {
    router.push({ pathname: '/routine', params: { studentId, ...(routineId ? { routineId } : {}),
      ...(duplicate ? { duplicate: '1' } : {}), ...(draftId ? { draftId } : {}) } });
  }
  function archive(id: string) {
    const warning = drafts.some((draft) => draft.routine_id === id) ? ' O rascunho será preservado para revisão.' : '';
    const run = async () => {
      const client = getSupabaseClient(); if (!client) return;
      setBusy(true);
      try { await trainingAction(client, 'archive', { target_routine: id }); await reload(); }
      catch (e) { setError(e instanceof Error ? e.message : 'Falha ao arquivar.'); }
      finally { setBusy(false); }
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') { if (window.confirm('Arquivar esta ficha? O histórico será preservado.' + warning)) void run(); }
    else Alert.alert('Arquivar ficha?', 'O histórico será preservado.' + warning, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Arquivar', onPress: () => void run() }]);
  }
  const action = (label: string, fn: () => void) => <Pressable key={label} accessibilityRole="button" disabled={busy} onPress={fn} style={styles.button}><Text style={styles.action}>{label}</Text></Pressable>;
  return <SafeAreaView style={styles.page}><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.title}>Treinos de {name || 'aluno'}</Text>
    {action('Novo treino', () => edit())}
    {(['published','draft','archived'] as const).map((section) => <View key={section} style={styles.card}>
      <Text style={styles.heading}>{section === 'published' ? 'Vigentes' : section === 'draft' ? 'Rascunhos' : 'Arquivadas'}</Text>
      {section === 'draft' ? drafts.filter((d) => !d.routine_id).map((d) => <View key={d.id} style={styles.card}>
        <Text style={styles.heading}>{String(d.editor_data.title || 'Rascunho sem nome')}</Text>
        {action('Continuar edição', () => edit(undefined, false, d.id))}
      </View>) : routines.filter((r) => r.status === section).map((r) => {
        const version = r.training_routine_versions.find((v) => v.id === r.current_version_id);
        const draft = drafts.find((d) => d.routine_id === r.id);
        return <View key={r.id} style={styles.card}><Text style={styles.heading}>{r.title}</Text>
          <Text style={styles.text}>Versão {r.latest_version_number} · {r.published_at ? new Date(r.published_at).toLocaleDateString('pt-BR') : 'Sem data'}</Text>
          <Text style={styles.text}>{trainingDayLabels(version?.weekdays)}</Text>
          {draft ? <Text style={styles.text}>Edição em andamento</Text> : null}
          {action(draft ? 'Continuar edição' : section === 'archived' ? 'Revisar para reativar' : 'Editar', () => edit(r.id))}
          {action('Duplicar', () => edit(r.id, true))}
          {section === 'published' ? action('Arquivar', () => archive(r.id)) : null}
        </View>;
      })}
    </View>)}
    {action('Histórico de sessões', () => router.push({ pathname: '/training-session-detail', params: { studentId } } as unknown as Href))}
    {error ? <Text accessibilityRole="alert" style={styles.text}>{error}</Text> : null}
  </ScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  title: { color: colors.ink, fontSize: 26, fontWeight: '700' },
  heading: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  text: { color: colors.muted, fontSize: 14 },
  button: { minHeight: 44, justifyContent: 'center' },
  action: { color: colors.purpleDark, fontSize: 14, fontWeight: '700' },
});
