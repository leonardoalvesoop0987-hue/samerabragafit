import { Link, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { colors, radius, spacing } from '@/constants/theme';
import { resolveAccountArea } from '@/features/auth/account-area';
import { getCoachMfaState } from '@/features/auth/coach-mfa';
import { safePostLoginPath } from '@/features/auth/return-path';
import { clearTrainingDataForAccount } from '@/features/training/training-session-sqlite';
import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase';

export function LoginScreen() {
  const params = useLocalSearchParams<{ returnTo?: string | string[] }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function signIn() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail.includes('@') || password.length === 0) {
      setMessage('Informe um e-mail e uma senha válidos.');
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setMessage('O acesso on-line ainda aguarda a configuração do ambiente Supabase.');
      return;
    }

    setSubmitting(true);
    setMessage('');
    try {
      const { data, error } = await client.auth.signInWithPassword({ email: normalizedEmail, password });
      if (error || !data.user) {
        setMessage('Não foi possível entrar. Confira os dados ou peça um novo convite à Sâmera.');
        return;
      }

      const area = await resolveAccountArea(client, data.user.id);
      if (area === 'coach') {
        const returnTo = safePostLoginPath(typeof params.returnTo === 'string' ? params.returnTo : null, area);
        const mfaState = await getCoachMfaState(client);
        if (mfaState === 'ready') router.replace(returnTo ?? '/(coach)');
        else router.replace({ pathname: mfaState === 'setup-required' ? '/mfa-enroll' : '/mfa-challenge', params: returnTo ? { next: returnTo } : {} });
      } else if (area === 'student') {
        const returnTo = safePostLoginPath(typeof params.returnTo === 'string' ? params.returnTo : null, area);
        router.replace(returnTo ?? '/(student)');
      } else {
        await clearTrainingDataForAccount(data.user.id);
        await client.auth.signOut();
        setMessage('Esta conta ainda não está vinculada à consultoria. Fale com a Sâmera.');
      }
    } catch {
      setMessage('Não foi possível conectar agora. Confira a rede e tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <Link href="/" style={styles.backLink}>Voltar</Link>
          <BrandLogo />
          <Text style={styles.title}>Acesse sua conta</Text>
          <Text style={styles.body}>Entre com o e-mail e a senha da sua conta.</Text>

          <View style={styles.form}>
            <Text style={styles.label}>E-mail</Text>
            <TextInput
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              onChangeText={setEmail}
              placeholder="voce@exemplo.com"
              placeholderTextColor={colors.muted}
              style={styles.input}
              textContentType="emailAddress"
              value={email}
            />
            <Text style={styles.label}>Senha</Text>
            <TextInput
              autoCapitalize="none"
              autoComplete="current-password"
              onChangeText={setPassword}
              onSubmitEditing={() => void signIn()}
              placeholder="Sua senha"
              placeholderTextColor={colors.muted}
              secureTextEntry
              style={styles.input}
              textContentType="password"
              value={password}
            />
            <Pressable accessibilityRole="button" disabled={submitting} onPress={() => void signIn()} style={[styles.submit, submitting && styles.disabled]}>
              <Text style={styles.submitText}>{submitting ? 'Entrando…' : 'Entrar'}</Text>
            </Pressable>
            {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
            <Link href="/forgot-password" style={styles.forgotLink}>Esqueci minha senha</Link>
            <Link href="/student-registration" style={styles.forgotLink}>Criar conta de aluna</Link>
          </View>
          {!isSupabaseConfigured ? <Text style={styles.environmentNote}>O acesso on-line está indisponível no momento.</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl },
  backLink: { color: colors.purpleDark, fontSize: 15, minHeight: 44, textAlignVertical: 'center' },
  title: { color: colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: spacing.xs },
  form: { gap: spacing.sm, marginTop: spacing.xl },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600', marginTop: spacing.sm },
  input: { minHeight: 52, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  submit: { minHeight: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple, borderRadius: radius.sm, marginTop: spacing.md },
  disabled: { opacity: 0.65 },
  submitText: { color: colors.surface, fontSize: 16, fontWeight: '700' },
  message: { color: colors.danger, fontSize: 14, lineHeight: 20, marginTop: spacing.xs },
  forgotLink: { color: colors.purpleDark, fontSize: 14, alignSelf: 'center', minHeight: 44, textAlignVertical: 'center' },
  environmentNote: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 'auto', paddingTop: spacing.xl },
});
