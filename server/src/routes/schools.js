const router = require('express').Router();
const School = require('../models/School');
const User = require('../models/User');
const Complaint = require('../models/Complaint');
const { allow } = require('../middleware/auth');
const { asyncH, pick, isId, escapeRegex } = require('../utils');

const FIELDS = ['name', 'udiseCode', 'block', 'address', 'principalName', 'contactNumber', 'isActive'];
const clean = (b) => {
  const d = pick(b, FIELDS);
  for (const k of FIELDS) if (k !== 'isActive' && d[k] !== undefined) d[k] = String(d[k]).trim();
  // Blank UDISE means "not known yet" - store nothing so the unique index ignores it
  if (d.udiseCode === '') delete d.udiseCode;
  if (d.isActive !== undefined) d.isActive = d.isActive === true || d.isActive === 'true';
  return d;
};

router.use(allow('admin'));

router.get('/', asyncH(async (req, res) => {
  const schools = await School.find().sort({ name: 1 }).lean();
  const [teacherCounts, complaintCounts] = await Promise.all([
    User.aggregate([{ $match: { role: 'teacher' } }, { $group: { _id: '$school', n: { $sum: 1 } } }]),
    Complaint.aggregate([{ $group: { _id: '$school', n: { $sum: 1 } } }]),
  ]);
  const tc = Object.fromEntries(teacherCounts.map((x) => [String(x._id), x.n]));
  const cc = Object.fromEntries(complaintCounts.map((x) => [String(x._id), x.n]));
  res.json(schools.map((s) => ({ ...s, teacherCount: tc[s._id] || 0, complaintCount: cc[s._id] || 0 })));
}));

router.post('/', asyncH(async (req, res) => {
  const d = clean(req.body);
  // Without a UDISE code, the name is the only identifier - block accidental duplicates
  if (!d.udiseCode && d.name && (await School.exists({ name: new RegExp(`^${escapeRegex(d.name)}$`, 'i') })))
    return res.status(409).json({ message: 'A school with this name already exists' });
  res.status(201).json(await School.create(d));
}));

// Bulk import (from CSV parsed in the browser). Upserts by UDISE code, or by exact name when UDISE is blank.
router.post('/bulk', asyncH(async (req, res) => {
  const rows = Array.isArray(req.body?.schools) ? req.body.schools : null;
  if (!rows || !rows.length) return res.status(400).json({ message: 'No rows to import' });
  if (rows.length > 2000) return res.status(400).json({ message: 'Maximum 2000 rows per import' });
  let created = 0, updated = 0;
  const errors = [];
  for (let i = 0; i < rows.length; i++) {
    const d = clean(rows[i]);
    try {
      const doc = new School(d);
      const v = doc.validateSync();
      if (v) throw v;
      const key = d.udiseCode ? { udiseCode: d.udiseCode } : { name: d.name };
      const r = await School.updateOne(key, { $set: d }, { upsert: true, runValidators: true });
      r.upsertedCount ? created++ : updated++;
    } catch (e) {
      errors.push({ row: i + 2, udiseCode: d.udiseCode || '', message: e.errors ? Object.values(e.errors).map((x) => x.message).join('; ') : e.message });
    }
  }
  res.json({ created, updated, failed: errors.length, errors: errors.slice(0, 100) });
}));

router.put('/:id', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'School not found' });
  const d = clean(req.body);
  const clearUdise = typeof req.body?.udiseCode === 'string' && !req.body.udiseCode.trim();
  const update = clearUdise ? { $set: d, $unset: { udiseCode: 1 } } : { $set: d };
  const school = await School.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!school) return res.status(404).json({ message: 'School not found' });
  res.json(school);
}));

router.delete('/:id', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'School not found' });
  const [teachers, complaints] = await Promise.all([
    User.countDocuments({ school: req.params.id }),
    Complaint.countDocuments({ school: req.params.id }),
  ]);
  if (teachers || complaints)
    return res.status(409).json({ message: 'School has teachers or complaints. Mark it inactive instead.' });
  await School.findByIdAndDelete(req.params.id);
  res.json({ message: 'School deleted' });
}));

module.exports = router;
