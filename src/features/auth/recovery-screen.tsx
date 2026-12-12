import { Link } from 'expo-router';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { getSupabaseClient } from '@/lib/supabase';

export function ForgotPasswordScreen() {
  if (Platform.OS === 'web') {
    return (
      <View style={styles.page}>
        <Link href="/login" style={styles.back}>Voltar ao acesso</Link>
        <Text style={styles.title}>Recuperar acesso</Text>
        <Text style={styles.body}>Peça à consultoria um link individual para escolher uma senha nova. Tenha em mãos o endereço de e-mail cadastrado.</Text>
        <Link href="/help" style={styles.back}>Ver canais de atendimento</Link>
      </View>
    );
  }
  return <EmailRecoveryForm />;
}

function EmailRecoveryForm() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function sendLink() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail.includes('@')) {
      setMessage('Informe um e-mail válido.');
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      setMessage('O ambiente Supabase ainda não está configurado.');
      return;
    }

    setSubmitting(true);
    const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined'
      ? `${window.location.origin}/auth/callback?next=%2Freset-password`
      : Linking.createURL('auth/callback', { queryParams: { next: '/reset-password' } });
    try {
      const { error } = await client.auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
      setMessage(error
        ? 'Não foi possível enviar o link agora. Tente novamente mais tarde.'
        : 'Se o endereço estiver cadastrado, você receberá instruções para trocar a senha.');
    } catch {
      setMessage('Não foi possível conectar agora. Tente novamente mais tarde.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.page}>
      <Link href="/login" style={styles.back}>Voltar ao acesso</Link>
      <Text style={styles.title}>Recuperar acesso</Text>
      <Text style={styles.body}>Informe o e-mail da sua conta. Enviaremos as instruções se ele estiver cadastrado.</Text>
      <Text style={styles.label}>E-mail</Text>
      <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={setEmail} placeholder="voce@exemplo.com" placeholderTextColor={colors.muted} style={styles.input} value={email} />
      <Pressable accessibilityRole="button" disabled={submitting} onPress={() => void sendLink()} style={[styles.button, submitting && styles.disabled]}>
        <Text style={styles.buttonText}>{submitting ? 'Enviando…' : 'Enviar instruções'}</Text>
      </Pressable>
      {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
    </View>
  );
}

export function ResetPasswordScreen() {
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function updatePassword() {
    if (password.length < 10) {
      setMessage('Use uma senha com pelo menos 10 caracteres.');
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      setMessage('O ambiente Supabase ainda não está configurado.');
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await client.auth.updateUser({ password });
      if (error) {
        setMessage('O link venceu ou não é válido. Peça uma nova recuperação de acesso.');
        return;
      }
      setMessage('Senha atualizada. Você já pode entrar com a nova senha.');
    } catch {
      setMessage('Não foi possível conectar agora. Tente novamente mais tarde.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Escolha uma senha nova</Text>
      <Text style={styles.body}>Use pelo menos 10 caracteres.</Text>
      <Text style={styles.label}>Nova senha</Text>
      <TextInput autoCapitalize="none" autoComplete="new-password" onChangeText={setPassword} placeholder="Nova senha" placeholderTextColor={colors.muted} secureTextEntry style={styles.input} value={password} />
      <Pressable accessibilityRole="button" disabled={submitting} onPress={() => void updatePassword()} style={[styles.button, submitting && styles.disabled]}>
        <Text style={styles.buttonText}>{submitting ? 'Salvando…' : 'Salvar senha'}</Text>
      </Pressable>
      {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
      <Link href="/login" style={styles.back}>Ir para o acesso</Link>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: colors.canvas, paddingHorizontal: spacing.lg, paddingTop: spacing.xl },
  back: { color: colors.purpleDark, fontSize: 14, minHeight: 44, textAlignVertical: 'center' },
  title: { color: colors.ink, fontSize: 27, lineHeight: 34, fontWeight: '700', marginTop: spacing.lg },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: spacing.xs, marginBottom: spacing.lg },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600', marginTop: spacing.md, marginBottom: spacing.xs },
  input: { minHeight: 52, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  button: { minHeight: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple, borderRadius: radius.sm, marginTop: spacing.lg },
  disabled: { opacity: 0.65 },
  buttonText: { color: colors.surface, fontSize: 16, fontWeight: '700' },
  message: { color: colors.ink, fontSize: 14, lineHeight: 20, marginTop: spacing.md },
});
