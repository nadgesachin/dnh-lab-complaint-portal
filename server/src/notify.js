// Creates in-app notifications and sends Web Push. Failures are logged, never break the main request.
const Notification = require('./models/Notification');
const User = require('./models/User');
const push = require('./push');

async function complaintCreated(complaint, teacher, schoolName, componentName) {
  try {
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
    if (!admins.length) return;
    const title = `New complaint ${complaint.complaintId}`;
    const message = `${schoolName} · ${componentName} — ${complaint.description.slice(0, 120)}`;
    await Notification.insertMany(admins.map((a) => ({ user: a._id, type: 'complaint_created', title, message, complaint: complaint._id })));
    await push.sendToUsers(admins.map((a) => a._id), { title, body: message, url: `/admin/complaints?open=${complaint._id}`, tag: String(complaint._id) });
  } catch (e) { console.error('notify complaintCreated failed:', e.message); }
}

async function statusChanged(complaint, status, remarks) {
  try {
    const title = `${complaint.complaintId} is now ${status}`;
    const message = remarks ? `Remarks: ${remarks.slice(0, 200)}` : 'The admin updated your complaint.';
    await Notification.create({ user: complaint.teacher, type: 'status_changed', title, message, complaint: complaint._id });
    await push.sendToUsers([complaint.teacher], { title, body: message, url: `/teacher/complaints?open=${complaint._id}`, tag: String(complaint._id) });
  } catch (e) { console.error('notify statusChanged failed:', e.message); }
}

// Generic notification to a set of users (ICT data workflow, inspections)
async function toUsers(userIds, { type, title, message, link }) {
  try {
    const ids = [...new Set(userIds.map(String))];
    if (!ids.length) return;
    await Notification.insertMany(ids.map((u) => ({ user: u, type, title, message, link })));
    await push.sendToUsers(ids, { title, body: message || '', url: link || '/', tag: `${type}-${link || ''}` });
  } catch (e) { console.error('notify toUsers failed:', e.message); }
}

// Admins + operators whose geography covers this school
async function verifiersFor(school) {
  const users = await User.find({
    isActive: true,
    $or: [
      { role: 'admin' },
      { role: 'operator', district: school.district, $or: [{ block: { $in: [null, ''] } }, { block: school.block }] },
    ],
  }).select('_id').lean();
  return users.map((u) => u._id);
}

const schoolUsers = async (schoolId) => (await User.find({ role: 'teacher', school: schoolId, isActive: true }).select('_id').lean()).map((u) => u._id);

module.exports = { complaintCreated, statusChanged, toUsers, verifiersFor, schoolUsers };
