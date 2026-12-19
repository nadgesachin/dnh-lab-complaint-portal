const router = require('express').Router();
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const env = require('../config/env');
const { authOnly } = require('../middleware/auth');
const { asyncH, str, passwordError } = require('../utils');
const { audit } = require('../ict/audit');
const bcrypt = require('bcryptjs');

const LOCK_AFTER = 10; // wrong passwords in a row (from any IP) ...
const LOCK_MINUTES = 15; // ... lock the account for this long
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-real-password', 12);

const publicUser = (u) => ({
  id: u._id, name: u.name, username: u.username, role: u.role, mustChangePassword: !!u.mustChangePassword,
  school: u.school ? { id: u.school._id, name: u.school.name, udiseCode: u.school.udiseCode } : null,
  district: u.district || '', block: u.block || '', designation: u.designation || '',
});

// Brute-force protection: per IP + username
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.LOGIN_RATE_LIMIT,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${req.ip}|${str(req.body?.username).toLowerCase()}`,
  message: { message: 'Too many failed login attempts. Please try again after 15 minutes.' },
});

router.post('/login', loginLimiter, asyncH(async (req, res) => {
  const username = str(req.body?.username).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!username || !password) return res.status(400).json({ message: 'Username and password are required' });
  const user = await User.findOne({ username }).select('+password').populate('school', 'name udiseCode');
  // Account lockout works across IPs (the rate limiter above is per IP)
  if (user?.lockUntil && user.lockUntil > new Date()) {
    await audit(req, { action: 'login_failed', entity: 'User', entityId: user._id, summary: 'Login attempt on a locked account' }, user);
    const mins = Math.ceil((user.lockUntil - Date.now()) / 60000);
    return res.status(429).json({ message: `Too many wrong passwords. This account is locked for ${mins} more minute(s).` });
  }
  // Always run bcrypt, so the response time does not reveal whether the username exists
  const valid = user ? await user.comparePassword(password) : (await bcrypt.compare(password, DUMMY_HASH), false);
  if (!valid) {
    if (user) {
      const u = await User.findByIdAndUpdate(user._id, { $inc: { failedLogins: 1 } }, { returnDocument: 'after' }).select('failedLogins');
      if (u.failedLogins >= LOCK_AFTER)
        await User.updateOne({ _id: user._id }, { $set: { lockUntil: new Date(Date.now() + LOCK_MINUTES * 60000), failedLogins: 0 } });
    }
    await audit(req, { action: 'login_failed', entity: 'User', entityId: user?._id, summary: `Failed login for "${username.slice(0, 50)}"` }, user || { username: username.slice(0, 50) });
    return res.status(401).json({ message: 'Invalid username or password' });
  }
  if (!user.isActive) {
    await audit(req, { action: 'login_failed', entity: 'User', entityId: user._id, summary: 'Login attempt on a disabled account' }, user);
    return res.status(403).json({ message: 'Your account is disabled. Contact the admin.' });
  }
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date(), failedLogins: 0 }, $unset: { lockUntil: 1 } });
  await audit(req, { action: 'login', entity: 'User', entityId: user._id, summary: 'Logged in' }, user);
  const token = jwt.sign({ id: user._id, role: user.role, tv: user.tokenVersion || 0 }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN, algorithm: 'HS256' });
  res.json({ token, user: publicUser(user) });
}));

router.get('/me', authOnly, (req, res) => res.json({ user: publicUser(req.user) }));

router.post('/change-password', authOnly, asyncH(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const perr = passwordError(newPassword, { strong: true, username: req.user.username });
  if (perr) return res.status(400).json({ message: perr });
  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(currentPassword))) return res.status(400).json({ message: 'Current password is incorrect' });
  if (await user.comparePassword(newPassword)) return res.status(400).json({ message: 'New password must be different from the current one' });
  user.password = newPassword;
  user.mustChangePassword = false;
  await user.save();
  await audit(req, { action: 'password_change', entity: 'User', entityId: user._id, summary: 'Changed own password' });
  // Old tokens are now invalid; issue a fresh one so the user stays logged in
  const token = jwt.sign({ id: user._id, role: user.role, tv: user.tokenVersion || 0 }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN, algorithm: 'HS256' });
  await user.populate('school', 'name udiseCode');
  res.json({ message: 'Password updated', token, user: publicUser(user) });
}));

module.exports = router;
