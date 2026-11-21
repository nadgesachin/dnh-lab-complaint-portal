// Dashboard KPIs and reports (requirement section 9). Totals are always calculated from
// APPROVED submissions of the selected academic year - never from drafts or typed numbers.
const School = require('../models/School');
const Submission = require('../models/Submission');
const Inspection = require('../models/Inspection');
const Complaint = require('../models/Complaint');
const Setting = require('../models/Setting');
const { ENUMS, INTERNET_CONNECTED, STAFF_ACTIVE, derive, sanitize } = require('./spec');
const { schoolScope } = require('./scope');
const { str } = require('../utils');

const FILTER_KEYS = ['year', 'district', 'block', 'category', 'schoolStatus', 'labStatus', 'internetType', 'deviceCategory', 'deviceBrand', 'staff'];

function readFilters(q) {
  const f = {};
  for (const k of FILTER_KEYS) f[k] = str(q[k]).slice(0, 60);
  if (!/^\d{4}-\d{2}$/.test(f.year)) f.year = '';
  return f;
}

// Schools in scope + their submission for the year, after all filters
async function dataset(user, filters) {
  const f = { ...filters, year: filters.year || (await Setting.academicYear()) };
  const sf = { ...schoolScope(user) };
  if (ENUMS.district.includes(f.district)) sf.district = f.district;
  if (f.block) sf.block = f.block;
  if (ENUMS.category.includes(f.category)) sf.category = f.category;
  // Official totals cover active schools unless a specific status is asked for
  if (ENUMS.schoolStatus.includes(f.schoolStatus)) sf.status = f.schoolStatus;
  else if (f.schoolStatus !== 'all') sf.isActive = true;
  const schools = await School.find(sf).sort({ district: 1, block: 1, name: 1 }).lean();
  const subs = await Submission.find({ academicYear: f.year, school: { $in: schools.map((s) => s._id) } })
    .select('school status approved approvedAt verifiedOn submittedAt updatedAt').lean();
  const m = Object.fromEntries(subs.map((s) => [String(s.school), s]));
  let rows = schools.map((school) => {
    const sub = m[school._id];
    const data = sub?.approved ? sanitize(sub.approved) : null;
    return { school, status: sub?.status || 'Not Started', data, derived: data ? derive(data) : null, sub };
  });
  // Data-based filters only make sense for schools with approved data
  const dataFilter = f.labStatus || f.internetType || f.staff || f.deviceCategory || f.deviceBrand;
  if (dataFilter) rows = rows.filter((r) => r.data);
  if (f.labStatus) rows = rows.filter((r) => (f.labStatus === 'No Lab' ? r.data.lab.available === 'No' : r.data.lab.status === f.labStatus));
  if (f.internetType) rows = rows.filter((r) => (f.internetType === 'No Connection'
    ? r.data.internet.available !== 'Yes' : r.data.internet.connections.some((c) => c.type === f.internetType)));
  if (f.deviceCategory) rows = rows.filter((r) => r.data.devices.some((d) => d.category === f.deviceCategory && (d.totalInstalled || d.installationPending)));
  if (f.deviceBrand) rows = rows.filter((r) => r.data.devices.some((d) => d.category === 'Smart TV' && String(d.make || '').trim() === f.deviceBrand && (d.totalInstalled || d.installationPending)));
  if (f.staff) rows = rows.filter((r) => {
    const { ictInstructorAvailable: i, computerTeacherAvailable: c } = r.derived;
    return /ICT Instructor Samagra Shiksha|Part Time Computer Instructor/i.test(f.staff) ? i === 'Yes' : /Computer Instructor Outsource|Computer Teacher/i.test(f.staff) ? c === 'Yes' : i === 'No' && c === 'No';
  });
  return { filters: f, rows };
}

const n = (v) => (Number.isInteger(v) ? v : 0);
const monthsAgo = (months) => { const d = new Date(); d.setMonth(d.getMonth() - months); return d.toISOString().slice(0, 10); };

function summarise(rows, deviceCategory) {
  const rep = rows.filter((r) => r.data);
  const k = {
    schools: rows.length, reported: rep.length,
    withLab: rep.filter((r) => r.data.lab.available === 'Yes').length,
    withoutLab: rep.filter((r) => r.data.lab.available === 'No').length,
    labInProgress: rep.filter((r) => r.data.lab.status === 'Establishment in Progress').length,
    labStatus: Object.fromEntries(ENUMS.labStatus.map((s) => [s, rep.filter((r) => r.data.lab.status === s).length])),
    computers: { total: 0, working: 0, notWorking: 0, underRepair: 0, unused: 0, desktop: 0, laptop: 0 },
    devices: {},
    internetConnected: rep.filter((r) => r.derived.internetConnected).length,
    internetByType: {}, internetByProvider: {},
    ictInstructor: rep.filter((r) => r.derived.ictInstructorAvailable === 'Yes').length,
    computerTeacher: rep.filter((r) => r.derived.computerTeacherAvailable === 'Yes').length,
    vacancies: 0,
    submission: Object.fromEntries(ENUMS.submissionStatus.map((s) => [s, rows.filter((r) => r.status === s).length])),
  };
  for (const cat of ENUMS.deviceCategory) k.devices[cat] = { installed: 0, working: 0, notWorking: 0, underRepair: 0, pending: 0, schools: 0 };
  for (const r of rep) {
    const c = r.data.computers;
    for (const f of Object.keys(k.computers)) k.computers[f] += n(c[f]);
    for (const d of r.data.devices) {
      if (!k.devices[d.category] || (deviceCategory && d.category !== deviceCategory)) continue;
      const t = k.devices[d.category];
      t.installed += n(d.totalInstalled); t.working += n(d.working); t.notWorking += n(d.notWorking);
      t.underRepair += n(d.underRepair); t.pending += n(d.installationPending); if (n(d.totalInstalled)) t.schools++;
    }
    // Distinct schools per connection type (a multi-connection school can appear under several types)
    const types = new Set(r.data.internet.available === 'Yes' ? r.data.internet.connections.map((x) => x.type).filter(Boolean) : ['No Connection']);
    for (const t of types) k.internetByType[t] = (k.internetByType[t] || 0) + 1;
    for (const p of new Set(r.data.internet.connections.map((x) => x.provider).filter(Boolean))) k.internetByProvider[p] = (k.internetByProvider[p] || 0) + 1;
    k.vacancies += r.data.staff.members.filter((m) => m.employmentStatus === 'Vacant').length;
  }
  k.computers.functionalityPct = k.computers.total ? Math.round((k.computers.working / k.computers.total) * 1000) / 10 : null;
  const approvedDates = rep.map((r) => r.sub?.approvedAt).filter(Boolean).map((d) => new Date(d).getTime());
  k.freshness = {
    lastApprovedAt: approvedDates.length ? new Date(Math.max(...approvedDates)) : null,
    approvedPct: rows.length ? Math.round((rep.length / rows.length) * 100) : 0,
    notVerified6: rows.filter((r) => !r.sub?.verifiedOn || r.sub.verifiedOn < monthsAgo(6)).length,
    notVerified12: rows.filter((r) => !r.sub?.verifiedOn || r.sub.verifiedOn < monthsAgo(12)).length,
  };
  return k;
}

function groupBy(rows, keyFn, deviceCategory) {
  const g = new Map();
  for (const r of rows) { const key = keyFn(r) || '(not mapped)'; if (!g.has(key)) g.set(key, []); g.get(key).push(r); }
  return [...g.entries()].map(([key, list]) => {
    const s = summarise(list, deviceCategory);
    return { key, schools: s.schools, reported: s.reported, approved: s.submission.Approved, withLab: s.withLab, withoutLab: s.withoutLab,
      computers: s.computers.total, working: s.computers.working, notWorking: s.computers.notWorking, underRepair: s.computers.underRepair,
      functionalityPct: s.computers.functionalityPct, internetConnected: s.internetConnected, ictInstructor: s.ictInstructor, computerTeacher: s.computerTeacher };
  });
}

async function pendingRepairs(user, schoolIds) {
  const scope = { school: { $in: schoolIds } };
  const [ins, comp] = await Promise.all([
    Inspection.find({ ...scope, status: { $in: ['Open', 'In Progress'] } }).populate('school', 'name udiseCode district block').sort({ inspectionDate: 1 }).lean(),
    Complaint.find({ ...scope, status: { $in: ['Pending', 'In Progress'] } }).populate('school', 'name udiseCode district block').populate('component', 'name').sort({ createdAt: 1 }).lean(),
  ]);
  const age = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400e3));
  return [
    ...ins.map((i) => ({ source: 'Inspection', ref: i.refNo, school: i.school, date: i.inspectionDate, ageDays: age(i.inspectionDate),
      category: i.issueCategory || '', device: i.deviceCategory || '', quantity: i.quantityAffected ?? '', issue: i.description || '',
      status: i.status, vendor: i.vendor || '', ticket: i.ticketNumber || '', action: i.actionTaken || '' })),
    ...comp.map((c) => ({ source: 'Complaint', ref: c.complaintId, school: c.school, date: c.createdAt.toISOString().slice(0, 10), ageDays: age(c.createdAt),
      category: c.component?.name || '', device: '', quantity: '', issue: c.description, status: c.status, vendor: '', ticket: c.systemNumber || '', action: c.remarks || '' })),
  ].sort((a, b) => b.ageDays - a.ageDays);
}

async function dashboard(user, filters) {
  const { filters: f, rows } = await dataset(user, filters);
  const k = summarise(rows, f.deviceCategory);
  const ids = rows.map((r) => r.school._id);
  const [openInspections, openComplaints] = await Promise.all([
    Inspection.countDocuments({ school: { $in: ids }, status: { $in: ['Open', 'In Progress'] } }),
    Complaint.countDocuments({ school: { $in: ids }, status: { $in: ['Pending', 'In Progress'] } }),
  ]);
  return {
    filters: f, kpis: k, pending: { inspections: openInspections, complaints: openComplaints },
    byDistrict: groupBy(rows, (r) => r.school.district, f.deviceCategory),
    byBlock: groupBy(rows, (r) => (r.school.district ? `${r.school.district} / ${r.school.block || '(no block)'}` : ''), f.deviceCategory),
    submissionByGeo: [...rows.reduce((g, r) => {
      const key = `${r.school.district || '(not mapped)'} / ${r.school.block || '(no block)'}`;
      const o = g.get(key) || Object.fromEntries([['key', key], ...ENUMS.submissionStatus.map((s) => [s, 0])]);
      o[r.status]++; g.set(key, o); return g;
    }, new Map()).values()],
  };
}

module.exports = { readFilters, dataset, summarise, groupBy, pendingRepairs, dashboard, monthsAgo, FILTER_KEYS };
