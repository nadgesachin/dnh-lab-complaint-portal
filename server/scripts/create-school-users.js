const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
require('dotenv').config();
const User = require('../src/models/User');
const School = require('../src/models/School');

const password = () => crypto.randomBytes(9).toString('base64url');
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME, serverSelectionTimeoutMS: 15000 });
  const out = [];
  let admin = await User.findOne({ role: 'admin' });
  if (!admin) {
    const p = password();
    admin = await User.create({ name: 'Administrator', username: 'admin', password: p, role: 'admin', mustChangePassword: true });
    out.push(['admin', 'Administrator', '', 'admin', p]);
  }
  const schools = await School.find({ isActive: true, udiseCode: { $type: 'string' } }).sort({ udiseCode: 1 }).lean();
  for (const school of schools) {
    const username = `teacher_${school.udiseCode}`;
    let user = await User.findOne({ username });
    if (!user) {
      const p = password();
      try {
        user = await User.create({ name: `${school.name} Teacher`, username, password: p, role: 'teacher', school: school._id, district: school.district, block: school.block, designation: 'School Data Entry Teacher', mustChangePassword: true });
        out.push([username, user.name, school.udiseCode, 'teacher', p]);
      } catch (e) {
        if (e?.code !== 11000) throw e;
        user = await User.findOne({ username });
      }
    } else if (!user.school || String(user.school) !== String(school._id)) {
      await User.updateOne({ _id: user._id }, { $set: { school: school._id, district: school.district, block: school.block, isActive: true } });
    }
  }
  const outPath = path.join('/tmp', `dnh-school-user-credentials-${Date.now()}.csv`);
  fs.writeFileSync(outPath, [['username', 'name', 'udiseCode', 'role', 'temporaryPassword'], ...out].map((r) => r.map(csv).join(',')).join('\n') + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ adminExists: !!admin, schools: schools.length, newlyCreated: out.length, credentialsFile: outPath }, null, 2));
  await mongoose.disconnect();
})().catch((e) => { console.error(e.stack || e.message); process.exitCode = 1; });
