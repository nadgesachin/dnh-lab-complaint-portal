// User management (UT admin only): school users (teachers), district/block operators, viewers, auditors.
// Mounted at /api/users, and at /api/teachers (defaults to role=teacher) for older clients.
const express = require('express');
const User = require('../models/User');
const School = require('../models/School');
const Block = require('../models/Block');
const Complaint = require('../models/Complaint');
const { allow } = require('../middleware/auth');
const { asyncH, pick, isId, passwordError, str } = require('../utils');
const { ENUMS, MOBILE } = require('../ict/spec');
const { audit, diff } = require('../ict/audit');

const ROLES = ['admin', 'operator', 'teacher', 'viewer', 'auditor'];
const FIELDS = ['name', 'username', 'phone', 'email', 'school', 'district', 'block', 'designation', 'isActive', 'role'];
const out = (t) => { const o = t.toObject ? t.toObject() : { ...t }; delete o.password; return o; };

// Role-specific requirements: school users need a school, operators need a district (block optional)
async function roleError(u) {
  if (!ROLES.includes(u.role)) return 'Please select a valid role';
  if (u.role === 'teacher' && (!isId(String(u.school || '')) || !(await School.exists({ _id: u.school }))))
    return 'Please select a valid school for a school user';
  if (u.role === 'operator') {
    if (!ENUMS.district.includes(u.district)) return 'Please select the district this operator handles';
    if (u.block && !(await Block.exists({ district: u.district, name: u.block }))) return `Block "${u.block}" is not in the block list for ${u.district}`;
  }
  if (u.phone && !MOBILE.test(u.phone)) return 'Phone must be a valid 10-digit mobile number';
  return null;
}
// Drop fields that do not apply to the role so nothing stale grants access
function normalise(u) {
  if (u.role !== 'teacher') u.school = undefined;
  if (u.role !== 'operator') { u.district = undefined; u.block = undefined; }
  if (u.role === 'operator' && !u.block) u.block = undefined;
}

module.exports = function makeUsersRouter({ defaultRole } = {}) {
  const router = express.Router();
  router.use(allow('admin'));

  router.get('/', asyncH(async (req, res) => {
    const filter = {};
    const role = str(req.query.role) || defaultRole;
    if (ROLES.includes(role)) filter.role = role;
    if (isId(req.query.school)) filter.school = req.query.school;
    res.json(await User.find(filter).populate('school', 'name udiseCode').sort({ role: 1, name: 1 }).lean());
  }));

  router.post('/', asyncH(async (req, res) => {
    // The /api/teachers alias can only ever create school users, whatever the request says
    const body = { ...pick(req.body, FIELDS), role: defaultRole || req.body?.role || 'teacher' };
    for (const k of ['phone', 'email', 'district', 'block', 'designation']) if (typeof body[k] === 'string') body[k] = body[k].trim();
    const err = passwordError(req.body?.password) || (await roleError(body));
    if (err) return res.status(400).json({ message: err });
    normalise(body);
    const user = await User.create({ ...body, password: req.body.password, mustChangePassword: true });
    await audit(req, { action: 'create', entity: 'User', entityId: user._id, school: user.school, summary: `Created ${user.role} login "${user.username}" (${user.name})` });
    res.status(201).json(out(user));
  }));

  router.put('/:id', asyncH(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'User not found' });
    if (req.body?.password && passwordError(req.body.password)) return res.status(400).json({ message: passwordError(req.body.password) });
    const user = await User.findOne({ _id: req.params.id, ...(defaultRole && { role: defaultRole }) });
    if (!user) return res.status(404).json({ message: 'User not found' });
    const self = String(user._id) === String(req.user._id);
    const changes = pick(req.body, FIELDS);
    if (defaultRole) delete changes.role;
    if (self && ((changes.role && changes.role !== 'admin') || changes.isActive === false))
      return res.status(400).json({ message: 'You cannot remove your own admin access or disable your own account' });
    const before = out(user);
    Object.assign(user, changes);
    for (const k of ['phone', 'email', 'district', 'block', 'designation']) if (typeof user[k] === 'string') user[k] = user[k].trim();
    const err = await roleError(user);
    if (err) return res.status(400).json({ message: err });
    normalise(user);
    if (req.body.password) { // admin reset -> user must set their own on next login
      user.password = req.body.password;
      user.mustChangePassword = true;
    }
    await user.save();
    const d = diff(before, out(user), FIELDS);
    if (req.body.password) d.push({ field: 'password', from: null, to: '(reset by admin)' });
    if (d.length) await audit(req, { action: 'update', entity: 'User', entityId: user._id, school: user.school, summary: `Updated login "${user.username}"`, changes: d });
    res.json(out(user));
  }));

  router.delete('/:id', asyncH(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'User not found' });
    if (String(req.params.id) === String(req.user._id)) return res.status(400).json({ message: 'You cannot delete your own account' });
    if (await Complaint.exists({ teacher: req.params.id }))
      return res.status(409).json({ message: 'This user has complaints on record. Disable the account instead.' });
    const u = await User.findOneAndDelete({ _id: req.params.id, ...(defaultRole && { role: defaultRole }) });
    if (u) await audit(req, { action: 'delete', entity: 'User', entityId: u._id, summary: `Deleted ${u.role} login "${u.username}"` });
    res.json({ message: 'User deleted' });
  }));

  return router;
};
