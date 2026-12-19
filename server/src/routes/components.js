const router = require('express').Router();
const Component = require('../models/Component');
const Complaint = require('../models/Complaint');
const { allow } = require('../middleware/auth');
const { asyncH, pick, isId, escapeRegex } = require('../utils');
const { audit, diff } = require('../ict/audit');
const { xlsxUpload, sendSheet, readSheet, yes } = require('../ict/sheet');

const SHEET_COLUMNS = [{ key: 'name', header: 'Component', width: 28 }, { key: 'description', header: 'Description', width: 40 }, { key: 'active', header: 'Active' }];

const F = ['name', 'description', 'isActive'];

// Teachers need the active list to file complaints
router.get('/', asyncH(async (req, res) => {
  const filter = req.user.role === 'admin' && req.query.all === '1' ? {} : { isActive: true };
  res.json(await Component.find(filter).sort({ name: 1 }).lean());
}));

router.get('/export', allow('admin'), asyncH(async (req, res) => {
  const rows = (await Component.find().sort({ name: 1 }).lean()).map((c) => ({ ...c, active: c.isActive ? 'Yes' : 'No' }));
  await sendSheet(res, req, { title: 'Lab Components', file: 'lab-components', columns: SHEET_COLUMNS, rows });
}));

// Upsert by name (case-insensitive)
router.post('/import', allow('admin'), xlsxUpload.single('file'), asyncH(async (req, res) => {
  const rows = await readSheet(req.file, SHEET_COLUMNS);
  if (!rows.length) return res.status(400).json({ message: 'The file has no data rows' });
  let created = 0, updated = 0;
  const errors = [];
  for (const { row, data } of rows) {
    try {
      const name = String(data.name || '').trim();
      if (!name) throw new Error('Component name is required');
      const set = { name, ...(data.description && { description: data.description }), ...(data.active && { isActive: yes(data.active) }) };
      const existing = await Component.findOne({ name: new RegExp(`^${escapeRegex(name)}$`, 'i') });
      if (existing) { Object.assign(existing, set); await existing.save(); updated++; }
      else { await Component.create(set); created++; }
    } catch (e) { errors.push({ row, message: e.errors ? Object.values(e.errors).map((x) => x.message).join('; ') : e.message }); }
  }
  await audit(req, { action: 'import', entity: 'Component', summary: `Excel import: ${created} added, ${updated} updated, ${errors.length} failed` });
  res.json({ created, updated, failed: errors.length, errors });
}));

router.post('/', allow('admin'), asyncH(async (req, res) => {
  const c = await Component.create(pick(req.body, F));
  await audit(req, { action: 'create', entity: 'Component', entityId: c._id, summary: `Added lab component ${c.name}` });
  res.status(201).json(c);
}));

router.put('/:id', allow('admin'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Component not found' });
  const before = await Component.findById(req.params.id).lean();
  if (!before) return res.status(404).json({ message: 'Component not found' });
  const c = await Component.findByIdAndUpdate(req.params.id, pick(req.body, F), { returnDocument: 'after', runValidators: true });
  if (!c) return res.status(404).json({ message: 'Component not found' });
  const changes = diff(before, c.toObject(), F);
  if (changes.length) await audit(req, { action: 'update', entity: 'Component', entityId: c._id, summary: `Updated lab component ${c.name}`, changes });
  res.json(c);
}));

router.delete('/:id', allow('admin'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Component not found' });
  if (await Complaint.exists({ component: req.params.id }))
    return res.status(409).json({ message: 'Component is used in complaints. Mark it inactive instead.' });
  const c = await Component.findByIdAndDelete(req.params.id);
  if (c) await audit(req, { action: 'delete', entity: 'Component', entityId: c._id, summary: `Deleted lab component ${c.name}` });
  res.json({ message: 'Component deleted' });
}));

module.exports = router;
