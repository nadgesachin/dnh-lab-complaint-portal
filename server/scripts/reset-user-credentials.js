const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
require('dotenv').config();
const User = require('../src/models/User');
require('../src/models/School');
const password = () => crypto.randomBytes(9).toString('base64url');
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME, serverSelectionTimeoutMS: 15000 });
  const users = await User.find({ $or: [{ role: 'admin' }, { role: 'teacher' }] }).populate('school', 'udiseCode');
  const rows = [];
  for (const u of users) { const p = password(); u.password = p; u.mustChangePassword = true; await u.save(); rows.push([u.username, u.name, u.school?.udiseCode || '', u.role, p]); }
  const outPath = path.join('/tmp', `dnh-all-user-credentials-${Date.now()}.csv`);
  fs.writeFileSync(outPath, [['username', 'name', 'udiseCode', 'role', 'temporaryPassword'], ...rows].map((r) => r.map(csv).join(',')).join('\n') + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ usersReset: rows.length, teachers: rows.filter((r) => r[3] === 'teacher').length, admins: rows.filter((r) => r[3] === 'admin').length, credentialsFile: outPath }, null, 2));
  await mongoose.disconnect();
})().catch((e) => { console.error(e.stack || e.message); process.exitCode = 1; });
