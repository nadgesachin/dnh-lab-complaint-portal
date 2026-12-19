// School ICT data submissions: Draft -> Submitted -> (Returned | Approved), per school per academic year.
// Only approved snapshots feed the dashboard and reports. Every action is audited.
const router = require('express').Router();
const School = require('../models/School');
const Block = require('../models/Block');
const Submission = require('../models/Submission');
const Setting = require('../models/Setting');
const { allow } = require('../middleware/auth');
const { asyncH, isId, str, escapeRegex } = require('../utils');
const { sanitize, validate, derive, ENUMS } = require('../ict/spec');
const { schoolScope, EDITORS, VERIFIERS } = require('../ict/scope');
const { audit, diff } = require('../ict/audit');
const notify = require('../notify');

const yearOf = async (req) => {
  const y = str(req.query.year || req.body?.year);
  return /^\d{4}-\d{2}$/.test(y) ? y : Setting.academicYear();
};

// Section A defaults come from the school master
const fromMaster = (s) => ({
  udiseCode: s.udiseCode || '', district: s.district || '', block: s.block || '', village: s.village || s.address || '',
  category: s.category || '', management: s.management || '', headName: s.principalName || '', mobile: s.contactNumber || '',
  email: s.email || '', dataEntryName: s.dataEntryName || '', dataEntryDesignation: s.dataEntryDesignation || '',
  dataEntryMobile: s.dataEntryMobile || '', latitude: s.latitude ?? null, longitude: s.longitude ?? null,
});

// Latest verification date found anywhere in the data (for "not verified recently")
const latestDate = (d) => [d.lab?.verificationDate, d.computers?.verificationDate, d.internet?.verifiedDate, d.staff?.verifiedDate,
  ...(d.devices || []).map((x) => x.verificationDate)].filter(Boolean).sort().pop() || null;

async function loadSchool(req, id) {
  if (!isId(id)) return null;
  return School.findOne({ _id: id, ...schoolScope(req.user) }).lean();
}

// Full validation incl. checks that need the database (block master, UDISE uniqueness)
async function fullErrors(data, schoolId) {
  const blocks = await Block.find({ isActive: true }).select('district name').lean();
  const errs = validate(data, { blocks });
  if (/^\d{11}$/.test(data.school.udiseCode) && (await School.exists({ udiseCode: data.school.udiseCode, _id: { $ne: schoolId } })))
    errs.push({ section: 'school', field: 'udiseCode', message: `UDISE+ code ${data.school.udiseCode} is already used by another school` });
  return errs;
}

const perms = (user, sub) => {
  const status = sub?.status || 'Not Started';
  const editor = EDITORS.includes(user.role);
  const verifier = VERIFIERS.includes(user.role);
  return {
    canEdit: editor && ['Not Started', 'Draft', 'Returned'].includes(status),
    canSubmit: editor && ['Not Started', 'Draft', 'Returned'].includes(status),
    // Separation of duties: operators cannot approve what they submitted themselves (the UT admin can)
    canVerify: verifier && status === 'Submitted' && (user.role === 'admin' || String(sub?.submittedBy) !== String(user._id)),
    canReopen: verifier && status === 'Approved',
  };
};

const event = (req, action, comment) => ({ action, by: req.user._id, byName: req.user.name, comment, at: new Date() });

/* ---------- list: every school in scope with its status for the year ---------- */
router.get('/', asyncH(async (req, res) => {
  const year = await yearOf(req);
  const filter = { ...schoolScope(req.user) };
  for (const k of ['district', 'block', 'category']) if (str(req.query[k])) filter[k] = str(req.query[k]);
  if (req.query.active !== 'all') filter.isActive = true;
  const text = str(req.query.q).slice(0, 100);
  if (text) filter.$or = [{ name: new RegExp(escapeRegex(text), 'i') }, { udiseCode: new RegExp(`^${escapeRegex(text)}`) }];
  const schools = await School.find(filter).select('name udiseCode district block category status').sort({ name: 1 }).lean();
  const subs = await Submission.find({ academicYear: year, school: { $in: schools.map((s) => s._id) } })
    .select('school status submittedAt submittedBy approvedAt updatedAt returnComment verifiedOn approvedVersion')
    .populate('submittedBy', 'name').lean();
  const m = Object.fromEntries(subs.map((s) => [String(s.school), s]));
  let rows = schools.map((s) => {
    const sub = m[s._id];
    return { school: s, submissionId: sub?._id, status: sub?.status || 'Not Started', updatedAt: sub?.updatedAt, submittedAt: sub?.submittedAt,
      submittedBy: sub?.submittedBy?.name, approvedAt: sub?.approvedAt, returnComment: sub?.returnComment, verifiedOn: sub?.verifiedOn,
      hasApproved: !!sub?.approvedVersion, ...perms(req.user, sub) };
  });
  const status = str(req.query.status);
  const counts = Object.fromEntries(ENUMS.submissionStatus.map((k) => [k, rows.filter((r) => r.status === k).length]));
  if (ENUMS.submissionStatus.includes(status)) rows = rows.filter((r) => r.status === status);
  res.json({ year, counts, rows });
}));

/* ---------- one school's form ---------- */
router.get('/school/:schoolId', asyncH(async (req, res) => {
  const school = await loadSchool(req, req.params.schoolId);
  if (!school) return res.status(404).json({ message: 'School not found' });
  const year = await yearOf(req);
  const sub = await Submission.findOne({ school: school._id, academicYear: year })
    .populate('submittedBy approvedBy updatedBy', 'name role').lean();
  let data = sub?.data, prefilledFrom = null;
  if (!sub) {
    // New year: start from the last approved data so schools only update what changed
    const prev = await Submission.findOne({ school: school._id, academicYear: { $lt: year }, approved: { $ne: null } }).sort({ academicYear: -1 }).lean();
    data = sanitize(prev?.approved || {});
    if (prev) prefilledFrom = prev.academicYear;
    data.declaration = sanitize({}).declaration;
  }
  data = sanitize(data);
  // Master fields not yet in the form are filled from the school master
  const master = fromMaster(school);
  for (const [k, v] of Object.entries(master)) if (data.school[k] === '' || data.school[k] == null) data.school[k] = v;
  const p = perms(req.user, sub);
  res.json({
    school: { _id: school._id, name: school.name, status: school.status, udiseCode: school.udiseCode, district: school.district, block: school.block },
    year, status: sub?.status || 'Not Started', data, derived: derive(data), prefilledFrom,
    hasApproved: !!sub?.approved, approvedAt: sub?.approvedAt, approvedBy: sub?.approvedBy?.name, submittedAt: sub?.submittedAt,
    submittedBy: sub?.submittedBy?.name, updatedAt: sub?.updatedAt, updatedBy: sub?.updatedBy?.name, returnComment: sub?.returnComment,
    events: (sub?.events || []).slice(-50).reverse(), ...p,
    errors: p.canVerify || p.canSubmit ? await fullErrors(data, school._id) : [],
  });
}));

/* ---------- save draft ---------- */
router.put('/school/:schoolId', allow(...EDITORS), asyncH(async (req, res) => {
  const school = await loadSchool(req, req.params.schoolId);
  if (!school) return res.status(404).json({ message: 'School not found' });
  const year = await yearOf(req);
  const data = sanitize(req.body?.data);
  let sub = await Submission.findOne({ school: school._id, academicYear: year });
  if (sub && !['Draft', 'Returned'].includes(sub.status))
    return res.status(409).json({ message: `This record is ${sub.status} and can no longer be edited${sub.status === 'Approved' ? ' (ask the verifier to re-open it for correction)' : ''}` });
  const before = sub ? sanitize(sub.data) : null;
  const isNew = !sub;
  if (isNew) sub = new Submission({ school: school._id, academicYear: year, events: [event(req, 'created')] });
  sub.data = data;
  sub.updatedBy = req.user._id;
  sub.markModified('data');
  const changes = diff(before, data);
  if (changes.length || isNew) {
    if (isNew) {
      sub.events.push(event(req, 'saved', `${changes.length} field(s) changed`));
      await sub.save();
    } else {
      // Atomic: if someone submitted/approved this record since we loaded it, do not overwrite it
      const updated = await Submission.findOneAndUpdate(
        { _id: sub._id, status: { $in: ['Draft', 'Returned'] } },
        { $set: { data, updatedBy: req.user._id }, $push: { events: event(req, 'saved', `${changes.length} field(s) changed`) } },
        { returnDocument: 'after' }
      );
      if (!updated) return res.status(409).json({ message: 'This record was submitted or changed by someone else. Please reload.' });
      sub = updated;
    }
    await audit(req, { action: isNew ? 'create' : 'update', entity: 'Submission', entityId: sub._id, school: school._id,
      summary: `Saved draft for ${school.name} (${year})`, changes });
  }
  res.json({ message: 'Draft saved', status: sub.status, updatedAt: sub.updatedAt, errors: await fullErrors(data, school._id), derived: derive(data) });
}));

/* ---------- submit for verification ---------- */
router.post('/school/:schoolId/submit', allow(...EDITORS), asyncH(async (req, res) => {
  const school = await loadSchool(req, req.params.schoolId);
  if (!school) return res.status(404).json({ message: 'School not found' });
  const year = await yearOf(req);
  const sub = await Submission.findOne({ school: school._id, academicYear: year });
  if (!sub) return res.status(400).json({ message: 'Please save the form before submitting' });
  if (!['Draft', 'Returned'].includes(sub.status)) return res.status(409).json({ message: `This record is already ${sub.status}` });
  const data = sanitize(sub.data);
  const errors = await fullErrors(data, school._id);
  if (errors.length) return res.status(422).json({ message: `Please fix ${errors.length} problem(s) before submitting`, errors });
  // Atomic status change so a double click cannot submit twice
  const updated = await Submission.findOneAndUpdate(
    { _id: sub._id, status: { $in: ['Draft', 'Returned'] } },
    { $set: { status: 'Submitted', submittedAt: new Date(), submittedBy: req.user._id, 'data.declaration.date': new Date().toISOString().slice(0, 10) },
      $unset: { returnComment: 1 }, $push: { events: event(req, 'submitted') } },
    { returnDocument: 'after' }
  );
  if (!updated) return res.status(409).json({ message: 'This record was changed by someone else. Please reload.' });
  await audit(req, { action: 'submit', entity: 'Submission', entityId: sub._id, school: school._id, summary: `Submitted ${school.name} (${year}) for verification` });
  const verifiers = (await notify.verifiersFor(school)).filter((id) => String(id) !== String(req.user._id));
  await notify.toUsers(verifiers, { type: 'submission', title: `Data submitted: ${school.name}`, message: `ICT data for ${year} is waiting for verification`, link: `/data/${school._id}?year=${year}` });
  res.json({ message: 'Submitted for verification', status: updated.status });
}));

/* ---------- verifier actions ---------- */
async function approveOne(req, school, year, sub) {
  const data = sanitize(sub.data);
  const errors = await fullErrors(data, school._id);
  if (errors.length) return { ok: false, code: 422, message: `Cannot approve: ${errors.length} validation problem(s)`, errors };
  const previous = sub.approved ? sanitize(sub.approved) : null;
  const updated = await Submission.findOneAndUpdate(
    { _id: sub._id, status: 'Submitted' },
    { $set: { status: 'Approved', approved: data, approvedAt: new Date(), approvedBy: req.user._id, verifiedOn: latestDate(data) },
      $inc: { approvedVersion: 1 }, $push: { events: event(req, 'approved', str(req.body?.comment).slice(0, 500) || undefined) } },
    { returnDocument: 'after' }
  );
  if (!updated) return { ok: false, code: 409, message: 'This record is no longer awaiting verification' };
  // Approved Section A becomes the official school master
  const s = data.school;
  const masterUpdate = { udiseCode: s.udiseCode, district: s.district, block: s.block, village: s.village, category: s.category,
    management: s.management, principalName: s.headName, contactNumber: s.mobile, email: s.email, dataEntryName: s.dataEntryName,
    dataEntryDesignation: s.dataEntryDesignation, dataEntryMobile: s.dataEntryMobile };
  const $set = {}, $unset = {};
  for (const [k, v] of Object.entries(masterUpdate)) (v ? ($set[k] = v) : k !== 'udiseCode' && k !== 'district' && ($unset[k] = 1));
  if (s.latitude != null) $set.latitude = s.latitude; if (s.longitude != null) $set.longitude = s.longitude;
  const newMaster = await School.findByIdAndUpdate(school._id, { $set, ...(Object.keys($unset).length && { $unset }) }, { returnDocument: 'after', runValidators: true }).lean();
  const masterChanges = diff(school, newMaster, Object.keys(masterUpdate).concat(['latitude', 'longitude']));
  await audit(req, { action: 'approve', entity: 'Submission', entityId: sub._id, school: school._id,
    summary: `Approved ${school.name} (${year}), version ${updated.approvedVersion}`,
    changes: previous ? diff(previous, data) : [], reason: str(req.body?.comment).slice(0, 500) || undefined });
  if (masterChanges.length) await audit(req, { action: 'update', entity: 'School', entityId: school._id, school: school._id, summary: `School master updated from approved data (${year})`, changes: masterChanges });
  await notify.toUsers((await notify.schoolUsers(school._id)).concat(sub.submittedBy ? [sub.submittedBy] : []).filter((id) => String(id) !== String(req.user._id)),
    { type: 'submission', title: `Approved: ${school.name}`, message: `ICT data for ${year} has been approved`, link: `/data/${school._id}?year=${year}` });
  return { ok: true, status: 'Approved' };
}

async function verifierContext(req, res) {
  const school = await loadSchool(req, req.params.schoolId);
  if (!school) { res.status(404).json({ message: 'School not found' }); return null; }
  const year = await yearOf(req);
  const sub = await Submission.findOne({ school: school._id, academicYear: year });
  if (!sub) { res.status(404).json({ message: 'No submission for this year' }); return null; }
  return { school, year, sub };
}

router.post('/school/:schoolId/approve', allow(...VERIFIERS), asyncH(async (req, res) => {
  const ctx = await verifierContext(req, res);
  if (!ctx) return;
  if (!perms(req.user, ctx.sub).canVerify)
    return res.status(ctx.sub.status === 'Submitted' ? 403 : 409).json({ message: ctx.sub.status === 'Submitted' ? 'You cannot approve a submission you made yourself' : `This record is ${ctx.sub.status}, not awaiting verification` });
  const r = await approveOne(req, ctx.school, ctx.year, ctx.sub);
  if (!r.ok) return res.status(r.code).json({ message: r.message, errors: r.errors });
  res.json({ message: 'Approved. Figures now appear on the dashboard.', status: r.status });
}));

router.post('/school/:schoolId/return', allow(...VERIFIERS), asyncH(async (req, res) => {
  const comment = str(req.body?.comment).slice(0, 1000);
  if (!comment) return res.status(400).json({ message: 'Please write what needs to be corrected' });
  const ctx = await verifierContext(req, res);
  if (!ctx) return;
  if (!perms(req.user, ctx.sub).canVerify) return res.status(409).json({ message: `This record is ${ctx.sub.status}, not awaiting verification` });
  const updated = await Submission.findOneAndUpdate({ _id: ctx.sub._id, status: 'Submitted' },
    { $set: { status: 'Returned', returnComment: comment }, $push: { events: event(req, 'returned', comment) } }, { returnDocument: 'after' });
  if (!updated) return res.status(409).json({ message: 'This record is no longer awaiting verification' });
  await audit(req, { action: 'return', entity: 'Submission', entityId: ctx.sub._id, school: ctx.school._id, summary: `Returned ${ctx.school.name} (${ctx.year}) for correction`, reason: comment });
  await notify.toUsers((await notify.schoolUsers(ctx.school._id)).concat(ctx.sub.submittedBy ? [ctx.sub.submittedBy] : []).filter((id) => String(id) !== String(req.user._id)),
    { type: 'submission', title: `Returned for correction: ${ctx.school.name}`, message: comment.slice(0, 200), link: `/data/${ctx.school._id}?year=${ctx.year}` });
  res.json({ message: 'Returned to the school for correction', status: 'Returned' });
}));

// Correction after approval: re-opens the working copy; the approved snapshot keeps feeding reports until re-approved
router.post('/school/:schoolId/reopen', allow(...VERIFIERS), asyncH(async (req, res) => {
  const reason = str(req.body?.reason).slice(0, 1000);
  if (!reason) return res.status(400).json({ message: 'Please give the reason for the correction' });
  const ctx = await verifierContext(req, res);
  if (!ctx) return;
  const updated = await Submission.findOneAndUpdate({ _id: ctx.sub._id, status: 'Approved' },
    { $set: { status: 'Draft' }, $push: { events: event(req, 'reopened', reason) } }, { returnDocument: 'after' });
  if (!updated) return res.status(409).json({ message: 'Only approved records can be re-opened' });
  await audit(req, { action: 'reopen', entity: 'Submission', entityId: ctx.sub._id, school: ctx.school._id, summary: `Re-opened ${ctx.school.name} (${ctx.year}) for correction`, reason });
  res.json({ message: 'Re-opened for correction. The last approved figures stay on the dashboard until the correction is approved.', status: 'Draft' });
}));

// Approve many submitted records at once (each one is still fully validated)
router.post('/bulk-approve', allow(...VERIFIERS), asyncH(async (req, res) => {
  const ids = (Array.isArray(req.body?.schools) ? req.body.schools : []).filter(isId).slice(0, 500);
  if (!ids.length) return res.status(400).json({ message: 'Select at least one school' });
  const year = await yearOf(req);
  const results = [];
  for (const id of ids) {
    const school = await loadSchool(req, id);
    const sub = school && (await Submission.findOne({ school: school._id, academicYear: year }));
    if (!sub) { results.push({ school: id, ok: false, message: 'Not found' }); continue; }
    if (!perms(req.user, sub).canVerify) { results.push({ school: id, name: school.name, ok: false, message: sub.status === 'Submitted' ? 'Submitted by you' : `Status is ${sub.status}` }); continue; }
    const r = await approveOne(req, school, year, sub);
    results.push({ school: id, name: school.name, ok: r.ok, message: r.ok ? 'Approved' : r.message });
  }
  res.json({ approved: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results });
}));

module.exports = router;
