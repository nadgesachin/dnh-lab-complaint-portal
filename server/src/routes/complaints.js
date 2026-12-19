const router = require('express').Router();
const Complaint = require('../models/Complaint');
const Component = require('../models/Component');
const { allow } = require('../middleware/auth');
const { upload, batchUpload, MAX_BATCH_PHOTOS, sniff } = require('../middleware/upload');
const { saveImage, deleteImage, sendImage } = require('../storage');
const { asyncH, escapeRegex, str, isId, istDay } = require('../utils');
const notify = require('../notify');
const { audit } = require('../ict/audit');
const { isValidDate } = require('../ict/spec');

const POP = [
  { path: 'school', select: 'name udiseCode block' },
  { path: 'teacher', select: 'name username phone' },
  { path: 'component', select: 'name' },
  { path: 'history.by', select: 'name role' },
];

const OPEN = ['Pending', 'In Progress'];
const MAX_BATCH_ITEMS = 30; // devices in one submission
const REOPEN_DAYS = 30; // a teacher may say "still not working" this long after it was resolved
const REQUEST_RX = /^REQ-\d{4}-\d{1,8}$/;
// Today's date in India as YYYY-MM-DD (due dates are stored as plain IST dates)
const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// Teachers only ever see their own complaints.
const scope = (req) => (req.user.role === 'teacher' ? { teacher: req.user._id } : {});

// Readable text kept in `description`: "No power light; Screen blank — fan also noisy"
const buildDescription = (problems, note) => [problems.join('; '), note].filter(Boolean).join(' — ').slice(0, 2000);

// Device type by id or by its exact name (Android/older clients send names). Never creates one.
async function findComponent(key) {
  if (!key) return null;
  if (isId(key)) return Component.findOne({ _id: key, isActive: true }).select('_id name').lean();
  return Component.findOne({ name: { $regex: `^${escapeRegex(key)}$`, $options: 'i' }, isActive: true }).select('_id name').lean();
}

function buildFilter(req, { skipStatus = false } = {}) {
  const filter = scope(req);
  const q = req.query;
  const status = skipStatus ? '' : str(q.status);
  if (Complaint.STATUSES.includes(status)) filter.status = status;
  else if (status === 'Open') filter.status = { $in: OPEN }; // still being worked on
  if (isId(q.component)) filter.component = q.component;
  // Quick work-queue filters used by the admin home page
  const flag = str(q.flag);
  if (flag === 'overdue') {
    filter.dueDate = { $gt: '', $lt: todayIST() };
    if (!filter.status) filter.status = { $in: OPEN };
  } else if (flag === 'reopened') {
    filter.reopenCount = { $gt: 0 };
    if (!filter.status) filter.status = { $in: OPEN };
  } else if (flag === 'unassigned') {
    filter.$and = [{ $or: [{ assignedTo: { $exists: false } }, { assignedTo: '' }] }];
    if (!filter.status) filter.status = { $in: OPEN };
  }
  const requestNo = str(q.request).toUpperCase();
  if (REQUEST_RX.test(requestNo)) filter.requestNo = requestNo;
  if (req.user.role === 'admin') {
    if (isId(q.school)) filter.school = q.school;
    if (isId(q.teacher)) filter.teacher = q.teacher;
  }
  const from = istDay(str(q.from)), to = istDay(str(q.to), true);
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  const text = str(q.q).slice(0, 100);
  if (text) {
    const rx = new RegExp(escapeRegex(text), 'i');
    filter.$or = [{ complaintId: rx }, { requestNo: rx }, { description: rx }, { systemNumber: rx }];
  }
  return filter;
}

router.get('/', asyncH(async (req, res) => {
  const filter = buildFilter(req);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  // Per-status totals for the same filters (status tabs on the list page); countDocuments casts the id filters
  const base = buildFilter(req, { skipStatus: true });
  const statusOf = (st) => (base.status ? { ...base, status: base.status.$in.includes(st) ? st : '__none__' } : { ...base, status: st });
  const [items, total, ...nums] = await Promise.all([
    Complaint.find(filter).populate(POP).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Complaint.countDocuments(filter),
    ...Complaint.STATUSES.map((st) => Complaint.countDocuments(statusOf(st))),
  ]);
  const counts = Object.fromEntries(Complaint.STATUSES.map((k, i) => [k, nums[i]]));
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)), counts });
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
  res.write(['Complaint ID', 'Request No.', 'Date & Time', 'School', 'UDISE Code', 'Block', 'Teacher', 'Teacher Phone', 'Component',
    'System/Asset No.', 'Problems', 'Quantity', 'Units Fixed', 'Description', 'Status', 'Assigned To', 'Admin Remarks', 'Times Reopened', 'Last Updated'].map(cell).join(',') + '\r\n');
  const cursor = Complaint.find(buildFilter(req)).populate(POP.slice(0, 3)).sort({ createdAt: -1 }).lean().cursor();
  for await (const c of cursor) {
    res.write([c.complaintId, c.requestNo, ist(c.createdAt), c.school?.name, c.school?.udiseCode, c.school?.block, c.teacher?.name,
      c.teacher?.phone, c.component?.name, c.systemNumber, (c.problems || []).join('; '), c.quantity || 1, c.fixedQty || 0,
      c.description, c.status, c.assignedTo, c.remarks, c.reopenCount || 0, ist(c.updatedAt)].map(cell).join(',') + '\r\n');
  }
  res.end();
}));

// Complaints grouped by submission (one card per "request" with all its devices).
// ?status=Open -> requests with at least one device still open; Closed -> nothing open.
router.get('/requests', asyncH(async (req, res) => {
  const filter = buildFilter(req, { skipStatus: true });
  const st = str(req.query.status);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const [agg] = await Complaint.aggregate([
    { $match: filter },
    { $group: {
      _id: { $ifNull: ['$requestNo', '$_id'] },
      last: { $max: '$createdAt' },
      open: { $sum: { $cond: [{ $in: ['$status', OPEN] }, 1, 0] } },
      ids: { $push: '$_id' },
    } },
    ...(st === 'Open' ? [{ $match: { open: { $gt: 0 } } }] : st === 'Closed' ? [{ $match: { open: 0 } }] : []),
    { $sort: { last: -1, _id: -1 } },
    { $facet: { rows: [{ $skip: (page - 1) * limit }, { $limit: limit }], total: [{ $count: 'n' }] } },
  ]);
  const rows = agg?.rows || [];
  const total = agg?.total?.[0]?.n || 0;
  const docs = await Complaint.find({ _id: { $in: rows.flatMap((r) => r.ids) } }).populate(POP).sort({ createdAt: 1, complaintId: 1 }).lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  const items = rows.map((r) => {
    const complaints = r.ids.map((id) => byId.get(String(id))).filter(Boolean)
      .sort((a, b) => String(a.complaintId).localeCompare(String(b.complaintId)));
    const count = (s) => complaints.filter((c) => c.status === s).length;
    return {
      requestNo: complaints[0]?.requestNo || null,
      createdAt: complaints[0]?.createdAt,
      school: complaints[0]?.school,
      teacher: complaints[0]?.teacher,
      summary: { devices: complaints.length, open: r.open, resolved: count('Resolved'), rejected: count('Rejected'), inProgress: count('In Progress') },
      complaints,
    };
  });
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
}));

// What is already reported and still open at the teacher's school (by any teacher),
// so nobody reports the same broken device twice. Minimal fields only.
router.get('/school-open', allow('teacher'), asyncH(async (req, res) => {
  if (!req.user.school) return res.json([]);
  const items = await Complaint.find({ school: req.user.school._id, status: { $in: OPEN } })
    .select('complaintId requestNo component systemNumber problems quantity status createdAt')
    .populate('component', 'name').sort({ createdAt: -1 }).limit(100).lean();
  res.json(items);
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

  // Duplicate complaint detection (same school + component + systemNumber still open).
  // Checked before the photo is stored, so a rejected duplicate never leaves an orphan file behind.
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
  const imageId = req.file ? await saveImage(req.file.buffer, imageType, { teacher: String(req.user._id) }) : undefined;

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

// ---- Multi-device complaint ----
// multipart: items = JSON [{ component, unit, problems: [..], note, quantity }], photo_<index> = optional photo per device.
// Creates one complaint per device, all sharing one request number; the school always comes from the account.
router.post('/batch', allow('teacher'), batchUpload.any(), asyncH(async (req, res) => {
  const fail = (code, message, extra) => res.status(code).json({ message, ...extra });
  if (!req.user.school) return fail(400, 'Your account is not linked to a school. Contact the admin.');
  if (req.user.school.isActive === false) return fail(400, 'Your school is marked inactive. Contact the admin.');
  let raw;
  try { raw = JSON.parse(typeof req.body.items === 'string' ? req.body.items : '[]'); } catch { return fail(400, 'Invalid device list'); }
  if (!Array.isArray(raw) || !raw.length) return fail(400, 'Please add at least one device');
  if (raw.length > MAX_BATCH_ITEMS) return fail(400, `Please send at most ${MAX_BATCH_ITEMS} devices at a time`);

  // Photos: field name photo_<index>, real image signature, one per device
  const photos = new Map();
  for (const f of req.files || []) {
    const m = /^photo_(\d{1,2})$/.exec(f.fieldname);
    const i = m ? Number(m[1]) : -1;
    if (i < 0 || i >= raw.length || photos.has(i)) return fail(400, 'Unexpected photo in the upload');
    const type = sniff(f.buffer);
    if (!type) return fail(400, `The photo for device ${i + 1} is not a valid image`);
    photos.set(i, { buf: f.buffer, type });
  }
  if (photos.size > MAX_BATCH_PHOTOS) return fail(400, `At most ${MAX_BATCH_PHOTOS} photos per complaint`);

  const compCache = new Map();
  const items = [];
  for (let i = 0; i < raw.length; i++) {
    const it = raw[i] && typeof raw[i] === 'object' ? raw[i] : {};
    const n = i + 1;
    const key = str(it.component);
    if (!compCache.has(key)) compCache.set(key, await findComponent(key));
    const comp = compCache.get(key);
    if (!comp) return fail(400, `Device ${n}: please choose a valid device type`);
    const problems = Array.isArray(it.problems)
      ? [...new Set(it.problems.map(str).filter(Boolean).map((p) => p.slice(0, 80)))].slice(0, 12) : [];
    const note = str(it.note);
    const unit = str(it.unit).slice(0, 50);
    if (note.length > 1000) return fail(400, `Device ${n}: the description must be under 1000 characters`);
    if (!problems.length && !note) return fail(400, `Device ${n} (${comp.name}): please tap what is wrong or describe the problem`);
    const quantity = it.quantity === undefined || it.quantity === '' ? 1 : Number(it.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) return fail(400, `Device ${n}: number of units must be between 1 and 100`);
    items.push({ comp, problems, note, unit, quantity });
  }

  // The same labelled device listed twice in one submission
  const seen = new Map();
  for (let i = 0; i < items.length; i++) {
    if (!items[i].unit) continue;
    const k = `${items[i].comp._id}|${items[i].unit.toLowerCase()}`;
    if (seen.has(k)) return fail(400, `${items[i].comp.name} "${items[i].unit}" is listed twice (device ${seen.get(k) + 1} and ${i + 1})`);
    seen.set(k, i);
  }

  // A labelled device that already has an open complaint at this school (by any teacher)
  const force = req.body.force === 'true' || req.body.force === true;
  const labelled = items.filter((x) => x.unit);
  if (!force && labelled.length) {
    const open = await Complaint.find({
      school: req.user.school._id, status: { $in: OPEN },
      $or: labelled.map((x) => ({ component: x.comp._id, systemNumber: { $regex: `^${escapeRegex(x.unit)}$`, $options: 'i' } })),
    }).select('complaintId component systemNumber').lean();
    const duplicates = items.map((x, index) => {
      const hit = x.unit && open.find((o) => String(o.component) === String(x.comp._id) && String(o.systemNumber).toLowerCase() === x.unit.toLowerCase());
      return hit ? { index, complaintId: hit.complaintId, device: `${x.comp.name} ${x.unit}` } : null;
    }).filter(Boolean);
    if (duplicates.length) {
      return fail(409, `Already reported and still open: ${duplicates.map((d) => `${d.device} (${d.complaintId})`).join(', ')}`, { duplicate: true, duplicates });
    }
  }

  const requestNo = await Complaint.nextRequestNo();
  const savedImages = [];
  const created = [];
  try {
    for (let i = 0; i < items.length; i++) {
      const x = items[i];
      const ph = photos.get(i);
      const image = ph ? await saveImage(ph.buf, ph.type, { teacher: String(req.user._id) }) : undefined;
      if (image) savedImages.push(image);
      created.push(await Complaint.create({
        requestNo,
        school: req.user.school._id,
        teacher: req.user._id,
        component: x.comp._id,
        systemNumber: x.unit || undefined,
        problems: x.problems.length ? x.problems : undefined,
        note: x.note || undefined,
        quantity: x.quantity,
        description: buildDescription(x.problems, x.note),
        image,
        history: [{ status: 'Pending', remarks: 'Complaint registered', by: req.user._id }],
      }));
    }
  } catch (e) {
    // All or nothing: never leave half a request behind
    await Complaint.deleteMany({ _id: { $in: created.map((c) => c._id) } }).catch(() => {});
    for (const id of savedImages) await deleteImage(id);
    throw e;
  }
  const complaints = await Complaint.find({ _id: { $in: created.map((c) => c._id) } }).populate(POP).sort({ complaintId: 1 }).lean();
  const schoolName = complaints[0]?.school?.name || '';
  await audit(req, { action: 'create', entity: 'Complaint', entityId: requestNo, school: req.user.school._id,
    summary: `Registered request ${requestNo}: ${complaints.map((c) => `${c.complaintId} ${c.component?.name}${c.systemNumber ? ` ${c.systemNumber}` : ''}`).join(', ')}`.slice(0, 500) });
  await notify.requestCreated(requestNo, complaints, req.user, schoolName);
  res.status(201).json({ requestNo, complaints });
}));

// Teacher: a "Resolved" device is still not working -> back to Pending (within REOPEN_DAYS)
router.post('/:id/reopen', allow('teacher'), asyncH(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Complaint not found' });
  const reason = str(req.body?.reason).slice(0, 500);
  if (!reason) return res.status(400).json({ message: 'Please tell what is still not working' });
  const c = await Complaint.findOne({ _id: req.params.id, teacher: req.user._id });
  if (!c) return res.status(404).json({ message: 'Complaint not found' });
  if (c.status !== 'Resolved') return res.status(409).json({ message: 'Only a resolved complaint can be reopened' });
  const resolvedAt = [...c.history].reverse().find((h) => h.status === 'Resolved')?.at || c.updatedAt;
  if (Date.now() - new Date(resolvedAt).getTime() > REOPEN_DAYS * 864e5)
    return res.status(409).json({ message: `This was resolved more than ${REOPEN_DAYS} days ago. Please register a new complaint.` });
  c.status = 'Pending';
  c.fixedQty = 0;
  c.remarks = undefined; // the old "Repaired" remark no longer applies (it stays in the timeline)
  c.reopenCount = (c.reopenCount || 0) + 1;
  c.history.push({ status: 'Pending', remarks: `Reopened by teacher: ${reason}`, by: req.user._id });
  await c.save();
  await audit(req, { action: 'update', entity: 'Complaint', entityId: c._id, school: c.school, summary: `Complaint ${c.complaintId} reopened by teacher`, reason,
    changes: [{ field: 'status', from: 'Resolved', to: 'Pending' }] });
  await notify.complaintReopened(c, req.user, reason);
  res.json(await c.populate(POP));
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
    { returnDocument: 'before' }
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
    { returnDocument: 'before' }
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
  const fixedRaw = req.body?.fixedQty;
  const fixedQty = fixedRaw === undefined || fixedRaw === null || fixedRaw === '' ? undefined : Number(fixedRaw);
  if (!Complaint.STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid status' });
  if (dueDate && !isValidDate(dueDate)) return res.status(400).json({ message: 'Target due date must be a valid date (YYYY-MM-DD)' });
  if (['Resolved', 'Rejected'].includes(status) && !remarks)
    return res.status(400).json({ message: `Please add remarks explaining why the complaint is ${status.toLowerCase()}` });
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Complaint not found' });
  const c = await Complaint.findById(req.params.id);
  if (!c) return res.status(404).json({ message: 'Complaint not found' });
  const qty = c.quantity || 1;
  if (fixedQty !== undefined && (!Number.isInteger(fixedQty) || fixedQty < 0 || fixedQty > qty))
    return res.status(400).json({ message: `Units fixed must be between 0 and ${qty}` });
  // Resolved means every unit is done unless the admin says otherwise (e.g. 3 fixed, 1 beyond repair)
  const newFixed = fixedQty !== undefined ? fixedQty : status === 'Resolved' ? qty : (c.fixedQty || 0);
  const changes = [
    { field: 'status', from: c.status, to: status },
    { field: 'remarks', from: c.remarks || null, to: remarks ?? c.remarks ?? null },
    ...(qty > 1 ? [{ field: 'fixedQty', from: c.fixedQty || 0, to: newFixed }] : []),
  ].filter((x) => x.from !== x.to);
  const partialNote = qty > 1 && newFixed !== (c.fixedQty || 0) ? `${newFixed} of ${qty} units fixed` : '';
  c.fixedQty = newFixed;
  c.status = status;
  if (remarks !== undefined) c.remarks = remarks;
  if (assignedTo !== undefined) c.assignedTo = assignedTo;
  if (dueDate !== undefined) c.dueDate = dueDate;
  const histRemark = [partialNote, remarks || (assignedTo ? `Assigned to ${assignedTo}` : '')].filter(Boolean).join(' · ');
  c.history.push({ status, remarks: histRemark || undefined, by: req.user._id });
  await c.save();
  await audit(req, { action: 'update', entity: 'Complaint', entityId: c._id, school: c.school, summary: `Complaint ${c.complaintId} set to ${status}${partialNote ? ` (${partialNote})` : ''}`, changes });
  await notify.statusChanged(c, status, [partialNote, remarks].filter(Boolean).join(' · ') || undefined);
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
  await notify.commentAdded(c, req.user, text);
  res.json(await c.populate(POP));
}));

router.post('/bulk-status', allow('admin'), asyncH(async (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids.filter(isId) : []).slice(0, 500);
  const status = str(req.body?.status);
  const given = str(req.body?.remarks).slice(0, 1000);
  if (!ids.length || !Complaint.STATUSES.includes(status)) return res.status(400).json({ message: 'Valid ids and status required' });
  // Same rule as a single update: closing a complaint needs a real explanation for the teacher
  if (['Resolved', 'Rejected'].includes(status) && !given)
    return res.status(400).json({ message: `Please add remarks explaining why the complaints are ${status.toLowerCase()}` });
  const remarks = given || `Bulk updated to ${status}`;
  // Only complaints whose status actually changes
  const assignedTo = typeof req.body?.assignedTo === 'string' ? req.body.assignedTo.trim().slice(0, 100) : '';
  const targets = await Complaint.find({ _id: { $in: ids }, status: { $ne: status } }).select('_id complaintId requestNo teacher school status quantity').lean();
  if (!targets.length) return res.json({ updated: 0 });
  const targetIds = targets.map((t) => t._id);
  const r = await Complaint.updateMany({ _id: { $in: targetIds }, status: { $ne: status } },
    { $set: { status, remarks, ...(assignedTo && { assignedTo }) }, $push: { history: { status, remarks, by: req.user._id, at: new Date() } } });
  // Resolved = all units fixed (same rule as a single update)
  if (status === 'Resolved') {
    await Complaint.bulkWrite(targets.map((t) => ({ updateOne: { filter: { _id: t._id }, update: { $set: { fixedQty: t.quantity || 1 } } } })));
  }
  await audit(req, { action: 'update', entity: 'Complaint', summary: `Bulk set ${r.modifiedCount || 0} complaint(s) to ${status}: ${targets.map((t) => t.complaintId).join(', ').slice(0, 400)}`, reason: given || undefined });
  await notify.statusChangedMany(targets, status, given || undefined);
  res.json({ updated: r.modifiedCount || 0 });
}));

module.exports = router;
