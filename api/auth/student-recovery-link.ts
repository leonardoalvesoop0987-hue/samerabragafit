import { createClient } from '@supabase/supabase-js';

import { createAdminClient, jsonResponse, readSmallJson, requiredSetting, serverConfigurationReady } from '../push/server';

export default {
  async fetch(request: Request) {
    if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);
    const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!token) return jsonResponse({ error: 'unauthorized' }, 401);
    const url = requiredSetting('EXPO_PUBLIC_SUPABASE_URL');
    const key = requiredSetting('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
    const appUrl = requiredSetting('PWA_PUBLIC_URL');
    if (!url || !key || !appUrl || !serverConfigurationReady()) return jsonResponse({ error: 'service_unavailable' }, 503);

    const body = await readSmallJson(request);
    const studentId = body && typeof body === 'object' && 'studentId' in body ? body.studentId : null;
    if (typeof studentId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(studentId)) {
      return jsonResponse({ error: 'invalid_student' }, 400);
    }

    try {
      const auth = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
      const { data, error } = await auth.auth.getClaims(token);
      const ownerId = data?.claims?.sub;
      if (error || !ownerId) return jsonResponse({ error: 'unauthorized' }, 401);
      if (data?.claims.aal !== 'aal2') return jsonResponse({ error: 'mfa_required' }, 403);

      const admin = createAdminClient();
      const { data: workspace, error: workspaceError } = await admin.from('workspaces')
        .select('id').eq('owner_id', ownerId).maybeSingle();
      if (workspaceError) return jsonResponse({ error: 'service_unavailable' }, 503);
      if (!workspace) return jsonResponse({ error: 'forbidden' }, 403);

      const { data: student, error: studentError } = await admin.from('students')
        .select('profile_id').eq('id', studentId).eq('workspace_id', workspace.id).eq('status', 'active').maybeSingle();
      if (studentError) return jsonResponse({ error: 'service_unavailable' }, 503);
      if (!student?.profile_id) return jsonResponse({ error: 'student_not_found' }, 404);

      const { data: target, error: targetError } = await admin.auth.admin.getUserById(student.profile_id);
      if (targetError || !target.user?.email) return jsonResponse({ error: 'student_not_found' }, 404);

      const redirect = new URL('/auth/callback', appUrl);
      redirect.searchParams.set('next', '/reset-password');
      const link = await admin.auth.admin.generateLink({ type: 'recovery', email: target.user.email });
      if (link.error || !link.data.properties?.hashed_token) return jsonResponse({ error: 'recovery_unavailable' }, 503);
      redirect.searchParams.set('type', 'recovery');
      redirect.searchParams.set('token_hash', link.data.properties.hashed_token);
      return jsonResponse({ link: redirect.toString() });
    } catch {
      return jsonResponse({ error: 'service_unavailable' }, 503);
    }
  },
};
