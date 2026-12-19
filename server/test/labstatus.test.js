// Lab status survey: teacher fills own school, validation, office list/pending/export, scope.
process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_LIMIT = '50';
require('dotenv').config();
process.env.MONGO_URI = (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/dnh_lab_complaints').replace(/\/(\w+)(\?|$)/, '/$1_lstest$2');
for (const k of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) process.env[k] = '';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const User = require('../src/models/User');
const School = require('../src/models/School');
const LabStatus = require('../src/models/LabStatus');

const api = request(app);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const login = async (u) => (await api.post('/api/auth/login').send({ username: u, password: 'password1' })).body.token;
const T = {};
const S = {};
const good = { computersTotal: 20, computersWorking: 18, computersNotWorking: 2, computersIssues: 'SMPS dead', tvTotal: 1, tvWorking: 1, tvNotWorking: 0,
  extraComponents: '2 UPS', remark: 'ok' };

test('setup', async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), School.syncIndexes(), LabStatus.init()]);
  S.A = await School.create({ name: 'School A', udiseCode: '26010100001', district: 'DNH', block: 'Silvassa' });
  S.B = await School.create({ name: 'School B', udiseCode: '26010200002', district: 'DNH', block: 'Khanvel' });
  S.C = await School.create({ name: 'School C', udiseCode: '25010100003', district: 'DAMAN', block: 'Daman' });
  const mk = (username, role, extra = {}) => User.create({ name: username, username, password: 'password1', role, mustChangePassword: false, ...extra });
  await mk('adm', 'admin');
  await mk('opdnh', 'operator', { district: 'DNH' });
  await mk('tcha', 'teacher', { school: S.A._id });
  await mk('tchb', 'teacher', { school: S.B._id });
  await mk('tnone', 'teacher');
  for (const u of ['adm', 'opdnh', 'tcha', 'tchb', 'tnone']) T[u] = await login(u);
});

test('teacher sees own school prefilled, no entry yet', async () => {
  const r = await api.get('/api/lab-status/mine').set(auth(T.tcha));
  assert.equal(r.status, 200);
  assert.equal(r.body.school.udiseCode, '26010100001');
  assert.equal(r.body.school.name, 'School A');
  assert.equal(r.body.entry, null);
  assert.equal((await api.get('/api/lab-status/mine').set(auth(T.tnone))).status, 400);
});

test('validation: working + not working must equal total, issues required', async () => {
  let r = await api.put('/api/lab-status/mine').set(auth(T.tcha)).send({ ...good, computersWorking: 17 });
  assert.equal(r.status, 400); assert.match(r.body.message, /must equal total/);
  r = await api.put('/api/lab-status/mine').set(auth(T.tcha)).send({ ...good, tvTotal: 3 });
  assert.equal(r.status, 400); assert.match(r.body.message, /Smart TV/);
  r = await api.put('/api/lab-status/mine').set(auth(T.tcha)).send({ ...good, computersIssues: '' });
  assert.equal(r.status, 400);
  r = await api.put('/api/lab-status/mine').set(auth(T.tcha)).send({ ...good, computersTotal: -1 });
  assert.equal(r.status, 400);
  r = await api.put('/api/lab-status/mine').set(auth(T.tcha)).send({ ...good, computersTotal: { $gt: 0 } });
  assert.equal(r.status, 400);
});

test('teacher saves and edits (one entry per school, school from account)', async () => {
  let r = await api.put('/api/lab-status/mine').set(auth(T.tcha)).send({ ...good, school: String(S.B._id) });
  assert.equal(r.status, 200);
  r = await api.put('/api/lab-status/mine').set(auth(T.tcha)).send({ ...good, computersWorking: 20, computersNotWorking: 0, computersIssues: '' });
  assert.equal(r.status, 200);
  assert.equal(await LabStatus.countDocuments(), 1);
  const e = await LabStatus.findOne({ school: S.A._id });
  assert.equal(e.computersWorking, 20);
  assert.equal(await LabStatus.countDocuments({ school: S.B._id }), 0);
  r = await api.get('/api/lab-status/mine').set(auth(T.tcha));
  assert.equal(r.body.entry.computersWorking, 20);
});

test('office list shows submitted and pending, scoped', async () => {
  let r = await api.get('/api/lab-status').set(auth(T.adm));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.counts, { all: 3, submitted: 1, pending: 2 });
  r = await api.get('/api/lab-status?status=pending').set(auth(T.adm));
  assert.deepEqual(r.body.rows.map((x) => x.school.name).sort(), ['School B', 'School C']);
  r = await api.get('/api/lab-status').set(auth(T.opdnh));
  assert.equal(r.body.counts.all, 2);
  assert.equal((await api.get('/api/lab-status').set(auth(T.tcha))).status, 403);
  assert.equal((await api.get('/api/lab-status/export').set(auth(T.tcha))).status, 403);
});

test('export xlsx', async () => {
  const r = await api.get('/api/lab-status/export').set(auth(T.adm)).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /spreadsheetml/);
  assert.equal(r.body.subarray(0, 2).toString(), 'PK');
});

test('admin can correct a school entry', async () => {
  const r = await api.put(`/api/lab-status/school/${S.C._id}`).set(auth(T.adm)).send(good);
  assert.equal(r.status, 200);
  assert.equal((await api.put(`/api/lab-status/school/${S.C._id}`).set(auth(T.opdnh)).send(good)).status, 403);
});

test('teardown', async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
