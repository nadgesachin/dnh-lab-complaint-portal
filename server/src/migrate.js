// Idempotent data migrations, run on every server start (and by seed.js). Safe to run many times.
const Block = require('./models/Block');
const School = require('./models/School');

const DEFAULT_BLOCKS = [['DNH', 'Silvassa'], ['DNH', 'Khanvel'], ['DAMAN', 'Daman'], ['Diu', 'Diu']];

module.exports = async function migrate() {
  // Default block master only when it is empty (admins may rename/delete blocks later)
  if (!(await Block.estimatedDocumentCount()))
    for (const [district, name] of DEFAULT_BLOCKS) await Block.updateOne({ district, name }, { $setOnInsert: { district, name, isActive: true } }, { upsert: true });
  // District label changed from "Daman" to "DAMAN" (department template). Fix blocks/schools still using the old label.
  for (const b of await Block.find({ district: 'Daman' }).lean()) {
    if (await Block.exists({ district: 'DAMAN', name: b.name })) await Block.deleteOne({ _id: b._id });
    else await Block.updateOne({ _id: b._id }, { $set: { district: 'DAMAN' } });
  }
  const daman = await School.updateMany({ district: 'Daman' }, { $set: { district: 'DAMAN' } });
  if (daman.modifiedCount) console.log(`[migrate] ${daman.modifiedCount} school(s) moved from district "Daman" to "DAMAN"`);
  // Schools created before the ICT module have no status/district
  const closed = await School.updateMany({ status: { $exists: false }, isActive: false }, { $set: { status: 'Closed' } });
  const active = await School.updateMany({ status: { $exists: false } }, { $set: { status: 'Active', isActive: true } });
  const dnh = await School.updateMany({ $or: [{ district: { $exists: false } }, { district: '' }], name: { $in: require('./data/dnh-schools') } }, { $set: { district: 'DNH' } });
  const n = closed.modifiedCount + active.modifiedCount + dnh.modifiedCount;
  if (n) console.log(`[migrate] schools updated: ${closed.modifiedCount + active.modifiedCount} status, ${dnh.modifiedCount} district`);
};
