import { createAdminClient, authenticatedUser, jsonResponse, readSmallJson, requiredSetting, serverConfigurationReady } from './server';

type SubscriptionBody = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

type EndpointBody = { endpoint: string };

function isEndpointBody(value: unknown): value is EndpointBody {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<EndpointBody>;
  if (typeof candidate.endpoint !== 'string' || candidate.endpoint.length > 4096) return false;
  try {
    const endpoint = new URL(candidate.endpoint);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || (endpoint.port && endpoint.port !== '443')) return false;
    const host = endpoint.hostname.toLowerCase();
    const knownPushService = host === 'fcm.googleapis.com'
      || host.endsWith('.push.apple.com')
      || host === 'push.services.mozilla.com'
      || host.endsWith('.push.services.mozilla.com')
      || host.endsWith('.notify.windows.com');
    if (!knownPushService) return false;
  } catch {
    return false;
  }
  return true;
}

function isSubscriptionBody(value: unknown): value is SubscriptionBody {
  if (!isEndpointBody(value)) return false;
  const candidate = value as Partial<SubscriptionBody>;
  const isKey = (key: unknown) => typeof key === 'string'
    && key.length >= 16
    && key.length <= 256
    && /^[A-Za-z0-9_-]+$/.test(key);
  return Boolean(
    candidate.keys
    && isKey(candidate.keys.p256dh)
    && isKey(candidate.keys.auth),
  );
}

async function cancelQueuedDeliveries(client: ReturnType<typeof createAdminClient>, subscriptionId: string, code: string) {
  const { error } = await client.from('push_deliveries')
    .update({ status: 'cancelled', failure_code: code, locked_until: null })
    .eq('subscription_id', subscriptionId)
    .in('status', ['pending', 'processing']);
  return !error;
}

export default {
  async fetch(request: Request) {
    if (request.method !== 'POST' && request.method !== 'DELETE') {
      return jsonResponse({ error: 'method_not_allowed' }, 405);
    }
    if (!serverConfigurationReady()) return jsonResponse({ error: 'push_not_configured' }, 503);
    const user = await authenticatedUser(request);
    if (!user) return jsonResponse({ error: 'unauthorized' }, 401);

    const body = await readSmallJson(request);
    if (request.method === 'POST' ? !isSubscriptionBody(body) : !isEndpointBody(body)) {
      return jsonResponse({ error: 'invalid_subscription' }, 400);
    }
    const endpointBody = body as EndpointBody;
    const subscriptionBody = request.method === 'POST' ? body as SubscriptionBody : null;
    if (request.method === 'POST' && !requiredSetting('VAPID_PUBLIC_KEY')) {
      return jsonResponse({ error: 'push_not_configured' }, 503);
    }

    const client = createAdminClient();
    const { data: existing, error: lookupError } = await client.from('push_subscriptions')
      .select('id,user_id')
      .eq('endpoint', endpointBody.endpoint)
      .maybeSingle();
    if (lookupError) return jsonResponse({ error: 'subscription_unavailable' }, 503);

    if (request.method === 'DELETE') {
      if (existing?.user_id === user.id) {
        const cancelled = await cancelQueuedDeliveries(client, existing.id, 'revoked');
        if (!cancelled) return jsonResponse({ error: 'subscription_unavailable' }, 503);
        const { error } = await client.from('push_subscriptions').delete().eq('id', existing.id).eq('user_id', user.id);
        if (error) return jsonResponse({ error: 'subscription_unavailable' }, 503);
      }
      return jsonResponse({ ok: true });
    }

    if (existing && existing.user_id !== user.id) {
      const cancelled = await cancelQueuedDeliveries(client, existing.id, 'account_changed');
      if (!cancelled) return jsonResponse({ error: 'subscription_unavailable' }, 503);
    }

    const { error } = await client.from('push_subscriptions').upsert({
      user_id: user.id,
      endpoint: endpointBody.endpoint,
      p256dh: subscriptionBody!.keys.p256dh,
      auth_key: subscriptionBody!.keys.auth,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'endpoint' });
    if (error) return jsonResponse({ error: 'subscription_unavailable' }, 503);
    return jsonResponse({ ok: true });
  },
};
