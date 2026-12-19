// School master: list/profile for every role (scoped), create/import/delete for the UT admin,
// contact/mapping edits for admin and operators within their geography.
const router = require('express').Router();
const School = require('../models/School');
const User = require('../models/User');
const Block = require('../models/Block');
const Complaint = require('../models/Complaint');
const Inspection = require('../models/Inspection');
const Submission = require('../models/Submission');
const Setting = require('../models/Setting');
const { allow } = require('../middleware/auth');
const { asyncH, pick, isId, escapeRegex, str } = require('../utils');
const { ENUMS, ACTIVE_STATUSES, SCHOOL_STATUSES, MOBILE, EMAIL, derive } = require('../ict/spec');
const { schoolScope } = require('../ict/scope');
const { audit, diff } = require('../ict/audit');
const { xlsxUpload, sendSheet, readSheet } = require('../ict/sheet');

// Same headers for Excel export and import
const SHEET_COLUMNS = [
  { key: 'udiseCode', header: 'UDISE Code', width: 14 }, { key: 'name', header: 'School Name', width: 40 }, { key: 'district', header: 'District' },
  { key: 'block', header: 'Block' }, { key: 'village', header: 'Village' }, { key: 'address', header: 'Address', width: 30 },
  { key: 'category', header: 'Category', width: 28 }, { key: 'management', header: 'Management', width: 24 }, { key: 'status', header: 'School Status' },
  { key: 'principalName', header: 'Head of School', width: 24 }, { key: 'contactNumber', header: 'Official Mobile' }, { key: 'email', header: 'Official Email', width: 26 },
  { key: 'dataEntryName', header: 'Data Entry Name', width: 22 }, { key: 'dataEntryDesignation', header: 'Data Entry Designation', width: 22 },
  { key: 'dataEntryMobile', header: 'Data Entry Mobile' }, { key: 'latitude', header: 'Latitude' }, { key: 'longitude', header: 'Longitude' },
];

const FIELDS = ['name', 'udiseCode', 'district', 'block', 'village', 'address', 'category', 'management', 'status', 'principalName',
  'contactNumber', 'email', 'dataEntryName', 'dataEntryDesignation', 'dataEntryMobile', 'latitude', 'longitude'];
// Operators may correct contact details and block mapping, but not identity/status of a school
const OPERATOR_FIELDS = ['block', 'village', 'address', 'category', 'management', 'principalName', 'contactNumber', 'email',
  'dataEntryName', 'dataEntryDesignation', 'dataEntryMobile', 'latitude', 'longitude'];
const NUMS = ['latitude', 'longitude'];

function clean(b, fields = FIELDS) {
  const d = pick(b, fields);
  for (const k of Object.keys(d)) {
    if (NUMS.includes(k)) d[k] = d[k] === '' || d[k] == null ? undefined : Number(d[k]);
    else d[k] = d[k] == null ? '' : String(d[k]).trim();
  }
  // Backwards compatible: older clients send isActive instead of status
  if (fields === FIELDS && d.status === undefined && b?.isActive !== undefined)
    d.status = b.isActive === true || b.isActive === 'true' ? 'Active' : 'Closed';
  if (d.status !== undefined) d.isActive = ACTIVE_STATUSES.includes(d.status);
  return d;
}

// Returns an error message or null. `current` is the existing school (for partial updates).
async function check(d, current = {}) {
  const m = { ...current, ...d };
  if (d.udiseCode && !/^\d{11}$/.test(d.udiseCode)) return 'UDISE+ code must be exactly 11 digits';
  if (d.district && !ENUMS.district.includes(d.district)) return 'Please select a valid district';
  if (d.status && !SCHOOL_STATUSES.includes(d.status)) return 'Please select a valid school status';
  if (d.category && !ENUMS.category.includes(d.category)) return 'Please select a valid school category';
  if (d.management && !ENUMS.management.includes(d.management)) return 'Please select a valid school management';
  for (const k of ['contactNumber', 'dataEntryMobile']) if (d[k] && !MOBILE.test(d[k])) return `${k === 'contactNumber' ? 'Official mobile' : 'Data entry contact mobile'} must be a valid 10-digit mobile number`;
  if (d.email && !EMAIL.test(d.email)) return 'Official email is not valid';
  for (const k of NUMS) if (d[k] !== undefined && !Number.isFinite(d[k])) return `${k} must be a decimal number`;
  if ((d.block || d.district) && m.block) {
    if (!m.district) return 'Select the district before the block';
    if (!(await Block.exists({ district: m.district, name: m.block, isActive: true })))
      return `Block "${m.block}" is not in the approved block list for ${m.district}`;
  }
  return null;
}

// Split cleaned fields into $set / $unset so blank values really clear the field (and UDISE stays unique)
function toUpdate(d) {
  const $set = {}, $unset = {};
  for (const [k, v] of Object.entries(d)) (v === '' || v === undefined ? ($unset[k] = 1) : ($set[k] = v));
  for (const k of ['district', 'category', 'management']) if (k in $unset) { delete $unset[k]; $set[k] = ''; }
  return { ...(Object.keys($set).length && { $set }), ...(Object.keys($unset).length && { $unset }) };
}

const pickFilters = (q) => Object.fromEntries(['district', 'block', 'category', 'status'].map((k) => [k, str(q[k])]).filter(([, v]) => v));

// Shared by the CSV (bulk) and Excel imports
async function upsertSchools(items) {
  let created = 0, updated = 0;
  const errors = [];
  for (const { row, data } of items) {
    const d = clean(data);
    for (const k of Object.keys(d)) if (d[k] === '' || d[k] === undefined) delete d[k];
    try {
      if (!d.name) throw new Error('School name is required');
      const err = await check(d);
      if (err) throw new Error(err);
      const key = d.udiseCode ? { udiseCode: d.udiseCode } : { name: d.name };
      const r = await School.updateOne(key, { $set: d }, { upsert: true, runValidators: true });
      r.upsertedCount ? created++ : updated++;
    } catch (e) {
      errors.push({ row, udiseCode: d.udiseCode || '', message: e.errors ? Object.values(e.errors).map((x) => x.message).join('; ') : e.message });
    }
  }
  return { created, updated, failed: errors.length, errors: errors.slice(0, 200) };
}

router.get('/', asyncH(async (req, res) => {
  const filter = { ...schoolScope(req.user) };
  const q = req.query;
  for (const k of ['district', 'block', 'category', 'status']) if (str(q[k])) filter[k] = str(q[k]);
  const text = str(q.q).slice(0, 100);
  if (text) filter.$or = [{ name: new RegExp(escapeRegex(text), 'i') }, { udiseCode: new RegExp(`^${escapeRegex(text)}`) }];
  const year = str(q.year) || (await Setting.academicYear());
  const schools = await School.find(filter).sort({ name: 1 }).lean();
  const ids = schools.map((s) => s._id);
  const [teacherCounts, complaintCounts, subs] = await Promise.all([
    User.aggregate([{ $match: { role: 'teacher', school: { $in: ids } } }, { $group: { _id: '$school', n: { $sum: 1 } } }]),
    Complaint.aggregate([{ $match: { school: { $in: ids } } }, { $group: { _id: '$school', n: { $sum: 1 } } }]),
    Submission.find({ school: { $in: ids }, academicYear: year }).select('school status approvedAt verifiedOn').lean(),
  ]);
  const tc = Object.fromEntries(teacherCounts.map((x) => [String(x._id), x.n]));
  const cc = Object.fromEntries(complaintCounts.map((x) => [String(x._id), x.n]));
  const sm = Object.fromEntries(subs.map((x) => [String(x.school), x]));
  res.json(schools.map((s) => ({
    ...s, teacherCount: tc[s._id] || 0, complaintCount: cc[s._id] || 0,
    submissionStatus: sm[s._id]?.status || 'Not Started', approvedAt: sm[s._id]?.approvedAt, verifiedOn: sm[s._id]?.verifiedOn,
  })));
}));

// Excel export of the school master (every role, within its own scope)
router.get('/export', allow('admin', 'operator', 'viewer', 'auditor'), asyncH(async (req, res) => {
  const filter = { ...schoolScope(req.user) };
  for (const k of ['district', 'block', 'category', 'status']) if (str(req.query[k])) filter[k] = str(req.query[k]);
  const schools = await School.find(filter).sort({ district: 1, block: 1, name: 1 }).lean();
  await audit(req, { action: 'export', entity: 'School', summary: `Exported school master (${schools.length} schools)` });
  await sendSheet(res, req, { title: 'School Master', file: 'schools', columns: SHEET_COLUMNS, rows: schools, filters: pickFilters(req.query) });
}));

// Excel import (admin): same columns as the export. Upserts by UDISE code, or by exact name when UDISE is blank.
router.post('/import', allow('admin'), xlsxUpload.single('file'), asyncH(async (req, res) => {
  const rows = await readSheet(req.file, SHEET_COLUMNS);
  if (!rows.length) return res.status(400).json({ message: 'The file has no data rows' });
  const r = await upsertSchools(rows.map((x) => ({ row: x.row, data: x.data })));
  await audit(req, { action: 'import', entity: 'School', summary: `Excel import: ${r.created} added, ${r.updated} updated, ${r.failed} failed` });
  res.json(r);
}));

// School profile: master + latest approved ICT snapshot + workflow status + recent inspections/complaints
router.get('/:id', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'School not found' });
  const school = await School.findOne({ _id: req.params.id, ...schoolScope(req.user) }).lean();
  if (!school) return res.status(404).json({ message: 'School not found' });
  const year = str(req.query.year) || (await Setting.academicYear());
  const [sub, latestApproved, inspections, openInspections, complaints, users] = await Promise.all([
    Submission.findOne({ school: school._id, academicYear: year }).select('-data').populate('approvedBy', 'name').lean(),
    Submission.findOne({ school: school._id, approved: { $ne: null } }).sort({ academicYear: -1 }).select('academicYear approved approvedAt').lean(),
    Inspection.find({ school: school._id }).sort({ inspectionDate: -1, createdAt: -1 }).limit(10).lean(),
    Inspection.countDocuments({ school: school._id, status: { $in: ['Open', 'In Progress'] } }),
    Complaint.aggregate([{ $match: { school: school._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ['admin', 'operator'].includes(req.user.role)
      ? User.find({ school: school._id }).select('name username isActive lastLoginAt').lean() : [],
  ]);
  // Prefer this year's approved data; otherwise show the most recent approved year (clearly labelled)
  const snap = sub?.approved ? { year, data: sub.approved, approvedAt: sub.approvedAt } :
    latestApproved ? { year: latestApproved.academicYear, data: latestApproved.approved, approvedAt: latestApproved.approvedAt } : null;
  if (snap) snap.derived = derive(snap.data);
  if (sub) delete sub.approved;
  res.json({
    school, year, submission: sub || { status: 'Not Started' }, approved: snap, inspections, openInspections,
    complaints: Object.fromEntries(complaints.map((c) => [c._id, c.n])), users,
  });
}));

router.post('/', allow('admin'), asyncH(async (req, res) => {
  const d = clean(req.body);
  if (!d.name) return res.status(400).json({ message: 'School name is required' });
  const err = await check(d);
  if (err) return res.status(400).json({ message: err });
  // Without a UDISE code, the name is the only identifier - block accidental duplicates
  if (!d.udiseCode && (await School.exists({ name: new RegExp(`^${escapeRegex(d.name)}$`, 'i') })))
    return res.status(409).json({ message: 'A school with this name already exists' });
  for (const k of Object.keys(d)) if (d[k] === '' || d[k] === undefined) delete d[k];
  const school = await School.create(d);
  await audit(req, { action: 'create', entity: 'School', entityId: school._id, school: school._id, summary: `Added school ${school.name}` });
  res.status(201).json(school);
}));

// Bulk import (CSV parsed in the browser). Upserts by UDISE code, or by exact name when UDISE is blank.
router.post('/bulk', allow('admin'), asyncH(async (req, res) => {
  const rows = Array.isArray(req.body?.schools) ? req.body.schools : null;
  if (!rows || !rows.length) return res.status(400).json({ message: 'No rows to import' });
  if (rows.length > 2000) return res.status(400).json({ message: 'Maximum 2000 rows per import' });
  const r = await upsertSchools(rows.map((data, i) => ({ row: i + 2, data })));
  await audit(req, { action: 'import', entity: 'School', summary: `CSV import: ${r.created} added, ${r.updated} updated, ${r.failed} failed` });
  res.json(r);
}));

router.put('/:id', allow('admin', 'operator'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'School not found' });
  const current = await School.findOne({ _id: req.params.id, ...schoolScope(req.user) }).lean();
  if (!current) return res.status(404).json({ message: 'School not found' });
  const d = clean(req.body, req.user.role === 'admin' ? FIELDS : OPERATOR_FIELDS);
  if (d.name === '') return res.status(400).json({ message: 'School name is required' });
  const err = await check(d, current);
  if (err) return res.status(400).json({ message: err });
  // An operator cannot move a school out of their own block
  if (req.user.role === 'operator' && req.user.block && d.block !== undefined && d.block !== req.user.block)
    return res.status(403).json({ message: 'You can only map schools to your own block' });
  const school = await School.findByIdAndUpdate(req.params.id, toUpdate(d), { returnDocument: 'after', runValidators: true }).lean();
  const changes = diff(current, school, Object.keys(d));
  if (changes.length) await audit(req, { action: 'update', entity: 'School', entityId: school._id, school: school._id, summary: `Updated school ${school.name}`, changes });
  res.json(school);
}));

router.delete('/:id', allow('admin'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'School not found' });
  const [users, complaints, subs, insp] = await Promise.all([
    User.countDocuments({ school: req.params.id }),
    Complaint.countDocuments({ school: req.params.id }),
    Submission.countDocuments({ school: req.params.id }),
    Inspection.countDocuments({ school: req.params.id }),
  ]);
  if (users || complaints || subs || insp)
    return res.status(409).json({ message: 'School has users, data or complaints on record. Change its status (e.g. Closed / Merged) instead.' });
  const s = await School.findByIdAndDelete(req.params.id);
  if (s) await audit(req, { action: 'delete', entity: 'School', entityId: s._id, summary: `Deleted school ${s.name} (${s.udiseCode || 'no UDISE'})` });
  res.json({ message: 'School deleted' });
}));

module.exports = router;
