// Run: npm test   (uses a separate database: <MONGO_URI>_test, dropped before and after)
process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_LIMIT = '5';
require('dotenv').config();
process.env.MONGO_URI = (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/dnh_lab_complaints').replace(/\/(\w+)(\?|$)/, '/$1_test$2');
// Keep tests offline: never upload to Cloudinary from the test suite (GridFS is used instead)
for (const k of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) process.env[k] = '';
process.env.UPLOAD_DIR = require('path').join(require('os').tmpdir(), 'dnh-lab-test-uploads');

const { test } = require('node:test');
// Node 16's node:test does not await top-level before/after hooks, so setup/teardown are ordered tests.
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const User = require('../src/models/User');
const School = require('../src/models/School');
const Component = require('../src/models/Component');
const Block = require('../src/models/Block');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const api = request(app);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const login = async (username, password) => (await api.post('/api/auth/login').send({ username, password })).body.token;
const S = {};

test('setup', async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), School.syncIndexes(), Component.init()]);
  S.school1 = await School.create({ name: 'School One', udiseCode: '26000000001' });
  S.school2 = await School.create({ name: 'School Two', udiseCode: '26000000002' });
  await Block.create([{ district: 'DNH', name: 'Silvassa' }, { district: 'DNH', name: 'Khanvel' }]);
  S.comp = await Component.create({ name: 'Monitor' });
  S.inactiveComp = await Component.create({ name: 'Old', isActive: false });
  await User.create({ name: 'Admin', username: 'admin', password: 'adminpass1', role: 'admin', mustChangePassword: false });
  await User.create({ name: 'T1', username: 'tch1', password: 'teacher111', role: 'teacher', school: S.school1._id, mustChangePassword: false });
  await User.create({ name: 'T2', username: 'tch2', password: 'teacher222', role: 'teacher', school: S.school2._id, mustChangePassword: false });
  S.admin = await login('admin', 'adminpass1');
  S.t1 = await login('tch1', 'teacher111');
  S.t2 = await login('tch2', 'teacher222');
});

test('login rejects bad credentials and NoSQL operator payloads', async () => {
  assert.equal((await api.post('/api/auth/login').send({ username: 'admin', password: 'nope' })).status, 401);
  assert.equal((await api.post('/api/auth/login').send({ username: { $ne: null }, password: { $ne: null } })).status, 400);
});

test('unauthenticated and forged tokens are rejected', async () => {
  assert.equal((await api.get('/api/complaints')).status, 401);
  assert.equal((await api.get('/api/complaints').set(auth('abc.def.ghi'))).status, 401);
});

test('teacher cannot reach admin endpoints', async () => {
  for (const [m, url] of [['get', '/api/users'], ['post', '/api/schools'], ['get', '/api/teachers'], ['post', '/api/components'], ['post', '/api/schools/bulk'], ['get', '/api/complaints/export']])
    assert.equal((await api[m](url).set(auth(S.t1)).send({})).status, 403, `${m} ${url}`);
});

test('teacher files a complaint with image; school comes from account', async () => {
  const r = await api.post('/api/complaints').set(auth(S.t1))
    .field('component', String(S.comp._id)).field('description', 'Screen flickers').field('school', String(S.school2._id))
    .attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
  assert.equal(r.status, 201, r.body.message);
  assert.match(r.body.complaintId, /^DNH-\d{4}-\d{5}$/);
  assert.equal(r.body.school.name, 'School One');
  S.c1 = r.body;
});

test('fake image (wrong file signature) is rejected', async () => {
  const r = await api.post('/api/complaints').set(auth(S.t1)).field('component', String(S.comp._id)).field('description', 'x')
    .attach('image', Buffer.from('<?php echo 1; ?>'), { filename: 'x.png', contentType: 'image/png' });
  assert.equal(r.status, 400);
});

test('inactive component and admin filing are rejected', async () => {
  assert.equal((await api.post('/api/complaints').set(auth(S.t1)).field('component', String(S.inactiveComp._id)).field('description', 'x')).status, 400);
  assert.equal((await api.post('/api/complaints').set(auth(S.admin)).field('component', String(S.comp._id)).field('description', 'x')).status, 403);
});

test('teachers are isolated from each other', async () => {
  await api.post('/api/complaints').set(auth(S.t2)).field('component', String(S.comp._id)).field('description', 'No power');
  assert.equal((await api.get('/api/complaints').set(auth(S.t1))).body.total, 1);
  assert.equal((await api.get(`/api/complaints?teacher=${(await User.findOne({ username: 'tch2' }))._id}`).set(auth(S.t1))).body.total, 1);
  assert.equal((await api.get(`/api/complaints/${S.c1._id}`).set(auth(S.t2))).status, 404);
  assert.equal((await api.get(`/api/complaints/${S.c1._id}/image`).set(auth(S.t2))).status, 404);
  const img = await api.get(`/api/complaints/${S.c1._id}/image`).set(auth(S.t1)).buffer(true).parse((res, cb) => { const b = []; res.on('data', (c) => b.push(c)); res.on('end', () => cb(null, Buffer.concat(b))); });
  assert.equal(img.status, 200);
  assert.equal(img.headers['content-type'], 'image/png');
  assert.ok(img.body.equals(PNG), 'image bytes round-trip through GridFS');
  assert.equal((await api.get(`/api/complaints/${S.c1._id}/image`)).status, 401);
});

test('only admin changes status; resolve requires remarks; history recorded', async () => {
  assert.equal((await api.patch(`/api/complaints/${S.c1._id}/status`).set(auth(S.t1)).send({ status: 'Resolved' })).status, 403);
  assert.equal((await api.patch(`/api/complaints/${S.c1._id}/status`).set(auth(S.admin)).send({ status: 'Done' })).status, 400);
  assert.equal((await api.patch(`/api/complaints/${S.c1._id}/status`).set(auth(S.admin)).send({ status: 'Resolved' })).status, 400);
  const r = await api.patch(`/api/complaints/${S.c1._id}/status`).set(auth(S.admin)).send({ status: 'Resolved', remarks: 'Replaced cable' });
  assert.equal(r.status, 200);
  assert.equal(r.body.history.length, 2);
});

test('admin filters, injection-safe query, CSV export', async () => {
  assert.equal((await api.get('/api/complaints?status=Resolved').set(auth(S.admin))).body.total, 1);
  assert.equal((await api.get(`/api/complaints?school=${S.school2._id}`).set(auth(S.admin))).body.total, 1);
  assert.equal((await api.get('/api/complaints?status[$ne]=x').set(auth(S.admin))).body.total, 2);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  assert.equal((await api.get(`/api/complaints?from=${today}&to=${today}`).set(auth(S.admin))).body.total, 2);
  const csv = await api.get('/api/complaints/export').set(auth(S.admin));
  assert.equal(csv.status, 200);
  assert.match(csv.headers['content-type'], /text\/csv/);
  assert.equal(csv.text.trim().split('\r\n').length, 3);
});

test('dashboard counts are scoped by role', async () => {
  const a = (await api.get('/api/dashboard').set(auth(S.admin))).body;
  assert.deepEqual([a.schools, a.teachers, a.complaints, a.status.Resolved], [2, 2, 2, 1]);
  const t = (await api.get('/api/dashboard').set(auth(S.t1))).body;
  assert.equal(t.complaints, 1);
  assert.equal(t.schools, undefined);
});

test('admin-created teacher must change password before using the portal', async () => {
  const r = await api.post('/api/teachers').set(auth(S.admin)).send({ name: 'New', username: 'newt', password: 'temp1234', school: String(S.school1._id), role: 'admin' });
  assert.equal(r.status, 201);
  assert.equal(r.body.role, 'teacher');
  assert.equal(r.body.password, undefined);
  const tok = await login('newt', 'temp1234');
  assert.equal((await api.get('/api/complaints').set(auth(tok))).body.code, 'MUST_CHANGE_PASSWORD');
  assert.equal((await api.post('/api/auth/change-password').set(auth(tok)).send({ currentPassword: 'temp1234', newPassword: 'short' })).status, 400);
  const ch = await api.post('/api/auth/change-password').set(auth(tok)).send({ currentPassword: 'temp1234', newPassword: 'mynewpass1' });
  assert.equal(ch.status, 200);
  assert.equal((await api.get('/api/complaints').set(auth(tok))).status, 401, 'old token invalid after change');
  assert.equal((await api.get('/api/complaints').set(auth(ch.body.token))).status, 200);
});

test('disabling a teacher revokes access immediately', async () => {
  const t = await User.findOne({ username: 'newt' });
  await api.put(`/api/teachers/${t._id}`).set(auth(S.admin)).send({ isActive: false });
  assert.equal((await api.post('/api/auth/login').send({ username: 'newt', password: 'mynewpass1' })).status, 403);
});

test('school bulk import upserts and reports bad rows', async () => {
  const r = await api.post('/api/schools/bulk').set(auth(S.admin)).send({ schools: [
    { name: 'Imported', udiseCode: '26000000003', district: 'DNH', block: 'Khanvel' },
    { name: 'School One Renamed', udiseCode: '26000000001' },
    { name: 'Bad', udiseCode: '123' },
  ] });
  assert.deepEqual([r.body.created, r.body.updated, r.body.failed], [1, 1, 1]);
  assert.equal(r.body.errors[0].row, 4);
});

test('cannot delete school/teacher that has complaints', async () => {
  assert.equal((await api.delete(`/api/schools/${S.school1._id}`).set(auth(S.admin))).status, 409);
});

test('login is rate limited after repeated failures', async () => {
  let last;
  for (let i = 0; i < 6; i++) last = await api.post('/api/auth/login').send({ username: 'ratelimit', password: 'wrong' });
  assert.equal(last.status, 429);
});

test('notifications: admin hears about new complaints, teacher about status changes', async () => {
  const a = (await api.get('/api/notifications').set(auth(S.admin))).body;
  assert.ok(a.unread >= 2);
  assert.equal(a.items[0].type, 'complaint_created');
  const t = (await api.get('/api/notifications').set(auth(S.t1))).body;
  assert.equal(t.unread, 1);
  assert.match(t.items[0].title, /is now Resolved/);
  assert.match(t.items[0].message, /Replaced cable/);
  // teacher2 got nothing about teacher1's complaint
  assert.equal((await api.get('/api/notifications').set(auth(S.t2))).body.unread, 0);
  // cannot mark someone else's notification as read
  await api.patch(`/api/notifications/${t.items[0]._id}/read`).set(auth(S.t2));
  assert.equal((await api.get('/api/notifications/unread-count').set(auth(S.t1))).body.unread, 1);
  await api.patch(`/api/notifications/${t.items[0]._id}/read`).set(auth(S.t1));
  assert.equal((await api.get('/api/notifications/unread-count').set(auth(S.t1))).body.unread, 0);
  await api.post('/api/notifications/read-all').set(auth(S.admin));
  assert.equal((await api.get('/api/notifications/unread-count').set(auth(S.admin))).body.unread, 0);
});

test('schools without UDISE: allowed, duplicates by name blocked, UDISE can be added later', async () => {
  const a = await api.post('/api/schools').set(auth(S.admin)).send({ name: 'C.P.S. Baldevi' });
  assert.equal(a.status, 201, a.body.message);
  assert.equal((await api.post('/api/schools').set(auth(S.admin)).send({ name: 'C.P.S. Dapada', udiseCode: '' })).status, 201);
  assert.equal((await api.post('/api/schools').set(auth(S.admin)).send({ name: 'c.p.s. baldevi' })).status, 409);
  const u = await api.put(`/api/schools/${a.body._id}`).set(auth(S.admin)).send({ name: 'C.P.S. Baldevi', udiseCode: '26010199999' });
  assert.equal(u.body.udiseCode, '26010199999');
  const cleared = await api.put(`/api/schools/${a.body._id}`).set(auth(S.admin)).send({ name: 'C.P.S. Baldevi', udiseCode: '' });
  assert.equal(cleared.body.udiseCode, undefined);
  const bulk = await api.post('/api/schools/bulk').set(auth(S.admin)).send({ schools: [{ name: 'C.P.S. Baldevi', district: 'DNH', block: 'Khanvel' }, { name: 'C.P.S. Galonda' }] });
  assert.equal((await api.post('/api/schools/bulk').set(auth(S.admin)).send({ schools: [{ name: 'X', district: 'DNH', block: 'Nowhere' }] })).body.failed, 1, 'block must be in master');
  assert.deepEqual([bulk.body.created, bulk.body.updated, bulk.body.failed], [1, 1, 0]);
});

test('photo: teacher can replace/delete only while Pending; admin can always delete; files really removed', async () => {
  const files = () => mongoose.connection.db.collection('images.files').countDocuments();
  const base = await files();
  const c = (await api.post('/api/complaints').set(auth(S.t1)).field('component', String(S.comp._id)).field('description', 'photo test')
    .attach('image', PNG, { filename: 'a.png', contentType: 'image/png' })).body;
  assert.equal(await files(), base + 1);

  // replace (old file removed, new stored)
  const r = await api.put(`/api/complaints/${c._id}/image`).set(auth(S.t1)).attach('image', PNG, { filename: 'b.png', contentType: 'image/png' });
  assert.equal(r.status, 200, r.body.message);
  assert.notEqual(r.body.image, c.image);
  assert.equal(await files(), base + 1);
  assert.match(r.body.history.at(-1).remarks, /Photo updated/);

  // other teacher / fake file / admin-upload are rejected
  assert.equal((await api.delete(`/api/complaints/${c._id}/image`).set(auth(S.t2))).status, 404);
  assert.equal((await api.put(`/api/complaints/${c._id}/image`).set(auth(S.t1)).attach('image', Buffer.from('not an image at all'), { filename: 'x.png', contentType: 'image/png' })).status, 400);
  assert.equal((await api.put(`/api/complaints/${c._id}/image`).set(auth(S.admin)).attach('image', PNG, { filename: 'b.png', contentType: 'image/png' })).status, 403);

  // teacher deletes while Pending
  const d = await api.delete(`/api/complaints/${c._id}/image`).set(auth(S.t1));
  assert.equal(d.status, 200, d.body.message);
  assert.equal(d.body.image, undefined);
  assert.equal(await files(), base);
  assert.equal((await api.get(`/api/complaints/${c._id}/image`).set(auth(S.t1))).status, 404);
  assert.equal((await api.delete(`/api/complaints/${c._id}/image`).set(auth(S.t1))).status, 400);

  // add a photo again, then admin moves it to In Progress -> teacher can no longer change it
  await api.put(`/api/complaints/${c._id}/image`).set(auth(S.t1)).attach('image', PNG, { filename: 'c.png', contentType: 'image/png' });
  await api.patch(`/api/complaints/${c._id}/status`).set(auth(S.admin)).send({ status: 'In Progress', remarks: 'on it' });
  assert.equal((await api.delete(`/api/complaints/${c._id}/image`).set(auth(S.t1))).status, 409);
  assert.equal((await api.put(`/api/complaints/${c._id}/image`).set(auth(S.t1)).attach('image', PNG, { filename: 'd.png', contentType: 'image/png' })).status, 409);

  // admin can still delete
  const ad = await api.delete(`/api/complaints/${c._id}/image`).set(auth(S.admin));
  assert.equal(ad.status, 200);
  assert.match(ad.body.history.at(-1).remarks, /Photo removed by admin/);
  assert.equal(await files(), base);
});

test('teardown', async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
