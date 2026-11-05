const router = require('express').Router();
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const env = require('../config/env');
const { authOnly } = require('../middleware/auth');
const { asyncH, str, passwordError } = require('../utils');
const { audit } = require('../ict/audit');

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
  if (!user || !(await user.comparePassword(password))) {
    await audit(req, { action: 'login_failed', entity: 'User', entityId: user?._id, summary: `Failed login for "${username.slice(0, 50)}"` }, user || { username: username.slice(0, 50) });
    return res.status(401).json({ message: 'Invalid username or password' });
  }
  if (!user.isActive) {
    await audit(req, { action: 'login_failed', entity: 'User', entityId: user._id, summary: 'Login attempt on a disabled account' }, user);
    return res.status(403).json({ message: 'Your account is disabled. Contact the admin.' });
  }
  await User.updateOne({ _id: user._id }, { lastLoginAt: new Date() });
  await audit(req, { action: 'login', entity: 'User', entityId: user._id, summary: 'Logged in' }, user);
  const token = jwt.sign({ id: user._id, role: user.role }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN, algorithm: 'HS256' });
  res.json({ token, user: publicUser(user) });
}));

router.get('/me', authOnly, (req, res) => res.json({ user: publicUser(req.user) }));

router.post('/change-password', authOnly, asyncH(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const perr = passwordError(newPassword);
  if (perr) return res.status(400).json({ message: perr });
  const user = await User.findById(req.user._id).select('+password');
  if (!(await user.comparePassword(currentPassword))) return res.status(400).json({ message: 'Current password is incorrect' });
  if (await user.comparePassword(newPassword)) return res.status(400).json({ message: 'New password must be different from the current one' });
  user.password = newPassword;
  user.mustChangePassword = false;
  await user.save();
  await audit(req, { action: 'password_change', entity: 'User', entityId: user._id, summary: 'Changed own password' });
  // Old tokens are now invalid; issue a fresh one so the user stays logged in
  const token = jwt.sign({ id: user._id, role: user.role }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN, algorithm: 'HS256' });
  await user.populate('school', 'name udiseCode');
  res.json({ message: 'Password updated', token, user: publicUser(user) });
}));

module.exports = router;
