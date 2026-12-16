import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, SafeAreaView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { ProtectedArea } from '@/features/auth/protected-area';
import { useAuth } from '@/features/auth/auth-context';
import { webInviteUrl } from '@/features/auth/invite-token';
import { sendStudentInviteEmail, studentInviteEmailEnabled, tokenFromInviteUrl } from '@/features/auth/student-invite-delivery';
import { createInviteRequestId, createStudentInvite, reissueStudentInvite } from './student-service';
import { getSupabaseClient } from '@/lib/supabase';

function InviteForm() {
  const { session } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');
  const [studentId, setStudentId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const requestId = useRef<string | null>(null);

  function updateInput(update: () => void) {
    update();
    requestId.current = null;
    setInviteUrl('');
    setStudentId(null);
    setMessage('');
  }

  async function createAndShare() {
    const normalizedEmail = email.trim().toLowerCase();
    if (name.trim().length < 2 || !normalizedEmail.includes('@')) {
      setMessage('Informe o nome e um e-mail válido.');
      return;
    }
    const client = getSupabaseClient();
    if (!client || !session?.user.id) {
      setMessage('A conta ainda não tem uma sessão ativa.');
      return;
    }

    setBusy(true);
    setMessage('');
    try {
      requestId.current ??= createInviteRequestId();
      const result = await createStudentInvite(client, session.user.id, { name, email: normalizedEmail, phone }, requestId.current);
      setStudentId(result.studentId);
      if (!result.token) {
        if (result.replayed && inviteUrl) {
          setMessage('Esta tentativa já foi concluída. O link exibido continua válido; compartilhe-o ou reemita um novo para revogá-lo.');
          return;
        }
        setInviteUrl('');
        setMessage(result.replayed
          ? 'A ficha foi registrada. O link original não pode ser recuperado; gere um novo link para revogar o anterior.'
          : 'Já existe uma ficha pendente para esse e-mail. Gere um novo link para revogar qualquer convite anterior.');
        return;
      }
      const url = Platform.OS === 'web' && typeof window !== 'undefined'
        ? webInviteUrl(window.location.origin, result.token)
        : Linking.createURL('accept-invite', { queryParams: { token: result.token } });
      setInviteUrl(url);
      setMessage('Convite criado. Compartilhe o link com o aluno. Ele vence em sete dias e só pode ser usado uma vez.');
    } catch {
      setMessage('Não foi possível criar o convite. Confira se o e-mail já está cadastrado e tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function issueNewLink() {
    const client = getSupabaseClient();
    if (!client || !studentId) return;
    setBusy(true);
    setMessage('');
    try {
      const invitation = await reissueStudentInvite(client, studentId);
      const url = Platform.OS === 'web' && typeof window !== 'undefined'
        ? webInviteUrl(window.location.origin, invitation.token)
        : Linking.createURL('accept-invite', { queryParams: { token: invitation.token } });
      setInviteUrl(url);
      setMessage('Novo link criado. O convite anterior foi revogado; este vence em sete dias e só pode ser usado uma vez.');
    } catch {
      setMessage('Não foi possível reemitir o convite. A ficha do aluno foi preservada; tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function shareInvite() {
    if (!inviteUrl) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
        if (navigator.share) {
          await navigator.share({ title: 'Convite para Sâmera Braga Treinos', text: 'Seu acesso à consultoria', url: inviteUrl });
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(inviteUrl);
          setMessage('Link copiado. Ele vence em sete dias e só pode ser usado uma vez.');
        }
      } else {
        await Share.share({ title: 'Convite para Sâmera Braga Treinos', message: `Seu acesso à consultoria: ${inviteUrl}` });
      }
    } catch {
      setMessage('O link foi criado. Se o compartilhamento não abrir, selecione e copie o endereço abaixo.');
    }
  }

  async function sendEmail() {
    const token = tokenFromInviteUrl(inviteUrl);
    if (!token || !session?.access_token || busy) return;
    setBusy(true); setMessage('');
    try {
      await sendStudentInviteEmail(token, session.access_token);
      setMessage('Convite enviado ao e-mail cadastrado. A nova conta deverá confirmar o endereço.');
    } catch { setMessage('O envio falhou. Aguarde um minuto e tente novamente, ou reemita o convite para compartilhar em privado.'); }
    finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.content}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>Voltar para alunos</Text></Pressable>
        <Text style={styles.eyebrow}>ACESSO DA CONSULTORIA</Text>
        <Text style={styles.title}>Convidar aluno</Text>
        <Text style={styles.body}>O convite fica vinculado a este e-mail. A pessoa define a senha ao aceitar.</Text>
        <Text style={styles.label}>Nome completo</Text>
          <TextInput autoComplete="name" onChangeText={(value) => updateInput(() => setName(value))} placeholder="Nome do aluno" placeholderTextColor={colors.muted} style={styles.input} value={name} />
        <Text style={styles.label}>E-mail</Text>
          <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={(value) => updateInput(() => setEmail(value))} placeholder="aluno@exemplo.com" placeholderTextColor={colors.muted} style={styles.input} value={email} />
        <Text style={styles.label}>Telefone <Text style={styles.optional}>(opcional)</Text></Text>
        <TextInput autoComplete="tel" keyboardType="phone-pad" onChangeText={(value) => updateInput(() => setPhone(value))} placeholder="(00) 00000-0000" placeholderTextColor={colors.muted} style={styles.input} value={phone} />
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void createAndShare()} style={[styles.button, busy && styles.disabled]}><Text style={styles.buttonText}>{busy ? 'Criando…' : 'Criar convite'}</Text></Pressable>
        {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
        {studentId ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void issueNewLink()} style={[styles.shareButton, busy && styles.disabled]}><Text style={styles.shareText}>{busy ? 'Aguarde…' : 'Reemitir link e revogar o anterior'}</Text></Pressable> : null}
        {inviteUrl ? <View style={styles.linkCard}><Text style={styles.linkLabel}>Link para compartilhar</Text><Text selectable style={styles.link}>{inviteUrl}</Text><Pressable accessibilityRole="button" onPress={() => void shareInvite()} style={styles.shareButton}><Text style={styles.shareText}>Compartilhar convite</Text></Pressable></View> : null}
        {inviteUrl && studentInviteEmailEnabled ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void sendEmail()} style={styles.shareButton}><Text style={styles.shareText}>Enviar convite por e-mail</Text></Pressable> : null}
      </View>
    </SafeAreaView>
  );
}

export default function StudentInviteScreen() {
  return <ProtectedArea expected="coach"><InviteForm /></ProtectedArea>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: spacing.lg },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', flex: 1, paddingTop: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  back: { minHeight: 44, justifyContent: 'center' },
  backText: { color: colors.purpleDark, fontSize: 14, fontWeight: '600' },
  eyebrow: { color: colors.purpleDark, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginTop: spacing.md },
  title: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '700' },
  body: { color: colors.muted, fontSize: 14, lineHeight: 20, marginBottom: spacing.sm },
  label: { color: colors.ink, fontSize: 13, fontWeight: '600', marginTop: spacing.xs },
  optional: { color: colors.muted, fontWeight: '400' },
  input: { minHeight: 50, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 15 },
  button: { minHeight: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple, borderRadius: radius.sm, marginTop: spacing.md },
  buttonText: { color: colors.surface, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.65 },
  message: { color: colors.ink, fontSize: 13, lineHeight: 19, marginTop: spacing.xs },
  linkCard: { gap: 6, padding: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  linkLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  link: { color: colors.purpleDark, fontSize: 12, lineHeight: 17 },
  shareButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, marginTop: spacing.xs },
  shareText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
});
