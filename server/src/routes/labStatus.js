// Lab status survey (computers + Smart TVs). Teachers: GET/PUT /mine for their own school.
// Office roles: list with submitted / pending schools, and Excel export. Scope from ict/scope.js.
const router = require('express').Router();
const LabStatus = require('../models/LabStatus');
const School = require('../models/School');
const { allow } = require('../middleware/auth');
const { asyncH, isId, str, escapeRegex } = require('../utils');
const { schoolScope, canSeeSchool } = require('../ict/scope');
const { audit, diff } = require('../ict/audit');
const { sendSheet } = require('../ict/sheet');

const OFFICE = ['admin', 'operator', 'viewer', 'auditor'];
const NUMS = ['computersTotal', 'computersWorking', 'computersNotWorking', 'tvTotal', 'tvWorking', 'tvNotWorking'];
const TEXTS = ['computersIssues', 'tvIssues', 'extraComponents', 'remark'];
const FIELDS = [...NUMS, ...TEXTS];

// Returns [data, error]
function clean(b = {}) {
  const d = {};
  for (const k of NUMS) {
    const v = b[k] === '' || b[k] == null ? 0 : Number(b[k]);
    if (!Number.isInteger(v) || v < 0 || v > 10000) return [null, 'Counts must be whole numbers (0 or more)'];
    d[k] = v;
  }
  for (const k of TEXTS) {
    const v = typeof b[k] === 'string' ? b[k].trim() : '';
    if (v.length > 1000) return [null, 'Text fields can be at most 1000 characters'];
    d[k] = v;
  }
  if (d.computersWorking + d.computersNotWorking !== d.computersTotal)
    return [null, `Computers: working (${d.computersWorking}) + not working (${d.computersNotWorking}) must equal total (${d.computersTotal})`];
  if (d.tvWorking + d.tvNotWorking !== d.tvTotal)
    return [null, `Smart TV: working (${d.tvWorking}) + not working (${d.tvNotWorking}) must equal total (${d.tvTotal})`];
  if (d.computersNotWorking > 0 && !d.computersIssues) return [null, 'Please write the issues of the computers that are not working'];
  if (d.tvNotWorking > 0 && !d.tvIssues) return [null, 'Please write the issues of the Smart TVs that are not working'];
  return [d, null];
}

const view = (e) => e && { ...Object.fromEntries(FIELDS.map((k) => [k, e[k]])), submittedAt: e.submittedAt, updatedAt: e.updatedAt,
  updatedBy: e.updatedBy?.name || undefined };

async function save(req, res, schoolId) {
  const [d, err] = clean(req.body);
  if (err) return res.status(400).json({ message: err });
  const before = await LabStatus.findOne({ school: schoolId }).lean();
  const entry = await LabStatus.findOneAndUpdate(
    { school: schoolId },
    { $set: { ...d, updatedBy: req.user._id }, $setOnInsert: { submittedBy: req.user._id, submittedAt: new Date() } },
    { upsert: true, returnDocument: 'after', runValidators: true }
  );
  await audit(req, { action: before ? 'update' : 'create', entity: 'LabStatus', entityId: entry._id, school: schoolId,
    changes: diff(before, entry.toObject(), FIELDS) });
  res.json({ entry: view(entry) });
}

// ---- Teacher: own school ----
router.get('/mine', allow('teacher'), asyncH(async (req, res) => {
  const school = req.user.school;
  if (!school) return res.status(400).json({ message: 'Your account is not linked to a school. Please contact the admin.' });
  const entry = await LabStatus.findOne({ school: school._id }).populate('updatedBy', 'name').lean();
  res.json({ school: { id: school._id, name: school.name, udiseCode: school.udiseCode || '' }, entry: view(entry) });
}));

router.put('/mine', allow('teacher'), asyncH(async (req, res) => {
  if (!req.user.school) return res.status(400).json({ message: 'Your account is not linked to a school. Please contact the admin.' });
  await save(req, res, req.user.school._id);
}));

// ---- Office: list / export / admin edit ----
async function listRows(req) {
  const filter = { isActive: true, ...schoolScope(req.user) };
  const district = str(req.query.district);
  if (district && req.user.role !== 'operator') filter.district = district;
  const schools = await School.find(filter).select('name udiseCode district block').sort({ district: 1, block: 1, name: 1 }).lean();
  const entries = await LabStatus.find({ school: { $in: schools.map((s) => s._id) } }).populate('updatedBy', 'name').lean();
  const bySchool = new Map(entries.map((e) => [String(e.school), e]));
  return schools.map((s) => ({ school: s, entry: view(bySchool.get(String(s._id))) }));
}

router.get('/', allow(...OFFICE), asyncH(async (req, res) => {
  let rows = await listRows(req);
  const counts = { all: rows.length, submitted: rows.filter((r) => r.entry).length };
  counts.pending = counts.all - counts.submitted;
  const status = str(req.query.status);
  if (status === 'submitted') rows = rows.filter((r) => r.entry);
  if (status === 'pending') rows = rows.filter((r) => !r.entry);
  const q = str(req.query.q).slice(0, 100);
  if (q) { const re = new RegExp(escapeRegex(q), 'i'); rows = rows.filter((r) => re.test(r.school.name) || re.test(r.school.udiseCode || '') || re.test(r.school.block || '')); }
  const totals = {};
  for (const k of NUMS) totals[k] = rows.reduce((a, r) => a + (r.entry?.[k] || 0), 0);
  res.json({ counts, totals, rows });
}));

const SHEET_COLUMNS = [
  { key: 'sr', header: 'Sr No', width: 7 }, { key: 'udise', header: 'UDISE Code', width: 14 }, { key: 'name', header: 'School Name', width: 40 },
  { key: 'district', header: 'District' }, { key: 'block', header: 'Block' },
  { key: 'computersTotal', header: 'No. of Computers' }, { key: 'computersWorking', header: 'No. of Computers working' },
  { key: 'computersNotWorking', header: 'No. of Computers not working' }, { key: 'computersIssues', header: 'Issues in not working computers', width: 36 },
  { key: 'tvTotal', header: 'No. of Smart TV' }, { key: 'tvWorking', header: 'No. of Smart TV working' },
  { key: 'tvNotWorking', header: 'No. of Smart TV not working' }, { key: 'tvIssues', header: 'Issues in not working Smart TVs', width: 36 },
  { key: 'extraComponents', header: 'Extra Components', width: 30 }, { key: 'remark', header: 'Remark', width: 30 },
  { key: 'status', header: 'Status' }, { key: 'updatedAt', header: 'Last Updated' }, { key: 'updatedBy', header: 'Filled By' },
];

router.get('/export', allow(...OFFICE), asyncH(async (req, res) => {
  let rows = await listRows(req);
  const status = str(req.query.status);
  if (status === 'submitted') rows = rows.filter((r) => r.entry);
  if (status === 'pending') rows = rows.filter((r) => !r.entry);
  const out = rows.map((r, i) => ({
    sr: i + 1, udise: r.school.udiseCode || '', name: r.school.name, district: r.school.district || '', block: r.school.block || '',
    ...(r.entry ? Object.fromEntries(FIELDS.map((k) => [k, r.entry[k]])) : {}),
    status: r.entry ? 'Submitted' : 'Pending',
    updatedAt: r.entry?.updatedAt ? new Date(r.entry.updatedAt.getTime() + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : '',
    updatedBy: r.entry?.updatedBy || '',
  }));
  await audit(req, { action: 'export', entity: 'LabStatus', summary: `Lab status export (${out.length} schools, ${status || 'all'})` });
  await sendSheet(res, req, { title: 'Lab Status: Computers & Smart TV', file: 'lab_status', columns: SHEET_COLUMNS, rows: out,
    filters: { District: str(req.query.district) || 'All', Status: status || 'All' } });
}));

// Admin can correct a school's entry
router.put('/school/:id', allow('admin'), asyncH(async (req, res) => {
  if (!isId(req.params.id) || !(await canSeeSchool(req.user, req.params.id))) return res.status(404).json({ message: 'School not found' });
  await save(req, res, req.params.id);
}));

module.exports = router;
