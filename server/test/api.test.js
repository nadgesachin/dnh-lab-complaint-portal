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
  assert.equal((await api.get('/api/auth/me').set(auth(tok))).body.user.mustChangePassword, true);
  const blocked = await api.get('/api/complaints').set(auth(tok));
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'MUST_CHANGE_PASSWORD');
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

test('duplicate open complaint is rejected without storing the photo', async () => {
  const files = () => mongoose.connection.db.collection('images.files').countDocuments();
  const first = await api.post('/api/complaints').set(auth(S.t2)).field('component', String(S.comp._id)).field('systemNumber', 'DUP-1').field('description', 'Fan noise');
  assert.equal(first.status, 201);
  const before = await files();
  const dup = await api.post('/api/complaints').set(auth(S.t2)).field('component', String(S.comp._id)).field('systemNumber', 'DUP-1')
    .field('description', 'Fan noise again').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.duplicate, true);
  assert.equal(await files(), before, 'no orphan photo left behind');
  const forced = await api.post('/api/complaints').set(auth(S.t2)).field('component', String(S.comp._id)).field('systemNumber', 'DUP-1')
    .field('description', 'Second unit').field('force', 'true');
  assert.equal(forced.status, 201);
  S.dupIds = [first.body._id, forced.body._id];
});

test('bulk status: remarks required to resolve, teacher notified, audited', async () => {
  assert.equal((await api.post('/api/complaints/bulk-status').set(auth(S.t2)).send({ ids: S.dupIds, status: 'Resolved', remarks: 'x' })).status, 403);
  assert.equal((await api.post('/api/complaints/bulk-status').set(auth(S.admin)).send({ ids: S.dupIds, status: 'Resolved' })).status, 400);
  const unreadBefore = (await api.get('/api/notifications/unread-count').set(auth(S.t2))).body.unread;
  const r = await api.post('/api/complaints/bulk-status').set(auth(S.admin)).send({ ids: S.dupIds, status: 'Resolved', remarks: 'Fan replaced' });
  assert.equal(r.body.updated, 2);
  // Several devices of one teacher -> one combined notification, not one per device
  assert.equal((await api.get('/api/notifications/unread-count').set(auth(S.t2))).body.unread, unreadBefore + 1);
  const again = await api.post('/api/complaints/bulk-status').set(auth(S.admin)).send({ ids: S.dupIds, status: 'Resolved', remarks: 'Fan replaced' });
  assert.equal(again.body.updated, 0, 'unchanged complaints are skipped');
});

test('comments notify the other side', async () => {
  const id = S.dupIds[0];
  const adminBefore = (await api.get('/api/notifications/unread-count').set(auth(S.admin))).body.unread;
  assert.equal((await api.post(`/api/complaints/${id}/comments`).set(auth(S.t1)).send({ text: 'not mine' })).status, 403);
  assert.equal((await api.post(`/api/complaints/${id}/comments`).set(auth(S.t2)).send({ text: 'Still noisy' })).status, 200);
  assert.equal((await api.get('/api/notifications/unread-count').set(auth(S.admin))).body.unread, adminBefore + 1);
  const tBefore = (await api.get('/api/notifications/unread-count').set(auth(S.t2))).body.unread;
  assert.equal((await api.post(`/api/complaints/${id}/comments`).set(auth(S.admin)).send({ text: 'Technician visiting' })).status, 200);
  assert.equal((await api.get('/api/notifications/unread-count').set(auth(S.t2))).body.unread, tBefore + 1);
});

test('multi-device complaint: one request, one complaint per device, one admin notification', async () => {
  S.printer = await Component.create({ name: 'Printer' });
  const items = [
    { component: String(S.comp._id), unit: 'PC-3', problems: ['Screen shows only partly / lines'] },
    { component: String(S.comp._id), unit: 'PC-5', problems: ['Does not turn on (no power light)', 'Physically damaged'], note: 'Fell from table' },
    { component: 'printer', problems: ['Paper jam'], quantity: 2 }, // by name, like older clients
  ];
  const adminBefore = (await api.get('/api/notifications/unread-count').set(auth(S.admin))).body.unread;
  const files = () => mongoose.connection.db.collection('images.files').countDocuments();
  const filesBefore = await files();
  const r = await api.post('/api/complaints/batch').set(auth(S.t1)).field('items', JSON.stringify(items))
    .attach('photo_1', PNG, { filename: 'p.png', contentType: 'image/png' });
  assert.equal(r.status, 201, r.body.message);
  assert.match(r.body.requestNo, /^REQ-\d{4}-\d{5}$/);
  assert.equal(r.body.complaints.length, 3);
  const [a, b, c] = r.body.complaints;
  assert.ok(r.body.complaints.every((x) => x.requestNo === r.body.requestNo && x.school._id === String(S.school1._id) && x.status === 'Pending'));
  assert.equal(a.systemNumber, 'PC-3');
  assert.deepEqual(b.problems, ['Does not turn on (no power light)', 'Physically damaged']);
  assert.match(b.description, /no power light.*Fell from table/);
  assert.ok(b.image && !a.image, 'photo attached to the right device');
  assert.equal(await files(), filesBefore + 1);
  assert.equal(c.component.name, 'Printer');
  assert.equal(c.quantity, 2);
  assert.equal((await api.get('/api/notifications/unread-count').set(auth(S.admin))).body.unread, adminBefore + 1);
  S.req = r.body;

  // filters and grouping
  assert.equal((await api.get(`/api/complaints?request=${r.body.requestNo}`).set(auth(S.admin))).body.total, 3);
  const g = await api.get('/api/complaints/requests').set(auth(S.t1));
  const mine = g.body.items.find((x) => x.requestNo === r.body.requestNo);
  assert.equal(mine.complaints.length, 3);
  assert.equal(mine.summary.open, 3);
  assert.ok(g.body.items.every((x) => x.complaints.every((y) => y.teacher._id !== undefined)));
  const other = await api.get('/api/complaints/requests').set(auth(S.t2));
  assert.ok(!other.body.items.some((x) => x.requestNo === r.body.requestNo), 'teachers only see their own requests');
  // what is already open at my school
  const open = await api.get('/api/complaints/school-open').set(auth(S.t1));
  assert.ok(open.body.some((x) => x.systemNumber === 'PC-3'));
  assert.equal((await api.get('/api/complaints/school-open').set(auth(S.admin))).status, 403);
});

test('multi-device complaint: validation, duplicates, roles', async () => {
  const post = (tok, items, extra = {}) => {
    let q = api.post('/api/complaints/batch').set(auth(tok)).field('items', typeof items === 'string' ? items : JSON.stringify(items));
    for (const [k, v] of Object.entries(extra)) q = q.field(k, v);
    return q;
  };
  const m = String(S.comp._id);
  assert.equal((await post(S.admin, [{ component: m, problems: ['x'] }])).status, 403);
  assert.equal((await post(S.t1, 'not json')).status, 400);
  assert.equal((await post(S.t1, [])).status, 400);
  assert.equal((await post(S.t1, [{ component: m }])).status, 400, 'needs a problem or a note');
  assert.equal((await post(S.t1, [{ component: String(S.inactiveComp._id), problems: ['x'] }])).status, 400);
  assert.equal((await post(S.t1, [{ component: 'Brand new thing', problems: ['x'] }])).status, 400, 'batch never invents device types');
  assert.equal((await post(S.t1, [{ component: m, problems: ['x'], quantity: 0 }])).status, 400);
  assert.equal((await post(S.t1, [{ component: m, problems: ['x'], quantity: 1.5 }])).status, 400);
  assert.equal((await post(S.t1, Array.from({ length: 31 }, () => ({ component: m, problems: ['x'] })))).status, 400);
  const twice = await post(S.t1, [{ component: m, unit: 'PC-9', problems: ['x'] }, { component: m, unit: 'pc-9', problems: ['y'] }]);
  assert.equal(twice.status, 400);
  // PC-3 is already open -> 409 listing it, nothing created, no photo stored
  const files = () => mongoose.connection.db.collection('images.files').countDocuments();
  const before = await files();
  const total = (await api.get('/api/complaints').set(auth(S.t1))).body.total;
  const dup = await api.post('/api/complaints/batch').set(auth(S.t1))
    .field('items', JSON.stringify([{ component: m, unit: 'PC-8', problems: ['x'] }, { component: m, unit: 'pc-3', problems: ['y'] }]))
    .attach('photo_0', PNG, { filename: 'p.png', contentType: 'image/png' });
  assert.equal(dup.status, 409);
  assert.deepEqual(dup.body.duplicates.map((d) => d.index), [1]);
  assert.equal(await files(), before);
  assert.equal((await api.get('/api/complaints').set(auth(S.t1))).body.total, total);
  assert.equal((await post(S.t1, [{ component: m, unit: 'PC-3', problems: ['y'] }], { force: 'true' })).status, 201);
  // bad photo / photo for a device that does not exist
  const bad = await api.post('/api/complaints/batch').set(auth(S.t1)).field('items', JSON.stringify([{ component: m, problems: ['x'] }]))
    .attach('photo_0', Buffer.from('definitely not an image'), { filename: 'p.png', contentType: 'image/png' });
  assert.equal(bad.status, 400);
  const stray = await api.post('/api/complaints/batch').set(auth(S.t1)).field('items', JSON.stringify([{ component: m, problems: ['x'] }]))
    .attach('photo_4', PNG, { filename: 'p.png', contentType: 'image/png' });
  assert.equal(stray.status, 400);
});

test('partial repair, teacher reopen, combined bulk notification', async () => {
  const [pc3, pc5, printers] = S.req.complaints;
  // 1 of 2 printers fixed
  assert.equal((await api.patch(`/api/complaints/${printers._id}/status`).set(auth(S.admin)).send({ status: 'In Progress', fixedQty: 3 })).status, 400);
  const part = await api.patch(`/api/complaints/${printers._id}/status`).set(auth(S.admin)).send({ status: 'In Progress', fixedQty: 1, remarks: 'Roller ordered for the second one' });
  assert.equal(part.status, 200);
  assert.equal(part.body.fixedQty, 1);
  assert.match(part.body.history.at(-1).remarks, /1 of 2 units fixed/);
  const done = await api.patch(`/api/complaints/${printers._id}/status`).set(auth(S.admin)).send({ status: 'Resolved', remarks: 'Both working' });
  assert.equal(done.body.fixedQty, 2, 'resolved = all units fixed');

  // teacher: only own + resolved can be reopened, with a reason
  assert.equal((await api.post(`/api/complaints/${pc3._id}/reopen`).set(auth(S.t1)).send({ reason: 'x' })).status, 409, 'still pending');
  assert.equal((await api.post(`/api/complaints/${printers._id}/reopen`).set(auth(S.t1)).send({})).status, 400);
  assert.equal((await api.post(`/api/complaints/${printers._id}/reopen`).set(auth(S.t2)).send({ reason: 'x' })).status, 404);
  assert.equal((await api.post(`/api/complaints/${printers._id}/reopen`).set(auth(S.admin)).send({ reason: 'x' })).status, 403);
  const adminBefore = (await api.get('/api/notifications/unread-count').set(auth(S.admin))).body.unread;
  const re = await api.post(`/api/complaints/${printers._id}/reopen`).set(auth(S.t1)).send({ reason: 'Paper jams again' });
  assert.equal(re.status, 200);
  assert.equal(re.body.status, 'Pending');
  assert.equal(re.body.fixedQty, 0);
  assert.equal(re.body.reopenCount, 1);
  assert.equal(re.body.remarks, undefined, 'old "repaired" remark cleared');
  assert.equal((await api.get('/api/notifications/unread-count').set(auth(S.admin))).body.unread, adminBefore + 1);

  // whole request resolved in one go: teacher gets one notification linking to the request
  const tBefore = (await api.get('/api/notifications/unread-count').set(auth(S.t1))).body.unread;
  const bulk = await api.post('/api/complaints/bulk-status').set(auth(S.admin)).send({ ids: [pc3._id, pc5._id, printers._id], status: 'Resolved', remarks: 'Technician visit done', assignedTo: 'Vendor A' });
  assert.equal(bulk.body.updated, 3);
  assert.equal((await api.get('/api/notifications/unread-count').set(auth(S.t1))).body.unread, tBefore + 1);
  const n = (await api.get('/api/notifications').set(auth(S.t1))).body;
  const list = Array.isArray(n) ? n : n.items;
  assert.equal(list[0].link, `/teacher/complaints?request=${S.req.requestNo}`);
  const g = (await api.get(`/api/complaints/requests?status=Closed&request=${S.req.requestNo}`).set(auth(S.t1))).body.items;
  assert.equal(g.length, 1);
  assert.equal(g[0].summary.resolved, 3);
  assert.equal(g[0].complaints.find((x) => x._id === printers._id).fixedQty, 2);
  const csv = await api.get(`/api/complaints/export?request=${S.req.requestNo}`).set(auth(S.admin));
  assert.equal(csv.text.trim().split('\r\n').length, 4);
  assert.match(csv.text, /Request No\./);
});

test('broadcast trims long messages instead of failing', async () => {
  const r = await api.post('/api/notifications/broadcast').set(auth(S.admin)).send({ title: 'T'.repeat(400), message: 'M'.repeat(2000) });
  assert.equal(r.status, 200);
  assert.ok(r.body.sent >= 1);
});

test('due date must be a real date; component changes are audited', async () => {
  const id = S.dupIds[0];
  const bad = await api.patch(`/api/complaints/${id}/status`).set(auth(S.admin)).send({ status: 'In Progress', dueDate: '2026-02-31' });
  assert.equal(bad.status, 400);
  const ok = await api.patch(`/api/complaints/${id}/status`).set(auth(S.admin)).send({ status: 'In Progress', dueDate: '2026-03-01' });
  assert.equal(ok.status, 200);
  const c = await api.post('/api/components').set(auth(S.admin)).send({ name: 'Webcam' });
  assert.equal(c.status, 201);
  assert.equal((await api.put(`/api/components/${c.body._id}`).set(auth(S.admin)).send({ isActive: false })).status, 200);
  const AuditLog = require('../src/models/AuditLog');
  assert.equal(await AuditLog.countDocuments({ entity: 'Component', entityId: String(c.body._id) }), 2);
});

test('admin work queue: counts, quick filters and status tabs', async () => {
  assert.equal((await api.get('/api/dashboard/work').set(auth(S.t1))).status, 403);
  const w = await api.get('/api/dashboard/work').set(auth(S.admin));
  assert.equal(w.status, 200);
  assert.ok(w.body.complaints.overdue >= 1, 'past due date counts as overdue');
  assert.ok(Array.isArray(w.body.complaints.oldest));
  assert.ok(w.body.submissions.schools >= 1);
  assert.match(w.body.year, /^\d{4}-\d{2}$/);
  const od = await api.get('/api/complaints?flag=overdue').set(auth(S.admin));
  assert.equal(od.status, 200);
  assert.equal(od.body.total, w.body.complaints.overdue);
  assert.ok(od.body.items.every((c) => c.dueDate < '2026-12-31' && ['Pending', 'In Progress'].includes(c.status)));
  const all = await api.get('/api/complaints').set(auth(S.admin));
  assert.equal(Object.values(all.body.counts).reduce((a, b) => a + b, 0), all.body.total);
  // counts follow the other filters, including the school filter (string id)
  const one = await api.get(`/api/complaints?school=${S.school1._id}&status=Resolved`).set(auth(S.admin));
  assert.equal(one.body.counts.Resolved, one.body.total);
  // teacher counts stay scoped to their own complaints
  const mine = await api.get('/api/complaints').set(auth(S.t1));
  assert.equal(Object.values(mine.body.counts).reduce((a, b) => a + b, 0), mine.body.total);
});

test('security: account lockout across IPs, strong own passwords, no caching of API data', async () => {
  await User.create({ name: 'Lock', username: 'locky', password: 'lockpass1', role: 'teacher', school: S.school1._id });
  await User.updateOne({ username: 'locky' }, { failedLogins: 9 });
  assert.equal((await api.post('/api/auth/login').send({ username: 'locky', password: 'wrong-one' })).status, 401);
  const locked = await api.post('/api/auth/login').send({ username: 'locky', password: 'lockpass1' });
  assert.equal(locked.status, 429, 'correct password is refused while locked');
  assert.match(locked.body.message, /locked/);
  // admin reset unlocks
  const u = await User.findOne({ username: 'locky' });
  assert.equal((await api.put(`/api/users/${u._id}`).set(auth(S.admin)).send({ password: 'newtemp99' })).status, 200);
  const tok = await login('locky', 'newtemp99');
  assert.ok(tok);
  const cp = (p) => api.post('/api/auth/change-password').set(auth(tok)).send({ currentPassword: 'newtemp99', newPassword: p });
  assert.equal((await cp('onlyletters')).status, 400);
  assert.equal((await cp('locky12345')).status, 400, 'must not contain username');
  assert.equal((await cp('password123')).status, 400, 'too common');
  assert.equal((await cp('Lab2026safe')).status, 200);
  const r = await api.get('/api/components').set(auth(S.admin));
  assert.equal(r.headers['cache-control'], 'no-store');
});

test('admin Excel export -> edit -> import round-trip (schools, users, components); others refused', async () => {
  const ExcelJS = require('exceljs');
  const bin = (r) => r.buffer(true).parse((res, cb) => { const b = []; res.on('data', (c) => b.push(c)); res.on('end', () => cb(null, Buffer.concat(b))); });
  const editAndUpload = async (url, buf, change) => {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    change(wb.worksheets[0]);
    return api.post(url).set(auth(S.admin)).attach('file', Buffer.from(await wb.xlsx.writeBuffer()), 'data.xlsx');
  };
  // schools
  const se = await bin(api.get('/api/schools/export').set(auth(S.admin)));
  assert.equal(se.status, 200);
  const si = await editAndUpload('/api/schools/import', se.body, (ws) => { ws.addRow(['26000000077', 'Excel School']); ws.addRow(['123', 'Bad UDISE']); });
  assert.equal(si.status, 200, JSON.stringify(si.body));
  assert.equal(si.body.created, 1);
  assert.equal(si.body.failed, 1);
  assert.ok(await School.exists({ udiseCode: '26000000077' }));
  // users: passwords never exported; new users get a one-time temporary password
  const ue = await bin(api.get('/api/users/export').set(auth(S.admin)));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(ue.body);
  const headers = wb.worksheets[0].getRow(1).values.join('|').toLowerCase();
  assert.ok(!headers.includes('password'));
  const ui = await editAndUpload('/api/users/import', ue.body, (ws) => { ws.addRow(['excelt1', 'Excel Teacher', 'teacher', '26000000077']); ws.addRow(['excelt2', 'No School', 'teacher']); });
  assert.equal(ui.status, 200, JSON.stringify(ui.body));
  assert.equal(ui.body.created, 1);
  assert.equal(ui.body.failed, 1);
  assert.match(ui.body.credentials[0].password, /^dnh-/);
  const tok = await login('excelt1', ui.body.credentials[0].password);
  assert.equal((await api.get('/api/auth/me').set(auth(tok))).body.user.mustChangePassword, true);
  // components
  const ce = await bin(api.get('/api/components/export').set(auth(S.admin)));
  const ci = await editAndUpload('/api/components/import', ce.body, (ws) => ws.addRow(['Projector', 'Ceiling projector', 'Yes']));
  assert.equal(ci.body.created, 1);
  // inspections export works; teachers cannot export users/schools or import anything
  assert.equal((await api.get('/api/inspections/export').set(auth(S.admin))).status, 200);
  assert.equal((await api.get('/api/users/export').set(auth(S.t1))).status, 403);
  assert.equal((await api.get('/api/schools/export').set(auth(S.t1))).status, 403);
  assert.equal((await api.post('/api/schools/import').set(auth(S.t1)).attach('file', se.body, 'x.xlsx')).status, 403);
  // not an xlsx
  assert.equal((await api.post('/api/schools/import').set(auth(S.admin)).attach('file', Buffer.from('a,b'), 'x.xlsx')).status, 400);
});

test('teardown', async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
