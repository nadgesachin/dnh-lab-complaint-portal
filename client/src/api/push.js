import api from './client';

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('SW registration failed', e)));
}

const toKey = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

let serverKey; // cached
async function getServerKey() {
  if (serverKey === undefined) serverKey = (await api.get('/notifications/push-key')).data.publicKey;
  return serverKey;
}

/** Returns: 'unsupported' | 'ios-install' | 'server-off' | 'denied' | 'default' | 'on' */
export async function pushStatus() {
  if (!pushSupported()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (!(await getServerKey().catch(() => null))) return 'server-off';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'default';
  const reg = await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) ? 'on' : 'default';
}

/** Ask permission (must be called from a tap/click) and register this device. */
export async function enablePush() {
  const key = await getServerKey();
  if (!key) return 'server-off';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'default';
  const reg = await navigator.serviceWorker.ready;
  // First-time registration with the browser's push service can be slow on poor networks
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 60000));
  const sub = (await reg.pushManager.getSubscription()) ||
    (await Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) }), timeout]));
  await api.post('/notifications/subscribe', { subscription: sub.toJSON() });
  return 'on';
}

/** If permission was already granted, make sure this device is linked to the logged-in user. */
export async function syncPush() {
  try { if ((await pushStatus()) === 'on') await enablePush(); } catch { /* ignore */ }
}

/** On logout: stop this device receiving the previous user's alerts (important for shared lab PCs). */
export async function disablePush() {
  try {
    if (!pushSupported()) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (!sub) return;
    await api.post('/notifications/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  } catch { /* ignore */ }
}
