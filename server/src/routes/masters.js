// Dropdown masters: districts (fixed), blocks (admin-maintained), academic year.
const router = require('express').Router();
const Block = require('../models/Block');
const School = require('../models/School');
const Setting = require('../models/Setting');
const Submission = require('../models/Submission');
const { allow } = require('../middleware/auth');
const { asyncH, str, isId } = require('../utils');
const { ENUMS } = require('../ict/spec');
const { audit } = require('../ict/audit');

// Everything the forms need to render dropdowns, in one call
router.get('/meta', asyncH(async (req, res) => {
  const [blocks, academicYear, years, submissions] = await Promise.all([
    Block.find({ isActive: true }).sort({ district: 1, name: 1 }).select('district name').lean(),
    Setting.academicYear(),
    Submission.distinct('academicYear'),
    Submission.find({}).select('data approved').lean(),
  ]);
  const all = [...new Set([academicYear, ...years])].sort().reverse();
  const deviceBrands = [...new Set(submissions.flatMap((s) => [s.data, s.approved].flatMap((d) => (d?.devices || []).filter((x) => x.category === 'Smart TV').map((x) => String(x.make || '').trim()).filter(Boolean))))].sort();
  res.json({ enums: ENUMS, blocks, academicYear, years: all, deviceBrands });
}));

router.get('/blocks', allow('admin'), asyncH(async (req, res) => {
  const [blocks, usage] = await Promise.all([
    Block.find().sort({ district: 1, name: 1 }).lean(),
    School.aggregate([{ $group: { _id: { d: '$district', b: '$block' }, n: { $sum: 1 } } }]),
  ]);
  const n = Object.fromEntries(usage.map((u) => [`${u._id.d}|${u._id.b}`, u.n]));
  res.json(blocks.map((b) => ({ ...b, schoolCount: n[`${b.district}|${b.name}`] || 0 })));
}));

router.post('/blocks', allow('admin'), asyncH(async (req, res) => {
  const b = await Block.create({ district: str(req.body?.district), name: str(req.body?.name) });
  await audit(req, { action: 'create', entity: 'Block', entityId: b._id, summary: `Added block ${b.name} (${b.district})` });
  res.status(201).json(b);
}));

router.put('/blocks/:id', allow('admin'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Block not found' });
  const b = await Block.findById(req.params.id);
  if (!b) return res.status(404).json({ message: 'Block not found' });
  const before = b.toObject();
  const name = str(req.body?.name);
  if (name && name !== b.name) {
    // Renaming keeps every school (and operator) on that block attached to it
    await School.updateMany({ district: b.district, block: b.name }, { $set: { block: name } });
    await require('../models/User').updateMany({ district: b.district, block: b.name }, { $set: { block: name } });
    b.name = name;
  }
  if (typeof req.body?.isActive === 'boolean') b.isActive = req.body.isActive;
  await b.save();
  await audit(req, { action: 'update', entity: 'Block', entityId: b._id, summary: `Updated block ${b.name}`,
    changes: [['name', before.name, b.name], ['isActive', before.isActive, b.isActive]].filter(([, x, y]) => x !== y).map(([field, from, to]) => ({ field, from, to })) });
  res.json(b);
}));

router.delete('/blocks/:id', allow('admin'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Block not found' });
  const b = await Block.findById(req.params.id);
  if (!b) return res.status(404).json({ message: 'Block not found' });
  if (await School.exists({ district: b.district, block: b.name }))
    return res.status(409).json({ message: 'Schools are mapped to this block. Mark it inactive instead.' });
  await b.deleteOne();
  await audit(req, { action: 'delete', entity: 'Block', entityId: b._id, summary: `Deleted block ${b.name} (${b.district})` });
  res.json({ message: 'Block deleted' });
}));

router.put('/academic-year', allow('admin'), asyncH(async (req, res) => {
  const value = str(req.body?.academicYear);
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m || (Number(m[1]) + 1) % 100 !== Number(m[2])) return res.status(400).json({ message: 'Academic year must look like 2026-27' });
  const before = await Setting.academicYear();
  await Setting.updateOne({ _id: 'academicYear' }, { value }, { upsert: true });
  await audit(req, { action: 'update', entity: 'Setting', entityId: 'academicYear', summary: `Current academic year set to ${value}`, changes: [{ field: 'academicYear', from: before, to: value }] });
  res.json({ academicYear: value });
}));

module.exports = router;
