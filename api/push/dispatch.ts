import { isAllowedPushPath, pushPathForNotificationRoute } from '../../src/lib/push-routes';
import { constantTimeEqual, createAdminClient, jsonResponse, requiredSetting, serverConfigurationReady } from './server';

type Delivery = {
  delivery_id: string;
  subscription_id: string;
  notification_id: string;
  recipient_user_id: string;
  endpoint: string;
  p256dh: string;
  auth_key: string;
  route: string;
  attempts: number;
};

function responseStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('statusCode' in error)) return null;
  const status = Number((error as { statusCode?: unknown }).statusCode);
  return Number.isInteger(status) ? status : null;
}

function failureCode(status: number | null) {
  if (status === null) return 'transport';
  return status >= 500 ? 'http_5xx' : 'http_4xx';
}

async function updateDelivery(
  client: ReturnType<typeof createAdminClient>,
  deliveryId: string,
  values: Record<string, string | number | null>,
) {
  const { error } = await client.from('push_deliveries').update(values).eq('id', deliveryId);
  return !error;
}

export default {
  async fetch(request: Request) {
    if (request.method !== 'GET' && request.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405);

    const expectedSecret = requiredSetting('CRON_SECRET');
    if (!expectedSecret || !serverConfigurationReady()) return jsonResponse({ error: 'push_not_configured' }, 503);
    const authorization = request.headers.get('authorization') ?? '';
    const providedSecret = /^Bearer\s+(\S+)$/i.exec(authorization)?.[1] ?? '';
    if (!constantTimeEqual(expectedSecret, providedSecret)) return jsonResponse({ error: 'unauthorized' }, 401);

    const publicKey = requiredSetting('VAPID_PUBLIC_KEY');
    const privateKey = requiredSetting('VAPID_PRIVATE_KEY');
    const subject = requiredSetting('VAPID_SUBJECT');
    if (!publicKey || !privateKey || !subject) return jsonResponse({ error: 'push_not_configured' }, 503);

    const { sendNotification, setVapidDetails } = await import('web-push');
    const client = createAdminClient();
    setVapidDetails(subject, publicKey, privateKey);
    const { data, error } = await client.rpc('claim_push_deliveries', { batch_size: 10 });
    if (error) return jsonResponse({ error: 'queue_unavailable' }, 503);

    const deliveries = (data ?? []) as Delivery[];
    let sent = 0;
    let discarded = 0;
    let deferred = 0;
    let persistenceFailures = 0;

    await Promise.all(deliveries.map(async (delivery) => {
      const { data: currentSubscription, error: ownershipError } = await client.from('push_subscriptions')
        .select('id')
        .eq('id', delivery.subscription_id)
        .eq('user_id', delivery.recipient_user_id)
        .maybeSingle();
      if (ownershipError) {
        const saved = await updateDelivery(client, delivery.delivery_id, {
          status: 'pending', next_attempt_at: new Date(Date.now() + 30_000).toISOString(),
          locked_until: null, failure_code: 'ownership_check',
        });
        if (saved) deferred += 1;
        else persistenceFailures += 1;
        return;
      }
      if (!currentSubscription) {
        const saved = await updateDelivery(client, delivery.delivery_id, {
          status: 'cancelled', locked_until: null, failure_code: 'subscription_revoked',
        });
        if (saved) discarded += 1;
        else persistenceFailures += 1;
        return;
      }

      const route = pushPathForNotificationRoute(delivery.route);
      const safeRoute = isAllowedPushPath(route) ? route : '/notifications';
      try {
        const result = await sendNotification({
          endpoint: delivery.endpoint,
          keys: { p256dh: delivery.p256dh, auth: delivery.auth_key },
        }, JSON.stringify({ route: safeRoute, notificationId: delivery.notification_id }), {
          TTL: 60,
          urgency: 'normal',
          timeout: 8_000,
        });
        const saved = await updateDelivery(client, delivery.delivery_id, {
          status: 'sent', delivered_at: new Date().toISOString(), last_http_status: result.statusCode,
          failure_code: null, locked_until: null,
        });
        if (saved) sent += 1;
        else persistenceFailures += 1;
      } catch (error) {
        const status = responseStatus(error);
        if (status === 404 || status === 410) {
          const { error: cancelError } = await client.from('push_deliveries')
            .update({ status: 'cancelled', failure_code: 'subscription_expired', locked_until: null })
            .eq('subscription_id', delivery.subscription_id)
            .in('status', ['pending', 'processing']);
          const saved = await updateDelivery(client, delivery.delivery_id, {
            status: 'expired', last_http_status: status, failure_code: 'subscription_expired', locked_until: null,
          });
          const { error: deleteError } = await client.from('push_subscriptions').delete().eq('id', delivery.subscription_id);
          if (cancelError || deleteError || !saved) persistenceFailures += 1;
          else discarded += 1;
          return;
        }

        const terminal = delivery.attempts >= 5;
        const retrySeconds = Math.min(3600, 30 * 2 ** Math.max(0, delivery.attempts - 1));
        const saved = await updateDelivery(client, delivery.delivery_id, {
          status: terminal ? 'failed' : 'pending',
          next_attempt_at: new Date(Date.now() + (terminal ? 0 : retrySeconds * 1000)).toISOString(),
          locked_until: null,
          last_http_status: status,
          failure_code: terminal ? `attempt_limit_${failureCode(status)}` : failureCode(status),
        });
        if (saved) deferred += 1;
        else persistenceFailures += 1;
      }
    }));

    return jsonResponse({ processed: deliveries.length, sent, discarded, deferred, persistenceFailures }, persistenceFailures ? 503 : 200);
  },
};
