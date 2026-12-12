import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { useAuth } from './auth-context';
import { getSupabaseClient } from '@/lib/supabase';
import { signInWithSharedInvite } from './shared-invite';

function routeToken(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export default function AcceptInviteScreen() {
  const { token: rawToken } = useLocalSearchParams<{ token?: string | string[] }>();
  const token = routeToken(rawToken);
  const { session, isLoading, refreshAccountArea } = useAuth();
  const attempted = useRef(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const accept = useCallback(async () => {
    if (!token || !session || attempted.current) return;
    attempted.current = true;
    const client = getSupabaseClient();
    if (!client) { attempted.current = false; setMessage('O ambiente Supabase ainda não está configurado.'); return; }
    setBusy(true);
    try {
      const { error } = await client.rpc('accept_student_invite', { invitation_token: token });
      if (error) {
        attempted.current = false;
        setMessage('O convite venceu, já foi usado ou pertence a outro e-mail. Peça um novo convite à Sâmera.');
        return;
      }
      const area = await refreshAccountArea(session.user.id);
      if (area !== 'student') {
        attempted.current = false;
        setMessage('O convite foi aceito, mas o vínculo da conta ainda não foi confirmado. Confira a rede e tente novamente.');
        return;
      }
      router.replace('/(student)');
    } catch {
      attempted.current = false;
      setMessage('Não foi possível conectar agora. Confira a rede e tente novamente.');
    } finally {
      setBusy(false);
    }
  }, [refreshAccountArea, session, token]);

  useEffect(() => {
    if (!isLoading && session) void accept();
  }, [accept, isLoading, session]);

  async function signUp() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!token) { setMessage('Este link não contém um convite válido. Peça outro à Sâmera.'); return; }
    if (fullName.trim().length < 2 || !normalizedEmail.includes('@') || password.length < 10) {
      setMessage('Informe seu nome, o e-mail do convite e uma senha com pelo menos 10 caracteres.');
      return;
    }
    const client = getSupabaseClient();
    if (!client) { setMessage('O ambiente Supabase ainda não está configurado.'); return; }

    setBusy(true);
    setMessage('');
    try {
      if (Platform.OS === 'web') {
        await signInWithSharedInvite(client, { kind: 'student', token, fullName, email: normalizedEmail, password });
        attempted.current = false;
        setMessage('Confirmando o convite…');
        return;
      }
      const emailRedirectTo = Linking.createURL('auth/callback', { queryParams: { next: '/accept-invite', token } });
      const { data, error } = await client.auth.signUp({
        email: normalizedEmail,
        password,
        options: { data: { full_name: fullName.trim() }, emailRedirectTo },
      });
      if (error) {
        setMessage('Não foi possível criar a conta. Confira o e-mail do convite e tente novamente.');
      } else if (data.session) {
        attempted.current = false;
        setMessage('Conta criada. Confirmando o convite…');
      } else {
        setMessage('Confira seu e-mail para confirmar a conta e concluir o convite.');
      }
    } catch {
      setMessage('Confira o e-mail, a senha e a validade do convite. Se precisar, fale com a consultoria.');
    } finally {
      setBusy(false);
    }
  }

  if (session && isLoading) {
    return <SafeAreaView style={styles.center}><Text style={styles.body}>Confirmando seu convite…</Text></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView style={styles.content} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.back}><Text style={styles.backText}>Voltar</Text></Pressable>
        <View style={styles.heading}><Text style={styles.eyebrow}>CONVITE DA CONSULTORIA</Text><Text style={styles.title}>Ative seu acesso</Text><Text style={styles.body}>Use o endereço de e-mail cadastrado no convite. Se já tem uma conta, informe a sua senha atual.</Text></View>
        {!session ? <>
          <Text style={styles.label}>Nome completo</Text>
          <TextInput autoComplete="name" onChangeText={setFullName} placeholder="Seu nome" placeholderTextColor={colors.muted} style={styles.input} value={fullName} />
          <Text style={styles.label}>E-mail do convite</Text>
          <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={setEmail} placeholder="voce@exemplo.com" placeholderTextColor={colors.muted} style={styles.input} value={email} />
          <Text style={styles.label}>Crie uma senha</Text>
          <TextInput autoCapitalize="none" autoComplete="new-password" onChangeText={setPassword} placeholder="Pelo menos 10 caracteres" placeholderTextColor={colors.muted} secureTextEntry style={styles.input} value={password} />
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void signUp()} style={[styles.button, busy && styles.disabled]}><Text style={styles.buttonText}>{busy ? 'Enviando…' : 'Criar conta e aceitar convite'}</Text></Pressable>
        </> : null}
        {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: spacing.lg },
  content: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingTop: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: colors.canvas },
  back: { minHeight: 44, justifyContent: 'center' },
  backText: { color: colors.purpleDark, fontSize: 14, fontWeight: '600' },
  heading: { gap: spacing.sm, marginBottom: spacing.sm },
  eyebrow: { color: colors.purpleDark, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  title: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '700' },
  body: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '600', marginTop: spacing.xs },
  input: { minHeight: 50, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 15 },
  button: { minHeight: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple, borderRadius: radius.sm, marginTop: spacing.md },
  buttonText: { color: colors.surface, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.65 },
  message: { color: colors.ink, fontSize: 14, lineHeight: 20, marginTop: spacing.sm },
});
