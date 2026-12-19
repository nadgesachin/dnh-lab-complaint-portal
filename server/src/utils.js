const mongoose = require('mongoose');

const asyncH = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pick = (obj, keys) => keys.reduce((o, k) => (obj && obj[k] !== undefined ? { ...o, [k]: obj[k] } : o), {});

// Query values must be plain strings - blocks NoSQL operator injection like ?status[$ne]=x
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const isId = (v) => typeof v === 'string' && mongoose.isValidObjectId(v) && /^[a-f\d]{24}$/i.test(v);

// All DNH schools are in IST; interpret YYYY-MM-DD filters as Indian dates.
const istDay = (d, end) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T${end ? '23:59:59.999' : '00:00:00'}+05:30`) : null);

const PASSWORD_MIN = 8;
const COMMON = ['password', 'password1', 'password123', 'admin123', 'teacher123', '12345678', '123456789', 'qwerty123', 'welcome1', 'abcd1234', 'india123'];
// Admin-issued temporary passwords only need the length (they must be changed at first login).
// A password the user chooses for themselves must also mix letters and digits and not be trivially guessable.
const passwordError = (p, { strong = false, username = '' } = {}) => {
  if (typeof p !== 'string' || p.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters`;
  if (p.length > 128) return 'Password is too long (max 128 characters)';
  if (!strong) return null;
  if (!/[a-z]/i.test(p) || !/\d/.test(p)) return 'Password must contain both letters and numbers';
  if (username && p.toLowerCase().includes(String(username).toLowerCase())) return 'Password must not contain your username';
  if (COMMON.includes(p.toLowerCase())) return 'This password is too common. Please choose another one';
  return null;
};

module.exports = { asyncH, escapeRegex, pick, str, isId, istDay, PASSWORD_MIN, passwordError };
