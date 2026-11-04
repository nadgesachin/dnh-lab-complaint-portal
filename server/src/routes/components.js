const router = require('express').Router();
const Component = require('../models/Component');
const Complaint = require('../models/Complaint');
const { allow } = require('../middleware/auth');
const { asyncH, pick, isId } = require('../utils');

const F = ['name', 'description', 'isActive'];

// Teachers need the active list to file complaints
router.get('/', asyncH(async (req, res) => {
  const filter = req.user.role === 'admin' && req.query.all === '1' ? {} : { isActive: true };
  res.json(await Component.find(filter).sort({ name: 1 }).lean());
}));

router.post('/', allow('admin'), asyncH(async (req, res) => {
  res.status(201).json(await Component.create(pick(req.body, F)));
}));

router.put('/:id', allow('admin'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Component not found' });
  const c = await Component.findByIdAndUpdate(req.params.id, pick(req.body, F), { new: true, runValidators: true });
  if (!c) return res.status(404).json({ message: 'Component not found' });
  res.json(c);
}));

router.delete('/:id', allow('admin'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Component not found' });
  if (await Complaint.exists({ component: req.params.id }))
    return res.status(409).json({ message: 'Component is used in complaints. Mark it inactive instead.' });
  await Component.findByIdAndDelete(req.params.id);
  res.json({ message: 'Component deleted' });
}));

module.exports = router;
