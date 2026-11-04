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
const passwordError = (p) => (typeof p !== 'string' || p.length < PASSWORD_MIN ? `Password must be at least ${PASSWORD_MIN} characters` : null);

module.exports = { asyncH, escapeRegex, pick, str, isId, istDay, PASSWORD_MIN, passwordError };
