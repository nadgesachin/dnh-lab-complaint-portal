// ICT Lab module: scope/RBAC, validation, Draft -> Submit -> Approve workflow, dashboard, reports, import, audit.
process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_LIMIT = '50';
require('dotenv').config();
process.env.MONGO_URI = (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/dnh_lab_complaints').replace(/\/(\w+)(\?|$)/, '/$1_ictest$2');
for (const k of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) process.env[k] = '';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const ExcelJS = require('exceljs');
const app = require('../src/app');
const User = require('../src/models/User');
const School = require('../src/models/School');
const Block = require('../src/models/Block');
const AuditLog = require('../src/models/AuditLog');
const Setting = require('../src/models/Setting');
const { templateWorkbook } = require('../src/ict/workbook');

const api = request(app);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const login = async (u, p) => (await api.post('/api/auth/login').send({ username: u, password: p })).body.token;
const S = {};
const YEAR = '2026-27';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

const validData = (over = {}) => ({
  school: { udiseCode: '26010100001', district: 'DNH', block: 'Silvassa', category: 'Secondary Only', management: 'Department of Education',
    headName: 'Smt. A. Patel', mobile: '9876543210', village: 'Silvassa' },
  lab: { available: 'Yes', status: 'Functional', approvalYear: '2018', establishmentYear: '2019', roomAvailable: 'Yes',
    electricity: 'Available', powerBackup: ['UPS'], furniture: 'Adequate', verificationDate: '2026-10-01' },
  computers: { total: 20, desktop: 15, laptop: 5, working: 15, notWorking: 2, underRepair: 2, unused: 1, verificationDate: '2026-10-01' },
  devices: [{ category: 'Interactive Flat Panel', totalInstalled: 2, working: 1, notWorking: 1, underRepair: 0, installationPending: 1,
    touchWorking: 'Yes', opsWorking: 'No', verificationDate: '2026-10-01' },
  { category: 'Smart TV', totalInstalled: 1, working: 1, notWorking: 0, underRepair: 0, verificationDate: '2026-10-01' }],
  internet: { available: 'Yes', wifi: 'Yes', verifiedDate: '2026-10-01', connections: [{ type: '1-Broadband/Leased Line', provider: 'BSNL', status: 'Working', count: 1, speedMbps: 100 }] },
  staff: { verifiedDate: '2026-10-01', members: [{ name: 'R. Shah', role: 'ICT Instructor Samagra Shiksha', employmentStatus: 'In Position', engagementType: 'Contractual', classes: ['IX-X'] }] },
  declaration: { name: 'Smt. A. Patel', designation: 'Principal', mobile: '9876543210', accepted: true },
  ...over,
});

test('setup', async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), School.syncIndexes()]);
  await Setting.create({ _id: 'academicYear', value: YEAR });
  await Block.create([{ district: 'DNH', name: 'Silvassa' }, { district: 'DNH', name: 'Khanvel' }, { district: 'DAMAN', name: 'Daman' }]);
  S.A = await School.create({ name: 'School A', district: 'DNH', block: 'Silvassa' });
  S.B = await School.create({ name: 'School B', udiseCode: '26010200002', district: 'DNH', block: 'Khanvel' });
  S.C = await School.create({ name: 'School C', udiseCode: '25010100003', district: 'DAMAN', block: 'Daman' });
  const mk = (username, role, extra = {}) => User.create({ name: username, username, password: 'password1', role, mustChangePassword: false, ...extra });
  await mk('admin1', 'admin');
  await mk('ops', 'operator', { district: 'DNH', block: 'Silvassa' });
  await mk('opd', 'operator', { district: 'DNH' });
  await mk('opk', 'operator', { district: 'DNH', block: 'Khanvel' });
  await mk('tcha', 'teacher', { school: S.A._id });
  await mk('view1', 'viewer');
  await mk('audit1', 'auditor');
  for (const u of ['admin1', 'ops', 'opd', 'opk', 'tcha', 'view1', 'audit1']) S[u] = await login(u, 'password1');
});

test('school list is scoped by role', async () => {
  const names = async (t) => (await api.get('/api/schools').set(auth(t))).body.map((s) => s.name).sort();
  assert.deepEqual(await names(S.ops), ['School A']);
  assert.deepEqual(await names(S.opd), ['School A', 'School B']);
  assert.deepEqual(await names(S.tcha), ['School A']);
  assert.deepEqual(await names(S.view1), ['School A', 'School B', 'School C']);
  assert.equal((await api.get(`/api/schools/${S.C._id}`).set(auth(S.ops))).status, 404);
});

test('read-only roles cannot write', async () => {
  for (const t of [S.view1, S.audit1]) {
    assert.equal((await api.put(`/api/submissions/school/${S.A._id}`).set(auth(t)).send({ data: {} })).status, 403);
    assert.equal((await api.post('/api/inspections').set(auth(t)).send({ school: String(S.A._id) })).status, 403);
    assert.equal((await api.put(`/api/schools/${S.A._id}`).set(auth(t)).send({ village: 'x' })).status, 403);
  }
  assert.equal((await api.get('/api/users').set(auth(S.ops))).status, 403);
  assert.equal((await api.get('/api/audit').set(auth(S.tcha))).status, 403);
  assert.equal((await api.get('/api/reports/dashboard').set(auth(S.tcha))).status, 403);
});

test('validation: reconciliation, conditional rules and dates', async () => {
  const bad = validData({
    computers: { total: 20, working: 15, notWorking: 2, underRepair: 2, unused: 0, verificationDate: '2099-01-01' },
    internet: { available: 'No', verifiedDate: '2026-10-01', connections: [{ type: '1-Broadband/Leased Line', provider: 'Jio', status: 'Working' }] },
    devices: [{ category: 'Interactive Flat Panel', totalInstalled: 2, working: 2, notWorking: 1, underRepair: 0, verificationDate: '2026-10-01' }],
  });
  const r = await api.put(`/api/submissions/school/${S.A._id}`).set(auth(S.tcha)).send({ data: bad });
  assert.equal(r.status, 200, 'drafts can be saved with problems');
  const msgs = r.body.errors.map((e) => e.message).join(' | ');
  assert.match(msgs, /= 19, but Total computers is 20/);
  assert.match(msgs, /cannot be in the future/);
  assert.match(msgs, /Internet is marked "No"/);
  assert.match(msgs, /touch function working is required/);
  assert.match(msgs, /must equal Total installed/);
  const s = await api.post(`/api/submissions/school/${S.A._id}/submit`).set(auth(S.tcha));
  assert.equal(s.status, 422);
  assert.ok(s.body.errors.length >= 5);
});

test('submit -> read-only for submitter; approval updates master and dashboard', async () => {
  assert.equal((await api.put(`/api/submissions/school/${S.A._id}`).set(auth(S.tcha)).send({ data: validData() })).status, 200);
  const s = await api.post(`/api/submissions/school/${S.A._id}/submit`).set(auth(S.tcha));
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal((await api.put(`/api/submissions/school/${S.A._id}`).set(auth(S.tcha)).send({ data: validData() })).status, 409);
  // operator of another block cannot see it, viewer cannot approve
  assert.equal((await api.post(`/api/submissions/school/${S.A._id}/approve`).set(auth(S.opk))).status, 404);
  assert.equal((await api.post(`/api/submissions/school/${S.A._id}/approve`).set(auth(S.view1))).status, 403);
  // operator is notified
  const n = (await api.get('/api/notifications').set(auth(S.ops))).body;
  assert.match(n.items[0].title, /Data submitted: School A/);
  assert.equal(n.items[0].link, `/data/${S.A._id}?year=${YEAR}`);
  const a = await api.post(`/api/submissions/school/${S.A._id}/approve`).set(auth(S.ops));
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const school = await School.findById(S.A._id).lean();
  assert.equal(school.udiseCode, '26010100001');
  assert.equal(school.principalName, 'Smt. A. Patel');
  assert.equal(school.category, 'Secondary Only');
  const d = (await api.get('/api/reports/dashboard').set(auth(S.view1))).body.kpis;
  assert.equal(d.schools, 3);
  assert.equal(d.reported, 1);
  assert.deepEqual([d.computers.total, d.computers.working, d.computers.functionalityPct], [20, 15, 75]);
  assert.equal(d.devices['Interactive Flat Panel'].installed, 2);
  assert.equal(d.devices['Interactive Flat Panel'].pending, 1);
  assert.equal(d.devices['Smart TV'].installed, 1);
  assert.equal(d.internetConnected, 1);
  assert.equal(d.ictInstructor, 1);
  assert.equal(d.computerTeacher, 0);
  assert.equal(d.submission.Approved, 1);
});

test('drafts and pending submissions are excluded from official totals', async () => {
  const data = validData({ school: { ...validData().school, udiseCode: '26010200002', block: 'Khanvel' }, computers: { ...validData().computers, total: 100, desktop: 95, working: 95 } });
  assert.equal((await api.put(`/api/submissions/school/${S.B._id}`).set(auth(S.opd)).send({ data })).status, 200);
  assert.equal((await api.post(`/api/submissions/school/${S.B._id}/submit`).set(auth(S.opd))).status, 200);
  const d = (await api.get('/api/reports/dashboard').set(auth(S.admin1))).body.kpis;
  assert.equal(d.computers.total, 20);
  assert.equal(d.submission.Submitted, 1);
});

test('separation of duties: operator cannot approve own submission; admin can', async () => {
  assert.equal((await api.post(`/api/submissions/school/${S.B._id}/approve`).set(auth(S.opd))).status, 403);
  assert.equal((await api.post(`/api/submissions/school/${S.B._id}/return`).set(auth(S.admin1)).send({})).status, 400, 'return needs a comment');
  assert.equal((await api.post(`/api/submissions/school/${S.B._id}/approve`).set(auth(S.admin1))).status, 200);
  assert.equal((await api.get('/api/reports/dashboard').set(auth(S.admin1))).body.kpis.computers.total, 120);
});

test('re-open keeps approved figures until the correction is approved; audit keeps old values', async () => {
  assert.equal((await api.post(`/api/submissions/school/${S.A._id}/reopen`).set(auth(S.ops)).send({})).status, 400, 'reason required');
  assert.equal((await api.post(`/api/submissions/school/${S.A._id}/reopen`).set(auth(S.ops)).send({ reason: 'Count correction' })).status, 200);
  const fixed = validData({ computers: { ...validData().computers, working: 14, notWorking: 3 } });
  assert.equal((await api.put(`/api/submissions/school/${S.A._id}`).set(auth(S.tcha)).send({ data: fixed })).status, 200);
  assert.equal((await api.get('/api/reports/dashboard').set(auth(S.admin1))).body.kpis.computers.working, 110, 'old approved value still used');
  await api.post(`/api/submissions/school/${S.A._id}/submit`).set(auth(S.tcha));
  assert.equal((await api.post(`/api/submissions/school/${S.A._id}/return`).set(auth(S.ops)).send({ comment: 'Attach verifier name' })).status, 200);
  const form = (await api.get(`/api/submissions/school/${S.A._id}`).set(auth(S.tcha))).body;
  assert.equal(form.status, 'Returned');
  assert.equal(form.returnComment, 'Attach verifier name');
  assert.equal(form.canEdit, true);
  await api.post(`/api/submissions/school/${S.A._id}/submit`).set(auth(S.tcha));
  assert.equal((await api.post(`/api/submissions/school/${S.A._id}/approve`).set(auth(S.ops))).status, 200);
  assert.equal((await api.get('/api/reports/dashboard').set(auth(S.admin1))).body.kpis.computers.working, 109);
  const log = await AuditLog.findOne({ action: 'approve', entity: 'Submission', 'changes.field': 'computers.working' }).lean();
  const ch = log.changes.find((c) => c.field === 'computers.working');
  assert.deepEqual([ch.from, ch.to], [15, 14]);
});

test('dashboard filters and operator scope', async () => {
  const k = async (t, q = '') => (await api.get(`/api/reports/dashboard${q}`).set(auth(t))).body.kpis;
  assert.equal((await k(S.admin1, '?district=DAMAN')).schools, 1);
  assert.equal((await k(S.admin1, '?internetType=' + encodeURIComponent('1-Broadband/Leased Line'))).schools, 2);
  assert.equal((await k(S.admin1, '?staff=Computer%20Teacher')).schools, 0);
  assert.equal((await k(S.ops)).schools, 1, 'operator sees only own block');
  assert.equal((await k(S.admin1, '?year=2025-26')).reported, 0);
});

test('reports: json + xlsx export, export is audited', async () => {
  const r = await api.get('/api/reports/computers').set(auth(S.view1));
  assert.equal(r.status, 200);
  assert.equal(r.body.rows.length, 2);
  const x = await api.get('/api/reports/school-summary?format=xlsx').set(auth(S.view1)).buffer(true).parse((res, cb) => { const b = []; res.on('data', (c) => b.push(c)); res.on('end', () => cb(null, Buffer.concat(b))); });
  assert.equal(x.status, 200);
  assert.match(x.headers['content-type'], /spreadsheetml/);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(x.body);
  assert.equal(wb.worksheets[0].rowCount, 4); // header + 3 schools
  assert.ok(await AuditLog.exists({ action: 'export', entityId: 'school-summary' }));
  assert.equal((await api.get('/api/reports/not-verified?months=6').set(auth(S.admin1))).body.rows.length, 1); // School C never verified
});

test('inspections: scope, resolution date rule, evidence upload', async () => {
  const bad = await api.post('/api/inspections').set(auth(S.tcha)).field('inspectionDate', '2026-10-05').field('inspectedBy', 'BRC, Silvassa').field('status', 'Resolved');
  assert.equal(bad.status, 400);
  assert.match(bad.body.message, /Resolution date is required/);
  // school user's school is forced to their own
  const r = await api.post('/api/inspections').set(auth(S.tcha)).field('school', String(S.C._id)).field('inspectionDate', '2026-10-05')
    .field('inspectedBy', 'BRC, Silvassa').field('issueCategory', 'Computer').field('description', '2 CPUs not booting').field('quantityAffected', '2')
    .attach('evidence', PDF, { filename: 'report.pdf', contentType: 'application/pdf' });
  assert.equal(r.status, 201, r.body.message);
  assert.equal(r.body.school.name, 'School A');
  assert.match(r.body.refNo, /^INS-\d{4}-\d{5}$/);
  assert.equal(r.body.evidence.length, 1);
  const f = await api.get(`/api/inspections/${r.body._id}/evidence/${r.body.evidence[0].id}`).set(auth(S.view1));
  assert.equal(f.status, 200);
  assert.match(f.headers['content-type'], /pdf/);
  assert.equal((await api.get(`/api/inspections/${r.body._id}`).set(auth(S.opk))).status, 404);
  const fake = await api.post(`/api/inspections/${r.body._id}/evidence`).set(auth(S.tcha)).attach('evidence', Buffer.from('MZ fake exe'), { filename: 'x.pdf', contentType: 'application/pdf' });
  assert.equal(fake.status, 400);
  const pend = (await api.get('/api/reports/pending-repairs').set(auth(S.admin1))).body.rows;
  assert.equal(pend.length, 1);
  assert.equal(pend[0].source, 'Inspection');
});

test('Excel template import: new school + draft + validation messages; approved records untouched', async () => {
  const today = new Date('2026-10-02');
  const buf = await templateWorkbook({
    master: [['25020200009', 'Imported School', 'DAMAN', 'Daman', 'Kadaiya', 'Primary', 'Department of Education', 'Active', 'Shri K. Desai', '9123456780']],
    lab: [['25020200009', 'Yes', 'Functional', '2020', '2021', 'Yes', 'Available', 'UPS, Inverter', 'Adequate', '02-10-2026'],
      ['26010100001', 'No', 'Not Established']],
    computers: [['25020200009', 10, 10, 0, 8, 1, 1, 0, today]],
    devices: [['25020200009', 'Computer', 10], ['25020200009', 'Smart TV', 1, 1, 0, 0]],
    internet: [['25020200009', 'Yes', '1-Broadband/Leased Line', 'Jio', 'Working', 1, 50, 'No', '02-10-2026'], ['25020200009', 'Yes', '2-USB Modem/dongle/Portable Hotspot', 'Airtel', 'Intermittent']],
    staff: [['25020200009', '', 'Computer Teacher', 'Vacant']],
    inspections: [['25020200009', '01-10-2026', 'CRC Daman', 'Internet', '', '', 'Router dead', 'T-55', '', 'Open']],
  });
  const r = await api.post('/api/reports/import').set(auth(S.admin1)).field('year', YEAR).attach('file', Buffer.from(buf), 'filled.xlsx');
  assert.equal(r.status, 200, r.body.message);
  assert.equal(r.body.schoolsCreated, 1);
  assert.equal(r.body.drafts, 1);
  assert.equal(r.body.skipped, 1, 'School A is Approved -> not overwritten');
  assert.equal(r.body.inspections, 1);
  const msgs = r.body.errors.map((e) => e.message).join(' | ');
  assert.match(msgs, /Computer Summary sheet; this row was ignored/);
  assert.match(msgs, /already Approved/);
  const school = await School.findOne({ udiseCode: '25020200009' }).lean();
  const form = (await api.get(`/api/submissions/school/${school._id}`).set(auth(S.admin1))).body;
  assert.equal(form.status, 'Draft');
  assert.deepEqual(form.data.lab.powerBackup, ['UPS', 'Inverter']);
  assert.equal(form.data.computers.verificationDate, '2026-10-02');
  assert.equal(form.data.internet.connections.length, 2);
  assert.equal(form.data.staff.members[0].employmentStatus, 'Vacant');
  // operators cannot import schools outside their geography
  const o = await api.post('/api/reports/import').set(auth(S.ops)).attach('file', Buffer.from(buf), 'filled.xlsx');
  assert.equal(o.body.schoolsCreated, 0);
  assert.equal((await api.post('/api/reports/import').set(auth(S.admin1)).attach('file', Buffer.from('not excel'), 'x.xlsx')).status, 400);
  // template-export round trip contains the approved school
  const t = await api.get('/api/reports/template-export').set(auth(S.admin1)).buffer(true).parse((res, cb) => { const b = []; res.on('data', (c) => b.push(c)); res.on('end', () => cb(null, Buffer.concat(b))); });
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(t.body);
  const rows = wb.getWorksheet('Computer Summary').getSheetValues().filter(Boolean).slice(1);
  assert.deepEqual(rows.map((r) => [r[1], r[2]]).sort(), [['26010100001', 20], ['26010200002', 100]]);
});

test('users: operator needs district; block must exist; teacher alias cannot create admins', async () => {
  const mk = (body) => api.post('/api/users').set(auth(S.admin1)).send({ name: 'X', username: `u${Date.now()}`, password: 'password1', ...body });
  assert.equal((await mk({ role: 'operator' })).status, 400);
  assert.equal((await mk({ role: 'operator', district: 'DNH', block: 'Nowhere' })).status, 400);
  const ok = await mk({ role: 'operator', district: 'DNH', block: 'Khanvel', school: String(S.A._id) });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.school, undefined, 'operator is not tied to a school');
  assert.equal((await mk({ role: 'viewer' })).status, 201);
  const me = await User.findOne({ username: 'admin1' });
  assert.equal((await api.put(`/api/users/${me._id}`).set(auth(S.admin1)).send({ role: 'viewer' })).status, 400, 'cannot demote self');
});

test('audit: logins, failed logins and approvals are recorded; auditor can read and export', async () => {
  await api.post('/api/auth/login').send({ username: 'view1', password: 'wrong' });
  const r = await api.get('/api/audit?action=login_failed').set(auth(S.audit1));
  assert.equal(r.status, 200);
  assert.ok(r.body.items.some((a) => a.username === 'view1'));
  assert.ok((await api.get('/api/audit?action=approve').set(auth(S.audit1))).body.total >= 3);
  assert.equal((await api.get('/api/audit/export').set(auth(S.audit1))).status, 200);
});

test('masters: meta, block rename keeps schools mapped, academic year format', async () => {
  const meta = (await api.get('/api/masters/meta').set(auth(S.tcha))).body;
  assert.equal(meta.academicYear, YEAR);
  assert.ok(meta.enums.connectionType.includes('1-Broadband/Leased Line'));
  const blk = await Block.findOne({ name: 'Khanvel' });
  assert.equal((await api.put(`/api/masters/blocks/${blk._id}`).set(auth(S.admin1)).send({ name: 'Khanvel Block' })).status, 200);
  assert.equal((await School.findById(S.B._id)).block, 'Khanvel Block');
  assert.equal((await User.findOne({ username: 'opk' })).block, 'Khanvel Block');
  assert.equal((await api.delete(`/api/masters/blocks/${blk._id}`).set(auth(S.admin1))).status, 409);
  assert.equal((await api.put('/api/masters/academic-year').set(auth(S.admin1)).send({ academicYear: '2026-28' })).status, 400);
});

test('teardown', async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
