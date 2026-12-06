import { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';

import { useAuth } from '@/features/auth/auth-context';
import { listMyTrainingSessionHistory, type TrainingSessionHistoryEntry } from '@/features/training/training-history-service';
import { getSupabaseClient } from '@/lib/supabase';
import { colors, radius, spacing } from '@/constants/theme';

import { AccountAction, AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';

type Range = '7' | '30' | 'all';

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

function loadValue(value: string) {
  const number = Number.parseFloat(value.trim().replace(',', '.'));
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function StudentProgressScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [sessions, setSessions] = useState<TrainingSessionHistoryEntry[]>([]);
  const [range, setRange] = useState<Range>('30');
  const [now, setNow] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !userId) throw new Error('Conecte sua conta para abrir a evolução.');
    setSessions(await listMyTrainingSessionHistory(client, userId));
    setError('');
  }, [userId]);

  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(reload).catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar a evolução.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  const visible = useMemo(() => {
    if (range === 'all') return sessions;
    if (now === null) return [];
    const cutoff = now - Number(range) * 24 * 60 * 60 * 1000;
    return sessions.filter((session) => new Date(session.ended_at).getTime() >= cutoff);
  }, [now, range, sessions]);

  const loadSeries = useMemo(() => {
    const values = new Map<string, number[]>();
    for (const session of [...visible].reverse()) {
      for (const set of session.training_session_sets) {
        const load = loadValue(set.actual_load);
        if (load === null) continue;
        const exerciseLoads = values.get(set.exercise_name) ?? [];
        exerciseLoads.push(load);
        values.set(set.exercise_name, exerciseLoads);
      }
    }
    return [...values.entries()].slice(0, 8).map(([name, loads]) => ({ name, loads, latest: loads[loads.length - 1] ?? 0, peak: Math.max(...loads) }));
  }, [visible]);

  const lastSevenDays = useMemo(() => {
    if (now === null) return [];
    const days: Array<{ key: string; label: string; count: number }> = [];
    for (let back = 6; back >= 0; back -= 1) {
      const day = new Date(now);
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - back);
      const key = day.toLocaleDateString('en-CA');
      const count = sessions.filter((entry) => new Date(entry.ended_at).toLocaleDateString('en-CA') === key).length;
      days.push({ key, label: day.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }), count });
    }
    return days;
  }, [now, sessions]);

  return (
    <AccountPage title="Evolução" subtitle="Histórico, frequência e cargas consideram sessões sincronizadas com sua conta.">
      {loading ? <AccountLoader label="Carregando sessões…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      {!loading && !error ? <>
        <AccountPanel title="Frequência nos últimos 7 dias">
          <View style={styles.week}>
            {lastSevenDays.map((day) => (
              <View key={day.key} style={styles.day}>
                <Text style={accountStyles.muted}>{day.label}</Text>
                <View accessibilityLabel={`${day.count} sessões em ${day.label}`} style={[styles.dayMarker, day.count > 0 && styles.dayActive]}>
                  <Text style={[styles.dayCount, day.count > 0 && styles.dayCountActive]}>{day.count || '·'}</Text>
                </View>
              </View>
            ))}
          </View>
        </AccountPanel>
        <AccountPanel title="Cargas registradas">
          <View style={styles.ranges}>
            {(['7', '30', 'all'] as const).map((value) => <RangeButton key={value} selected={range === value} label={value === 'all' ? 'Tudo' : `${value} dias`} onPress={() => setRange(value)} />)}
          </View>
          {loadSeries.length === 0 ? <Text style={accountStyles.muted}>As cargas numéricas registradas durante o treino formarão o histórico de cada exercício.</Text> : loadSeries.map((item) => (
            <View key={item.name} style={styles.loadRow}>
              <View style={styles.loadHeading}><Text style={accountStyles.body}>{item.name}</Text><Text style={accountStyles.muted}>Atual {item.latest}</Text></View>
              <View accessibilityLabel={`Carga atual ${item.latest}; maior carga registrada ${item.peak}`} style={styles.barTrack}><View style={[styles.barFill, { width: `${Math.max(8, (item.latest / Math.max(...loadSeries.map((series) => series.peak))) * 100)}%` }]} /></View>
              <Text style={styles.loadMeta}>Maior registro no período: {item.peak}</Text>
            </View>
          ))}
        </AccountPanel>
        <AccountPanel title="Sessões recentes">
          {visible.length === 0 ? <Text style={accountStyles.muted}>Nenhuma sessão aparece neste período. Uma sessão entra no histórico quando a sincronização termina.</Text> : visible.slice(0, 20).map((entry) => (
            <View key={entry.id} style={styles.session}>
              <View style={styles.loadHeading}>
                <Text style={accountStyles.strong}>{entry.title}</Text>
                <Text style={accountStyles.muted}>{formatDate(entry.ended_at)} · {entry.status === 'completed' ? 'Completo' : 'Parcial'}</Text>
              </View>
              {entry.effort_score ? <Text style={accountStyles.muted}>Esforço percebido: {entry.effort_score}/8</Text> : null}
              {entry.student_note ? <Text style={accountStyles.body}>Seu feedback: {entry.student_note}</Text> : null}
              {entry.coach_response ? <Text style={styles.coachReply}>Resposta da Sâmera: {entry.coach_response}</Text> : null}
            </View>
          ))}
        </AccountPanel>
      </> : null}
      <AccountAction label="Abrir treinos" detail="Continuar a rotina publicada" onPress={() => router.push('/(student)/training')} />
      {!loading ? <AccountButton label="Atualizar evolução" secondary onPress={() => void reload().catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : 'Não foi possível atualizar.'))} /> : null}
    </AccountPage>
  );
}

function RangeButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Text accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.range, selected && styles.rangeSelected]}>{label}</Text>;
}

const styles = {
  week: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, gap: spacing.xs },
  day: { alignItems: 'center' as const, gap: spacing.xs },
  dayMarker: { width: 34, height: 34, alignItems: 'center' as const, justifyContent: 'center' as const, borderRadius: radius.pill, backgroundColor: '#F2F0F3' },
  dayActive: { backgroundColor: colors.purple },
  dayCount: { color: colors.muted, fontSize: 12, fontWeight: '700' as const },
  dayCountActive: { color: colors.surface },
  ranges: { flexDirection: 'row' as const, gap: spacing.xs },
  range: { overflow: 'hidden' as const, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.line, color: colors.muted, fontSize: 12, fontWeight: '600' as const },
  rangeSelected: { borderColor: colors.purple, backgroundColor: '#F1E9FA', color: colors.purpleDark },
  loadRow: { gap: 5, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.sm },
  loadHeading: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, gap: spacing.sm },
  barTrack: { height: 10, overflow: 'hidden' as const, borderRadius: radius.pill, backgroundColor: '#F2F0F3' },
  barFill: { height: '100%' as const, borderRadius: radius.pill, backgroundColor: colors.purple },
  loadMeta: { color: colors.muted, fontSize: 11 },
  session: { gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.md },
  coachReply: { color: colors.purpleDark, fontSize: 13, lineHeight: 19 },
};
