import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { useAuth } from '@/features/auth/auth-context';
import { disablePushForSession, enablePushForSession, getPushDeviceStatus, type PushDeviceStatus } from '@/features/account/push-service';
import { getSupabaseClient } from '@/lib/supabase';

import { AccountAction, AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';

type NotificationRow = {
  id: string; category: 'training' | 'billing' | 'assessment' | 'account'; title: string;
  body: string; route: string; created_at: string; read_at: string | null;
};

function errorText(error: unknown) { return error instanceof Error ? error.message : 'Não foi possível carregar os avisos.'; }

export function NotificationsScreen() {
  const { session, area } = useAuth();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [pushStatus, setPushStatus] = useState<PushDeviceStatus | 'checking'>('checking');
  const [pushSaving, setPushSaving] = useState(false);
  const [pushNotice, setPushNotice] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) throw new Error('Entre na sua conta para consultar avisos.');
    const { data, error: listError } = await client.from('notifications')
      .select('id,category,title,body,route,created_at,read_at')
      .order('created_at', { ascending: false }).limit(100);
    if (listError) throw listError;
    setItems((data ?? []) as NotificationRow[]);
    setError('');
  }, [session?.user.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(errorText(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  useEffect(() => {
    let active = true;
    void getPushDeviceStatus()
      .then((status) => { if (active) setPushStatus(status); })
      .catch(() => { if (active) setPushStatus('unsupported'); });
    return () => { active = false; };
  }, [session?.user.id]);

  async function activatePush() {
    if (!session?.access_token) { setError('Entre na sua conta para ativar notificações.'); return; }
    setPushSaving(true); setError(''); setPushNotice('');
    try {
      await enablePushForSession(session.access_token);
      setPushStatus('enabled');
      setPushNotice('Notificações ativadas neste aparelho.');
    } catch (pushError) {
      setError(errorText(pushError));
      setPushStatus(await getPushDeviceStatus().catch(() => 'unsupported'));
    } finally { setPushSaving(false); }
  }

  async function deactivatePush() {
    if (!session?.access_token) { setError('Entre na sua conta para alterar notificações.'); return; }
    setPushSaving(true); setError(''); setPushNotice('');
    try {
      const removedOnServer = await disablePushForSession(session.access_token);
      setPushStatus('disabled');
      setPushNotice(removedOnServer
        ? 'Notificações desativadas neste aparelho.'
        : 'Notificações desativadas neste aparelho. O registro do servidor pode permanecer até aceitar a remoção ou rejeitar uma tentativa de envio.');
    } catch (pushError) { setError(errorText(pushError)); }
    finally { setPushSaving(false); }
  }

  async function open(item: NotificationRow) {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) return;
    setSavingId(item.id); setError('');
    try {
      if (!item.read_at) {
        const { error: updateError } = await client.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', item.id).eq('recipient_user_id', session.user.id);
        if (updateError) throw updateError;
        await reload();
      }
      if (item.route === '/(student)/training') router.push('/(student)/training');
      else if (item.route === '/student-invoices') router.push('/student-invoices');
      else if (item.route === '/assessments') router.push('/assessments');
      else if (item.route === '/(coach)/feedbacks') router.push('/(coach)/feedbacks');
      else if (item.route === '/privacy') router.push('/privacy');
      else setError('Este aviso não tem um destino disponível.');
    } catch (openError) { setError(errorText(openError)); }
    finally { setSavingId(''); }
  }

  return <AccountPage title="Avisos" subtitle="Eventos da conta com acesso ao destino correspondente.">
    {loading ? <AccountLoader label="Carregando avisos…" /> : null}
    <AccountMessage kind="error">{error}</AccountMessage>
    <AccountPanel title="Central de avisos">
      {!loading && items.length === 0 ? <Text style={accountStyles.muted}>Ainda não há avisos. Faturas e avaliações gerarão eventos quando forem registradas.</Text> : null}
      {items.map((item) => <View key={item.id} style={styles.row}>
        <View style={styles.heading}>
          <Text style={accountStyles.strong}>{item.title}</Text>
          <Text style={accountStyles.muted}>{item.read_at ? 'Lido' : 'Não lido'} · {new Date(item.created_at).toLocaleString('pt-BR')}</Text>
        </View>
        <Text style={accountStyles.body}>{item.body}</Text>
        <AccountButton label={savingId === item.id ? 'Abrindo…' : 'Abrir destino'} secondary disabled={Boolean(savingId)} onPress={() => void open(item)} />
      </View>)}
    </AccountPanel>
    <AccountPanel title="Notificações neste aparelho">
      <AccountMessage kind="success">{pushNotice}</AccountMessage>
      {pushStatus === 'checking' ? <AccountLoader label="Conferindo este aparelho…" /> : null}
      {pushStatus === 'enabled' ? <>
        <Text style={accountStyles.body}>Este aparelho está inscrito para receber avisos genéricos da conta.</Text>
        <AccountButton label={pushSaving ? 'Desativando…' : 'Desativar notificações neste aparelho'} secondary disabled={pushSaving} onPress={() => void deactivatePush()} />
      </> : null}
      {pushStatus === 'disabled' ? <>
        <Text style={accountStyles.body}>Ative o envio para este aparelho. No iPhone, use a PWA instalada pela Tela de Início.</Text>
        <AccountButton label={pushSaving ? 'Ativando…' : 'Ativar notificações'} disabled={pushSaving} onPress={() => void activatePush()} />
      </> : null}
      {pushStatus === 'denied' ? <Text style={accountStyles.muted}>A permissão está bloqueada nas configurações do navegador. Altere a permissão do site e volte a esta tela.</Text> : null}
      {pushStatus === 'unsupported' ? <Text style={accountStyles.muted}>Este navegador ou contexto não oferece notificações push. Abra a PWA publicada em HTTPS e, no iPhone, instale-a pela Tela de Início.</Text> : null}
      <Text style={accountStyles.muted}>O push mostra uma mensagem genérica. Detalhes do aviso aparecem depois do login, dentro do app.</Text>
    </AccountPanel>
    <AccountAction label="Preferências de avisos" detail="Ative ou desative categorias da sua conta" onPress={() => router.push(area === 'coach' ? '/coach-settings' : '/student-settings')} />
    <AccountButton label="Atualizar avisos" secondary disabled={loading || Boolean(savingId)} onPress={() => { setLoading(true); void reload().catch((loadError: unknown) => setError(errorText(loadError))).finally(() => setLoading(false)); }} />
  </AccountPage>;
}

const styles = {
  row: { gap: 8, borderTopWidth: 1, borderTopColor: '#E8E6EA', paddingTop: 12 },
  heading: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, flexWrap: 'wrap' as const, gap: 8 },
};
