// Audit trail viewer (UT admin and auditor): logins, failed logins, data changes, approvals, exports.
const router = require('express').Router();
const AuditLog = require('../models/AuditLog');
const { allow } = require('../middleware/auth');
const { asyncH, str, isId, escapeRegex, istDay } = require('../utils');
const { reportWorkbook } = require('../ict/workbook');
const { audit } = require('../ict/audit');

router.use(allow('admin', 'auditor'));

function buildFilter(q) {
  const f = {};
  if (str(q.action)) f.action = str(q.action);
  if (str(q.entity)) f.entity = str(q.entity);
  if (isId(q.user)) f.user = q.user;
  if (isId(q.school)) f.school = q.school;
  if (str(q.entityId)) f.entityId = str(q.entityId).slice(0, 40);
  const from = istDay(str(q.from)), to = istDay(str(q.to), true);
  if (from || to) f.at = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  const text = str(q.q).slice(0, 100);
  if (text) { const rx = new RegExp(escapeRegex(text), 'i'); f.$or = [{ summary: rx }, { username: rx }, { userName: rx }, { reason: rx }]; }
  return f;
}

router.get('/', asyncH(async (req, res) => {
  const filter = buildFilter(req.query);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
  const [items, total, actions, entities] = await Promise.all([
    AuditLog.find(filter).sort({ at: -1 }).skip((page - 1) * limit).limit(limit).populate('school', 'name').lean(),
    AuditLog.countDocuments(filter),
    AuditLog.distinct('action'),
    AuditLog.distinct('entity'),
  ]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)), actions, entities: entities.filter(Boolean) });
}));

router.get('/export', asyncH(async (req, res) => {
  const filter = buildFilter(req.query);
  const items = await AuditLog.find(filter).sort({ at: -1 }).limit(20000).populate('school', 'name').lean();
  const ist = (d) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const rows = items.map((a) => ({ at: ist(a.at), user: a.userName || '', username: a.username || '', role: a.role || '', action: a.action, entity: a.entity || '',
    school: a.school?.name || '', summary: a.summary || '', reason: a.reason || '', ip: a.ip || '',
    changes: (a.changes || []).map((c) => `${c.field}: ${c.from ?? '∅'} → ${c.to ?? '∅'}`).join('\n').slice(0, 30000) }));
  await audit(req, { action: 'export', entity: 'Report', entityId: 'audit-log', summary: `Exported audit log (${rows.length} entries)` });
  const buf = await reportWorkbook({ title: 'Audit Log', generatedBy: `${req.user.name} (${req.user.role})`, filters: req.query,
    columns: [{ key: 'at', header: 'Date & Time', width: 20 }, { key: 'user', header: 'User', width: 20 }, { key: 'username', header: 'Username' }, { key: 'role', header: 'Role' },
      { key: 'action', header: 'Action' }, { key: 'entity', header: 'Record Type' }, { key: 'school', header: 'School', width: 30 }, { key: 'summary', header: 'Summary', width: 45 },
      { key: 'reason', header: 'Reason / Comment', width: 30 }, { key: 'changes', header: 'Changes (field: old → new)', width: 60 }, { key: 'ip', header: 'IP Address' }], rows });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="audit-log-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  res.send(Buffer.from(buf));
}));

module.exports = router;
