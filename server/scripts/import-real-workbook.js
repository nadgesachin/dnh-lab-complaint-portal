const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const mongoose = require('mongoose');
require('dotenv').config();
const School = require('../src/models/School');
const Submission = require('../src/models/Submission');
const Inspection = require('../src/models/Inspection');
const AuditLog = require('../src/models/AuditLog');

const file = process.argv[2];
const commit = process.argv.includes('--commit');
if (!file) throw new Error('Usage: node scripts/import-real-workbook.js <xlsx> [--commit]');
const text = (v) => {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.text !== undefined) return String(v.text).trim();
    if (Array.isArray(v.richText)) return v.richText.map((x) => x.text || '').join('').trim();
    if (v.result !== undefined) return text(v.result);
  }
  return String(v).trim();
};
const num = (v, fallback = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };
const yesNo = (v) => /^yes$/i.test(text(v)) ? 'Yes' : /^no$/i.test(text(v)) ? 'No' : '';
const category = (v) => { const s = text(v).toLowerCase(); if (s.includes('higher secondary')) return 'Higher Secondary'; if (s.includes('secondary')) return 'Secondary'; if (s.includes('upper primary')) return 'Upper Primary'; if (s.includes('primary')) return 'Primary'; return 'Other'; };
const management = (v) => /government|department of education|govt/i.test(text(v)) ? 'Government' : 'Other';
const status = (v) => ['Active', 'Merged', 'Closed', 'Upgraded', 'Downgraded'].includes(text(v)) ? text(v) : 'Active';
const labStatus = (v) => { const s = text(v).toLowerCase(); if (s.includes('non')) return 'Non-Functional'; if (s.includes('partial')) return 'Partially Functional'; if (s.includes('establish')) return 'Establishment in Progress'; if (s.includes('functional')) return 'Functional'; return 'Not Established'; };
const power = (v) => /ups/i.test(text(v)) ? ['UPS'] : /inverter/i.test(text(v)) ? ['Inverter'] : /generator/i.test(text(v)) ? ['Generator'] : ['None'];
const role = (v) => /computer/i.test(text(v)) ? 'Computer Teacher' : /instructor/i.test(text(v)) ? 'ICT Instructor' : 'Other';
const engagement = (v) => /regular/i.test(text(v)) ? 'Regular' : /outsource/i.test(text(v)) ? 'Outsourced' : /contract/i.test(text(v)) ? 'Contractual' : 'Other';
const date = (v) => v instanceof Date && !isNaN(v) ? v.toISOString().slice(0, 10) : (/^\d{4}-\d{2}-\d{2}$/.test(text(v)) ? text(v) : '');

function row(ws, i) { const vals = ws.getRow(i).values.slice(1); return vals; }
function byCode(rows) { const m = new Map(); for (const r of rows) { const code = text(r[0]).replace(/\s/g, ''); if (/^\d{11}$/.test(code)) m.set(code, r); } return m; }

(async () => {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
  const sheets = Object.fromEntries(wb.worksheets.map((w) => [w.name, w]));
  const masterRows = []; for (let i = 2; i <= sheets['School Master'].rowCount; i++) masterRows.push(row(sheets['School Master'], i));
  const labRows = []; for (let i = 2; i <= sheets['ICT Lab'].rowCount; i++) labRows.push(row(sheets['ICT Lab'], i));
  const computerRows = []; for (let i = 2; i <= sheets['Computer Summary'].rowCount; i++) computerRows.push(row(sheets['Computer Summary'], i));
  const internetRows = []; for (let i = 2; i <= sheets['Internet Connections'].rowCount; i++) internetRows.push(row(sheets['Internet Connections'], i));
  const staffRows = []; for (let i = 2; i <= sheets['Staff Details'].rowCount; i++) staffRows.push(row(sheets['Staff Details'], i));
  const masters = byCode(masterRows), labs = byCode(labRows), computers = byCode(computerRows), internets = byCode(internetRows);
  const staff = new Map(); for (const r of staffRows) { const code = text(r[0]).replace(/\s/g, ''); if (/^\d{11}$/.test(code)) { if (!staff.has(code)) staff.set(code, []); staff.get(code).push(r); } }
  const codes = [...masters.keys()];
  const docs = codes.map((code) => {
    const m = masters.get(code), l = labs.get(code) || [], c = computers.get(code) || [], n = internets.get(code) || [];
    const total = num(c[2]), tablet = num(c[5]), laptop = num(c[8]);
    const members = (staff.get(code) || []).filter((r) => text(r[3]) || text(r[4])).map((r) => ({ name: text(r[3]), role: role(r[4]), employmentStatus: text(r[2]).toLowerCase() === 'yes' ? 'In Position' : 'Vacant', engagementType: engagement(r[5]), mobile: text(r[6]), joiningDate: date(r[7]), classes: [], weeklyPeriods: null, remarks: '' }));
    return {
      school: { name: text(m[1]), udiseCode: code, district: text(m[2]), block: text(m[3]), village: text(m[6]), category: category(m[5]), management: management(m[4]), headName: text(m[8]), mobile: text(m[9]), email: text(m[10]).toLowerCase(), dataEntryName: '', dataEntryDesignation: '', dataEntryMobile: '', latitude: num(m[11], null), longitude: num(m[12], null) },
      lab: { available: yesNo(l[2]), status: labStatus(l[4]), approvalYear: text(l[5]), establishmentYear: text(l[6]), roomAvailable: yesNo(l[7]), electricity: '', powerBackup: power(l[8]), furniture: '', verificationDate: '', verifiedByName: '', verifiedByDesignation: '', remarks: '' },
      computers: { total, desktop: Math.max(0, total - tablet - laptop), laptop, working: num(c[3]), notWorking: num(c[4]), underRepair: 0, unused: 0, verificationDate: '', verifiedBy: '', remarks: text(c[11]) },
      devices: [],
      internet: { available: yesNo(n[2]), wifi: yesNo(n[8]), verifiedDate: '', connections: n[2] && text(n[3]) ? [{ type: text(n[3]).toLowerCase().includes('telephone') ? 'Telephone Line with Modem' : text(n[3]).toLowerCase().includes('broadband') ? 'Broadband' : text(n[3]).toLowerCase().includes('leased') ? 'Leased Line' : 'Other', typeOther: text(n[3]), provider: text(n[4]) || 'Not Known', providerOther: '', status: text(n[5]) || 'Not Applicable', count: num(n[6], 1), speedMbps: num(n[7], null), remarks: '' }] : [] },
      staff: { verifiedDate: '', members, remarks: '' },
      declaration: { name: '', designation: '', mobile: '', accepted: false }, remarks: text(m[14]),
    };
  });
  console.log(JSON.stringify({ schools: docs.length, labs: labs.size, computers: computers.size, internet: internets.size, staffSchools: staff.size, academicYear: '2026-27', commit }, null, 2));
  if (!commit) return;
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME, serverSelectionTimeoutMS: 15000 });
  const backupDir = path.join('/tmp', `dnh-ict-backup-${Date.now()}`); fs.mkdirSync(backupDir);
  for (const [name, Model] of [['schools', School], ['submissions', Submission], ['inspections', Inspection], ['audit', AuditLog]]) fs.writeFileSync(path.join(backupDir, `${name}.json`), JSON.stringify(await Model.find({}).lean(), null, 2));
  await Promise.all([School.deleteMany({}), Submission.deleteMany({}), Inspection.deleteMany({})]);
  const schoolDocs = docs.map((d) => ({ ...d.school, principalName: d.school.headName, contactNumber: d.school.mobile, isActive: !['Merged', 'Closed'].includes(status(masters.get(d.school.udiseCode)[7])) })).map((d) => { delete d.headName; delete d.mobile; return d; });
  const created = await School.insertMany(schoolDocs, { ordered: false });
  const byId = new Map(created.map((s) => [s.udiseCode, s._id]));
  await Submission.insertMany(docs.map((d) => ({ school: byId.get(d.school.udiseCode), academicYear: '2026-27', status: 'Draft', data: d, events: [] })), { ordered: false });
  console.log(JSON.stringify({ backupDir, schoolsInserted: created.length, submissionsInserted: docs.length }));
  await mongoose.disconnect();
})().catch((e) => { console.error(e.stack || e.message); process.exitCode = 1; });
