// Dashboard KPIs, reports (screen / Excel), template export and Excel import.
const router = require('express').Router();
const multer = require('multer');
const Setting = require('../models/Setting');
const { allow } = require('../middleware/auth');
const { asyncH, str } = require('../utils');
const { readFilters, dashboard, dataset } = require('../ict/analytics');
const { REPORTS } = require('../ict/reports');
const { reportWorkbook, templateWorkbook } = require('../ict/workbook');
const { importWorkbook } = require('../ict/importer');
const { audit } = require('../ict/audit');
const { sanitize } = require('../ict/spec');
const Submission = require('../models/Submission');
const { d2 } = require('../ict/reports');

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const READERS = ['admin', 'operator', 'viewer', 'auditor'];
const sendXlsx = (res, buf, name) => {
  res.setHeader('Content-Type', XLSX);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(Buffer.from(buf));
};
const stamp = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

router.get('/dashboard', allow(...READERS), asyncH(async (req, res) => {
  res.json(await dashboard(req.user, readFilters(req.query)));
}));

router.get('/catalog', allow(...READERS), (req, res) => {
  res.json(Object.entries(REPORTS).map(([key, r]) => ({ key, title: r.title })));
});

// Blank template (same layout as the department's workbook, with dropdowns)
router.get('/template', allow('admin', 'operator'), asyncH(async (req, res) => {
  sendXlsx(res, await templateWorkbook({}), 'ICT_Lab_School_Data_Collection_Template.xlsx');
}));

// Current data exported in the template layout (approved data, or latest working copy with ?source=current)
router.get('/template-export', allow(...READERS), asyncH(async (req, res) => {
  const f = readFilters(req.query);
  const { filters, rows } = await dataset(req.user, { ...f, schoolStatus: f.schoolStatus || 'all' });
  const current = req.query.source === 'current' && ['admin', 'operator'].includes(req.user.role);
  const subs = current ? Object.fromEntries((await Submission.find({ academicYear: filters.year, school: { $in: rows.map((r) => r.school._id) } }).select('school data').lean())
    .map((s) => [String(s.school), sanitize(s.data)])) : {};
  const sheets = { master: [], lab: [], computers: [], devices: [], internet: [], staff: [], inspections: [] };
  for (const r of rows) {
    const s = r.school, d = current ? subs[s._id] : r.data;
    const u = s.udiseCode || '';
    sheets.master.push([u, s.name, s.district, s.block, s.village || s.address, s.category, s.management, s.status, s.principalName, s.contactNumber, s.email,
      s.dataEntryName, s.dataEntryDesignation, s.dataEntryMobile, s.latitude ?? '', s.longitude ?? '', filters.year, r.status, d2(r.sub?.updatedAt), '']);
    if (!d) continue;
    const l = d.lab, c = d.computers;
    sheets.lab.push([u, l.available, l.status, l.approvalYear, l.establishmentYear, l.roomAvailable, l.electricity, l.powerBackup.join(', '), l.furniture,
      d2(l.verificationDate), l.verifiedByName, l.verifiedByDesignation, l.remarks]);
    sheets.computers.push([u, c.total, c.desktop, c.laptop, c.working, c.notWorking, c.underRepair, c.unused, d2(c.verificationDate), c.verifiedBy, c.remarks]);
    for (const x of d.devices) sheets.devices.push([u, x.category, x.totalInstalled, x.working, x.notWorking, x.underRepair, x.installationPending, x.make, x.model,
      x.installationYear, d2(x.warrantyEnd), x.touchWorking, x.opsWorking, d2(x.verificationDate), x.remarks]);
    const i = d.internet;
    if (i.available !== 'Yes' || !i.connections.length) sheets.internet.push([u, i.available || 'No', 'No Connection', '', 'Not Applicable', '', '', i.wifi, d2(i.verifiedDate), i.remarks]);
    else for (const x of i.connections) sheets.internet.push([u, 'Yes', x.type, x.provider, x.status, x.count, x.speedMbps, i.wifi, d2(i.verifiedDate), x.remarks]);
    for (const m of d.staff.members) sheets.staff.push([u, m.name, m.role, m.employmentStatus, m.engagementType, m.mobile, d2(m.joiningDate), m.classes.join(', '),
      m.weeklyPeriods, d2(d.staff.verifiedDate), m.remarks]);
  }
  for (const k of Object.keys(sheets)) sheets[k] = sheets[k].map((row) => row.map((v) => (v === null || v === undefined ? '' : v)));
  await audit(req, { action: 'export', entity: 'Report', entityId: 'template-export', summary: `Exported ${rows.length} schools in template format (${current ? 'current' : 'approved'} data, ${filters.year})` });
  sendXlsx(res, await templateWorkbook(sheets), `ICT_Lab_Data_${filters.year}_${current ? 'current' : 'approved'}_${stamp()}.xlsx`);
}));

const xlsxUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => (/\.xlsx$/i.test(file.originalname) ? cb(null, true) : cb(Object.assign(new Error('Please upload the .xlsx template file'), { status: 400 }))),
});

router.post('/import', allow('admin', 'operator'), xlsxUpload.single('file'), asyncH(async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'Please choose the filled Excel template (.xlsx)' });
  // .xlsx is a zip file: check the signature, not just the name
  if (req.file.buffer.subarray(0, 2).toString() !== 'PK') return res.status(400).json({ message: 'This is not a valid .xlsx file' });
  const y = str(req.body.year);
  const year = /^\d{4}-\d{2}$/.test(y) ? y : await Setting.academicYear();
  try {
    res.json(await importWorkbook(req, req.file.buffer, { year, submit: req.body.submit === 'true' }));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ message: e.message });
    if (/zip|end of central directory|corrupt/i.test(e.message)) return res.status(400).json({ message: 'Could not read the Excel file. Save it again as .xlsx and retry.' });
    throw e;
  }
}));

router.get('/:key', allow(...READERS), asyncH(async (req, res) => {
  const def = REPORTS[req.params.key];
  if (!def) return res.status(404).json({ message: 'Report not found' });
  const f = readFilters(req.query);
  const out = await def.build(req.user, f, req.query);
  const title = out.title || def.title;
  const year = f.year || (await Setting.academicYear());
  if (req.query.format === 'xlsx') {
    await audit(req, { action: 'export', entity: 'Report', entityId: req.params.key, summary: `Exported "${title}" (${out.rows.length} rows)`, reason: JSON.stringify({ ...f, year }) });
    const buf = await reportWorkbook({ title, columns: out.columns, rows: out.rows, filters: { 'Academic year': year, ...Object.fromEntries(Object.entries(f).filter(([k, v]) => v && k !== 'year')) }, generatedBy: `${req.user.name} (${req.user.role})` });
    return sendXlsx(res, buf, `${req.params.key}_${year}_${stamp()}.xlsx`);
  }
  if (req.query.print === '1') await audit(req, { action: 'export', entity: 'Report', entityId: req.params.key, summary: `Printed / saved PDF "${title}" (${out.rows.length} rows)` });
  res.json({ key: req.params.key, title, year, columns: out.columns, rows: out.rows });
}));

module.exports = router;
