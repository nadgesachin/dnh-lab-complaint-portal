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
const crypto = require('crypto');
const { xlsxUpload, sendSheet, readSheet, yes } = require('../ict/sheet');

// Same headers for Excel export and import. Passwords are never exported.
const SHEET_COLUMNS = [
  { key: 'username', header: 'Username', width: 18 }, { key: 'name', header: 'Name', width: 26 }, { key: 'role', header: 'Role' },
  { key: 'schoolUdise', header: 'School UDISE', width: 14 }, { key: 'schoolName', header: 'School Name', width: 36 },
  { key: 'district', header: 'District' }, { key: 'block', header: 'Block' }, { key: 'designation', header: 'Designation', width: 22 },
  { key: 'phone', header: 'Phone' }, { key: 'email', header: 'Email', width: 26 }, { key: 'active', header: 'Active' },
  { key: 'lastLogin', header: 'Last Login', width: 20 },
];
// Readable temporary password (letters + digits), e.g. dnh-k7m4q2xp
const tempPassword = () => 'dnh-' + Array.from(crypto.randomBytes(8), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('') + crypto.randomInt(10);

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

  router.get('/export', asyncH(async (req, res) => {
    const filter = {};
    const role = str(req.query.role) || defaultRole;
    if (ROLES.includes(role)) filter.role = role;
    const users = await User.find(filter).populate('school', 'name udiseCode').sort({ role: 1, name: 1 }).lean();
    const ist = (d) => (d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '');
    const rows = users.map((u) => ({ ...u, schoolUdise: u.school?.udiseCode || '', schoolName: u.school?.name || '', active: u.isActive ? 'Yes' : 'No', lastLogin: ist(u.lastLoginAt) }));
    await audit(req, { action: 'export', entity: 'User', summary: `Exported ${rows.length} user login(s)` });
    await sendSheet(res, req, { title: 'Users', file: 'users', columns: SHEET_COLUMNS, rows, filters: role ? { Role: role } : {} });
  }));

  // Excel import: updates users that exist (matched by username) and creates the rest with a temporary password.
  // The temporary passwords are returned once so the admin can share them; they are never stored in plain text.
  router.post('/import', xlsxUpload.single('file'), asyncH(async (req, res) => {
    const rows = await readSheet(req.file, SHEET_COLUMNS);
    if (!rows.length) return res.status(400).json({ message: 'The file has no data rows' });
    const schools = await School.find().select('_id name udiseCode').lean();
    const byUdise = Object.fromEntries(schools.filter((s) => s.udiseCode).map((s) => [s.udiseCode, s._id]));
    const byName = Object.fromEntries(schools.map((s) => [s.name.toLowerCase(), s._id]));
    let created = 0, updated = 0;
    const errors = [], credentials = [];
    for (const { row, data: d } of rows) {
      try {
        const username = String(d.username || '').trim().toLowerCase();
        if (!username) throw new Error('Username is required');
        const school = d.schoolUdise ? byUdise[d.schoolUdise] : d.schoolName ? byName[d.schoolName.toLowerCase()] : undefined;
        if ((d.schoolUdise || d.schoolName) && !school) throw new Error(`School "${d.schoolUdise || d.schoolName}" not found`);
        const fields = { name: d.name, role: defaultRole || (d.role || '').toLowerCase() || undefined, school, district: d.district, block: d.block,
          designation: d.designation, phone: d.phone, email: d.email };
        for (const k of Object.keys(fields)) if (fields[k] === '' || fields[k] === undefined) delete fields[k];
        if (d.active !== undefined && d.active !== '') fields.isActive = yes(d.active);
        let user = await User.findOne({ username });
        const isNew = !user;
        if (isNew) {
          if (!fields.name) throw new Error('Name is required for a new user');
          user = new User({ role: 'teacher', ...fields, username, mustChangePassword: true });
        } else {
          if (String(user._id) === String(req.user._id) && ((fields.role && fields.role !== 'admin') || fields.isActive === false))
            throw new Error('You cannot remove your own admin access or disable your own account');
          Object.assign(user, fields);
        }
        const err = await roleError(user);
        if (err) throw new Error(err);
        normalise(user);
        const password = isNew ? tempPassword() : null;
        if (isNew) user.password = password;
        await user.save();
        if (isNew) { created++; credentials.push({ username, name: user.name, role: user.role, password }); }
        else updated++;
      } catch (e) {
        errors.push({ row, username: d.username || '', message: e.errors ? Object.values(e.errors).map((x) => x.message).join('; ') : e.message });
      }
    }
    await audit(req, { action: 'import', entity: 'User', summary: `Excel import: ${created} login(s) created, ${updated} updated, ${errors.length} failed` });
    res.json({ created, updated, failed: errors.length, errors: errors.slice(0, 200), credentials });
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
      user.failedLogins = 0; // a reset also unlocks a locked account
      user.lockUntil = undefined;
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
