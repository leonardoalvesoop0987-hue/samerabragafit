import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from '@/features/account/account-ui';
import { useAuth } from '@/features/auth/auth-context';
import { ProtectedArea } from '@/features/auth/protected-area';
import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';
import { equipmentOptions, experiences, goals, locations, optionLabel, type IntakeRow } from './intake-model';
import { loadStudentIntake } from './intake-service';

function Detail() {
  const { studentId } = useLocalSearchParams<{ studentId?: string }>();
  const { session } = useAuth();
  const [name, setName] = useState('');
  const [row, setRow] = useState<IntakeRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setRow(null); setName(''); setLoading(true); setError('');
    async function load() {
      const client = getSupabaseClient();
      if (!client || !session?.user.id || !studentId || !/^[0-9a-f-]{36}$/i.test(studentId)) throw new Error();
      const workspaceId = await getCoachWorkspaceId(client, session.user.id);
      const { data: owner, error: ownerError } = await client.from('workspaces').select('id')
        .eq('id', workspaceId).eq('owner_id', session.user.id).maybeSingle();
      if (ownerError || !owner) throw new Error();
      const result = await loadStudentIntake(client, studentId, workspaceId);
      if (active) { setName(result.name); setRow(result.row); }
    }
    void load().catch(() => { if (active) setError('Ficha indisponível para esta sessão. Confira o vínculo e a verificação em duas etapas.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session?.user.id, studentId]);

  const measurements = row ? [
    row.weight_kg != null ? `Peso: ${Number(row.weight_kg).toLocaleString('pt-BR')} kg` : '',
    row.height_cm != null ? `Altura: ${row.height_cm} cm` : '',
    row.age_years != null ? `Idade: ${row.age_years} anos, informada em ${new Date(row.age_recorded_at!).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })}` : '',
  ].filter(Boolean) : [];
  const routine = row ? [
    row.goal ? `Objetivo: ${optionLabel(goals, row.goal)}${row.goal_detail ? ` · ${row.goal_detail}` : ''}` : '',
    row.experience ? `Experiência: ${optionLabel(experiences, row.experience)}` : '',
    row.days_per_week != null ? `Dias por semana: ${row.days_per_week}` : '',
    row.minutes_per_session != null ? `Tempo por treino: ${row.minutes_per_session} min` : '',
    row.location ? `Local: ${optionLabel(locations, row.location)}` : '',
    row.equipment.length ? `Equipamentos: ${row.equipment.map((item) => optionLabel(equipmentOptions, item)).filter(Boolean).join(', ')}` : '',
    row.preferences ? `Preferências: ${row.preferences}` : '',
  ].filter(Boolean) : [];
  return <AccountPage title={name ? `Perfil de ${name}` : 'Perfil da aluna'} subtitle="Ficha inicial preenchida pela aluna.">
    {loading ? <AccountLoader /> : null}
    <AccountMessage kind="error">{error}</AccountMessage>
    {!loading && !error ? <AccountPanel title="Ficha inicial">
      {!row ? <Text style={accountStyles.muted}>A aluna ainda não preencheu a ficha inicial.</Text> : <>
        <Text style={accountStyles.muted}>Atualizada em {new Date(row.updated_at).toLocaleDateString('pt-BR')}</Text>
        {measurements.length ? <Text style={accountStyles.strong}>Medidas</Text> : null}
        {measurements.map((item) => <Text key={item} style={accountStyles.body}>{item}</Text>)}
        {routine.length ? <Text style={accountStyles.strong}>Rotina e preferências</Text> : null}
        {routine.map((item) => <Text key={item} style={accountStyles.body}>{item}</Text>)}
      </>}
    </AccountPanel> : null}
    <AccountButton label="Voltar para alunos" secondary onPress={() => router.replace('/(coach)/students')} />
  </AccountPage>;
}
export default function CoachIntakeDetail() {
  const { session } = useAuth();
  return <ProtectedArea expected="coach"><Detail key={session?.user.id ?? 'none'} /></ProtectedArea>;
}
