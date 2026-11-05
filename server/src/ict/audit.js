// Audit trail helpers: every create/update/approve/export records who, when, from where and what changed.
const AuditLog = require('../models/AuditLog');

const MAX_CHANGES = 300;
const norm = (v) => (v === undefined || v === '' || (Array.isArray(v) && !v.length) ? null : v);

// {a:{b:[{c:1}]}} -> {'a.b.0.c': 1}; arrays of plain values stay as one value
function flatten(obj, prefix = '', out = {}) {
  if (obj == null || typeof obj !== 'object' || obj instanceof Date) { out[prefix] = obj; return out; }
  if (Array.isArray(obj) && obj.every((x) => x == null || typeof x !== 'object')) { out[prefix] = obj.join(', '); return out; }
  for (const [k, v] of Object.entries(obj)) {
    if (k === '_id' || k === '__v' || k === 'updatedAt' || k === 'createdAt') continue;
    flatten(v, prefix ? `${prefix}.${k}` : k, out);
  }
  return out;
}

function diff(before, after, fields) {
  const a = flatten(before || {}), b = flatten(after || {});
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const changes = [];
  for (const k of keys) {
    if (fields && !fields.some((f) => k === f || k.startsWith(`${f}.`))) continue;
    const x = norm(a[k]), y = norm(b[k]);
    if (String(x instanceof Date ? x.toISOString() : x) !== String(y instanceof Date ? y.toISOString() : y))
      changes.push({ field: k, from: x, to: y });
  }
  return changes.slice(0, MAX_CHANGES);
}

// Never let an audit-write problem break the user's request, but do log it loudly.
async function audit(req, entry, user = req.user) {
  try {
    await AuditLog.create({
      user: user?._id, userName: user?.name, username: user?.username, role: user?.role,
      ip: req.ip, ...entry, entityId: entry.entityId != null ? String(entry.entityId) : undefined,
    });
  } catch (e) { console.error('[audit] write failed:', e.message); }
}

module.exports = { audit, diff, flatten };
