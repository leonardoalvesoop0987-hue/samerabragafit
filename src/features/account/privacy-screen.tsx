import { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useAuth } from '@/features/auth/auth-context';
import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';
import { colors, spacing } from '@/constants/theme';

import {
  loadMyDeletionRequests,
  listWorkspaceDeletionRequests,
  requestMyAccountDeletion,
  resolveDeletionRequest,
  type DeletionRequest,
} from './account-service';
import { AccountAction, AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível atualizar o pedido.';
}

function requestStatus(status: DeletionRequest['status']) {
  if (status === 'pending') return 'Recebido, aguardando análise';
  if (status === 'in_review') return 'Em análise';
  if (status === 'approved') return 'Aprovado, aguardando execução';
  if (status === 'rejected') return 'Encerrado pela consultoria';
  return 'Concluído';
}

export function PrivacyScreen() {
  const { session, area } = useAuth();
  const [requests, setRequests] = useState<DeletionRequest[]>([]);
  const [canManagePrivacy, setCanManagePrivacy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) {
      setRequests([]);
      return;
    }
    if (area === 'coach') {
      const nextWorkspaceId = await getCoachWorkspaceId(client, session.user.id);
      const { data: permitted, error: permissionError } = await client.rpc('has_workspace_permission', {
        target_workspace: nextWorkspaceId,
        target_permission: 'privacy.manage',
      });
      if (permissionError) throw permissionError;
      setCanManagePrivacy(Boolean(permitted));
      if (!permitted) { setRequests([]); return; }
      setRequests(await listWorkspaceDeletionRequests(client, nextWorkspaceId));
    } else if (area === 'student') {
      setCanManagePrivacy(false);
      setRequests(await loadMyDeletionRequests(client, session.user.id));
    } else {
      setCanManagePrivacy(false);
      setRequests([]);
    }
  }, [area, session?.user.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(errorMessage(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  function confirmDeletionRequest() {
    Alert.alert(
      'Enviar pedido de exclusão?',
      'A consultoria receberá o pedido para análise. Registros sujeitos a obrigações de retenção podem precisar ser preservados.',
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Enviar pedido', style: 'destructive', onPress: () => void submitRequest() },
      ],
    );
  }

  async function submitRequest() {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await requestMyAccountDeletion(client);
      await reload();
      setNotice('Pedido registrado. A consultoria poderá consultar o andamento nesta área.');
    } catch (requestError) { setError(errorMessage(requestError)); }
    finally { setSaving(false); }
  }

  async function updateRequest(requestId: string, status: 'in_review' | 'approved' | 'rejected') {
    const client = getSupabaseClient();
    if (!client || !session?.user.id || !canManagePrivacy) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await resolveDeletionRequest(client, requestId, status);
      await reload();
      setNotice('O andamento do pedido foi atualizado.');
    } catch (updateError) { setError(errorMessage(updateError)); }
    finally { setSaving(false); }
  }

  return (
    <AccountPage title="Privacidade e conta" subtitle="Consulte os dados ligados à conta e acompanhe solicitações.">
      {loading ? <AccountLoader label="Carregando pedidos…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      <AccountMessage kind="success">{notice}</AccountMessage>
      <AccountPanel title="Aviso resumido">
        <Text style={accountStyles.body}>A conta pode registrar dados de acesso e perfil, vínculo com a consultoria, treinos, feedbacks e faturas.</Text>
        <Text style={accountStyles.body}>A ficha inicial é opcional. Você pode corrigir ou limpar suas respostas em Perfil → Ficha inicial. A consultoria deve informar a finalidade, o prazo de retenção e a base legal antes de habilitar a coleta.</Text>
        <Text style={accountStyles.muted}>O pedido de exclusão inicia uma análise. A consultoria deve confirmar o que pode ser apagado e o que precisa permanecer por obrigação de retenção. A política completa ainda precisa ser publicada pela titular da consultoria.</Text>
        <AccountAction label="Falar com a consultoria" detail="Perguntar sobre uso, retenção ou acesso aos dados" onPress={() => router.push('/help')} />
      </AccountPanel>

      {area === 'student' ? <AccountPanel title="Meus pedidos de exclusão">
        {requests.length === 0 ? <Text style={accountStyles.muted}>Você ainda não enviou um pedido.</Text> : requests.map((request) => (
          <View key={request.id} style={styles.requestRow}>
            <Text style={accountStyles.strong}>{requestStatus(request.status)}</Text>
            <Text style={accountStyles.muted}>Enviado em {new Date(request.created_at).toLocaleDateString('pt-BR')}</Text>
          </View>
        ))}
        <AccountButton label={saving ? 'Enviando…' : requests.some((request) => ['pending', 'in_review', 'approved'].includes(request.status)) ? 'Pedido já registrado' : 'Solicitar exclusão da conta'} secondary disabled={saving || requests.some((request) => ['pending', 'in_review', 'approved'].includes(request.status))} onPress={confirmDeletionRequest} />
      </AccountPanel> : null}

      {area === 'coach' && canManagePrivacy ? <AccountPanel title="Pedidos dos alunos">
        {requests.length === 0 ? <Text style={accountStyles.muted}>Não há pedidos de exclusão para este espaço.</Text> : requests.map((request) => (
          <View key={request.id} style={styles.requestRow}>
            <Text style={accountStyles.strong}>{requestStatus(request.status)}</Text>
            <Text style={accountStyles.muted}>Pedido recebido em {new Date(request.created_at).toLocaleDateString('pt-BR')}</Text>
            <Text style={accountStyles.muted}>Referência {request.id.slice(0, 8)}</Text>
            {request.status === 'pending' ? <AccountButton label="Iniciar análise" secondary disabled={saving} onPress={() => void updateRequest(request.id, 'in_review')} /> : null}
            {request.status === 'in_review' ? <View style={styles.actions}>
              <AccountButton label="Aprovar" secondary disabled={saving} onPress={() => void updateRequest(request.id, 'approved')} />
              <AccountButton label="Encerrar" secondary disabled={saving} onPress={() => void updateRequest(request.id, 'rejected')} />
            </View> : null}
            {request.status === 'approved' ? <Text style={accountStyles.muted}>A execução depende da revisão da política de retenção e da ação de exclusão autorizada.</Text> : null}
          </View>
        ))}
      </AccountPanel> : area === 'coach' ? <AccountMessage kind="muted">Seu papel não permite consultar ou atualizar pedidos de privacidade.</AccountMessage> : null}
      <AccountMessage kind="muted">O app ainda não marca uma exclusão como concluída sem remover os dados e arquivos conforme a política aprovada.</AccountMessage>
    </AccountPage>
  );
}

const styles = {
  requestRow: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.md },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
};
