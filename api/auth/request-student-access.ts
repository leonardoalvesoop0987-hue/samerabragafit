import { createHmac } from 'node:crypto';

import { createAdminClient, jsonResponse, requiredSetting, serverConfigurationReady } from '../push/server';

export const config = { api: { bodyParser: false } };

export function allowedOrigin(origin: string | null) {
  if (!origin) return false;
  const configured = requiredSetting('STUDENT_ACCESS_ALLOWED_ORIGINS')?.split(',').map((value) => value.trim()).filter(Boolean);
  const allowed = configured?.length ? configured : ['https://samera-braga-treinos.vercel.app'];
  if (!configured?.length && process.env.NODE_ENV === 'development' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return allowed.includes(origin);
}

export default {
  async fetch(request: Request) {
    if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);
    if (!allowedOrigin(request.headers.get('origin'))) return jsonResponse({ error: 'forbidden' }, 403);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return jsonResponse({ error: 'invalid_request' }, 400);
    if (Number(request.headers.get('content-length') ?? 0) > 2048) return jsonResponse({ error: 'invalid_request' }, 413);
    let body: unknown;
    try {
      const reader = request.body?.getReader();
      if (!reader) return jsonResponse({ error: 'invalid_request' }, 400);
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2048) { await reader.cancel(); return jsonResponse({ error: 'invalid_request' }, 413); }
        chunks.push(value);
      }
      body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    } catch { return jsonResponse({ error: 'invalid_request' }, 400); }
    if (!body || typeof body !== 'object') return jsonResponse({ error: 'invalid_request' }, 400);
    const { name, email } = body as Record<string, unknown>;
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 160
      || typeof email !== 'string' || email.trim().length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      return jsonResponse({ error: 'invalid_request' }, 400);
    }
    if (!serverConfigurationReady()) return jsonResponse({ error: 'service_unavailable' }, 503);
    try {
      const admin = createAdminClient();
      const configuredId = requiredSetting('STUDENT_ACCESS_WORKSPACE_ID');
      // A single-workspace installation can resolve its destination without a public identifier.
      let workspaceId = configuredId;
      if (!workspaceId) {
        const { data, error } = await admin.from('workspaces').select('id').limit(2);
        if (error || data?.length !== 1) return jsonResponse({ error: 'service_unavailable' }, 503);
        workspaceId = data[0].id;
      }
      const secret = requiredSetting('STUDENT_ACCESS_RATE_LIMIT_SECRET') ?? requiredSetting('SUPABASE_SERVICE_ROLE_KEY');
      if (!secret) return jsonResponse({ error: 'service_unavailable' }, 503);
      // Vercel supplies this header at its edge. Other hosts must set it at their trusted proxy.
      const address = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
        ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
        ?? 'unknown';
      const rateKey = createHmac('sha256', secret).update(`student-access:${workspaceId}:${address}`).digest('hex');
      const { error } = await admin.rpc('submit_student_access_request', {
        target_workspace: workspaceId, student_name: name.trim(), student_email: email.trim().toLowerCase(), rate_key: rateKey,
      });
      if (error) return jsonResponse({ error: 'service_unavailable' }, 503);
      return jsonResponse({ received: true }, 202);
    } catch { return jsonResponse({ error: 'service_unavailable' }, 503); }
  },
};
