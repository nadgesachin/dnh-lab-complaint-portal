// Web Push (works on Android Chrome/Edge/Firefox and desktop; iOS 16.4+ when installed to Home Screen).
// Disabled automatically when VAPID keys are not configured.
const webpush = require('web-push');
const env = require('./config/env');
const PushSubscription = require('./models/PushSubscription');

const enabled = !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
if (enabled) webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);

async function sendToUsers(userIds, payload) {
  if (!enabled || !userIds.length) return;
  const subs = await PushSubscription.find({ user: { $in: userIds } }).lean();
  const body = JSON.stringify(payload);
  await Promise.all(subs.map((s) =>
    webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, { TTL: 24 * 3600, urgency: 'high' })
      .catch(async (e) => {
        // 404/410 = subscription expired or user revoked permission
        if (e.statusCode === 404 || e.statusCode === 410) await PushSubscription.deleteOne({ _id: s._id });
        else console.error('push failed:', e.statusCode || e.message);
      })));
}

module.exports = { enabled, publicKey: () => (enabled ? env.VAPID_PUBLIC_KEY : null), sendToUsers };
