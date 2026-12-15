import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';
import { getSupabaseClient } from '@/lib/supabase';
import { safePostLoginPath } from './return-path';
import { useAuth } from './auth-context';

export function MfaChallengeScreen() {
  const params = useLocalSearchParams<{ next?: string | string[] }>();
  const { session, area, isLoading } = useAuth();
  const nextPath = safePostLoginPath(typeof params.next === 'string' ? params.next : null, 'coach');
  const [factorId, setFactorId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (isLoading) return;
    if (!session) {
      router.replace(nextPath ? { pathname: '/login', params: { returnTo: nextPath } } : '/login');
      return;
    }
    if (area !== 'coach') {
      const returnTo = area === 'student' ? safePostLoginPath(nextPath, 'student') : null;
      router.replace(returnTo ?? (area === 'student' ? '/(student)' : '/login'));
      return;
    }
    const client = getSupabaseClient();
    if (!client) { setMessage('O ambiente Supabase não está configurado.'); return; }
    void client.auth.mfa.listFactors().then(({ data, error }) => {
      if (error) { setMessage('Não foi possível localizar a verificação em duas etapas.'); return; }
      const factor = data.totp.find((candidate) => candidate.status === 'verified');
      if (!factor) router.replace({ pathname: '/mfa-enroll', params: nextPath ? { next: nextPath } : {} });
      else setFactorId(factor.id);
    });
  }, [area, isLoading, nextPath, session]);

  async function verify() {
    const client = getSupabaseClient();
    if (!client || !factorId || !/^\d{6}$/.test(code)) {
      setMessage('Informe o código de seis dígitos do autenticador.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code });
      if (error) { setMessage('O código expirou ou não corresponde. Tente o código atual.'); return; }
      router.replace(nextPath ?? '/(coach)');
    } catch {
      setMessage('Não foi possível verificar o código agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  if (isLoading || !session || area !== 'coach') return <AuthPanel eyebrow="ACESSO DA EQUIPE" title="Conferindo seu acesso" body="Aguarde enquanto validamos sua sessão."><ActivityIndicator color={colors.purple} /></AuthPanel>;

  return (
    <AuthPanel eyebrow="ACESSO DA EQUIPE" title="Confirme sua identidade" body="Digite o código atual do aplicativo autenticador para abrir a área da consultoria.">
      <TextInput accessibilityLabel="Código de verificação" autoComplete="one-time-code" keyboardType="number-pad" maxLength={6} onChangeText={(value) => setCode(value.replace(/\D/g, ''))} placeholder="000000" placeholderTextColor={colors.muted} style={styles.code} value={code} />
      {message ? <Text accessibilityRole="alert" style={styles.error}>{message}</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void verify()} style={[styles.button, busy && styles.disabled]}><Text style={styles.buttonText}>{busy ? 'Verificando…' : 'Confirmar código'}</Text></Pressable>
    </AuthPanel>
  );
}

export function MfaEnrollScreen() {
  const params = useLocalSearchParams<{ next?: string | string[] }>();
  const { session, area, isLoading } = useAuth();
  const nextPath = safePostLoginPath(typeof params.next === 'string' ? params.next : null, 'coach');
  const [factorId, setFactorId] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Preparando verificação…');

  useEffect(() => {
    if (isLoading) return;
    if (!session) {
      router.replace(nextPath ? { pathname: '/login', params: { returnTo: nextPath } } : '/login');
      return;
    }
    if (area !== 'coach') {
      const returnTo = area === 'student' ? safePostLoginPath(nextPath, 'student') : null;
      router.replace(returnTo ?? (area === 'student' ? '/(student)' : '/login'));
      return;
    }
    const client = getSupabaseClient();
    if (!client) { setMessage('O ambiente Supabase não está configurado.'); return; }
    let active = true;
    void client.auth.mfa.listFactors().then(async ({ data, error }) => {
      if (error) throw error;
      if (data.totp.some((factor) => factor.status === 'verified')) {
        router.replace({ pathname: '/mfa-challenge', params: nextPath ? { next: nextPath } : {} });
        return;
      }
      const { data: enrolled, error: enrollError } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Sâmera Braga Treinos' });
      if (enrollError) throw enrollError;
      if (!active) return;
      setFactorId(enrolled.id);
      setSecret(enrolled.totp.secret);
      setMessage('Adicione esta chave no aplicativo autenticador e confirme com o código gerado.');
    }).catch(() => {
      if (active) setMessage('Não foi possível iniciar o cadastro. Tente entrar novamente.');
    });
    return () => { active = false; };
  }, [area, isLoading, nextPath, session]);

  async function verifyEnrollment() {
    const client = getSupabaseClient();
    if (!client || !factorId || !/^\d{6}$/.test(code)) {
      setMessage('Informe o código de seis dígitos do autenticador.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code });
      if (error) { setMessage('O código expirou ou não corresponde. Tente novamente.'); return; }
      router.replace(nextPath ?? '/(coach)');
    } catch {
      setMessage('Não foi possível confirmar o cadastro agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  if (isLoading || !session || area !== 'coach') return <AuthPanel eyebrow="CONFIGURAÇÃO DA EQUIPE" title="Conferindo seu acesso" body="Aguarde enquanto validamos sua sessão."><ActivityIndicator color={colors.purple} /></AuthPanel>;

  return (
    <AuthPanel eyebrow="CONFIGURAÇÃO DA EQUIPE" title="Ative a verificação em duas etapas" body={message}>
      {secret ? <View style={styles.secretCard}><Text style={styles.secretLabel}>Chave de cadastro</Text><Text selectable style={styles.secret}>{secret}</Text></View> : null}
      {secret ? <Text style={styles.body}>No autenticador, escolha adicionar uma conta por chave e use o tipo baseado em tempo.</Text> : null}
      {secret ? <TextInput accessibilityLabel="Código de confirmação" autoComplete="one-time-code" keyboardType="number-pad" maxLength={6} onChangeText={(value) => setCode(value.replace(/\D/g, ''))} placeholder="Código de seis dígitos" placeholderTextColor={colors.muted} style={styles.input} value={code} /> : null}
      {message.startsWith('Não foi possível') ? <Text accessibilityRole="alert" style={styles.error}>{message}</Text> : null}
      {secret ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => void verifyEnrollment()} style={[styles.button, busy && styles.disabled]}><Text style={styles.buttonText}>{busy ? 'Ativando…' : 'Ativar verificação'}</Text></Pressable> : null}
    </AuthPanel>
  );
}

function AuthPanel({ eyebrow, title, body, children }: { eyebrow: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView style={styles.center} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.copy}><Text style={styles.eyebrow}>{eyebrow}</Text><Text style={styles.title}>{title}</Text><Text style={styles.body}>{body}</Text></View>
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas, padding: spacing.lg },
  center: { flex: 1, width: '100%', maxWidth: 500, alignSelf: 'center', justifyContent: 'center', gap: spacing.md },
  copy: { gap: spacing.sm },
  eyebrow: { color: colors.purpleDark, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  title: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '700' },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  input: { minHeight: 52, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  code: { minHeight: 58, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 24, letterSpacing: 8, textAlign: 'center' },
  secretCard: { gap: spacing.xs, padding: spacing.md, borderRadius: radius.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  secretLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  secret: { color: colors.ink, fontSize: 17, fontWeight: '700', letterSpacing: 1 },
  button: { minHeight: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple, borderRadius: radius.sm, marginTop: spacing.xs },
  buttonText: { color: colors.surface, fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.65 },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
});
