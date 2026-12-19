const router = require('express').Router();
const Notification = require('../models/Notification');
const PushSubscription = require('../models/PushSubscription');
const push = require('../push');
const User = require('../models/User');
const { audit } = require('../ict/audit');
const { asyncH, isId, str } = require('../utils');

// Every query is scoped to req.user — users only ever see their own notifications.
router.get('/', asyncH(async (req, res) => {
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const [items, unread] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(limit).lean(),
    Notification.countDocuments({ user: req.user._id, read: false }),
  ]);
  res.json({ items, unread });
}));

// Lightweight endpoint for polling
router.get('/unread-count', asyncH(async (req, res) => {
  const [unread, latest] = await Promise.all([
    Notification.countDocuments({ user: req.user._id, read: false }),
    Notification.findOne({ user: req.user._id, read: false }).sort({ createdAt: -1 }).select('title message complaint createdAt').lean(),
  ]);
  res.json({ unread, latest });
}));

router.patch('/:id/read', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Not found' });
  await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { read: true });
  res.json({ ok: true });
}));

router.post('/read-all', asyncH(async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  res.json({ ok: true });
}));

router.post('/broadcast', asyncH(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Forbidden' });
  // Same limits as the Notification model, so a long message is trimmed instead of failing with a 500
  const title = (str(req.body?.title) || 'DNH ICT Announcement').slice(0, 150);
  const body = str(req.body?.message).slice(0, 500);
  if (!body) return res.status(400).json({ message: 'Message is required' });
  const teachers = await User.find({ role: 'teacher', isActive: true }).select('_id').lean();
  if (teachers.length) {
    await Notification.insertMany(teachers.map((t) => ({ user: t._id, type: 'announcement', title, message: body, link: '/teacher' })));
    push.sendToUsers(teachers.map((t) => t._id), { title, body, url: '/teacher', tag: 'announcement' })
      .catch((e) => console.error('broadcast push failed:', e.message));
  }
  await audit(req, { action: 'create', entity: 'Notification', summary: `Broadcast "${title}" to ${teachers.length} school user(s)` });
  res.json({ sent: teachers.length });
}));

// ---- Web Push subscription management ----
router.get('/push-key', (req, res) => res.json({ publicKey: push.publicKey() }));

router.post('/subscribe', asyncH(async (req, res) => {
  const s = req.body?.subscription || {};
  const endpoint = str(s.endpoint), p256dh = str(s.keys?.p256dh), authKey = str(s.keys?.auth);
  if (!/^https:\/\//.test(endpoint) || !p256dh || !authKey) return res.status(400).json({ message: 'Invalid subscription' });
  // Re-binding an endpoint to the current user handles shared devices (e.g. lab PC used by several teachers)
  await PushSubscription.updateOne(
    { endpoint },
    { user: req.user._id, endpoint, keys: { p256dh, auth: authKey }, userAgent: str(req.headers['user-agent']).slice(0, 300) },
    { upsert: true, runValidators: true }
  );
  res.json({ ok: true });
}));

router.post('/unsubscribe', asyncH(async (req, res) => {
  await PushSubscription.deleteOne({ endpoint: str(req.body?.endpoint), user: req.user._id });
  res.json({ ok: true });
}));

module.exports = router;
