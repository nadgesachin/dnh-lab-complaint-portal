const router = require('express').Router();
const Complaint = require('../models/Complaint');
const Component = require('../models/Component');
const { allow } = require('../middleware/auth');
const { upload, sniff } = require('../middleware/upload');
const { saveImage, deleteImage, sendImage } = require('../storage');
const { asyncH, escapeRegex, str, isId, istDay } = require('../utils');
const notify = require('../notify');
const { audit } = require('../ict/audit');

const POP = [
  { path: 'school', select: 'name udiseCode block' },
  { path: 'teacher', select: 'name username phone' },
  { path: 'component', select: 'name' },
  { path: 'history.by', select: 'name role' },
];

// Teachers only ever see their own complaints.
const scope = (req) => (req.user.role === 'teacher' ? { teacher: req.user._id } : {});

function buildFilter(req) {
  const filter = scope(req);
  const q = req.query;
  const status = str(q.status);
  if (Complaint.STATUSES.includes(status)) filter.status = status;
  if (isId(q.component)) filter.component = q.component;
  if (req.user.role === 'admin') {
    if (isId(q.school)) filter.school = q.school;
    if (isId(q.teacher)) filter.teacher = q.teacher;
  }
  const from = istDay(str(q.from)), to = istDay(str(q.to), true);
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  const text = str(q.q).slice(0, 100);
  if (text) {
    const rx = new RegExp(escapeRegex(text), 'i');
    filter.$or = [{ complaintId: rx }, { description: rx }, { systemNumber: rx }];
  }
  return filter;
}

router.get('/', asyncH(async (req, res) => {
  const filter = buildFilter(req);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const [items, total] = await Promise.all([
    Complaint.find(filter).populate(POP).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Complaint.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
}));

// CSV export (opens in Excel). Same filters as the list, no pagination.
router.get('/export', allow('admin'), asyncH(async (req, res) => {
  // Prefix formula-like cells so Excel won't execute them (CSV injection)
  const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const ist = (d) => (d ? new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '');
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="complaints-${stamp}.csv"`);
  await audit(req, { action: 'export', entity: 'Report', entityId: 'complaints', summary: 'Exported complaints CSV' });
  res.write('﻿'); // BOM so Excel reads UTF-8 correctly
  res.write(['Complaint ID', 'Date & Time', 'School', 'UDISE Code', 'Block', 'Teacher', 'Teacher Phone', 'Component',
    'System/Asset No.', 'Description', 'Status', 'Admin Remarks', 'Last Updated'].map(cell).join(',') + '\r\n');
  const cursor = Complaint.find(buildFilter(req)).populate(POP.slice(0, 3)).sort({ createdAt: -1 }).lean().cursor();
  for await (const c of cursor) {
    res.write([c.complaintId, ist(c.createdAt), c.school?.name, c.school?.udiseCode, c.school?.block, c.teacher?.name,
      c.teacher?.phone, c.component?.name, c.systemNumber, c.description, c.status, c.remarks, ist(c.updatedAt)].map(cell).join(',') + '\r\n');
  }
  res.end();
}));

router.get('/:id', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Complaint not found' });
  const c = await Complaint.findOne({ _id: req.params.id, ...scope(req) }).populate(POP).lean();
  if (!c) return res.status(404).json({ message: 'Complaint not found' });
  res.json(c);
}));

// Images are private: only the complaint's teacher or an admin can view them.
router.get('/:id/image', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.sendStatus(404);
  const c = await Complaint.findOne({ _id: req.params.id, ...scope(req) }).select('image').lean();
  if (!c?.image) return res.sendStatus(404);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  await sendImage(c.image, res);
}));

router.post('/', allow('teacher'), upload.single('image'), asyncH(async (req, res) => {
  const fail = (code, message) => res.status(code).json({ message });
  const component = str(req.body.component);
  const description = str(req.body.description);
  const systemNumber = str(req.body.systemNumber);
  if (!req.user.school) return fail(400, 'Your account is not linked to a school. Contact the admin.');
  if (req.user.school.isActive === false) return fail(400, 'Your school is marked inactive. Contact the admin.');
  if (!description) return fail(400, 'Please describe the problem');
  if (description.length > 1000) return fail(400, 'Description must be under 1000 characters');
  // Native clients may submit the stable component name when the component
  // catalogue is temporarily unavailable; resolve it to the real ObjectId.
  let componentDoc = isId(component)
    ? await Component.findOne({ _id: component, isActive: true }).select('_id name')
    : await Component.findOne({ name: { $regex: `^${component.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }, isActive: true }).select('_id name');
  // Keep mobile/offline clients compatible with deployments whose component
  // catalogue has not yet been seeded with the newer Smart TV labels.
  if (!componentDoc && !isId(component) && component) {
    componentDoc = await Component.create({ name: component, isActive: true });
  }
  if (!componentDoc)
    return fail(400, 'Please select a valid component');
  const imageType = req.file ? sniff(req.file.buffer) : null;
  if (req.file && !imageType) return fail(400, 'The uploaded file is not a valid image');
  const imageId = req.file ? await saveImage(req.file.buffer, imageType, { teacher: String(req.user._id) }) : undefined;

  // Duplicate complaint detection (same school + component + systemNumber still open)
  if (req.body.force !== 'true' && req.body.force !== true) {
    const dupQuery = { school: req.user.school._id, component: componentDoc._id, status: { $in: ['Pending', 'In Progress'] } };
    if (systemNumber) dupQuery.systemNumber = systemNumber;
    const existingDup = await Complaint.findOne(dupQuery).select('complaintId status').lean();
    if (existingDup) {
      return res.status(409).json({
        message: `An open complaint (${existingDup.complaintId}) already exists for this component.`,
        duplicate: true,
        existingId: existingDup.complaintId,
      });
    }
  }

  try {
    const complaint = await Complaint.create({
      school: req.user.school._id, // taken from the account, never from the request
      teacher: req.user._id,
      component: componentDoc._id,
      systemNumber: systemNumber || undefined,
      description,
      image: imageId,
      history: [{ status: 'Pending', remarks: 'Complaint registered', by: req.user._id }],
    });
    await complaint.populate(POP);
    await audit(req, { action: 'create', entity: 'Complaint', entityId: complaint._id, school: complaint.school._id, summary: `Registered complaint ${complaint.complaintId} (${complaint.component.name})` });
    await notify.complaintCreated(complaint, req.user, complaint.school.name, complaint.component.name);
    res.status(201).json(complaint);
  } catch (e) {
    if (imageId) await deleteImage(imageId);
    throw e;
  }
}));

// ---- Photo management ----
// Teachers may change the photo of their own complaint only while it is still Pending
// (once the admin starts working on it, the evidence is frozen). Admins may remove any photo.
const editableBy = (req) => (req.user.role === 'admin' ? {} : { teacher: req.user._id, status: 'Pending' });
const photoNotEditable = (req) => (req.user.role === 'admin'
  ? 'Complaint not found'
  : 'The photo can only be changed while the complaint is Pending');

// Add or replace the photo (teacher, own complaint, Pending)
router.put('/:id/image', allow('teacher'), upload.single('image'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Complaint not found' });
  if (!req.file) return res.status(400).json({ message: 'Please choose an image' });
  const imageType = sniff(req.file.buffer);
  if (!imageType) return res.status(400).json({ message: 'The uploaded file is not a valid image' });
  if (!(await Complaint.exists({ _id: req.params.id, ...editableBy(req) })))
    return res.status(409).json({ message: photoNotEditable(req) });

  const newId = await saveImage(req.file.buffer, imageType, { teacher: String(req.user._id) });
  // Atomic: only succeeds if the complaint is still editable at this exact moment
  const before = await Complaint.findOneAndUpdate(
    { _id: req.params.id, ...editableBy(req) },
    { $set: { image: newId }, $push: { history: { status: 'Pending', remarks: 'Photo updated', by: req.user._id } } },
    { new: false }
  );
  if (!before) { await deleteImage(newId); return res.status(409).json({ message: photoNotEditable(req) }); }
  if (before.image) await deleteImage(before.image); // remove the old file only after the DB points to the new one
  res.json(await Complaint.findById(req.params.id).populate(POP).lean());
}));

// Delete the photo (teacher: own + Pending; admin: any complaint)
router.delete('/:id/image', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Complaint not found' });
  const current = await Complaint.findOne({ _id: req.params.id, ...scope(req) }).select('status image').lean();
  if (!current) return res.status(404).json({ message: 'Complaint not found' });
  if (!current.image) return res.status(400).json({ message: 'This complaint has no photo' });

  const before = await Complaint.findOneAndUpdate(
    { _id: req.params.id, image: { $exists: true }, ...editableBy(req) },
    { $unset: { image: 1 }, $push: { history: { status: current.status, remarks: `Photo removed by ${req.user.role === 'admin' ? 'admin' : 'teacher'}`, by: req.user._id } } },
    { new: false }
  );
  if (!before) return res.status(409).json({ message: photoNotEditable(req) });
  await deleteImage(before.image); // DB no longer references it, so a storage failure only leaves an orphan (logged)
  res.json(await Complaint.findById(req.params.id).populate(POP).lean());
}));

router.patch('/:id/status', allow('admin'), asyncH(async (req, res) => {
  const status = str(req.body?.status);
  const remarks = typeof req.body?.remarks === 'string' ? req.body.remarks.trim().slice(0, 1000) : undefined;
  const assignedTo = typeof req.body?.assignedTo === 'string' ? req.body.assignedTo.trim().slice(0, 100) : undefined;
  const dueDate = typeof req.body?.dueDate === 'string' ? req.body.dueDate.trim().slice(0, 20) : undefined;
  if (!Complaint.STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid status' });
  if (['Resolved', 'Rejected'].includes(status) && !remarks)
    return res.status(400).json({ message: `Please add remarks explaining why the complaint is ${status.toLowerCase()}` });
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Complaint not found' });
  const c = await Complaint.findById(req.params.id);
  if (!c) return res.status(404).json({ message: 'Complaint not found' });
  const changes = [{ field: 'status', from: c.status, to: status }, { field: 'remarks', from: c.remarks || null, to: remarks ?? c.remarks ?? null }].filter((x) => x.from !== x.to);
  c.status = status;
  if (remarks !== undefined) c.remarks = remarks;
  if (assignedTo !== undefined) c.assignedTo = assignedTo;
  if (dueDate !== undefined) c.dueDate = dueDate;
  c.history.push({ status, remarks: remarks || (assignedTo ? `Assigned to ${assignedTo}` : undefined), by: req.user._id });
  await c.save();
  await audit(req, { action: 'update', entity: 'Complaint', entityId: c._id, school: c.school, summary: `Complaint ${c.complaintId} set to ${status}`, changes });
  await notify.statusChanged(c, status, remarks);
  res.json(await c.populate(POP));
}));

router.post('/:id/comments', asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Complaint not found' });
  const text = str(req.body?.text);
  if (!text) return res.status(400).json({ message: 'Comment text is required' });
  const c = await Complaint.findById(req.params.id);
  if (!c) return res.status(404).json({ message: 'Complaint not found' });
  if (req.user.role === 'teacher' && String(c.teacher) !== String(req.user._id))
    return res.status(403).json({ message: 'Forbidden' });
  c.comments.push({ text: text.slice(0, 1000), by: req.user._id, byName: req.user.name || req.user.username, role: req.user.role });
  await c.save();
  res.json(await c.populate(POP));
}));

router.post('/bulk-status', allow('admin'), asyncH(async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(isId) : [];
  const status = str(req.body?.status);
  const remarks = str(req.body?.remarks) || `Bulk updated to ${status}`;
  if (!ids.length || !Complaint.STATUSES.includes(status)) return res.status(400).json({ message: 'Valid ids and status required' });
  const r = await Complaint.updateMany({ _id: { $in: ids } }, { $set: { status, remarks }, $push: { history: { status, remarks, by: req.user._id } } });
  res.json({ updated: r.modifiedCount || 0 });
}));

module.exports = router;
