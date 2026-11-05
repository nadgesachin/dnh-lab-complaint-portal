// Usage: node src/seed.js            -> admin + default lab components (safe to re-run)
//        node src/seed.js --schools  -> also adds the DNH school list from src/data/dnh-schools.js (safe to re-run)
//        node src/seed.js --demo     -> also adds demo schools and a demo teacher (NOT for production)
// Admin password comes from ADMIN_PASSWORD env var, or a random one is generated and printed once.
const env = require('./config/env');
const crypto = require('crypto');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const School = require('./models/School');
const Component = require('./models/Component');
const Block = require('./models/Block');

(async () => {
  await connectDB();

  if (!(await User.exists({ role: 'admin' }))) {
    const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url');
    await User.create({ name: 'Administrator', username: process.env.ADMIN_USERNAME || 'admin', password, role: 'admin', mustChangePassword: true });
    console.log(`\nAdmin created -> username: ${process.env.ADMIN_USERNAME || 'admin'}  password: ${password}`);
    console.log('You will be asked to change this password on first login.\n');
  } else console.log('Admin already exists, skipped');

  const components = ['Desktop CPU', 'Monitor', 'Keyboard', 'Mouse', 'UPS', 'Printer', 'Projector',
    'Smart TV / Interactive Panel', 'Internet / Router', 'Speaker', 'Webcam', 'Other'];
  for (const name of components) await Component.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true });
  console.log(`${components.length} lab components ensured`);

  // Block master (editable later under Masters). Existing blocks are never changed.
  const blocks = [['DNH', 'Silvassa'], ['DNH', 'Khanvel'], ['Daman', 'Daman'], ['Diu', 'Diu']];
  for (const [district, name] of blocks) await Block.updateOne({ district, name }, { $setOnInsert: { district, name, isActive: true } }, { upsert: true });
  console.log(`${blocks.length} default blocks ensured`);

  // Migration for schools created before the ICT module: status field + district (all were DNH schools)
  const m1 = await School.updateMany({ status: { $exists: false }, isActive: false }, { $set: { status: 'Closed' } });
  const m2 = await School.updateMany({ status: { $exists: false } }, { $set: { status: 'Active', isActive: true } });
  const m3 = await School.updateMany({ $or: [{ district: { $exists: false } }, { district: '' }], name: { $in: require('./data/dnh-schools') } }, { $set: { district: 'DNH' } });
  if (m1.modifiedCount + m2.modifiedCount + m3.modifiedCount) console.log(`Migrated schools: ${m2.modifiedCount + m1.modifiedCount} status, ${m3.modifiedCount} district`);

  if (process.argv.includes('--schools')) {
    await School.syncIndexes(); // UDISE index is unique only when a code is present
    const names = require('./data/dnh-schools');
    let added = 0;
    for (const name of names) {
      const r = await School.updateOne({ name }, { $setOnInsert: { name, isActive: true, status: 'Active', district: 'DNH' } }, { upsert: true });
      added += r.upsertedCount;
    }
    console.log(`DNH schools: ${added} added, ${names.length - added} already present (total in list: ${names.length})`);
  }

  if (process.argv.includes('--demo')) {
    if (env.isProd) { console.error('Refusing to create demo data in production'); process.exit(1); }
    const schools = [
      { name: 'GHS Silvassa', udiseCode: '26010100101', district: 'DNH', block: 'Silvassa', category: 'Secondary' },
      { name: 'PS Dungaripada Bonta', udiseCode: '26010200305', district: 'DNH', block: 'Khanvel', category: 'Primary' },
      { name: 'GMS Naroli', udiseCode: '26010100456', district: 'DNH', block: 'Silvassa', category: 'Upper Primary' },
    ];
    for (const s of schools) await School.updateOne({ udiseCode: s.udiseCode }, { $setOnInsert: s }, { upsert: true });
    const first = await School.findOne({ udiseCode: '26010100101' });
    if (!(await User.exists({ username: 'teacher1' }))) {
      await User.create({ name: 'Demo Teacher', username: 'teacher1', password: 'teacher123', role: 'teacher', school: first._id, mustChangePassword: false });
      console.log('Demo teacher -> username: teacher1  password: teacher123');
    }
  }
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
