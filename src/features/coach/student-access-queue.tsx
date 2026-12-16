import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-context';
import { webInviteUrl } from '@/features/auth/invite-token';
import { sendStudentInviteEmail, studentInviteEmailEnabled, tokenFromInviteUrl } from '@/features/auth/student-invite-delivery';
import { getSupabaseClient } from '@/lib/supabase';
import { AccountButton, AccountMessage, AccountPanel, accountStyles } from '@/features/account/account-ui';
import { getCoachWorkspaceId, reissueStudentInvite } from './student-service';

type RequestRow = { id: string; full_name: string; email: string; status: string; created_at: string; expires_at: string; student_id: string | null };
export function StudentAccessQueue({ isOwner }: { isOwner: boolean }) {
  const { session } = useAuth();
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [workspace, setWorkspace] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [link, setLink] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) return;
    const id = await getCoachWorkspaceId(client, session.user.id);
    const [requests, settings] = await Promise.all([
      client.from('student_access_requests').select('id,full_name,email,status,created_at,expires_at,student_id').eq('workspace_id', id).order('created_at', { ascending: false }).limit(100),
      client.from('workspace_intake_settings').select('enabled').eq('workspace_id', id).maybeSingle(),
    ]);
    if (requests.error || settings.error) throw requests.error ?? settings.error;
    const now = Date.now();
    setWorkspace(id);
    setRows(((requests.data ?? []) as RequestRow[]).map((row) =>
      row.status === 'pending' && Date.parse(row.expires_at) <= now ? { ...row, status: 'expired' } : row));
    setEnabled(settings.data?.enabled === true);
  }, [session?.user.id]);
  useFocusEffect(useCallback(() => {
    let active = true;
    setError('');
    void reload().catch(() => { if (active) setError('Não foi possível carregar as solicitações. Confira a conexão e a permissão de gestão de alunos.'); });
    return () => { active = false; setRows([]); setLink(''); setNotice(''); setConfirm(false); };
  }, [reload]));

  function showLink(token: string) {
    const origin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://samera-braga-treinos.vercel.app';
    setLink(webInviteUrl(origin, token));
  }
  async function resolve(row: RequestRow, approve: boolean) {
    const client = getSupabaseClient();
    if (!client || busy) return;
    setBusy(true); setError(''); setLink(''); setNotice('');
    try {
      const { data, error: rpcError } = await client.rpc('resolve_student_access_request', { target_request: row.id, approve });
      if (rpcError) throw rpcError;
      const result = Array.isArray(data) ? data[0] : data;
      if (result?.token) showLink(result.token);
      setNotice(approve ? 'Solicitação aprovada. Compartilhe o convite individual com a pessoa identificada.' : 'Solicitação recusada.');
      await reload();
    } catch { setError('Não foi possível concluir. A solicitação pode ter expirado ou já ter sido resolvida. Atualize a lista.'); }
    finally { setBusy(false); }
  }
  async function reissue(row: RequestRow) {
    const client = getSupabaseClient();
    if (!client || !row.student_id || busy) return;
    setBusy(true); setError(''); setLink(''); setNotice('');
    try {
      const result = await reissueStudentInvite(client, row.student_id);
      showLink(result.token); setNotice('Novo convite criado. O link anterior foi revogado.');
    } catch { setError('Não foi possível reemitir o convite. Confira se o vínculo ainda está pendente.'); }
    finally { setBusy(false); }
  }
  async function setCollection(next: boolean) {
    const client = getSupabaseClient();
    if (!client || !workspace || busy) return;
    setBusy(true); setError('');
    try {
      const { error: rpcError } = await client.rpc('set_workspace_intake_enabled', { target_workspace: workspace, enabled: next });
      if (rpcError) throw rpcError;
      setEnabled(next); setConfirm(false);
      setNotice(next ? 'Coleta da ficha habilitada.' : 'Coleta desativada. As alunas ainda podem limpar suas fichas.');
    } catch { setError('Não foi possível alterar a coleta. Confira sua sessão e tente novamente.'); }
    finally { setBusy(false); }
  }
  return <>
    <AccountPanel title="Solicitações de acesso">
      <AccountMessage kind="error">{error}</AccountMessage>
      <AccountMessage kind="success">{notice}</AccountMessage>
      {link ? <View style={{ gap: spacing.sm }}>
        <Text style={accountStyles.muted}>Compartilhe o link apenas com a pessoa identificada.</Text>
        <Text selectable style={accountStyles.body}>{link}</Text>
        <AccountButton label="Copiar convite" onPress={() => { void Clipboard.setStringAsync(link).then((ok) => setNotice(ok ? 'Convite copiado.' : 'Selecione o endereço para copiar.')); }} />
        {studentInviteEmailEnabled ? <AccountButton label="Enviar convite por e-mail" secondary disabled={busy} onPress={() => {
          if (!session?.access_token) return;
          setBusy(true); setError('');
          void sendStudentInviteEmail(tokenFromInviteUrl(link), session.access_token)
            .then(() => setNotice('Convite enviado ao e-mail cadastrado.'))
            .catch(() => setError('Envio indisponível. Aguarde um minuto e tente novamente.'))
            .finally(() => setBusy(false));
        }} /> : null}
        <AccountButton label="Fechar link" secondary onPress={() => setLink('')} />
      </View> : null}
      {!rows.length ? <Text style={accountStyles.muted}>Nenhuma solicitação disponível.</Text> : rows.map((row) => {
        const pending = row.status === 'pending';
        const status = pending ? 'Pendente' : row.status === 'pending' || row.status === 'expired' ? 'Expirada' : row.status === 'approved' ? 'Aprovada' : 'Recusada';
        return <View key={row.id} style={{ gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.sm }}>
          <Text style={accountStyles.strong}>{row.full_name}</Text><Text style={accountStyles.muted}>{row.email} · {status}</Text>
          {pending ? <>
            <AccountButton label="Aprovar e gerar convite" disabled={busy} onPress={() => void resolve(row, true)} />
            <AccountButton label="Recusar solicitação" secondary disabled={busy} onPress={() => void resolve(row, false)} />
          </> : row.status === 'approved' && row.student_id ? <AccountButton label="Reemitir convite e revogar o anterior" secondary disabled={busy} onPress={() => void reissue(row)} /> : null}
        </View>;
      })}
      <AccountButton label="Atualizar solicitações" secondary disabled={busy} onPress={() => { setError(''); void reload().catch(() => setError('Não foi possível atualizar a lista.')); }} />
    </AccountPanel>
    {isOwner ? <AccountPanel title="Coleta da ficha inicial">
      <Text style={accountStyles.body}>Estado atual: {enabled ? 'habilitada' : 'desativada'}. A ficha é opcional para cada aluna.</Text>
      {confirm ? <>
        <Text style={accountStyles.body}>Confirme que a consultoria definiu a finalidade, a base legal, o prazo de retenção e o aviso de privacidade. Esta versão atende apenas adultos. Se houver menores, estabeleça o procedimento de responsável antes de habilitar.</Text>
        <AccountButton label="Confirmar condições e habilitar" disabled={busy} onPress={() => void setCollection(true)} />
        <AccountButton label="Cancelar" secondary onPress={() => setConfirm(false)} />
      </> : <AccountButton label={enabled ? 'Desativar coleta' : 'Revisar condições para habilitar'} secondary disabled={busy} onPress={() => enabled ? void setCollection(false) : setConfirm(true)} />}
    </AccountPanel> : null}
  </>;
}
