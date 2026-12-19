// Inspection, fault & repair tracking (requirement 6.7) with evidence photos / PDFs.
const router = require('express').Router();
const Inspection = require('../models/Inspection');
const School = require('../models/School');
const { allow } = require('../middleware/auth');
const { evidenceUpload, sniffEvidence } = require('../middleware/upload');
const { saveImage, deleteImage, sendImage } = require('../storage');
const { asyncH, isId, str, escapeRegex } = require('../utils');
const { ENUMS, isValidDate, todayIST } = require('../ict/spec');
const { schoolScope, scopedSchoolIds, EDITORS } = require('../ict/scope');
const { audit, diff } = require('../ict/audit');
const { sendSheet } = require('../ict/sheet');
const notify = require('../notify');

const FIELDS = ['inspectionDate', 'inspectedBy', 'issueCategory', 'deviceCategory', 'quantityAffected', 'description', 'ticketNumber',
  'actionTaken', 'status', 'vendor', 'resolutionDate', 'remarks'];
const MAX_FILES = 5;

function clean(b = {}) {
  const d = {};
  for (const k of FIELDS) if (b[k] !== undefined) d[k] = typeof b[k] === 'string' ? b[k].trim() : b[k];
  if (d.quantityAffected !== undefined) d.quantityAffected = d.quantityAffected === '' || d.quantityAffected == null ? undefined : Number(d.quantityAffected);
  for (const k of ['inspectionDate', 'resolutionDate']) if (d[k] && /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(d[k])) {
    const [dd, mm, yy] = d[k].split(/[-/]/); d[k] = `${yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return d;
}

function check(m) {
  const today = todayIST();
  if (!m.inspectionDate || !isValidDate(m.inspectionDate)) return 'Inspection date is required (valid date)';
  // A future date is allowed only for a scheduled (still open) inspection
  if (m.inspectionDate > today && m.status !== 'Open') return 'Inspection date cannot be in the future unless the inspection is scheduled (status Open)';
  if (!m.inspectedBy) return 'Inspected by (name + designation) is required';
  if (m.issueCategory && !ENUMS.issueCategory.includes(m.issueCategory)) return 'Invalid issue category';
  if (m.deviceCategory && !ENUMS.inspDeviceCategory.includes(m.deviceCategory)) return 'Invalid device category';
  if (!ENUMS.issueStatus.includes(m.status)) return 'Invalid issue status';
  if (m.issueCategory && !m.description) return 'Please describe the issue (symptom and quantity affected)';
  if (m.quantityAffected !== undefined && m.quantityAffected !== null && (!Number.isInteger(m.quantityAffected) || m.quantityAffected < 0))
    return 'Quantity affected must be a whole number (0 or more)';
  if (['Resolved', 'Closed'].includes(m.status)) {
    if (!m.resolutionDate) return `Resolution date is required when the issue is ${m.status}`;
  }
  if (m.resolutionDate) {
    if (!isValidDate(m.resolutionDate)) return 'Resolution date is not a valid date';
    if (m.resolutionDate > today) return 'Resolution date cannot be in the future';
    if (m.resolutionDate < m.inspectionDate) return 'Resolution date cannot be before the inspection date';
  }
  return null;
}

async function inScope(req, id) {
  if (!isId(id)) return null;
  const ins = await Inspection.findById(id);
  if (!ins) return null;
  if (!(await School.exists({ _id: ins.school, ...schoolScope(req.user) }))) return null;
  return ins;
}

async function storeFiles(req) {
  const files = req.files || [];
  const saved = [];
  try {
    for (const f of files) {
      const type = sniffEvidence(f.buffer);
      if (!type) { const e = new Error(`"${f.originalname}" is not a valid image or PDF`); e.status = 400; throw e; }
      saved.push({ id: await saveImage(f.buffer, type, { inspection: true, user: String(req.user._id) }), name: String(f.originalname).slice(0, 120), type });
    }
  } catch (e) { await Promise.all(saved.map((s) => deleteImage(s.id))); throw e; }
  return saved;
}

async function listFilter(req) {
  const q = req.query;
  const filter = {};
  const ids = await scopedSchoolIds(req.user);
  if (ids) filter.school = { $in: ids };
  if (isId(q.school)) filter.school = ids && !ids.some((x) => String(x) === q.school) ? null : q.school;
  if (str(q.district) || str(q.block)) {
    const geo = await School.find({ ...schoolScope(req.user), ...(str(q.district) && { district: str(q.district) }), ...(str(q.block) && { block: str(q.block) }) }).select('_id').lean();
    const geoIds = geo.map((s) => String(s._id));
    filter.school = filter.school && typeof filter.school === 'string' ? (geoIds.includes(filter.school) ? filter.school : null) : { $in: geo.map((s) => s._id) };
  }
  if (q.open === '1') filter.status = { $in: ['Open', 'In Progress'] };
  else if (ENUMS.issueStatus.includes(str(q.status))) filter.status = str(q.status);
  if (ENUMS.issueCategory.includes(str(q.issueCategory))) filter.issueCategory = str(q.issueCategory);
  if (ENUMS.inspDeviceCategory.includes(str(q.deviceCategory))) filter.deviceCategory = str(q.deviceCategory);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str(q.from)) || /^\d{4}-\d{2}-\d{2}$/.test(str(q.to)))
    filter.inspectionDate = { ...(str(q.from) && { $gte: str(q.from) }), ...(str(q.to) && { $lte: str(q.to) }) };
  const text = str(q.q).slice(0, 100);
  if (text) { const rx = new RegExp(escapeRegex(text), 'i'); filter.$or = [{ refNo: rx }, { description: rx }, { ticketNumber: rx }, { vendor: rx }, { inspectedBy: rx }]; }
  return filter;
}

const SHEET_COLUMNS = [
  { key: 'refNo', header: 'Ref No.', width: 16 }, { key: 'udise', header: 'UDISE Code', width: 14 }, { key: 'schoolName', header: 'School', width: 36 },
  { key: 'district', header: 'District' }, { key: 'block', header: 'Block' }, { key: 'inspectionDate', header: 'Inspection Date' },
  { key: 'inspectedBy', header: 'Inspected By', width: 24 }, { key: 'issueCategory', header: 'Issue Category' }, { key: 'deviceCategory', header: 'Device Category' },
  { key: 'quantityAffected', header: 'Qty Affected' }, { key: 'description', header: 'Description', width: 40 }, { key: 'ticketNumber', header: 'Ticket No.' },
  { key: 'actionTaken', header: 'Action Taken', width: 30 }, { key: 'status', header: 'Status' }, { key: 'vendor', header: 'Vendor' },
  { key: 'resolutionDate', header: 'Resolution Date' }, { key: 'remarks', header: 'Remarks', width: 30 }, { key: 'evidenceCount', header: 'Evidence Files' },
];

router.get('/export', asyncH(async (req, res) => {
  const filter = await listFilter(req);
  const items = await Inspection.find(filter).populate('school', 'name udiseCode district block').sort({ inspectionDate: -1, createdAt: -1 }).limit(20000).lean();
  const rows = items.map((x) => ({ ...x, udise: x.school?.udiseCode || '', schoolName: x.school?.name || '', district: x.school?.district || '',
    block: x.school?.block || '', evidenceCount: (x.evidence || []).length }));
  await audit(req, { action: 'export', entity: 'Inspection', summary: `Exported ${rows.length} inspection record(s)` });
  await sendSheet(res, req, { title: 'Inspections & Repairs', file: 'inspections', columns: SHEET_COLUMNS, rows });
}));

router.get('/', asyncH(async (req, res) => {
  const q = req.query;
  const filter = await listFilter(req);
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(q.limit, 10) || 20));
  const [items, total] = await Promise.all([
    Inspection.find(filter).populate('school', 'name udiseCode district block').populate('createdBy updatedBy', 'name role')
      .sort({ inspectionDate: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Inspection.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
}));

router.get('/:id', asyncH(async (req, res) => {
  const ins = await inScope(req, req.params.id);
  if (!ins) return res.status(404).json({ message: 'Inspection not found' });
  await ins.populate([{ path: 'school', select: 'name udiseCode district block' }, { path: 'createdBy updatedBy', select: 'name role' }]);
  res.json(ins);
}));

router.get('/:id/evidence/:fileId', asyncH(async (req, res) => {
  const ins = await inScope(req, req.params.id);
  const f = ins?.evidence.find((e) => e.id === req.params.fileId);
  if (!f) return res.sendStatus(404);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${f.name.replace(/[^\w.\- ]/g, '_')}"`);
  await sendImage(f.id, res);
}));

router.post('/', allow(...EDITORS), evidenceUpload.array('evidence', MAX_FILES), asyncH(async (req, res) => {
  const d = clean(req.body);
  d.status = d.status || 'Open';
  // School users can only record inspections for their own school
  const schoolId = req.user.role === 'teacher' ? String(req.user.school?._id || '') : str(req.body.school);
  if (!isId(schoolId)) return res.status(400).json({ message: 'Please select a school' });
  const school = await School.findOne({ _id: schoolId, ...schoolScope(req.user) }).lean();
  if (!school) return res.status(400).json({ message: 'Please select a valid school' });
  const err = check(d);
  if (err) return res.status(400).json({ message: err });
  const evidence = await storeFiles(req);
  try {
    const ins = await Inspection.create({ ...d, school: school._id, evidence, createdBy: req.user._id, updatedBy: req.user._id });
    await audit(req, { action: 'create', entity: 'Inspection', entityId: ins._id, school: school._id, summary: `Recorded inspection ${ins.refNo} for ${school.name} (${ins.status})` });
    if (['Open', 'In Progress'].includes(ins.status) && req.user.role === 'teacher')
      await notify.toUsers(await notify.verifiersFor(school), { type: 'inspection', title: `New issue ${ins.refNo}: ${school.name}`, message: (ins.description || ins.issueCategory || '').slice(0, 200), link: `/inspections?open=${ins._id}` });
    res.status(201).json(await ins.populate('school', 'name udiseCode district block'));
  } catch (e) { await Promise.all(evidence.map((x) => deleteImage(x.id))); throw e; }
}));

router.put('/:id', allow(...EDITORS), asyncH(async (req, res) => {
  const ins = await inScope(req, req.params.id);
  if (!ins) return res.status(404).json({ message: 'Inspection not found' });
  // Closed records are frozen for school users; verifiers can still correct them
  if (req.user.role === 'teacher' && ins.status === 'Closed') return res.status(409).json({ message: 'This record is closed and can no longer be edited' });
  const before = ins.toObject();
  const d = clean(req.body);
  const merged = { ...before, ...d };
  const err = check(merged);
  if (err) return res.status(400).json({ message: err });
  Object.assign(ins, d, { updatedBy: req.user._id });
  if (ins.quantityAffected == null) ins.quantityAffected = undefined;
  await ins.save();
  const changes = diff(before, ins.toObject(), FIELDS);
  if (changes.length) await audit(req, { action: 'update', entity: 'Inspection', entityId: ins._id, school: ins.school, summary: `Updated inspection ${ins.refNo}`, changes });
  res.json(await ins.populate([{ path: 'school', select: 'name udiseCode district block' }, { path: 'createdBy updatedBy', select: 'name role' }]));
}));

router.post('/:id/evidence', allow(...EDITORS), evidenceUpload.array('evidence', MAX_FILES), asyncH(async (req, res) => {
  const ins = await inScope(req, req.params.id);
  if (!ins) return res.status(404).json({ message: 'Inspection not found' });
  if (!req.files?.length) return res.status(400).json({ message: 'Please choose a file' });
  if (ins.evidence.length + req.files.length > MAX_FILES) return res.status(400).json({ message: `Maximum ${MAX_FILES} evidence files per inspection` });
  const saved = await storeFiles(req);
  const updated = await Inspection.findByIdAndUpdate(ins._id, { $push: { evidence: { $each: saved } }, $set: { updatedBy: req.user._id } }, { returnDocument: 'after' });
  await audit(req, { action: 'update', entity: 'Inspection', entityId: ins._id, school: ins.school, summary: `Added ${saved.length} evidence file(s) to ${ins.refNo}` });
  res.json(await updated.populate([{ path: 'school', select: 'name udiseCode district block' }, { path: 'createdBy updatedBy', select: 'name role' }]));
}));

router.delete('/:id/evidence/:fileId', allow(...EDITORS), asyncH(async (req, res) => {
  const ins = await inScope(req, req.params.id);
  const f = ins?.evidence.find((e) => e.id === req.params.fileId);
  if (!f) return res.status(404).json({ message: 'File not found' });
  if (req.user.role === 'teacher' && ins.status === 'Closed') return res.status(409).json({ message: 'This record is closed' });
  const updated = await Inspection.findByIdAndUpdate(ins._id, { $pull: { evidence: { id: f.id } }, $set: { updatedBy: req.user._id } }, { returnDocument: 'after' });
  await deleteImage(f.id);
  await audit(req, { action: 'update', entity: 'Inspection', entityId: ins._id, school: ins.school, summary: `Removed evidence "${f.name}" from ${ins.refNo}` });
  res.json(await updated.populate([{ path: 'school', select: 'name udiseCode district block' }, { path: 'createdBy updatedBy', select: 'name role' }]));
}));

router.delete('/:id', allow('admin'), asyncH(async (req, res) => {
  const ins = await inScope(req, req.params.id);
  if (!ins) return res.status(404).json({ message: 'Inspection not found' });
  await ins.deleteOne();
  await Promise.all(ins.evidence.map((f) => deleteImage(f.id)));
  await audit(req, { action: 'delete', entity: 'Inspection', entityId: ins._id, school: ins.school, summary: `Deleted inspection ${ins.refNo}` });
  res.json({ message: 'Inspection deleted' });
}));

module.exports = router;
