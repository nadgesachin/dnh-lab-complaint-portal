const router = require('express').Router();
const User = require('../models/User');
const School = require('../models/School');
const Complaint = require('../models/Complaint');
const { allow } = require('../middleware/auth');
const { asyncH, pick, isId, passwordError } = require('../utils');

const out = (t) => { const o = t.toObject ? t.toObject() : t; delete o.password; return o; };
const FIELDS = ['name', 'username', 'phone', 'email', 'school', 'isActive'];

router.use(allow('admin'));

router.get('/', asyncH(async (req, res) => {
  const filter = { role: 'teacher' };
  if (isId(req.query.school)) filter.school = req.query.school;
  res.json(await User.find(filter).populate('school', 'name udiseCode').sort({ name: 1 }).lean());
}));

async function schoolError(school) {
  if (!isId(school) || !(await School.exists({ _id: school }))) return 'Please select a valid school';
  return null;
}

router.post('/', asyncH(async (req, res) => {
  const err = passwordError(req.body?.password) || (await schoolError(req.body?.school));
  if (err) return res.status(400).json({ message: err });
  const teacher = await User.create({
    ...pick(req.body, FIELDS), password: req.body.password, role: 'teacher', mustChangePassword: true,
  });
  res.status(201).json(out(teacher));
}));

router.put('/:id', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Teacher not found' });
  if (req.body?.password && passwordError(req.body.password)) return res.status(400).json({ message: passwordError(req.body.password) });
  if (req.body?.school !== undefined) {
    const err = await schoolError(req.body.school);
    if (err) return res.status(400).json({ message: err });
  }
  const teacher = await User.findOne({ _id: req.params.id, role: 'teacher' });
  if (!teacher) return res.status(404).json({ message: 'Teacher not found' });
  Object.assign(teacher, pick(req.body, FIELDS));
  if (req.body.password) { // admin reset -> teacher must set their own on next login
    teacher.password = req.body.password;
    teacher.mustChangePassword = true;
  }
  await teacher.save();
  res.json(out(teacher));
}));

router.delete('/:id', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Teacher not found' });
  if (await Complaint.exists({ teacher: req.params.id }))
    return res.status(409).json({ message: 'Teacher has complaints on record. Disable the account instead.' });
  await User.deleteOne({ _id: req.params.id, role: 'teacher' });
  res.json({ message: 'Teacher deleted' });
}));

module.exports = router;
