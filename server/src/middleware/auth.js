const jwt = require('jsonwebtoken');
const User = require('../models/User');
const env = require('../config/env');

async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Not authenticated' });
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ message: 'Session expired, please log in again' });
  }
  const user = await User.findById(payload.id).populate('school', 'name udiseCode isActive');
  if (!user || !user.isActive) return res.status(401).json({ message: 'Account inactive or not found' });
  // A password change/reset invalidates all older sessions
  if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime())
    return res.status(401).json({ message: 'Password was changed, please log in again' });
  req.user = user;
  next();
}

// Valid login, but may still be on a temporary password (used only by /auth routes)
const authOnly = (req, res, next) => authenticate(req, res, next).catch(next);

// Valid login AND password already changed from the admin-issued one
const protect = (req, res, next) =>
  authenticate(req, res, (err) => {
    if (err) return next(err);
    if (req.user.mustChangePassword)
      return res.status(403).json({ message: 'Please change your password to continue', code: 'MUST_CHANGE_PASSWORD' });
    next();
  }).catch(next);

const allow = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'Access denied' });

module.exports = { protect, authOnly, allow };
