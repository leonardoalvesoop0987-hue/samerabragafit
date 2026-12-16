import { createClient } from '@supabase/supabase-js';
import { jsonResponse, readSmallJson, requiredSetting } from '../push/server';
import { webInviteUrl } from '../../src/features/auth/invite-token';

export default {
  async fetch(request: Request) {
    if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);
    const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!bearer) return jsonResponse({ error: 'unauthorized' }, 401);
    const url = requiredSetting('EXPO_PUBLIC_SUPABASE_URL');
    const key = requiredSetting('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
    const apiKey = requiredSetting('RESEND_API_KEY');
    const from = requiredSetting('STUDENT_INVITE_FROM');
    const appUrl = requiredSetting('PWA_PUBLIC_URL');
    if (requiredSetting('STUDENT_INVITE_EMAIL_ENABLED') !== 'true' || !url || !key || !apiKey || !from || !appUrl) return jsonResponse({ error: 'service_unavailable' }, 503);
    let origin: string;
    try {
      const parsed = new URL(appUrl);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error();
      origin = parsed.origin;
    } catch { return jsonResponse({ error: 'service_unavailable' }, 503); }
    const body = await readSmallJson(request);
    const token = body && typeof body === 'object' && 'token' in body ? body.token : null;
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return jsonResponse({ error: 'invalid_invite' }, 400);
    try {
      const client = createClient(url, key, {
        global: { headers: { Authorization: `Bearer ${bearer}` } },
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
      const { error: authError } = await client.auth.getUser(bearer);
      if (authError) return jsonResponse({ error: 'unauthorized' }, 401);
      const { data: email, error } = await client.rpc('prepare_student_invite_email', { invitation_token: token });
      if (error || typeof email !== 'string') return jsonResponse({ error: 'invite_unavailable' }, 403);
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from, to: [email], subject: 'Convite para Sâmera Braga Treinos',
          text: `Você recebeu um convite da consultoria Sâmera Braga. Abra o link individual para criar sua conta ou entrar: ${webInviteUrl(origin, token)}\nO link vence em sete dias e só pode ser usado uma vez.`,
        }),
      });
      return response.ok ? jsonResponse({ sent: true }) : jsonResponse({ error: 'delivery_unavailable' }, 503);
    } catch { return jsonResponse({ error: 'service_unavailable' }, 503); }
  },
};
