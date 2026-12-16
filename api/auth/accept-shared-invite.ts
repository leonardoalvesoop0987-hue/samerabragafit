import { createHash } from 'node:crypto';

import { createAdminClient, jsonResponse, readSmallJson, serverConfigurationReady } from '../push/server';

const inviteTables = { student: 'student_invites', staff: 'staff_invites' } as const;

export default {
  async fetch(request: Request) {
    if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      return jsonResponse({ error: 'invalid_invite' }, 400);
    }

    const body = await readSmallJson(request);
    if (!body || typeof body !== 'object') return jsonResponse({ error: 'invalid_invite' }, 400);
    const { kind, token, email, fullName, password } = body as Record<string, unknown>;
    if ((kind !== 'student' && kind !== 'staff')
      || typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)
      || typeof email !== 'string' || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
      || typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.length > 160
      || typeof password !== 'string' || password.length < 10 || Buffer.byteLength(password, 'utf8') > 72) {
      return jsonResponse({ error: 'invalid_invite' }, 400);
    }
    if (!serverConfigurationReady()) return jsonResponse({ error: 'service_unavailable' }, 503);

    try {
      const admin = createAdminClient();
      let query = admin.from(inviteTables[kind])
        .select('id')
        .eq('token_hash', createHash('sha256').update(token).digest('hex'))
        .eq('email', email)
        .gt('expires_at', new Date().toISOString())
        .is('accepted_at', null)
        .is('revoked_at', null);
      if (kind === 'student') query = query.eq('delivery_mode', 'assisted');
      const { data, error } = await query.maybeSingle();
      if (error) return jsonResponse({ error: 'service_unavailable' }, 503);
      if (!data) return jsonResponse({ error: 'invalid_invite' }, 404);

      // The shared link grants account creation. The authenticated invitation RPC still
      // locks and consumes the invitation and decides whether the account may join.
      const result = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName.trim() },
      });
      if (result.error) return jsonResponse({ error: 'account_not_created' }, 409);
      return jsonResponse({ created: true }, 201);
    } catch {
      return jsonResponse({ error: 'service_unavailable' }, 503);
    }
  },
};
