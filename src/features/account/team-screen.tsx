import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Share, Text, View } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';

import { useAuth } from '@/features/auth/auth-context';
import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { getSupabaseClient } from '@/lib/supabase';

import { AccountButton, AccountField, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';

const permissionOptions = [
  ['team.read', 'Consultar equipe'], ['students.read', 'Consultar alunos'], ['students.manage', 'Gerenciar alunos'],
  ['exercises.read', 'Consultar exercícios'], ['exercises.manage', 'Gerenciar exercícios'],
  ['routines.manage', 'Gerenciar rotinas'], ['sessions.read', 'Consultar sessões'],
  ['sessions.manage', 'Gerenciar sessões e feedback'], ['billing.read', 'Consultar faturas'],
  ['billing.manage', 'Gerenciar faturas'], ['privacy.manage', 'Analisar pedidos de privacidade'],
  ['audit.read', 'Consultar auditoria'],
] as const;
type Permission = 'workspace.read' | typeof permissionOptions[number][0];
type Member = {
  workspace_id: string; user_id: string; role: 'coach' | 'assistant'; permissions: string[];
  status: 'active' | 'revoked'; created_at: string; revoked_at: string | null;
  profiles: { full_name: string | null } | { full_name: string | null }[] | null;
};
type Invite = { id: string; email: string; role: 'coach' | 'assistant'; expires_at: string; accepted_at: string | null; revoked_at: string | null };

function messageFor(error: unknown) { return error instanceof Error ? error.message : 'Não foi possível atualizar a equipe.'; }

function makeInviteToken() {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) throw new Error('Este dispositivo não oferece geração segura de convites.');
  const bytes = cryptoApi.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function listTeam(client: SupabaseClient, workspaceId: string) {
  const [members, invites] = await Promise.all([
    client.from('staff_memberships').select('workspace_id,user_id,role,permissions,status,created_at,revoked_at,profiles(full_name)')
      .eq('workspace_id', workspaceId).order('created_at', { ascending: true }),
    client.from('staff_invites').select('id,email,role,expires_at,accepted_at,revoked_at')
      .eq('workspace_id', workspaceId).order('created_at', { ascending: false }),
  ]);
  if (members.error) throw members.error;
  if (invites.error) throw invites.error;
  return { members: (members.data ?? []) as unknown as Member[], invites: (invites.data ?? []) as Invite[] };
}

export function CoachTeamScreen() {
  const { session } = useAuth();
  const [workspaceId, setWorkspaceId] = useState('');
  const [owner, setOwner] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'coach' | 'assistant'>('assistant');
  const [permissions, setPermissions] = useState<Permission[]>(['workspace.read', 'students.read']);
  const [inviteUrl, setInviteUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) throw new Error('Entre na sua conta da consultoria.');
    const workspace = await getCoachWorkspaceId(client, session.user.id);
    const { data, error: workspaceError } = await client.from('workspaces').select('owner_id').eq('id', workspace).single();
    if (workspaceError) throw workspaceError;
    const listed = await listTeam(client, workspace);
    setWorkspaceId(workspace);
    setOwner(data.owner_id === session.user.id);
    setMembers(listed.members);
    setInvites(listed.invites);
    setError('');
  }, [session?.user.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(messageFor(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function createInvite() {
    const client = getSupabaseClient();
    if (!client || !owner) return;
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes('@')) { setError('Informe um e-mail válido.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const token = makeInviteToken();
      const { error: inviteError } = await client.rpc('create_staff_invite', {
        target_workspace: workspaceId,
        target_email: normalized,
        target_role: role,
        target_permissions: ['workspace.read', ...permissions],
        raw_token: token,
      });
      if (inviteError) throw inviteError;
      const url = Linking.createURL('/accept-staff-invite', { queryParams: { token } });
      setInviteUrl(url);
      setEmail('');
      setNotice('Convite criado. Ele vale por sete dias e pode ser usado apenas pelo e-mail informado.');
      await reload();
    } catch (createError) { setError(messageFor(createError)); }
    finally { setSaving(false); }
  }

  async function shareInvite() {
    if (!inviteUrl) return;
    try {
      await Share.share({ message: inviteUrl, url: inviteUrl, title: 'Convite da equipe' });
    } catch { setError('O compartilhamento não abriu. Selecione e copie o link exibido.'); }
  }

  async function changeMember(member: Member, nextRole: 'coach' | 'assistant', nextPermissions: string[]) {
    const client = getSupabaseClient();
    if (!client || !owner) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: updateError } = await client.rpc('update_staff_membership', {
        target_workspace: workspaceId, target_member: member.user_id,
        target_role: nextRole, target_permissions: ['workspace.read', ...nextPermissions],
      });
      if (updateError) throw updateError;
      setNotice('Permissões da equipe atualizadas.');
      await reload();
    } catch (updateError) { setError(messageFor(updateError)); }
    finally { setSaving(false); }
  }

  async function revoke(member: Member) {
    const client = getSupabaseClient();
    if (!client || !owner) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: revokeError } = await client.rpc('revoke_staff_membership', { target_workspace: workspaceId, target_member: member.user_id });
      if (revokeError) throw revokeError;
      setNotice('Acesso revogado. As permissões anteriores deixam de autorizar novas consultas.');
      await reload();
    } catch (revokeError) { setError(messageFor(revokeError)); }
    finally { setSaving(false); }
  }

  return (
    <AccountPage title="Equipe e permissões" subtitle="Convites duram sete dias e são vinculados ao e-mail informado.">
      {loading ? <AccountLoader label="Carregando equipe…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      <AccountMessage kind="success">{notice}</AccountMessage>
      {owner ? <AccountPanel title="Convidar colaborador">
        <AccountField label="E-mail do convite" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="equipe@exemplo.com" />
        <View style={styles.roleRow}>
          <AccountButton label={role === 'assistant' ? 'Assistente selecionada' : 'Assistente'} secondary disabled={saving} onPress={() => setRole('assistant')} />
          <AccountButton label={role === 'coach' ? 'Personal selecionada' : 'Personal'} secondary disabled={saving} onPress={() => setRole('coach')} />
        </View>
        <Text style={accountStyles.muted}>Permissões concedidas</Text>
        <View style={styles.permissionGrid}>
          {permissionOptions.map(([key, label]) => {
            const selected = permissions.includes(key);
            return <AccountButton key={key} label={`${selected ? '✓ ' : ''}${label}`} secondary disabled={saving} onPress={() => setPermissions((current) => selected ? current.filter((item) => item !== key) : [...current, key])} />;
          })}
        </View>
        <AccountButton label={saving ? 'Criando…' : 'Criar convite seguro'} disabled={saving || !email.trim()} onPress={() => void createInvite()} />
        {inviteUrl ? <View style={styles.inviteBox}>
          <Text style={accountStyles.strong}>Link do convite</Text>
          <Text selectable style={accountStyles.body}>{inviteUrl}</Text>
          <AccountButton label="Compartilhar convite" secondary onPress={() => void shareInvite()} />
        </View> : null}
      </AccountPanel> : <AccountMessage kind="muted">Seu papel permite consultar a equipe. Apenas a proprietária pode convidar, alterar ou revogar acessos.</AccountMessage>}
      <AccountPanel title="Membros">
        {members.length === 0 ? <Text style={accountStyles.muted}>Nenhum membro foi listado para esta consultoria.</Text> : members.map((member) => (
          <MemberCard key={`${member.user_id}:${member.role}:${member.status}:${member.permissions.join(',')}`} member={member} owner={owner} saving={saving} onSave={changeMember} onRevoke={revoke} />
        ))}
      </AccountPanel>
      <AccountPanel title="Convites">
        {invites.filter((invite) => !invite.accepted_at && !invite.revoked_at).length === 0
          ? <Text style={accountStyles.muted}>Não há convites pendentes.</Text>
          : invites.filter((invite) => !invite.accepted_at && !invite.revoked_at).map((invite) => <View key={invite.id} style={styles.inviteRow}>
            <Text style={accountStyles.strong}>{invite.email}</Text>
            <Text style={accountStyles.muted}>Vence em {new Date(invite.expires_at).toLocaleDateString('pt-BR')}</Text>
          </View>)}
      </AccountPanel>
      <AccountButton label="Atualizar equipe" secondary disabled={loading || saving} onPress={() => { setLoading(true); void reload().catch((loadError: unknown) => setError(messageFor(loadError))).finally(() => setLoading(false)); }} />
      <AccountButton label="Voltar" secondary onPress={() => router.back()} />
    </AccountPage>
  );
}

function MemberCard({ member, owner, saving, onSave, onRevoke }: {
  member: Member; owner: boolean; saving: boolean;
  onSave: (member: Member, role: 'coach' | 'assistant', permissions: string[]) => Promise<void>;
  onRevoke: (member: Member) => Promise<void>;
}) {
  const profile = Array.isArray(member.profiles) ? member.profiles[0] : member.profiles;
  const initialPermissions = useMemo(() => member.permissions.filter((permission): permission is Permission => permissionOptions.some(([key]) => key === permission)), [member.permissions]);
  const [role, setRole] = useState(member.role);
  const [permissions, setPermissions] = useState<Permission[]>(initialPermissions);
  return <View style={styles.memberCard}>
    <Text style={accountStyles.strong}>{profile?.full_name || 'Membro da equipe'}</Text>
    <Text style={accountStyles.muted}>{member.role === 'coach' ? 'Personal' : 'Assistente'} · {member.status === 'active' ? 'Ativo' : 'Acesso revogado'}</Text>
    {member.status === 'active' && owner ? <>
      <View style={styles.roleRow}>
        <AccountButton label={role === 'assistant' ? 'Assistente selecionada' : 'Assistente'} secondary disabled={saving} onPress={() => setRole('assistant')} />
        <AccountButton label={role === 'coach' ? 'Personal selecionada' : 'Personal'} secondary disabled={saving} onPress={() => setRole('coach')} />
      </View>
      <View style={styles.permissionGrid}>
        {permissionOptions.map(([key, label]) => {
          const selected = permissions.includes(key);
          return <AccountButton key={key} label={`${selected ? '✓ ' : ''}${label}`} secondary disabled={saving} onPress={() => setPermissions((current) => selected ? current.filter((item) => item !== key) : [...current, key])} />;
        })}
      </View>
      <AccountButton label="Salvar permissões" secondary disabled={saving} onPress={() => void onSave(member, role, permissions)} />
      <AccountButton label="Revogar acesso" secondary disabled={saving} onPress={() => void onRevoke(member)} />
    </> : null}
  </View>;
}

const styles = {
  roleRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  permissionGrid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 },
  inviteBox: { gap: 8, borderTopWidth: 1, borderTopColor: '#E8E6EA', paddingTop: 12 },
  inviteRow: { gap: 4, borderTopWidth: 1, borderTopColor: '#E8E6EA', paddingTop: 12 },
  memberCard: { gap: 10, borderTopWidth: 1, borderTopColor: '#E8E6EA', paddingTop: 12 },
};
