import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing } from '@/constants/theme';
import { holdInviteToken } from './invite-token';

export default function StudentRegistrationScreen() {
  const [mode, setMode] = useState<'choose' | 'invite' | 'request' | 'sent'>('choose');
  const [link, setLink] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  function openInvite() {
    let token = link.trim();
    if (!/^[0-9a-f]{64}$/.test(token)) {
      try {
        const url = new URL(token);
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://samera-braga-treinos.vercel.app';
        if (url.origin !== origin && url.origin !== 'https://samera-braga-treinos.vercel.app') throw new Error();
        if (url.pathname !== '/accept-invite') throw new Error();
        token = url.searchParams.get('token') ?? new URLSearchParams(url.hash.slice(1)).get('token') ?? '';
      } catch { setMessage('Cole o link individual recebido da Sâmera.'); return; }
    }
    if (!/^[0-9a-f]{64}$/.test(token)) { setMessage('O convite está incompleto. Peça outro link à Sâmera.'); return; }
    holdInviteToken(token);
    router.replace('/accept-invite');
  }
  async function requestAccess() {
    if (name.trim().length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setMessage('Informe seu nome e um e-mail válido.'); return;
    }
    setBusy(true); setMessage('');
    const base = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_PWA_URL ?? 'https://samera-braga-treinos.vercel.app').replace(/\/$/, '');
    try {
      const response = await fetch(`${base}/api/auth/request-student-access`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(Platform.OS !== 'web' ? { Origin: 'https://samera-braga-treinos.vercel.app' } : {}) }, body: JSON.stringify({ name: name.trim(), email: email.trim() }),
      });
      if (!response.ok) throw new Error();
      setName(''); setEmail(''); setMode('sent');
    } catch { setMessage('Não foi possível enviar agora. Confira a conexão e tente novamente.'); }
    finally { setBusy(false); }
  }
  function choose(next: typeof mode) { setMode(next); setMessage(''); }
  const button = (label: string, onPress: () => void, secondary = false) => <Pressable accessibilityRole="button"
    disabled={busy} onPress={onPress} style={[styles.button, secondary && styles.secondary]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text></Pressable>;
  return <SafeAreaView style={styles.page}><KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={styles.title}>{mode === 'request' ? 'Solicitar acesso' : mode === 'sent' ? 'Solicitação recebida' : 'Criar conta de aluna'}</Text>
      {mode === 'choose' ? <>
        <Text style={styles.body}>Para criar sua conta, aceite o convite individual da consultoria.</Text>
        {button('Já tenho um convite', () => choose('invite'))}
        {button('Solicitar acesso', () => choose('request'), true)}
      </> : null}
      {mode === 'invite' ? <>
        <Text style={styles.body}>Abra o link recebido diretamente ou cole o convite individual abaixo.</Text>
        <Text style={styles.label}>Link do convite</Text>
        <TextInput accessibilityLabel="Link do convite" autoCapitalize="none" autoCorrect={false} value={link} onChangeText={setLink} style={styles.input} />
        {button('Abrir convite', openInvite)}
      </> : null}
      {mode === 'request' ? <>
        <Text style={styles.body}>Informe seus dados para a consultoria avaliar o pedido. A senha será escolhida ao aceitar o convite.</Text>
        <Text style={styles.label}>Nome completo</Text>
        <TextInput accessibilityLabel="Nome completo" autoComplete="name" maxLength={160} value={name} onChangeText={setName} style={styles.input} />
        <Text style={styles.label}>E-mail</Text>
        <TextInput accessibilityLabel="E-mail" autoCapitalize="none" autoComplete="email" keyboardType="email-address" maxLength={254} value={email} onChangeText={setEmail} style={styles.input} />
        {button(busy ? 'Enviando…' : 'Enviar solicitação', () => void requestAccess())}
      </> : null}
      {mode === 'sent' ? <Text style={styles.body}>A consultoria recebeu sua solicitação. Se o acesso for aprovado, a Sâmera enviará um convite individual.</Text> : null}
      {message ? <Text accessibilityRole="alert" style={styles.error}>{message}</Text> : null}
      {mode !== 'choose' && mode !== 'sent' ? button('Voltar', () => choose('choose'), true) : null}
      {button('Voltar ao acesso', () => router.replace('/login'), true)}
    </ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas }, flex: { flex: 1 },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: spacing.lg, gap: spacing.md },
  title: { color: colors.ink, fontSize: 30, fontWeight: '700' }, body: { color: colors.muted, fontSize: 16, lineHeight: 23 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  input: { minHeight: 50, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.purple },
  secondary: { backgroundColor: '#F1E9FA' }, buttonText: { color: colors.surface, fontSize: 16, fontWeight: '700' },
  secondaryText: { color: colors.purpleDark }, error: { color: colors.danger, fontSize: 15 },
});
