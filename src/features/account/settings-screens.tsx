import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect, usePreventRemove } from 'expo-router';
import { Image, Platform, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { File } from 'expo-file-system';

import { getCoachWorkspaceId } from '@/features/coach/student-service';
import { useAuth } from '@/features/auth/auth-context';
import { getSupabaseClient } from '@/lib/supabase';

import {
  loadMyAvatarUrl,
  loadCoachWorkspaceProfile,
  loadMyProfile,
  loadUserPreferences,
  saveCoachWorkspaceProfile,
  saveMyAvatarPath,
  saveMyProfile,
  saveUserPreferences,
  type UserPreferences,
  type WorkspaceProfile,
} from './account-service';
import { AccountButton, AccountField, AccountLoader, AccountMessage, AccountPage, AccountPanel, AccountToggle, accountStyles } from './account-ui';
import { createInviteRequestId } from '@/features/coach/student-service';

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível salvar as alterações.';
}

export function CoachSettingsScreen() {
  const { session } = useAuth();
  return <CoachSettingsContent key={session?.user.id ?? 'signed-out'} userId={session?.user.id} />;
}

function profileFingerprint(profile: WorkspaceProfile | null) {
  if (!profile) return '';
  return JSON.stringify([profile.id, profile.name, profile.presentation, profile.support_whatsapp, profile.support_email, profile.timezone, profile.public_contact_enabled]);
}

function CoachSettingsContent({ userId }: { userId?: string }) {
  const [workspaceId, setWorkspaceId] = useState('');
  const [settings, setSettings] = useState<WorkspaceProfile | null>(null);
  const [savedSettings, setSavedSettings] = useState<WorkspaceProfile | null>(null);
  const [canManageSettings, setCanManageSettings] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showLeaveConfirmation, setShowLeaveConfirmation] = useState(false);
  const [resumeNavigation, setResumeNavigation] = useState<(() => void) | null>(null);
  const [hasConflict, setHasConflict] = useState(false);
  const dirty = profileFingerprint(settings) !== profileFingerprint(savedSettings);

  usePreventRemove(dirty, ({ repeat }) => {
    setResumeNavigation(() => repeat);
    setShowLeaveConfirmation(true);
  });

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !userId) throw new Error('Conecte sua conta para editar a consultoria.');
    const [workspaceId, profile] = await Promise.all([
      getCoachWorkspaceId(client, userId),
      loadCoachWorkspaceProfile(client, userId),
    ]);
    const { data: canManage, error: permissionError } = await client.rpc('has_workspace_permission', { target_workspace: workspaceId, target_permission: 'workspace.manage' });
    if (permissionError) throw permissionError;
    setWorkspaceId(workspaceId);
    setSettings(profile);
    setSavedSettings(profile);
    setCanManageSettings(Boolean(canManage));
    setHasConflict(false);
    setError('');
  }, [userId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(message(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]));

  function patch(patch: Partial<WorkspaceProfile>) {
    setSettings((current) => current ? { ...current, ...patch } : current);
  }

  async function save(forceOverwrite = false) {
    const client = getSupabaseClient();
    if (!client || !userId || !settings || !workspaceId || !canManageSettings) return;
    if (settings.name.trim().length < 1 || settings.name.trim().length > 120) {
      setError('O nome precisa ter de 1 a 120 caracteres.'); return;
    }
    if (settings.presentation.length > 2000) { setError('A apresentação aceita até 2.000 caracteres.'); return; }
    const email = settings.support_email?.trim() ?? '';
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setError('Informe um e-mail de suporte válido ou deixe o campo vazio.'); return; }
    const whatsapp = settings.support_whatsapp?.trim() ?? '';
    if (whatsapp && !/^\+?[0-9]{10,15}$/.test(whatsapp)) { setError('Informe o WhatsApp com 10 a 15 dígitos, com + opcional, ou deixe o campo vazio.'); return; }
    try { new Intl.DateTimeFormat('pt-BR', { timeZone: settings.timezone.trim() }).format(); }
    catch { setError('Informe um fuso IANA válido, como America/Sao_Paulo.'); return; }
    if (settings.public_contact_enabled && !settings.support_whatsapp && !settings.support_email) {
      setError('Adicione um WhatsApp ou e-mail antes de exibir o contato na tela pública.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (!forceOverwrite) {
        const current = await loadCoachWorkspaceProfile(client, userId);
        if (profileFingerprint(current) !== profileFingerprint(savedSettings)) {
          setHasConflict(true);
          setError('Outra sessão alterou estas configurações enquanto você editava. Revise a versão atual antes de gravar.');
          return;
        }
      }
      await saveCoachWorkspaceProfile(client, workspaceId, settings);
      try {
        await reload();
        setNotice('Configurações salvas. O contato público já usa estes dados.');
      } catch (refreshError) {
        setNotice('Configurações salvas.');
        setError(`A gravação foi confirmada, mas a tela não atualizou. ${message(refreshError)}`);
      }
    } catch (saveError) { setError(message(saveError)); }
    finally { setSaving(false); }
  }

  function discardAndLeave() {
    setSettings(savedSettings);
    resumeNavigation?.();
    setResumeNavigation(null);
    setShowLeaveConfirmation(false);
  }

  return (
    <AccountPage title="Configurações da consultoria" subtitle="Atualize os dados exibidos para alunos e equipe.">
      {loading ? <AccountLoader label="Carregando configurações…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      <AccountMessage kind="success">{notice}</AccountMessage>
      {hasConflict ? <AccountPanel title="Alterações em outra sessão">
        <Text style={accountStyles.body}>A versão mais recente está no servidor. Você pode carregá-la ou confirmar que quer gravar seus valores por cima dela.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><AccountButton label="Carregar versão atual" secondary disabled={saving} onPress={() => { setLoading(true); void reload().catch((loadError: unknown) => setError(message(loadError))).finally(() => setLoading(false)); }} /><AccountButton label={saving ? 'Salvando…' : 'Manter e gravar minhas alterações'} disabled={saving} onPress={() => void save(true)} /></View>
      </AccountPanel> : null}
      {!loading && settings ? <>
        <AccountPanel title="Dados da consultoria">
          {canManageSettings ? <>
          <AccountField label="Nome" value={settings.name} onChangeText={(name) => patch({ name })} maxLength={120} />
          <AccountField label="Apresentação" value={settings.presentation} onChangeText={(presentation) => patch({ presentation })} multiline maxLength={2000} placeholder="Uma descrição curta para seus alunos" />
          <AccountField label="WhatsApp de suporte" value={settings.support_whatsapp ?? ''} onChangeText={(support_whatsapp) => patch({ support_whatsapp })} keyboardType="phone-pad" placeholder="+5511999999999" />
          <AccountField label="E-mail de suporte" value={settings.support_email ?? ''} onChangeText={(support_email) => patch({ support_email })} keyboardType="email-address" autoCapitalize="none" placeholder="contato@consultoria.com.br" />
          <AccountField label="Fuso horário" value={settings.timezone} onChangeText={(timezone) => patch({ timezone })} autoCapitalize="none" placeholder="America/Sao_Paulo" />
          <AccountToggle
            label="Exibir contato na ajuda pública"
            detail="Só os canais de atendimento e a apresentação ficam visíveis antes do login."
            value={settings.public_contact_enabled}
            onChange={(public_contact_enabled) => patch({ public_contact_enabled })}
          />
          <AccountButton label={saving ? 'Salvando…' : 'Salvar configurações'} onPress={() => void save()} disabled={saving || !settings.name.trim() || !dirty} />
          </> : <>
            <Text style={accountStyles.strong}>{settings.name}</Text>
            {settings.presentation ? <Text style={accountStyles.body}>{settings.presentation}</Text> : null}
            {settings.support_whatsapp ? <Text style={accountStyles.body}>WhatsApp: {settings.support_whatsapp}</Text> : null}
            {settings.support_email ? <Text style={accountStyles.body}>E-mail: {settings.support_email}</Text> : null}
            <Text style={accountStyles.body}>Fuso: {settings.timezone}</Text>
            <AccountMessage kind="muted">Apenas a proprietária pode alterar os dados da consultoria.</AccountMessage>
          </>}
        </AccountPanel>
        <AccountPanel title="Prévia do contato público">
          {settings.public_contact_enabled ? <>
            <Text style={accountStyles.strong}>{settings.name}</Text>
            {settings.presentation ? <Text style={accountStyles.body}>{settings.presentation}</Text> : null}
            {settings.support_whatsapp ? <Text style={accountStyles.body}>WhatsApp: {settings.support_whatsapp}</Text> : null}
            {settings.support_email ? <Text style={accountStyles.body}>E-mail: {settings.support_email}</Text> : null}
          </> : <Text style={accountStyles.muted}>A apresentação e os canais de suporte não aparecem na ajuda pública enquanto a visibilidade estiver desligada.</Text>}
        </AccountPanel>
        <AccountPanel title="Suporte e privacidade">
          <Text style={accountStyles.muted}>Pedidos de exclusão e faturas ficam registrados no espaço da consultoria. Revise os acessos da equipe antes de compartilhar novos arquivos.</Text>
          <AccountButton label="Abrir pedidos de privacidade" secondary onPress={() => router.push('/privacy')} />
        </AccountPanel>
      </> : null}
      {showLeaveConfirmation ? <AccountPanel title="Alterações sem salvar">
        <Text style={accountStyles.body}>Suas edições ainda não foram gravadas. Continue editando ou descarte-as para sair.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><AccountButton label="Continuar editando" secondary onPress={() => { setResumeNavigation(null); setShowLeaveConfirmation(false); }} /><AccountButton label="Descartar e sair" onPress={discardAndLeave} /></View>
      </AccountPanel> : null}
    </AccountPage>
  );
}

export function StudentSettingsScreen() {
  const { session } = useAuth();
  return <StudentSettingsContent key={session?.user.id ?? 'signed-out'} />;
}

function StudentSettingsContent() {
  const { session, signOut } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [reauthCode, setReauthCode] = useState('');
  const [reauthSent, setReauthSent] = useState(false);
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences>({ training_updates: true, billing_updates: true, product_updates: false, assessment_updates: true });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) throw new Error('Conecte sua conta para editar seus dados.');
    const [profile, nextPreferences] = await Promise.all([
      loadMyProfile(client, session.user.id),
      loadUserPreferences(client, session.user.id),
    ]);
    setName(profile.full_name ?? '');
    setPhone(profile.phone ?? '');
    setAvatarPath(profile.avatar_path);
    setAvatarUrl(await loadMyAvatarUrl(client, profile.avatar_path));
    setEmail(session.user.email ?? '');
    setPreferences(nextPreferences);
  }, [session?.user.email, session?.user.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void reload().catch((loadError: unknown) => { if (active) setError(message(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  function changePreference(key: keyof UserPreferences, value: boolean) {
    setPreferences((current) => ({ ...current, [key]: value }));
  }

  async function saveProfile() {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) return;
    if (!name.trim()) { setError('Informe seu nome.'); return; }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await saveMyProfile(client, session.user.id, { full_name: name, phone });
      await saveUserPreferences(client, session.user.id, preferences);
      setNotice('Seu nome, telefone e preferências foram salvos.');
    } catch (saveError) { setError(message(saveError)); }
    finally { setSaving(false); }
  }

  async function changeEmail() {
    const client = getSupabaseClient();
    const nextEmail = email.trim().toLowerCase();
    if (!client || !nextEmail.includes('@')) { setError('Informe um e-mail válido.'); return; }
    if (nextEmail === (session?.user.email ?? '').toLowerCase()) { setError('O novo e-mail é igual ao atual.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const emailRedirectTo = Platform.OS === 'web'
        ? `${window.location.origin}/auth/callback?next=%2Fstudent-settings`
        : Linking.createURL('/auth/callback?next=%2Fstudent-settings');
      const { data, error: updateError } = await client.auth.updateUser({ email: nextEmail }, { emailRedirectTo });
      if (updateError) throw updateError;
      if (data.user.email?.toLowerCase() === nextEmail) {
        setEmail(nextEmail);
        setNotice('E-mail atualizado. Use o novo endereço no próximo acesso.');
      } else setNotice('Pedido enviado. A alteração aguarda os links de confirmação do Supabase, que retornam a este Perfil na PWA.');
    } catch (updateError) {
      const detail = message(updateError);
      if (/reauth|re-auth|reautent/i.test(detail)) {
        setError('O Supabase pediu uma sessão recente para trocar o e-mail. Saia, entre novamente e repita a solicitação.');
      } else setError(detail);
    } finally { setSaving(false); }
  }

  async function sendPasswordReauth() {
    const client = getSupabaseClient();
    if (!client) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: reauthError } = await client.auth.reauthenticate();
      if (reauthError) throw reauthError;
      setReauthSent(true);
      setNotice('Código de confirmação enviado ao e-mail atual. Digite o código para concluir a troca de senha.');
    } catch (reauthError) { setError(message(reauthError)); }
    finally { setSaving(false); }
  }

  async function changePassword() {
    const client = getSupabaseClient();
    if (!client) return;
    if (newPassword.length < 10) { setError('A senha precisa ter pelo menos 10 caracteres.'); return; }
    if (reauthSent && !/^\d{6}$/.test(reauthCode)) { setError('Informe o código de seis dígitos enviado ao e-mail atual.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: passwordError } = await client.auth.updateUser(reauthSent
        ? { password: newPassword, nonce: reauthCode }
        : { password: newPassword });
      if (passwordError) throw passwordError;
      setNewPassword(''); setReauthCode(''); setReauthSent(false);
      setNotice('Senha atualizada. Use a nova senha no próximo acesso.');
    } catch (passwordError) {
      const detail = message(passwordError);
      if (!reauthSent && /reauth|re-auth|reautent/i.test(detail)) {
        try {
          const { error: reauthError } = await client.auth.reauthenticate();
          if (reauthError) throw reauthError;
          setReauthSent(true);
          setNotice('O Supabase pediu uma confirmação de identidade. Digite o código enviado para concluir.');
        } catch (reauthError) { setError(message(reauthError)); }
      } else setError(detail);
    } finally { setSaving(false); }
  }

  async function chooseAvatar() {
    const client = getSupabaseClient();
    if (!client || !session?.user.id) return;
    setError(''); setNotice('');
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError('Permita o acesso às Fotos para escolher uma imagem.'); return; }
      const selection = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.82 });
      if (selection.canceled || !selection.assets[0]) return;
      const asset = selection.assets[0];
      const mimeType = asset.mimeType ?? 'image/jpeg';
      if (!['image/jpeg', 'image/png'].includes(mimeType)) { setError('Escolha uma foto JPG ou PNG.'); return; }
      if (asset.fileSize && asset.fileSize > 5242880) { setError('A foto precisa ter até 5 MB.'); return; }
      setSaving(true);
      const oldPath = avatarPath;
      const extension = mimeType === 'image/png' ? 'png' : 'jpg';
      const nextPath = `${session.user.id}/${createInviteRequestId()}.${extension}`;
      const content = asset.file ? await asset.file.arrayBuffer() : await new File(asset.uri).arrayBuffer();
      const { error: uploadError } = await client.storage.from('private-profile-avatars').upload(nextPath, content, { contentType: mimeType, upsert: false });
      if (uploadError) throw uploadError;
      let signed: string | null;
      try { signed = await loadMyAvatarUrl(client, nextPath); await saveMyAvatarPath(client, nextPath); }
      catch (saveError) { await client.storage.from('private-profile-avatars').remove([nextPath]); throw saveError; }
      setAvatarPath(nextPath); setAvatarUrl(signed);
      if (oldPath) {
        const { error: removeError } = await client.storage.from('private-profile-avatars').remove([oldPath]);
        if (removeError) setNotice('Foto atualizada. A foto anterior permanece inacessível e precisa de limpeza pela equipe.');
        else setNotice('Foto de perfil atualizada.');
      } else setNotice('Foto de perfil atualizada.');
    } catch (avatarError) { setError(message(avatarError)); }
    finally { setSaving(false); }
  }

  async function removeAvatar() {
    const client = getSupabaseClient();
    if (!client || !avatarPath) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const oldPath = avatarPath;
      await saveMyAvatarPath(client, null);
      setAvatarPath(null); setAvatarUrl(null);
      const { error: removeError } = await client.storage.from('private-profile-avatars').remove([oldPath]);
      setNotice(removeError ? 'Foto removida do Perfil. A cópia antiga precisa de limpeza pela equipe.' : 'Foto de perfil removida.');
    } catch (removeError) { setError(message(removeError)); }
    finally { setSaving(false); }
  }

  async function exit() {
    setSaving(true);
    setError('');
    try { await signOut(); router.replace('/'); }
    catch (signOutError) { setError(message(signOutError)); }
    finally { setSaving(false); }
  }

  return (
    <AccountPage title="Dados pessoais e configurações" subtitle="Atualize seus dados e controle o acesso da sua conta.">
      {loading ? <AccountLoader label="Carregando seus dados…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      <AccountMessage kind="success">{notice}</AccountMessage>
      {!loading ? <>
        <AccountPanel title="Perfil">
          <AccountField label="Nome" value={name} onChangeText={setName} maxLength={160} />
          <AccountField label="Telefone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={32} />
          {avatarUrl ? <Image accessibilityLabel="Foto do perfil" source={{ uri: avatarUrl }} style={{ width: 96, height: 96, borderRadius: 48 }} /> : <View accessibilityLabel="Imagem padrão do perfil" style={{ width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EFEAF4' }}><Text style={[accountStyles.strong, { fontSize: 24 }]}>{name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'A'}</Text></View>}
          <AccountButton label={saving ? 'Aguarde…' : 'Escolher ou trocar foto'} secondary disabled={saving} onPress={() => void chooseAvatar()} />
          {avatarPath ? <AccountButton label="Remover foto" secondary disabled={saving} onPress={() => void removeAvatar()} /> : null}
          <Text style={accountStyles.muted}>Fotos JPG ou PNG até 5 MB. A imagem fica em armazenamento privado.</Text>
          <AccountButton label={saving ? 'Salvando…' : 'Salvar nome, telefone e avisos'} disabled={saving} onPress={() => void saveProfile()} />
        </AccountPanel>
        <AccountPanel title="Acesso à conta">
          <AccountField label="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
          <AccountButton label={saving ? 'Enviando…' : 'Solicitar troca de e-mail'} secondary disabled={saving} onPress={() => void changeEmail()} />
          <Text style={accountStyles.muted}>A alteração aguarda as confirmações configuradas no Supabase. O link retorna à PWA.</Text>
          <AccountField label="Nova senha" value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" placeholder="Deixe em branco para manter a senha atual" />
          {reauthSent ? <AccountField label="Código de confirmação" value={reauthCode} onChangeText={(value) => setReauthCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} /> : null}
          {reauthSent ? <AccountButton label="Reenviar código" secondary disabled={saving} onPress={() => void sendPasswordReauth()} /> : null}
          <AccountButton label={saving ? 'Atualizando…' : 'Alterar senha'} secondary disabled={saving || !newPassword} onPress={() => void changePassword()} />
        </AccountPanel>
        <AccountPanel title="Avisos">
          <AccountToggle label="Treinos e feedbacks" value={preferences.training_updates} onChange={(value) => changePreference('training_updates', value)} />
          <AccountToggle label="Faturas e pagamentos registrados" value={preferences.billing_updates} onChange={(value) => changePreference('billing_updates', value)} />
          <AccountToggle label="Novidades da consultoria" value={preferences.product_updates} onChange={(value) => changePreference('product_updates', value)} />
          <AccountToggle label="Avaliações e resultados" value={preferences.assessment_updates} onChange={(value) => changePreference('assessment_updates', value)} />
          <Text style={accountStyles.muted}>Estas preferências controlam quais categorias podem gerar avisos e notificações push.</Text>
        </AccountPanel>
        <AccountButton label="Ajuda e suporte" secondary onPress={() => router.push('/help')} />
        <AccountButton label="Sair da conta" secondary onPress={() => void exit()} disabled={saving} />
      </> : null}
    </AccountPage>
  );
}
