const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
require('dotenv').config();
const School = require('../src/models/School');
const Submission = require('../src/models/Submission');
const Block = require('../src/models/Block');

const category = { Primary: 'Primary', 'Upper Primary': 'Upper Primary only', Secondary: 'Secondary Only', 'Higher Secondary': 'Secondary with Higher Secondary', Other: 'Primary' };
const management = { Government: 'Department of Education', 'Government Aided': 'Department of Education', Other: 'Department of Education' };
const labStatus = { 'Non-Functional': 'NA', 'Partially Functional': 'NA', 'Not Established': 'NA' };
const conn = { 'Telephone Line with Modem': '3-Telephone line with modem', Broadband: '1-Broadband/Leased Line', 'Leased Line': '1-Broadband/Leased Line', 'USB Modem / Dongle': '2-USB Modem/dongle/Portable Hotspot', 'Portable Hotspot': '2-USB Modem/dongle/Portable Hotspot', '4G/5G Router': '5-Any Other type of connection', AirFiber: '5-Any Other type of connection', Other: '5-Any Other type of connection' };
const role = { 'ICT Instructor': 'ICT Instructor Samagra Shiksha', 'Computer Teacher': 'Computer Teacher', Other: 'Part Time Computer Instructor' };
const engagement = { Outsourced: 'Contractual', Guest: 'Guest faculty / Part Time', Other: 'Guest faculty / Part Time' };
const mapValue = (m, v) => m[v] || v;

(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME, serverSelectionTimeoutMS: 15000 });
  const backupDir = path.join('/tmp', `dnh-template-label-backup-${Date.now()}`); fs.mkdirSync(backupDir);
  for (const [name, Model] of [['schools', School], ['submissions', Submission], ['blocks', Block]]) fs.writeFileSync(path.join(backupDir, `${name}.json`), JSON.stringify(await Model.find({}).lean(), null, 2), { mode: 0o600 });
  await Block.updateMany({ district: 'Daman' }, { $set: { district: 'DAMAN' } });
  const schools = await School.find({});
  for (const s of schools) { s.category = mapValue(category, s.category); s.management = mapValue(management, s.management); if (s.district === 'Daman') s.district = 'DAMAN'; await s.save(); }
  const subs = await Submission.find({});
  for (const sub of subs) {
    const d = sub.data || {};
    if (d.school) { d.school.category = mapValue(category, d.school.category); d.school.management = mapValue(management, d.school.management); if (d.school.district === 'Daman') d.school.district = 'DAMAN'; }
    if (d.lab) d.lab.status = mapValue(labStatus, d.lab.status);
    if (d.internet) for (const c of (d.internet.connections || [])) c.type = mapValue(conn, c.type);
    if (d.staff) for (const m of (d.staff.members || [])) { m.role = mapValue(role, m.role); m.engagementType = mapValue(engagement, m.engagementType); }
    sub.data = d; sub.markModified('data'); await sub.save();
  }
  console.log(JSON.stringify({ backupDir, schools: schools.length, submissions: subs.length }));
  await mongoose.disconnect();
})().catch((e) => { console.error(e.stack || e.message); process.exitCode = 1; });
