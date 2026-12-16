import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/features/auth/auth-context';
import { disablePushForSession, enablePushForSession, getPushDeviceStatus, type PushDeviceStatus } from '@/features/account/push-service';
import { getSupabaseClient } from '@/lib/supabase';
import { isAllowedPushPath, pushPathForNotificationRoute } from '@/lib/push-routes';

import { loadUserPreferences, saveUserPreferences, type UserPreferences } from './account-service';
import { AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, AccountToggle, accountStyles } from './account-ui';

type NotificationRow = {
  id: string; category: 'training' | 'billing' | 'assessment' | 'account'; title: string;
  body: string; route: string; created_at: string; read_at: string | null;
};
type NotificationFilter = 'all' | 'unread' | 'read';

function errorText(error: unknown) { return error instanceof Error ? error.message : 'Não foi possível carregar os avisos.'; }

export function NotificationsScreen() {
  const { session, area } = useAuth();
  return <NotificationsContent key={`${area ?? 'public'}:${session?.user.id ?? 'signed-out'}`} />;
}

function NotificationsContent() {
  const { session } = useAuth();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [preferenceError, setPreferenceError] = useState('');
  const [preferenceNotice, setPreferenceNotice] = useState('');
  const [preferenceSaving, setPreferenceSaving] = useState(false);
  const [pushStatus, setPushStatus] = useState<PushDeviceStatus | 'checking'>('checking');
  const [pushSaving, setPushSaving] = useState(false);
  const [pushNotice, setPushNotice] = useState('');
  const [filter, setFilter] = useState<NotificationFilter>('all');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) throw new Error('Entre na sua conta para consultar avisos.');
    const { data, error: listError } = await client.from('notifications')
      .select('id,category,title,body,route,created_at,read_at')
      .order('created_at', { ascending: false }).limit(100);
    if (listError) throw listError;
    setItems((data ?? []) as NotificationRow[]);
    try {
      setPreferences(await loadUserPreferences(client, session.user.id));
      setPreferenceError('');
    } catch (preferenceLoadError) {
      setPreferences(null);
      setPreferenceError(errorText(preferenceLoadError));
    }
    setError('');
  }, [session?.user.id]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(errorText(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]));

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

  function changePreference(key: keyof UserPreferences, value: boolean) {
    setPreferences((current) => current ? { ...current, [key]: value } : current);
    setPreferenceNotice('');
  }

  async function savePreferences() {
    const client = getSupabaseClient();
    if (!client || !session?.user.id || !preferences) return;
    setPreferenceSaving(true); setPreferenceError(''); setPreferenceNotice('');
    try {
      await saveUserPreferences(client, session.user.id, preferences);
      setPreferenceNotice('Preferências salvas para esta conta.');
    } catch (saveError) { setPreferenceError(errorText(saveError)); }
    finally { setPreferenceSaving(false); }
  }

  async function open(item: NotificationRow) {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) return;
    setSavingId(item.id); setError('');
    try {
      if (!item.read_at) {
        const { error: updateError } = await client.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', item.id).eq('recipient_user_id', session.user.id).is('read_at', null);
        if (updateError) throw updateError;
        try { await reload(); }
        catch (loadError) { setError(`Aviso marcado como lido, mas a caixa não atualizou. ${errorText(loadError)}`); }
      }
      const destination = pushPathForNotificationRoute(item.route);
      if (isAllowedPushPath(destination)) router.push(destination as Href);
      else setError('Este aviso não tem um destino disponível.');
    } catch (openError) { setError(errorText(openError)); }
    finally { setSavingId(''); }
  }

  const visibleItems = items.filter((item) => filter === 'all' || (filter === 'unread' ? !item.read_at : Boolean(item.read_at)));

  return <AccountPage title="Avisos" subtitle="Eventos da conta com acesso ao destino correspondente.">
    {loading ? <AccountLoader label="Carregando avisos…" /> : null}
    <AccountMessage kind="error">{error}</AccountMessage>
    <AccountPanel title="Central de avisos">
      <View style={styles.filters}>
        <FilterChoice label="Todos" selected={filter === 'all'} onPress={() => setFilter('all')} />
        <FilterChoice label="Não lidos" selected={filter === 'unread'} onPress={() => setFilter('unread')} />
        <FilterChoice label="Lidos" selected={filter === 'read'} onPress={() => setFilter('read')} />
      </View>
      {!loading && items.length === 0 ? <Text style={accountStyles.muted}>Ainda não há avisos. Faturas e avaliações gerarão eventos quando forem registradas.</Text> : null}
      {!loading && items.length > 0 && visibleItems.length === 0 ? <Text style={accountStyles.muted}>Não há avisos neste filtro.</Text> : null}
      {!loading ? visibleItems.map((item) => <View key={item.id} style={styles.row}>
        <View style={styles.heading}>
          <Text style={accountStyles.strong}>{item.title}</Text>
          <Text style={accountStyles.muted}>{item.read_at ? 'Lido' : 'Não lido'} · {new Date(item.created_at).toLocaleString('pt-BR')}</Text>
        </View>
        <Text style={accountStyles.body}>{item.body}</Text>
        <AccountButton label={savingId === item.id ? 'Abrindo…' : 'Abrir destino'} secondary disabled={Boolean(savingId)} onPress={() => void open(item)} />
      </View>) : null}
    </AccountPanel>
    <AccountPanel title="Preferências desta conta">
      <AccountMessage kind="error">{preferenceError}</AccountMessage>
      <AccountMessage kind="success">{preferenceNotice}</AccountMessage>
      {!preferences ? <Text style={accountStyles.muted}>As preferências não estão disponíveis. Atualize os avisos para tentar novamente.</Text> : <>
        <AccountToggle label="Treinos e feedbacks" value={preferences.training_updates} onChange={(value) => changePreference('training_updates', value)} />
        <AccountToggle label="Faturas e pagamentos registrados" value={preferences.billing_updates} onChange={(value) => changePreference('billing_updates', value)} />
        <AccountToggle label="Novidades da consultoria" value={preferences.product_updates} onChange={(value) => changePreference('product_updates', value)} />
        <AccountToggle label="Avaliações e resultados" value={preferences.assessment_updates} onChange={(value) => changePreference('assessment_updates', value)} />
        <AccountButton label={preferenceSaving ? 'Salvando…' : 'Salvar preferências'} disabled={preferenceSaving || loading} onPress={() => void savePreferences()} />
      </>}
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
      {pushStatus === 'install-required' ? <Text style={accountStyles.muted}>No iPhone, instale a PWA pela Tela de Início e abra o app instalado para ativar os avisos.</Text> : null}
      {pushStatus === 'unsupported' ? <Text style={accountStyles.muted}>Este navegador ou contexto não oferece notificações push. Abra a PWA publicada em HTTPS e, no iPhone, instale-a pela Tela de Início.</Text> : null}
      <Text style={accountStyles.muted}>O push mostra uma mensagem genérica. Detalhes do aviso aparecem depois do login, dentro do app.</Text>
    </AccountPanel>
    <AccountButton label="Atualizar avisos" secondary disabled={loading || Boolean(savingId)} onPress={() => { setLoading(true); void reload().catch((loadError: unknown) => setError(errorText(loadError))).finally(() => setLoading(false)); }} />
  </AccountPage>;
}

function FilterChoice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.filter, selected && styles.filterSelected]}>
    <Text style={[styles.filterText, selected && styles.filterTextSelected]}>{label}</Text>
  </Pressable>;
}

const styles = {
  filters: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  filter: { minHeight: 38, justifyContent: 'center' as const, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: '#E8E6EA' },
  filterSelected: { borderColor: '#8402FF', backgroundColor: '#F1E9FA' },
  filterText: { color: '#68666B', fontSize: 12, fontWeight: '600' as const },
  filterTextSelected: { color: '#6500CB' },
  row: { gap: 8, borderTopWidth: 1, borderTopColor: '#E8E6EA', paddingTop: 12 },
  heading: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, flexWrap: 'wrap' as const, gap: 8 },
};
