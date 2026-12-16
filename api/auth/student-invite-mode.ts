import { createHash } from 'node:crypto';
import { createAdminClient, jsonResponse, readSmallJson, serverConfigurationReady } from '../push/server';

export default {
  async fetch(request: Request) {
    if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);
    const body = await readSmallJson(request);
    const token = body && typeof body === 'object' && 'token' in body ? body.token : null;
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return jsonResponse({ error: 'invalid_invite' }, 400);
    if (!serverConfigurationReady()) return jsonResponse({ error: 'service_unavailable' }, 503);
    try {
      const { data, error } = await createAdminClient().from('student_invites').select('delivery_mode')
        .eq('token_hash', createHash('sha256').update(token).digest('hex'))
        .is('accepted_at', null).is('revoked_at', null).gt('expires_at', new Date().toISOString()).maybeSingle();
      if (error) return jsonResponse({ error: 'service_unavailable' }, 503);
      if (!data) return jsonResponse({ error: 'invalid_invite' }, 404);
      return jsonResponse({ mode: data.delivery_mode });
    } catch { return jsonResponse({ error: 'service_unavailable' }, 503); }
  },
};
