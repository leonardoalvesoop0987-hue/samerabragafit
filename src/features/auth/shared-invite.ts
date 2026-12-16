import type { SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

export async function signInWithSharedInvite(client: SupabaseClient, invite: {
  kind: 'student' | 'staff'; token: string; fullName: string; email: string; password: string;
}) {
  const { email, password } = invite;
  const credentials = { email, password };
  const existing = await client.auth.signInWithPassword(credentials);
  if (existing.data.session) return;
  if (existing.error?.code !== 'invalid_credentials') throw existing.error ?? new Error('Sessão indisponível.');

  const apiBase = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_PWA_URL ?? 'https://samera-braga-treinos.vercel.app').replace(/\/$/, '');
  const response = await fetch(`${apiBase}/api/auth/accept-shared-invite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(invite),
  });
  if (!response.ok) throw new Error('Confira o e-mail, a senha e a validade do convite ou peça ajuda à consultoria.');

  const signedIn = await client.auth.signInWithPassword(credentials);
  if (!signedIn.data.session) throw signedIn.error ?? new Error('Sessão indisponível.');
}
