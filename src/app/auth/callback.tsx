import type { EmailOtpType } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text } from 'react-native';

import { colors, spacing } from '@/constants/theme';
import { resolveAccountArea } from '@/features/auth/account-area';
import { useAuth } from '@/features/auth/auth-context';
import { getCoachMfaState } from '@/features/auth/coach-mfa';
import { hasPendingInviteToken } from '@/features/auth/invite-token';
import { safeEmailCallbackPath } from '@/features/auth/return-path';
import { getSupabaseClient } from '@/lib/supabase';

export default function AuthCallback() {
  const { refreshAccountArea } = useAuth();
  const [message, setMessage] = useState('Confirmando o acesso…');
  const [confirmationDone, setConfirmationDone] = useState(false);

  useEffect(() => {
    let active = true;
    const handled = new Set<string>();

    async function finish(url: string) {
      if (!active || handled.has(url)) return;
      handled.add(url);
      const client = getSupabaseClient();
      if (!client) {
        setMessage('Este app ainda não está ligado ao ambiente Supabase.');
        return;
      }

      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        setMessage('O link de acesso está incompleto. Peça um link novo.');
        return;
      }
      // Keep credentials only in this invocation. Never leave them in browser history.
      if (typeof window !== 'undefined' && window.location.pathname === '/auth/callback') {
        window.history.replaceState(window.history.state, '', '/auth/callback');
      }

      const fragment = new URLSearchParams(parsed.hash.replace(/^#/, ''));
      const code = parsed.searchParams.get('code');
      const tokenHash = parsed.searchParams.get('token_hash') ?? fragment.get('token_hash');
      const otpType = parsed.searchParams.get('type') ?? fragment.get('type');
      const accessToken = fragment.get('access_token') ?? parsed.searchParams.get('access_token');
      const refreshToken = fragment.get('refresh_token') ?? parsed.searchParams.get('refresh_token');
      let error: Error | null = null;

      if (code) {
        ({ error } = await client.auth.exchangeCodeForSession(code));
      } else if (tokenHash && otpType && ['invite', 'recovery', 'signup', 'magiclink', 'email_change', 'email'].includes(otpType)) {
        ({ error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: otpType as EmailOtpType }));
      } else if (accessToken && refreshToken) {
        ({ error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }));
      } else {
        const description = parsed.searchParams.get('error_description') ?? fragment.get('error_description');
        setMessage(description ? 'Este link expirou ou foi recusado. Peça outro.' : 'O link não contém um código de acesso válido.');
        return;
      }

      if (error) {
        setMessage('Este link expirou ou já foi usado. Peça um novo link à Sâmera.');
        return;
      }

      const next = parsed.searchParams.get('next');
      if (next === '/login') {
        await client.auth.signOut({ scope: 'local' });
        if (active) {
          setConfirmationDone(true);
          setMessage('E-mail confirmado. Abra novamente o convite original e escolha “Já tenho conta”.');
        }
        return;
      }
      if (next === '/reset-password') {
        router.replace('/reset-password');
        return;
      }
      if (next === '/accept-invite') {
        const invitationToken = parsed.searchParams.get('token');
        if (!invitationToken) {
          setMessage('O link de convite está incompleto. Peça um novo convite à Sâmera.');
          return;
        }
        const { error: inviteError } = await client.rpc('accept_student_invite', { invitation_token: invitationToken });
        if (inviteError) {
          setMessage('O convite venceu, já foi usado ou pertence a outro e-mail. Peça um novo convite à Sâmera.');
          return;
        }
        const { data: { user }, error: userError } = await client.auth.getUser();
        if (userError || !user) {
          setMessage('O convite foi aceito, mas não foi possível confirmar a conta. Volte ao acesso e tente novamente.');
          return;
        }
        try {
          const area = await refreshAccountArea(user.id);
          if (area !== 'student') {
            setMessage('O convite foi aceito, mas o vínculo da conta ainda não foi confirmado. Confira a rede e tente novamente.');
            return;
          }
        } catch {
          setMessage('O convite foi aceito, mas não foi possível atualizar o acesso. Confira a rede e tente novamente.');
          return;
        }
        router.replace('/(student)');
        return;
      }
      if (next === '/accept-staff-invite') {
        const invitationToken = parsed.searchParams.get('token');
        if (!invitationToken) {
          setMessage('O link do convite está incompleto. Peça outro à proprietária da consultoria.');
          return;
        }
        const { error: inviteError } = await client.rpc('accept_staff_invite', { invitation_token: invitationToken });
        if (inviteError) {
          setMessage('O convite expirou, já foi usado ou pertence a outro e-mail. Peça outro à proprietária.');
          return;
        }
        const { data: { user }, error: userError } = await client.auth.getUser();
        if (userError || !user) {
          setMessage('O convite foi aceito, mas não foi possível confirmar a conta. Volte ao acesso e tente novamente.');
          return;
        }
        try {
          const area = await refreshAccountArea(user.id);
          if (area !== 'coach') {
            setMessage('O convite foi aceito, mas o vínculo da equipe ainda não foi confirmado. Confira a rede.');
            return;
          }
          const mfaState = await getCoachMfaState(client);
          router.replace(mfaState === 'ready' ? '/(coach)' : mfaState === 'setup-required' ? '/mfa-enroll' : '/mfa-challenge');
        } catch {
          setMessage('O convite foi aceito, mas não foi possível atualizar o acesso. Confira a rede e tente novamente.');
        }
        return;
      }

      const safeNext = safeEmailCallbackPath(next);

      const { data: { user }, error: userError } = await client.auth.getUser();
      if (userError || !user) {
        setMessage('Não foi possível confirmar a conta. Volte ao acesso e tente novamente.');
        return;
      }

      try {
        const area = await resolveAccountArea(client, user.id);
        if (!active) return;
        if (area === 'coach') {
          const mfaState = await getCoachMfaState(client);
          if (!active) return;
          if (mfaState === 'ready') router.replace(safeNext ?? '/(coach)');
          else router.replace({ pathname: mfaState === 'setup-required' ? '/mfa-enroll' : '/mfa-challenge', params: safeNext ? { next: safeNext } : {} });
        }
        else if (area === 'student') router.replace(safeNext ?? '/(student)');
        else setMessage('A conta ainda não tem vínculo ativo com a consultoria.');
      } catch {
        setMessage('Não foi possível confirmar o vínculo. Confira a rede e tente novamente.');
      }
    }

    const subscription = Linking.addEventListener('url', ({ url }) => { void finish(url); });
    void Linking.getInitialURL().then((url) => {
      if (url) return finish(url);
      setMessage('Abra este app pelo link recebido para concluir o acesso.');
    }).catch(() => setMessage('Não foi possível ler o link. Peça um novo acesso.'));

    return () => {
      active = false;
      subscription.remove();
    };
  }, [refreshAccountArea]);

  return (
    <SafeAreaView style={styles.page}>
      {!confirmationDone ? <ActivityIndicator color={colors.purple} /> : null}
      <Text accessibilityRole="alert" style={styles.message}>{message}</Text>
      {confirmationDone && hasPendingInviteToken() ? <Pressable accessibilityRole="button" onPress={() => router.replace('/accept-invite')}>
        <Text style={styles.message}>Voltar ao convite</Text>
      </Pressable> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg, backgroundColor: colors.canvas },
  message: { maxWidth: 420, color: colors.ink, fontSize: 15, lineHeight: 22, textAlign: 'center' },
});
