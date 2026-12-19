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

const adminIds = async () => (await User.find({ role: 'admin', isActive: true }).select('_id').lean()).map((a) => a._id);

// "Computer ×3, Printer ×2" for a short notification line
function deviceSummary(complaints) {
  const counts = new Map();
  for (const c of complaints) {
    const name = c.component?.name || 'Device';
    counts.set(name, (counts.get(name) || 0) + (c.quantity || 1));
  }
  return [...counts].map(([n, k]) => (k > 1 ? `${n} ×${k}` : n)).join(', ');
}

// One notification for a multi-device request (not one per device)
async function requestCreated(requestNo, complaints, teacher, schoolName) {
  try {
    const admins = await adminIds();
    if (!admins.length || !complaints.length) return;
    const units = complaints.reduce((a, c) => a + (c.quantity || 1), 0);
    const title = `New complaint ${requestNo} (${units} device${units > 1 ? 's' : ''})`;
    const message = `${schoolName} · ${deviceSummary(complaints)}`.slice(0, 480);
    const link = `/admin/complaints?request=${requestNo}`;
    await Notification.insertMany(admins.map((a) => ({ user: a, type: 'complaint_created', title, message, complaint: complaints[0]._id, link })));
    await push.sendToUsers(admins, { title, body: message, url: link, tag: requestNo });
  } catch (e) { console.error('notify requestCreated failed:', e.message); }
}

// Teacher says a "Resolved" device is still not working
async function complaintReopened(complaint, teacher, reason) {
  try {
    const admins = await adminIds();
    if (!admins.length) return;
    const title = `Reopened ${complaint.complaintId}: still not working`;
    const message = `${teacher.name || teacher.username}: ${String(reason).slice(0, 200)}`;
    await Notification.insertMany(admins.map((a) => ({ user: a, type: 'status_changed', title, message, complaint: complaint._id })));
    await push.sendToUsers(admins, { title, body: message, url: `/admin/complaints?open=${complaint._id}`, tag: String(complaint._id) });
  } catch (e) { console.error('notify complaintReopened failed:', e.message); }
}

// Bulk update: one notification per teacher instead of one per device
async function statusChangedMany(targets, status, remarks) {
  const byTeacher = new Map();
  for (const t of targets) {
    const k = String(t.teacher);
    if (!byTeacher.has(k)) byTeacher.set(k, []);
    byTeacher.get(k).push(t);
  }
  for (const [teacher, list] of byTeacher) {
    if (list.length === 1) { await statusChanged(list[0], status, remarks); continue; }
    try {
      const reqs = [...new Set(list.map((t) => t.requestNo).filter(Boolean))];
      const title = `${list.length} devices are now ${status}`;
      const message = `${list.map((t) => t.complaintId).join(', ')}${remarks ? ` · Remarks: ${remarks}` : ''}`.slice(0, 480);
      const link = reqs.length === 1 ? `/teacher/complaints?request=${reqs[0]}` : '/teacher/complaints';
      await Notification.create({ user: teacher, type: 'status_changed', title, message, link });
      await push.sendToUsers([teacher], { title, body: message, url: link, tag: reqs[0] || `bulk-${status}` });
    } catch (e) { console.error('notify statusChangedMany failed:', e.message); }
  }
}

async function statusChanged(complaint, status, remarks) {
  try {
    const title = `${complaint.complaintId} is now ${status}`;
    const message = remarks ? `Remarks: ${remarks.slice(0, 200)}` : 'The admin updated your complaint.';
    await Notification.create({ user: complaint.teacher, type: 'status_changed', title, message, complaint: complaint._id });
    await push.sendToUsers([complaint.teacher], { title, body: message, url: `/teacher/complaints?open=${complaint._id}`, tag: String(complaint._id) });
  } catch (e) { console.error('notify statusChanged failed:', e.message); }
}

// A comment on a complaint goes to the other side: teacher -> admins, admin -> the complaint's teacher
async function commentAdded(complaint, author, text) {
  try {
    const recipients = author.role === 'teacher'
      ? (await User.find({ role: 'admin', isActive: true }).select('_id').lean()).map((a) => a._id)
      : [complaint.teacher];
    const ids = recipients.filter((id) => String(id) !== String(author._id));
    if (!ids.length) return;
    const title = `New comment on ${complaint.complaintId}`;
    const message = `${author.name || author.username}: ${String(text).slice(0, 200)}`;
    await Notification.insertMany(ids.map((u) => ({ user: u, type: 'comment', title, message, complaint: complaint._id })));
    const url = author.role === 'teacher' ? `/admin/complaints?open=${complaint._id}` : `/teacher/complaints?open=${complaint._id}`;
    await push.sendToUsers(ids, { title, body: message, url, tag: String(complaint._id) });
  } catch (e) { console.error('notify commentAdded failed:', e.message); }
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

module.exports = { complaintCreated, requestCreated, complaintReopened, statusChangedMany, statusChanged, commentAdded, toUsers, verifiersFor, schoolUsers };
