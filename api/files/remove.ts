import { createClient } from '@supabase/supabase-js';

import { authenticatedUser, createAdminClient, jsonResponse, readSmallJson, requiredSetting } from '../push/server';

export default {
  async fetch(request: Request) {
    if (request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);
    const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!token || !(await authenticatedUser(request))) return jsonResponse({ error: 'unauthorized' }, 401);

    try {
      const body = await readSmallJson(request);
      const fileId = body && typeof body === 'object' && 'fileId' in body ? body.fileId : null;
      if (typeof fileId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(fileId)) {
        return jsonResponse({ error: 'invalid_file' }, 400);
      }

      const url = requiredSetting('EXPO_PUBLIC_SUPABASE_URL');
      const key = requiredSetting('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
      if (!url || !key) return jsonResponse({ error: 'service_unavailable' }, 503);
      const caller = createClient(url, key, { accessToken: async () => token });
      const started = await caller.rpc('begin_workspace_file_delete', { target_file: fileId });
      if (started.error) {
        return started.error.code === '42501'
          ? jsonResponse({ error: 'forbidden' }, 403)
          : jsonResponse({ error: 'remove_unavailable' }, 503);
      }
      const file = Array.isArray(started.data) ? started.data[0] : started.data;
      if (file?.deleted_at) return jsonResponse({ removed: true });
      if (!file?.object_path || !file.deletion_started_at) return jsonResponse({ error: 'remove_unavailable' }, 503);

      // The RPC verifies the caller and supplies the path. Pending files cannot be read using the caller's Storage credentials.
      const { error: removeError } = await createAdminClient().storage.from('private-student-files').remove([file.object_path]);
      if (removeError) return jsonResponse({ error: 'remove_unavailable' }, 503);
      const completed = await caller.rpc('complete_workspace_file_delete', { target_file: fileId });
      return completed.error || completed.data !== true
        ? jsonResponse({ error: 'remove_unavailable' }, 503)
        : jsonResponse({ removed: true });
    } catch {
      return jsonResponse({ error: 'remove_unavailable' }, 503);
    }
  },
};
