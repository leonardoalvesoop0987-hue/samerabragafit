import { router, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, spacing } from '@/constants/theme';
import { getSupabaseClient } from '@/lib/supabase';
import { useAuth } from './auth-context';
import { signInWithSharedInvite } from './shared-invite';
import { holdInviteToken, peekInviteToken, takeInviteToken } from './invite-token';
import { getStudentInviteMode } from './student-invite-delivery';

export default function AcceptInviteScreen() {
  const { token: raw } = useLocalSearchParams<{ token?: string | string[] }>();
  const [token] = useState(() =>
    (Array.isArray(raw) ? raw[0] : raw)
    || (Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.hash.slice(1)).get('token') : '')
    || peekInviteToken(),
  );
  const { session, isLoading, refreshAccountArea, signOut } = useAuth();
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [delivery, setDelivery] = useState<'assisted' | 'email' | null>(null);
  const [checking, setChecking] = useState(Boolean(token));
  const [checkAttempt, setCheckAttempt] = useState(0);

  useEffect(() => {
    if (token && peekInviteToken() === token) takeInviteToken();
    if (Platform.OS === 'web' && typeof window !== 'undefined' && token) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, [token]);
  useEffect(() => {
    let active = true;
    if (!token) return;
    setChecking(true);
    void getStudentInviteMode(token).then((value) => { if (active) setDelivery(value); })
      .catch(() => { if (active) setMessage('O convite está indisponível ou a conexão falhou. Peça um novo link à Sâmera se o problema continuar.'); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [token, checkAttempt]);

  async function accept() {
    const client = getSupabaseClient();
    if (!client || !token) { setMessage('Peça um novo convite à Sâmera.'); return; }
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError || !user) throw new Error('Entre na conta do convite e tente novamente.');
    const { error } = await client.rpc('accept_student_invite', { invitation_token: token });
    if (error) {
      setMessage('O convite venceu, foi usado ou pertence a outro e-mail. Confira a conta ou peça um novo link à Sâmera.');
      return;
    }
    const area = await refreshAccountArea(user.id);
    if (area !== 'student') { setMessage('O vínculo foi aceito. Confira a conexão e entre novamente.'); return; }
    router.replace({ pathname: '/student-intake', params: { onboarding: '1' } });
  }

  async function submit() {
    if (busy || !token || !delivery) return;
    const client = getSupabaseClient();
    const normalized = email.trim().toLowerCase();
    if (!client) { setMessage('O acesso ainda não está configurado.'); return; }
    if (!session && (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized) || !password)) {
      setMessage('Informe o e-mail do convite e a senha.'); return;
    }
    if (!session && mode === 'new' && (name.trim().length < 2 || password.length < 10 || password !== confirmation)) {
      setMessage('Informe seu nome e confirme uma senha de pelo menos 10 caracteres.'); return;
    }
    setBusy(true); setMessage('');
    try {
      if (!session) {
        if (mode === 'new' && delivery === 'email') {
          holdInviteToken(token);
          const emailRedirectTo = Platform.OS === 'web' && typeof window !== 'undefined'
            ? `${window.location.origin}/auth/callback?next=%2Flogin`
            : Linking.createURL('auth/callback', { queryParams: { next: '/login' } });
          const { data, error } = await client.auth.signUp({
            email: normalized, password, options: { data: { full_name: name.trim() }, emailRedirectTo },
          });
          if (error) throw error;
          if (data.session) {
            await client.auth.signOut({ scope: 'local' });
            setMessage('A confirmação por e-mail está indisponível. Peça à consultoria para conferir a configuração.');
          } else {
            setMode('existing'); setPassword(''); setConfirmation('');
            setMessage('Confirme o e-mail recebido. Depois, abra novamente o convite original e escolha “Já tenho conta”.');
          }
          return;
        } else if (mode === 'new') {
          await signInWithSharedInvite(client, { kind: 'student', token, fullName: name.trim(), email: normalized, password });
        } else {
          const { error } = await client.auth.signInWithPassword({ email: normalized, password });
          if (error) { setMessage('Confira o e-mail e a senha. Se necessário, peça ajuda para recuperar o acesso.'); return; }
        }
      }
      await accept();
    } catch {
      setMessage('Não foi possível concluir o acesso. Confira seus dados e a conexão. Se já criou a conta, escolha “Já tenho conta” para retomar.');
    } finally { setBusy(false); }
  }

  async function switchAccount() {
    setBusy(true); setMessage('');
    try { await signOut(); setPassword(''); setConfirmation(''); }
    catch { setMessage('Não foi possível sair da conta. Tente novamente.'); }
    finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" onPress={() => router.replace('/login')} style={styles.touch}><Text style={styles.link}>Voltar ao acesso</Text></Pressable>
          <Text accessibilityRole="header" style={styles.title}>{mode === 'new' && !session ? 'Crie sua conta' : 'Aceitar convite'}</Text>
          <Text style={styles.body}>Confirme o e-mail usado no convite da consultoria.</Text>
          {checking ? <Text style={styles.body}>Conferindo convite…</Text> : null}
          {!checking && token && !delivery ? <Pressable accessibilityRole="button" onPress={() => { setMessage(''); setCheckAttempt((n) => n + 1); }} style={styles.touch}><Text style={styles.link}>Tentar conferir convite novamente</Text></Pressable> : null}
          {delivery === 'email' && !session ? <Text style={styles.body}>A nova conta precisa confirmar a posse do e-mail antes de aceitar o vínculo.</Text> : null}
          {!token ? <Text accessibilityRole="alert" style={styles.error}>Este link está incompleto. Peça outro convite à Sâmera.</Text> : null}
          {session ? <>
            <Text style={styles.body}>Conta conectada: {session.user.email}</Text>
            <Pressable accessibilityRole="button" onPress={() => void switchAccount()} disabled={busy} style={styles.touch}><Text style={styles.link}>Trocar de conta</Text></Pressable>
          </> : <>
            <View style={styles.row}>
              {(['new', 'existing'] as const).map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: mode === item }} onPress={() => { setMode(item); setMessage(''); setPassword(''); setConfirmation(''); }} style={[styles.choice, mode === item && styles.selected]}>
                <Text style={styles.link}>{item === 'new' ? 'Criar minha conta' : 'Já tenho conta'}</Text>
              </Pressable>)}
            </View>
            {mode === 'new' ? <Field label="Nome completo" value={name} onChange={setName} autoComplete="name" /> : null}
            <Field label="E-mail do convite" value={email} onChange={setEmail} autoComplete="email" email />
            <Field label="Senha" value={password} onChange={setPassword} autoComplete={mode === 'new' ? 'new-password' : 'current-password'} secure={!visible} />
            {mode === 'new' ? <Field label="Confirmar senha" value={confirmation} onChange={setConfirmation} autoComplete="new-password" secure={!visible} /> : null}
            <Pressable accessibilityRole="button" onPress={() => setVisible(!visible)} style={styles.touch}><Text style={styles.link}>{visible ? 'Ocultar senha' : 'Mostrar senha'}</Text></Pressable>
            {mode === 'existing' ? <Pressable accessibilityRole="button" onPress={() => {
              holdInviteToken(token);
              router.push('/forgot-password');
            }} style={styles.touch}><Text style={styles.link}>Esqueci minha senha</Text></Pressable> : null}
          </>}
          {message ? <Text accessibilityRole="alert" style={styles.error}>{message}</Text> : null}
          <Pressable accessibilityRole="button" disabled={busy || isLoading || checking || !delivery} onPress={() => void submit()} style={[styles.button, (busy || !delivery) && styles.disabled]}>
            <Text style={styles.buttonText}>{busy ? 'Aguarde…' : session || mode === 'existing' ? 'Aceitar convite' : 'Criar conta e aceitar convite'}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, value, onChange, autoComplete, secure, email }: {
  label: string; value: string; onChange: (v: string) => void;
  autoComplete: 'name' | 'email' | 'new-password' | 'current-password'; secure?: boolean; email?: boolean;
}) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text>
    <TextInput accessibilityLabel={label} autoComplete={autoComplete} autoCapitalize={email || secure ? 'none' : 'words'}
      keyboardType={email ? 'email-address' : 'default'} secureTextEntry={secure} onChangeText={onChange}
      maxLength={email ? 254 : label === 'Nome completo' ? 160 : 72} style={styles.input} value={value} />
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.canvas }, flex: { flex: 1 },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: spacing.lg, gap: spacing.md },
  title: { color: colors.ink, fontSize: 30, fontWeight: '700' }, body: { color: colors.muted, fontSize: 16, lineHeight: 23 },
  field: { gap: spacing.xs }, label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  input: { minHeight: 50, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: colors.surface, color: colors.ink, fontSize: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }, choice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm },
  selected: { backgroundColor: '#F1E9FA', borderColor: colors.purple }, touch: { minHeight: 44, justifyContent: 'center' },
  link: { color: colors.purpleDark, fontSize: 15, fontWeight: '600' }, error: { color: colors.danger, fontSize: 15, lineHeight: 21 },
  button: { minHeight: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.purple, borderRadius: radius.sm },
  buttonText: { color: colors.surface, fontSize: 16, fontWeight: '700' }, disabled: { opacity: 0.6 },
});
