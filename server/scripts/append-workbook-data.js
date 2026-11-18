const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const mongoose = require('mongoose');
require('dotenv').config();
const School = require('../src/models/School');
const Submission = require('../src/models/Submission');

const file = process.argv[2];
const text = (v) => { if (v == null) return ''; if (typeof v === 'object') return text(v.result ?? v.text ?? (Array.isArray(v.richText) ? v.richText.map((x) => x.text || '').join('') : '')); return String(v).trim(); };
const num = (v, fallback = null) => { const n = Number(text(v)); return Number.isFinite(n) ? n : fallback; };
const yesNo = (v) => /^yes$/i.test(text(v)) ? 'Yes' : /^no$/i.test(text(v)) ? 'No' : '';
const category = (v) => ({ 'Primary with Upper Primary': 'Primary with Upper Primary', 'Secondary with Higher Secondary': 'Secondary with Higher Secondary', 'Secondary Only': 'Secondary Only', 'Pr. Up Pr. and Secondary Only': 'Pr. Up Pr. and Secondary Only', 'Upper Primary only': 'Upper Primary only', 'Upper Pr. and Secondary': 'Upper Pr. and Secondary', Primary: 'Primary' }[text(v)] || 'Primary');
const conn = (v) => ({ '3-Telephone line with modem': '3-Telephone line with modem', '1-Broadband/Leased Line': '1-Broadband/Leased Line', '5-Any Other type of connection': '5-Any Other type of connection', '2-USB Modem/dongle/Portable Hotspot': '2-USB Modem/dongle/Portable Hotspot', '4-Mobile phone Internet': '4-Mobile phone Internet' }[text(v)] || '5-Any Other type of connection');
const role = (v) => /ICT Instructor Samagra/i.test(text(v)) ? 'ICT Instructor Samagra Shiksha' : /Computer Instructor Outsource/i.test(text(v)) ? 'Computer Instructor Outsource' : /Part Time/i.test(text(v)) ? 'Part Time Computer Instructor' : 'Computer Teacher';
const engagement = (v) => /guest|part time/i.test(text(v)) ? 'Guest faculty / Part Time' : /regular/i.test(text(v)) ? 'Regular' : 'Contractual';
const rows = (ws) => { const out = []; for (let i = 2; i <= ws.rowCount; i++) out.push(ws.getRow(i).values.slice(1)); return out; };
const keyed = (rs) => new Map(rs.map((r) => [text(r[0]).replace(/\s/g, ''), r]).filter(([k]) => /^\d{11}$/.test(k)));

(async () => {
  if (!file) throw new Error('Usage: node scripts/append-workbook-data.js <xlsx>');
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
  const master = keyed(rows(wb.getWorksheet('School Master'))), lab = keyed(rows(wb.getWorksheet('ICT Lab'))), computers = keyed(rows(wb.getWorksheet('Computer Summary'))), internet = keyed(rows(wb.getWorksheet('Internet Connections')));
  const staffRows = rows(wb.getWorksheet('Staff Details')); const staff = new Map(); for (const r of staffRows) { const k = text(r[0]).replace(/\s/g, ''); if (/^\d{11}$/.test(k)) (staff.get(k) || staff.set(k, []).get(k)).push(r); }
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME, serverSelectionTimeoutMS: 15000 });
  const backupDir = path.join('/tmp', `dnh-workbook-append-backup-${Date.now()}`); fs.mkdirSync(backupDir);
  for (const [name, Model] of [['schools', School], ['submissions', Submission]]) fs.writeFileSync(path.join(backupDir, `${name}.json`), JSON.stringify(await Model.find({}).lean(), null, 2), { mode: 0o600 });
  let schools = 0, submissions = 0;
  for (const [code, m] of master) {
    const s = await School.findOneAndUpdate({ udiseCode: code }, { $set: { name: text(m[1]), udiseCode: code, district: text(m[2]), block: text(m[3]), village: text(m[6]), category: category(m[5]), management: 'Department of Education', status: text(m[7]) === 'Merged' ? 'Merged' : 'Active', principalName: text(m[8]), contactNumber: text(m[9]), email: text(m[10]).toLowerCase(), latitude: num(m[11]), longitude: num(m[12]), isActive: text(m[7]) !== 'Merged' } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    schools++;
    const l = lab.get(code) || [], c = computers.get(code) || [], n = internet.get(code) || [];
    const members = (staff.get(code) || []).filter((r) => text(r[3]) || text(r[4])).map((r) => ({ name: text(r[3]), role: role(r[4]), employmentStatus: text(r[2]).toLowerCase() === 'yes' ? 'In Position' : 'Vacant', engagementType: engagement(r[5]), mobile: text(r[6]), joiningDate: '', classes: [], weeklyPeriods: null, remarks: '' }));
    const total = num(c[2], 0), tablet = num(c[5], 0), laptop = num(c[8], 0);
    const data = { school: { udiseCode: code, district: text(m[2]), block: text(m[3]), village: text(m[6]), category: category(m[5]), management: 'Department of Education', headName: text(m[8]), mobile: text(m[9]), email: text(m[10]).toLowerCase(), dataEntryName: '', dataEntryDesignation: '', dataEntryMobile: '', latitude: num(m[11]), longitude: num(m[12]) }, lab: { available: yesNo(l[2]), status: text(l[4]) === 'NA' ? 'NA' : text(l[4]) || 'Functional', approvalYear: text(l[5]), establishmentYear: text(l[6]), roomAvailable: yesNo(l[7]), electricity: '', powerBackup: ['None'], furniture: '', verificationDate: '', verifiedByName: '', verifiedByDesignation: '', remarks: '' }, computers: { total, desktop: Math.max(0, total - tablet - laptop), laptop, working: num(c[3], 0), notWorking: num(c[4], 0), underRepair: 0, unused: 0, verificationDate: '', verifiedBy: '', remarks: text(c[11]) }, devices: [], internet: { available: yesNo(n[2]), wifi: yesNo(n[8]), verifiedDate: '', connections: n[2] && text(n[3]) ? [{ type: conn(n[3]), typeOther: '', provider: text(n[4]) || 'Not Known', providerOther: '', status: text(n[5]) || 'Not Applicable', count: num(n[6], 1), speedMbps: num(n[7]), remarks: '' }] : [], remarks: '' }, staff: { verifiedDate: '', members, remarks: '' }, declaration: { name: '', designation: '', mobile: '', accepted: false }, remarks: text(m[14]) };
    await Submission.findOneAndUpdate({ school: s._id, academicYear: '2026-27' }, { $set: { data, status: 'Draft' }, $setOnInsert: { school: s._id, academicYear: '2026-27', events: [] } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    submissions++;
  }
  console.log(JSON.stringify({ backupDir, workbookSchools: master.size, schools, submissions })); await mongoose.disconnect();
})().catch((e) => { console.error(e.stack || e.message); process.exitCode = 1; });
