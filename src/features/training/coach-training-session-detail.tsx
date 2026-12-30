import { useCallback, useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { colors, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';

type Result = { id: string; student_id: string; status: string; started_at: string; ended_at: string;
  duration_seconds: number; paused_seconds: number; effort_score: number | null; student_note: string;
  payload: { title?: string; sets?: Array<{ exerciseName: string; setNumber: number; actualLoad: string; actualReps: string; completed: boolean }> } };
type Start = { closed_at: string | null; session_id: string; student_id: string; version_id: string; started_at: string };
const formatTime = (date: string) => new Date(date).toLocaleString('pt-BR');
const minutes = (seconds: number) => `${Math.floor(seconds / 60)} min ${seconds % 60} s`;

export function CoachTrainingSessionDetail() {
  const { sessionId, studentId } = useLocalSearchParams<{ sessionId?: string; studentId?: string }>();
  const { session } = useAuth();
  const [results, setResults] = useState<Result[]>([]);
  const [starts, setStarts] = useState<Start[]>([]);
  const [names, setNames] = useState<Record<string,string>>({});
  const [titles, setTitles] = useState<Record<string,string>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      const client = getSupabaseClient();
      if (!client || !session?.user.id || (!sessionId && !studentId)) throw new Error('Sessão indisponível.');
      const ws = await getCoachWorkspaceId(client, session.user.id);
      let resultQuery = client.from('training_sessions').select('id,student_id,status,started_at,ended_at,duration_seconds,paused_seconds,effort_score,student_note,payload').eq('workspace_id',ws);
      let startQuery = client.from('training_session_starts').select('session_id,student_id,version_id,started_at,closed_at').eq('workspace_id',ws);
      if (sessionId) { resultQuery = resultQuery.eq('id',sessionId); startQuery = startQuery.eq('session_id',sessionId); }
      if (studentId) { resultQuery = resultQuery.eq('student_id',studentId); startQuery = startQuery.eq('student_id',studentId); }
      const [r,s] = await Promise.all([resultQuery.order('ended_at',{ascending:false}).limit(100), startQuery.order('started_at',{ascending:false}).limit(100)]);
      if (r.error || s.error) throw new Error(r.error?.message ?? s.error?.message);
      const rows = (r.data ?? []) as unknown as Result[]; const begun = (s.data ?? []) as unknown as Start[];
      const ids = [...new Set([...rows.map(x=>x.student_id),...begun.map(x=>x.student_id)])];
      const versions = [...new Set(begun.map(x=>x.version_id))];
      const [students, v] = await Promise.all([
        ids.length ? client.from('students').select('id,full_name').eq('workspace_id',ws).in('id',ids) : Promise.resolve({ data: [], error: null }),
        versions.length ? client.from('training_routine_versions').select('id,title').eq('workspace_id',ws).in('id',versions) : Promise.resolve({ data: [], error: null }),
      ]);
      if (students.error || v.error) throw new Error(students.error?.message ?? v.error?.message);
      if (active) {
        setResults(rows); setStarts(begun);
        setNames(Object.fromEntries((students.data ?? []).map((x)=>[x.id,x.full_name])));
        setTitles(Object.fromEntries((v.data ?? []).map((x)=>[x.id,x.title])));
        setError(''); setLoading(false);
      }
    })().catch((e: unknown) => { if (active) { setError(e instanceof Error ? e.message : 'Falha ao carregar sessão.'); setLoading(false); } });
    return () => { active = false; };
  }, [session?.user.id, sessionId, studentId]));
  async function closeStart(id: string) {
    const client = getSupabaseClient();
    if (!client || closing) return;
    setClosing(true);
    try {
      const { error: closeError } = await client.rpc('close_training_session_start', { target_session: id });
      if (closeError) throw closeError;
      setStarts(current => current.map(item => item.session_id === id ? { ...item, closed_at: new Date().toISOString() } : item));
      setConfirmClose(null);
      setError('');
    } catch { setError('Não foi possível encerrar. Confira sua permissão e o estado da sessão.'); }
    finally { setClosing(false); }
  }
  const completed = new Set(results.map(r=>r.id));
  return <SafeAreaView style={styles.page}><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.title}>{sessionId ? 'Detalhe da sessão' : 'Histórico de sessões'}</Text>
    {loading ? <Text>Carregando…</Text> : null}
    {error ? <Text accessibilityRole="alert">{error}</Text> : null}
    {starts.filter(s=>!completed.has(s.session_id)).map(s=><View key={s.session_id} style={styles.card}>
      <Text style={styles.heading}>{names[s.student_id]} · {titles[s.version_id]}</Text>
      <Text>{s.closed_at ? 'Encerrado pela consultoria' : 'Em andamento'} · {formatTime(s.started_at)}</Text>
      {!s.closed_at && sessionId ? (confirmClose === s.session_id ? <>
        <Text>Encerrar este início impede o envio posterior do treino. Confira com a aluna antes de confirmar.</Text>
        <Pressable accessibilityRole="button" disabled={closing} onPress={() => void closeStart(s.session_id)}><Text style={styles.link}>Confirmar encerramento</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => setConfirmClose(null)}><Text style={styles.link}>Cancelar</Text></Pressable>
      </> : <Pressable accessibilityRole="button" onPress={() => setConfirmClose(s.session_id)}><Text style={styles.link}>Encerrar início pendente</Text></Pressable>) : null}
      {!sessionId ? <Pressable accessibilityRole="button" onPress={()=>router.push({pathname:'/training-session-detail',params:{sessionId:s.session_id}} as unknown as Href)}><Text style={styles.link}>Abrir detalhe</Text></Pressable> : null}
    </View>)}
    {results.map(r=><View key={r.id} style={styles.card}>
      <Text style={styles.heading}>{names[r.student_id]} · {r.payload?.title ?? 'Treino'}</Text>
      <Text>{r.status === 'completed' ? 'Concluído' : 'Parcial'} · {formatTime(r.started_at)} até {formatTime(r.ended_at)}</Text>
      <Text>Tempo ativo {minutes(r.duration_seconds)} · Pausas {minutes(r.paused_seconds)}</Text>
      <Text>Esforço: {r.effort_score ?? 'Não registrado'}</Text>
      <Text>Comentário: {r.student_note || 'Não registrado'}</Text>
      {sessionId ? (r.payload?.sets ?? []).map((s,i)=><Text key={i}>{s.exerciseName} · série {s.setNumber} · {s.completed ? 'Concluída' : 'Pendente'} · carga {s.actualLoad || 'não registrada'} · repetições {s.actualReps || 'não registradas'}</Text>) :
        <Pressable accessibilityRole="button" onPress={()=>router.push({pathname:'/training-session-detail',params:{sessionId:r.id}} as unknown as Href)}><Text style={styles.link}>Abrir detalhe</Text></Pressable>}
    </View>)}
    {!loading && !error && !results.length && !starts.length ? <Text>Nenhuma sessão encontrada.</Text> : null}
  </ScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({
  page:{flex:1,backgroundColor:colors.canvas}, content:{width:'100%',maxWidth:640,alignSelf:'center',padding:spacing.lg,gap:spacing.md},
  title:{fontSize:26,fontWeight:'700',color:colors.ink}, heading:{fontSize:17,fontWeight:'700',color:colors.ink},
  card:{backgroundColor:colors.surface,borderColor:colors.line,borderWidth:1,borderRadius:radius.md,padding:spacing.md,gap:spacing.sm},
  link:{color:colors.purpleDark,fontWeight:'700',paddingVertical:12},
});
