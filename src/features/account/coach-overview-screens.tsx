import { useCallback, useEffect, useState } from 'react';
import { AppState, Image, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { listCoachTrainingFeedback } from '@/features/training/training-history-service';
import { getSupabaseClient } from '@/lib/supabase';
import { useAuth } from '@/features/auth/auth-context';

import { listInvoices, loadMyAvatarUrl, loadMyProfile } from './account-service';
import { AccountAction, AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível atualizar este painel.';
}

export function CoachDashboardScreen() {
  const { session } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeStudents, setActiveStudents] = useState(0);
  const [openInvoices, setOpenInvoices] = useState(0);
  const [newFeedback, setNewFeedback] = useState(0);

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) throw new Error('A conexão da consultoria ainda não está pronta.');
    const workspaceId = await getCoachWorkspaceId(client, session.user.id);
    const [students, invoices, feedback] = await Promise.all([
      client.from('students').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId).eq('status', 'active'),
      listInvoices(client, workspaceId),
      listCoachTrainingFeedback(client, session.user.id, 'new'),
    ]);
    if (students.error) throw students.error;
    setActiveStudents(students.count ?? 0);
    setOpenInvoices(invoices.filter((invoice) => invoice.status === 'open').length);
    setNewFeedback(feedback.length);
    setError('');
  }, [session?.user.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(errorText(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function refresh() {
    setLoading(true);
    try { await reload(); } catch (loadError) { setError(errorText(loadError)); }
    finally { setLoading(false); }
  }

  return (
    <AccountPage title="Painel da consultoria" subtitle="Acompanhe alunos, cobranças e retornos que aguardam sua atenção.">
      {loading ? <AccountLoader label="Atualizando dados da consultoria…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      {!loading && !error ? (
        <AccountPanel title="Resumo atual">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Summary label="Alunos ativos" value={String(activeStudents)} onPress={() => router.push('/(coach)/students')} />
            <Summary label="Faturas abertas" value={String(openInvoices)} onPress={() => router.push('/finance')} />
            <Summary label="Feedbacks novos" value={String(newFeedback)} onPress={() => router.push('/(coach)/feedbacks')} />
          </View>
        </AccountPanel>
      ) : null}
      <AccountPanel title="Atalhos">
        <AccountAction label="Convidar aluno" detail="Criar um convite e acompanhar o aceite" onPress={() => router.push('/invite-student')} />
        <AccountAction label="Abrir biblioteca" detail="Consultar exercícios e prescrever uma rotina" onPress={() => router.push('/(coach)/library')} />
        <AccountAction label="Ver feedbacks" detail="Responder ou resolver retornos de treino" onPress={() => router.push('/(coach)/feedbacks')} />
        <AccountAction label="Financeiro" detail="Emitir fatura e registrar baixas manuais" onPress={() => router.push('/finance')} />
      </AccountPanel>
      <AccountButton label="Atualizar painel" secondary onPress={() => void refresh()} disabled={loading} />
    </AccountPage>
  );
}

function Summary({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flexGrow: 1, flexBasis: 140, minHeight: 94, justifyContent: 'space-between', padding: 14, borderRadius: 14, borderWidth: 1, borderColor: '#E8E6EA', backgroundColor: '#FFFFFF' }}>
      <Text style={accountStyles.muted}>{label}</Text>
      <Text style={{ color: '#09090B', fontSize: 26, fontWeight: '700' }}>{value}</Text>
    </Pressable>
  );
}

export function CoachMoreScreen() {
  return (
    <AccountPage title="Mais" subtitle="Ajuste os dados da consultoria e acesse as ferramentas de acompanhamento.">
      <AccountPanel title="Consultoria">
        <AccountAction label="Configurações" detail="Nome, apresentação, contato e fuso horário" onPress={() => router.push('/coach-settings')} />
        <AccountAction label="Equipe e permissões" detail="Membros, acesso e revogação" onPress={() => router.push('/team')} />
        <AccountAction label="Financeiro" detail="Planos, faturas e baixas manuais" onPress={() => router.push('/finance')} />
      </AccountPanel>
      <AccountPanel title="Acompanhamento">
        <AccountAction label="Avaliações" detail="Solicitações e resultados dos alunos" onPress={() => router.push('/assessments')} />
        <AccountAction label="Arquivos" detail="Documentos da consultoria e dos alunos" onPress={() => router.push('/files')} />
        <AccountAction label="Avisos" detail="Eventos recentes e preferências" onPress={() => router.push('/notifications')} />
      </AccountPanel>
      <AccountPanel title="Conta">
        <AccountAction label="Ajuda" detail="Instruções e contato da consultoria" onPress={() => router.push('/help')} />
        <AccountAction label="Privacidade e conta" detail="Pedidos de exclusão e informações de dados" onPress={() => router.push('/privacy')} />
      </AccountPanel>
    </AccountPage>
  );
}

export function StudentHomeScreen() {
  const { session } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [routineCount, setRoutineCount] = useState(0);
  const [sessionsThisWeek, setSessionsThisWeek] = useState(0);
  const [todayTitles, setTodayTitles] = useState<string[]>([]);
  const [openSession, setOpenSession] = useState(false);

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) throw new Error('A conexão do seu treino ainda não está pronta.');
    const { getMyTrainingPlan } = await import('@/features/training/training-service');
    const { routinesForToday } = await import('@/features/training/training-schedule');
    const { openTrainingSessionStorage } = await import('@/features/training/training-session-sqlite');
    const { countSessionsInLastDays, listMyTrainingSessionHistory } = await import('@/features/training/training-history-service');
    const [plan, history] = await Promise.all([
      getMyTrainingPlan(client),
      listMyTrainingSessionHistory(client, session.user.id),
    ]);
    const routines = Array.isArray(plan) ? plan : [];
    setRoutineCount(routines.length);
    setTodayTitles(routinesForToday(routines).map((r) => r.title));
    try {
      const storage = await openTrainingSessionStorage();
      const recovered = await storage.loadRecoverable(session.user.id);
      setOpenSession(Boolean(recovered && ['active','paused'].includes(recovered.draft.status)));
    } catch { setOpenSession(false); }
    setSessionsThisWeek(countSessionsInLastDays(history));
    setError('');
  }, [session?.user.id]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(errorText(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reload().catch((e: unknown) => { if (active) setError(errorText(e)); });
    });
    return () => { active = false; subscription.remove(); };
  }, [reload]));

  return (
    <AccountPage title="Hoje" subtitle="Seu treino atual e a frequência vêm das sessões gravadas na sua conta.">
      {loading ? <AccountLoader label="Carregando seu treino…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      {!loading && !error ? (
        <AccountPanel title="Treinos de hoje">
          <Text style={accountStyles.body}>{todayTitles.length ? todayTitles.join(' · ') : routineCount ? 'Nenhum treino marcado para hoje.' : 'Sua personal ainda não publicou uma rotina.'}</Text>
          {openSession ? <AccountButton label="Retomar sessão em andamento" onPress={() => router.push('/(student)/training')} /> : null}
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
            <Text style={accountStyles.strong}>{routineCount} {routineCount === 1 ? 'rotina ativa' : 'rotinas ativas'}</Text>
            <Text style={accountStyles.strong}>{sessionsThisWeek} {sessionsThisWeek === 1 ? 'sessão em 7 dias' : 'sessões em 7 dias'}</Text>
          </View>
          <AccountButton label="Abrir treinos" onPress={() => router.push('/(student)/training')} />
        </AccountPanel>
      ) : null}
      <AccountPanel title="Acompanhar evolução">
        <AccountAction label="Histórico e frequência" detail="Ver sessões sincronizadas e respostas" onPress={() => router.push('/(student)/progress')} />
        <AccountAction label="Falar com a Sâmera" detail="Abrir o canal de suporte da consultoria" onPress={() => router.push('/help')} />
      </AccountPanel>
    </AccountPage>
  );
}

export function StudentProfileScreen() {
  const { session } = useAuth();
  return <StudentProfileContent key={session?.user.id ?? 'signed-out'} />;
}

function StudentProfileContent() {
  const { session, signOut } = useAuth();
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError('');
    const client = getSupabaseClient();
    if (!client || !session?.user.id) { setLoading(false); return () => { active = false; }; }
    void loadMyProfile(client, session.user.id)
      .then(async (profile) => {
        const signedUrl = await loadMyAvatarUrl(client, profile.avatar_path);
        if (active) { setName(profile.full_name ?? ''); setAvatarUrl(signedUrl); }
      })
      .catch((loadError: unknown) => { if (active) setError(errorText(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session?.user.id]));

  async function exit() {
    setSigningOut(true);
    setError('');
    try { await signOut(); router.replace('/'); }
    catch (signOutError) { setError(errorText(signOutError)); }
    finally { setSigningOut(false); }
  }

  return (
    <AccountPage title="Perfil" subtitle="Seus dados e os serviços da consultoria vinculada à sua conta.">
      <AccountMessage kind="error">{error}</AccountMessage>
      <AccountPanel title={loading ? 'Carregando perfil…' : name || 'Dados pessoais'}>
        {avatarUrl ? <Image accessibilityLabel="Foto do perfil" source={{ uri: avatarUrl }} style={{ width: 64, height: 64, borderRadius: 32 }} /> : <View accessibilityLabel="Imagem padrão do perfil" style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EFEAF4' }}><Text style={accountStyles.strong}>{name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'A'}</Text></View>}
        <Text style={accountStyles.muted}>{session?.user.email ?? ''}</Text>
        <AccountAction label="Dados pessoais e configurações" detail="Nome, telefone, e-mail, senha e avisos" onPress={() => router.push('/student-settings')} />
        <AccountAction label="Ficha inicial" detail="Completar ou editar suas informações de treino" onPress={() => router.push('/student-intake')} />
        <AccountAction label="Faturas" detail="Consultar cobranças e baixas registradas" onPress={() => router.push('/student-invoices')} />
      </AccountPanel>
      <AccountPanel title="Acompanhamento">
        <AccountAction label="Avaliações" detail="Responder solicitações da consultoria" onPress={() => router.push('/assessments')} />
        <AccountAction label="Arquivos" detail="Acessar documentos compartilhados" onPress={() => router.push('/files')} />
        <AccountAction label="Avisos" detail="Consultar eventos da sua conta" onPress={() => router.push('/notifications')} />
      </AccountPanel>
      <AccountPanel title="Ajuda e privacidade">
        <AccountAction label="Falar com a Sâmera" detail="Contato sem dados de saúde ou cobrança na mensagem" onPress={() => router.push('/help')} />
        <AccountAction label="Privacidade e conta" detail="Consultar informações e pedir exclusão" onPress={() => router.push('/privacy')} />
      </AccountPanel>
      <AccountButton label={signingOut ? 'Saindo…' : 'Sair da conta'} secondary disabled={signingOut} onPress={() => void exit()} />
    </AccountPage>
  );
}
