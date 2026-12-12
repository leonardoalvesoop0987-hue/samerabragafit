import { jsonResponse, requiredSetting } from './server';

export default {
  async fetch(request: Request) {
    if (request.method !== 'GET') return jsonResponse({ error: 'method_not_allowed' }, 405);
    const publicKey = requiredSetting('VAPID_PUBLIC_KEY');
    if (!publicKey) return jsonResponse({ error: 'push_not_configured' }, 503);
    return jsonResponse({ publicKey });
  },
};
