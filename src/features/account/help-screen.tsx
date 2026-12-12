import { useCallback, useEffect, useState } from 'react';
import { Linking, Text } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';

import { useAuth } from '@/features/auth/auth-context';
import { type AccountArea } from '@/features/auth/account-area';
import { getSupabaseClient } from '@/lib/supabase';

import { loadCoachWorkspaceProfile, loadPublicHelpProfile, loadStudentWorkspaceProfile, type WorkspaceProfile } from './account-service';
import { AccountAction, AccountButton, AccountLoader, AccountMessage, AccountPage, AccountPanel, accountStyles } from './account-ui';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível carregar os dados de ajuda.';
}

export function HelpScreen() {
  const { session, area } = useAuth();
  return <HelpContent key={`${area ?? 'public'}:${session?.user.id ?? 'public'}`} userId={session?.user.id} area={area} hasSession={Boolean(session)} />;
}

function HelpContent({ userId, area, hasSession }: { userId?: string; area: AccountArea | null; hasSession: boolean }) {
  const [profile, setProfile] = useState<Pick<WorkspaceProfile, 'presentation' | 'support_whatsapp' | 'support_email' | 'public_contact_enabled'> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) { setProfile(null); throw new Error('Este ambiente ainda não está conectado ao serviço de ajuda.'); }
    if (userId && area === 'coach') {
      const workspace = await loadCoachWorkspaceProfile(client, userId);
      setProfile(workspace);
      setError('');
      return;
    }
    if (userId && area === 'student') {
      const workspace = await loadStudentWorkspaceProfile(client, userId);
      setProfile(workspace);
      setError('');
      return;
    }
    setProfile(await loadPublicHelpProfile(client));
    setError('');
  }, [area, userId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(reload).catch((loadError: unknown) => { if (active) setError(errorMessage(loadError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function openWhatsApp() {
    const digits = (profile?.support_whatsapp ?? '').replace(/\D/g, '');
    if (!digits) return;
    const url = `https://wa.me/${digits}?text=${encodeURIComponent('Olá, preciso de ajuda com o app.')}`;
    try { await Linking.openURL(url); setNotice('O canal de atendimento foi aberto.'); }
    catch { setError('Não foi possível abrir o WhatsApp. Copie o número e abra o aplicativo manualmente.'); }
  }

  async function openEmail() {
    if (!profile?.support_email) return;
    try { await Linking.openURL(`mailto:${profile.support_email}`); setNotice('Seu aplicativo de e-mail foi aberto.'); }
    catch { setError('Não foi possível abrir um aplicativo de e-mail. Copie o endereço e abra seu e-mail manualmente.'); }
  }

  async function copyContact(contact: string) {
    if (!contact) return;
    try { await Clipboard.setStringAsync(contact); setNotice('Contato copiado.'); }
    catch { setError('Não foi possível copiar o contato. Selecione e copie o texto exibido.'); }
  }

  return (
    <AccountPage title="Ajuda" subtitle="Orientações para entrar, recuperar sua conta e usar os recursos disponíveis.">
      {loading ? <AccountLoader label="Carregando contatos…" /> : null}
      <AccountMessage kind="error">{error}</AccountMessage>
      <AccountMessage kind="success">{notice}</AccountMessage>
      {error ? <AccountButton label="Tentar carregar contatos novamente" secondary onPress={() => { setLoading(true); setError(''); void reload().catch((loadError: unknown) => setError(errorMessage(loadError))).finally(() => setLoading(false)); }} /> : null}
      {profile?.presentation ? <AccountPanel title="Sobre a consultoria"><Text style={accountStyles.body}>{profile.presentation}</Text></AccountPanel> : null}
      {profile?.support_whatsapp || profile?.support_email ? (
        <AccountPanel title="Falar com a consultoria">
          {profile.support_whatsapp ? <><AccountAction label="Abrir WhatsApp" detail={profile.support_whatsapp} onPress={() => void openWhatsApp()} /><AccountButton label="Copiar número do WhatsApp" secondary onPress={() => void copyContact(profile.support_whatsapp!)} /></> : null}
          {profile.support_email ? <><AccountAction label="Enviar e-mail" detail={profile.support_email} onPress={() => void openEmail()} /><AccountButton label="Copiar endereço de e-mail" secondary onPress={() => void copyContact(profile.support_email!)} /></> : null}
        </AccountPanel>
      ) : (
        <AccountPanel title="Contato">
          <Text style={accountStyles.muted}>{loading ? 'Buscando os canais configurados.' : error ? 'Não foi possível consultar os contatos. Tente carregar novamente.' : hasSession && area === 'student' && !profile ? 'Não foi encontrado um vínculo ativo de aluno para esta conta.' : hasSession ? 'A consultoria ainda não cadastrou um canal de atendimento.' : 'Não há contato público disponível. Se você é aluno, entre na sua conta para consultar o canal da consultoria.'}</Text>
          {profile && !profile.support_whatsapp && !profile.support_email ? <Text style={accountStyles.muted}>O contato está habilitado para esta conta, mas nenhum número ou e-mail foi cadastrado.</Text> : null}
        </AccountPanel>
      )}
      <AccountPanel title="Acesso e recuperação">
        <AccountAction label="Esqueci minha senha" detail="Conferir como recuperar o acesso à conta" onPress={() => router.push('/forgot-password')} />
        {!hasSession ? <AccountAction label="Entrar na conta" detail="Acessar a área privada da consultoria" onPress={() => router.push('/login')} /> : null}
        {area === 'coach' ? <AccountAction label="Convidar aluno" detail="Criar um link de acesso com prazo" onPress={() => router.push('/invite-student')} /> : null}
        {area === 'student' ? <AccountAction label="Abrir treinos" detail="Consultar a rotina publicada" onPress={() => router.push('/(student)/training')} /> : null}
      </AccountPanel>
      <AccountPanel title="Dúvidas rápidas">
        <Text style={accountStyles.strong}>Não consigo entrar</Text>
        <Text style={accountStyles.muted}>Confira o endereço de e-mail cadastrado e consulte os canais de recuperação. Se o link expirou, peça outro à consultoria.</Text>
        <Text style={accountStyles.strong}>O treino não aparece</Text>
        <Text style={accountStyles.muted}>A rotina só aparece depois que a Sâmera publica uma versão para o seu vínculo ativo. Atualize a tela e confira se entrou na conta certa.</Text>
        <Text style={accountStyles.strong}>A fatura está diferente</Text>
        <Text style={accountStyles.muted}>As faturas do app usam valores em reais e registros de baixa manual. Para contestar uma cobrança, fale pelo contato acima.</Text>
      </AccountPanel>
      <AccountMessage kind="muted">As mensagens enviadas pelo atalho do WhatsApp são genéricas e não levam dados de treino ou cobrança.</AccountMessage>
    </AccountPage>
  );
}
