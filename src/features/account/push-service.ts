type PushSubscriptionPayload = {
  endpoint: string;
  keys?: { p256dh: string; auth: string };
};

export type PushDeviceStatus = 'unsupported' | 'install-required' | 'denied' | 'disabled' | 'enabled';

function canUsePush() {
  return typeof window !== 'undefined'
    && window.isSecureContext
    && typeof Notification !== 'undefined'
    && 'serviceWorker' in navigator
    && typeof PushManager !== 'undefined';
}

export async function getPushDeviceStatus(): Promise<PushDeviceStatus> {
  if (typeof window === 'undefined') return 'unsupported';
  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return 'denied';
  const navigatorWithStandalone = window.navigator as Navigator & { standalone?: boolean };
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigatorWithStandalone.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
  if (appleMobile && !installed) return 'install-required';
  if (!canUsePush()) return 'unsupported';
  const registration = await navigator.serviceWorker.getRegistration('/');
  if (!registration) return 'unsupported';
  const subscription = await registration.pushManager.getSubscription();
  return subscription ? 'enabled' : 'disabled';
}

function decodeApplicationServerKey(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const decoded = window.atob(padded);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

async function sendSubscriptionAction(
  accessToken: string,
  method: 'POST' | 'DELETE',
  subscription: PushSubscriptionPayload,
) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 5_000);
  let response: Response;
  try {
    response = await fetch('/api/push/subscription', {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(subscription),
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (response.ok) return;
  let code = '';
  try {
    const body = await response.json() as { error?: string };
    code = body.error ?? '';
  } catch {
    // The response body is optional; never include it in an error message.
  }
  if (code === 'push_not_configured') throw new Error('O serviço de notificações ainda não está configurado neste ambiente.');
  if (response.status === 401) throw new Error('Sua sessão expirou. Entre novamente para alterar as notificações.');
  throw new Error('Não foi possível salvar a inscrição de notificações. Tente novamente.');
}

export async function enablePushForSession(accessToken: string): Promise<void> {
  if (!canUsePush()) throw new Error('Este navegador não oferece notificações push neste contexto.');

  // Request permission before awaiting any work so the prompt stays tied to the user's tap.
  const permission = Notification.permission === 'granted'
    ? 'granted'
    : await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'A permissão está bloqueada nas configurações do navegador.'
      : 'A permissão de notificações não foi concedida.');
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const keyResponse = await fetch('/api/push/key', { cache: 'no-store' });
    if (!keyResponse.ok) {
      if (keyResponse.status === 503) throw new Error('O serviço de notificações ainda não está configurado neste ambiente.');
      throw new Error('Não foi possível preparar as notificações. Tente novamente.');
    }
    const keyResult = await keyResponse.json() as { publicKey?: string };
    if (!keyResult.publicKey) throw new Error('A chave pública de notificações não está configurada.');
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeApplicationServerKey(keyResult.publicKey) as BufferSource,
    });
  }

  const subscriptionJson = subscription.toJSON();
  if (!subscriptionJson.endpoint || !subscriptionJson.keys?.p256dh || !subscriptionJson.keys.auth) {
    throw new Error('O navegador não retornou os dados da inscrição. Tente novamente.');
  }
  await sendSubscriptionAction(accessToken, 'POST', {
    endpoint: subscriptionJson.endpoint,
    keys: { p256dh: subscriptionJson.keys.p256dh, auth: subscriptionJson.keys.auth },
  });
}

export async function disablePushForSession(accessToken: string): Promise<boolean> {
  if (!canUsePush()) return true;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return true;

  let removedOnServer = false;
  try {
    await sendSubscriptionAction(accessToken, 'DELETE', { endpoint: subscription.endpoint });
    removedOnServer = true;
  } catch {
    // Unsubscribe locally even if offline; the server will discard the endpoint after it expires.
  }
  await subscription.unsubscribe().catch(() => false);
  return removedOnServer;
}
