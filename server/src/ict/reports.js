// Report definitions: each returns { title, columns, rows } from the same filtered dataset as the dashboard.
const Inspection = require('../models/Inspection');
const { dataset, groupBy, pendingRepairs, monthsAgo } = require('./analytics');
const { ENUMS } = require('./spec');
const { str } = require('../utils');

const SCHOOL_COLS = [
  { key: 'udise', header: 'UDISE+ Code', width: 14 }, { key: 'name', header: 'School Name', width: 40 },
  { key: 'district', header: 'District', width: 10 }, { key: 'block', header: 'Block', width: 16 },
];
const schoolCells = (s) => ({ udise: s?.udiseCode || '', name: s?.name || '', district: s?.district || '', block: s?.block || '' });
const d2 = (d) => (d ? (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('-') : new Date(d).toLocaleDateString('en-GB').replace(/\//g, '-')) : '');

const GEO_COLS = (label) => [
  { key: 'key', header: label, width: 26 }, { key: 'schools', header: 'Active Schools' }, { key: 'approved', header: 'Approved Submissions' },
  { key: 'withLab', header: 'With ICT Lab' }, { key: 'withoutLab', header: 'Without ICT Lab' }, { key: 'computers', header: 'Total Computers' },
  { key: 'working', header: 'Working' }, { key: 'notWorking', header: 'Not Working' }, { key: 'underRepair', header: 'Under Repair' },
  { key: 'functionalityPct', header: 'Functionality %' }, { key: 'internetConnected', header: 'Internet Connected' },
  { key: 'ictInstructor', header: 'With ICT Instructor' }, { key: 'computerTeacher', header: 'With Computer Teacher' },
];

const REPORTS = {
  'school-summary': {
    title: 'School-wise ICT Summary',
    async build(user, f) {
      const { rows } = await dataset(user, f);
      return {
        columns: [...SCHOOL_COLS, { key: 'category', header: 'Category' }, { key: 'status', header: 'Submission Status' },
          { key: 'lab', header: 'ICT Lab' }, { key: 'labStatus', header: 'Lab Status', width: 22 }, { key: 'computers', header: 'Total Computers' },
          { key: 'working', header: 'Working' }, { key: 'notWorking', header: 'Not Working' }, { key: 'underRepair', header: 'Under Repair' },
          { key: 'unused', header: 'Unused' }, { key: 'pct', header: 'Functionality %' }, { key: 'smartTv', header: 'Smart TV (installed)' },
          { key: 'ifp', header: 'IFP (installed)' }, { key: 'internet', header: 'Internet Connected' }, { key: 'types', header: 'Connection Types', width: 24 },
          { key: 'ict', header: 'ICT Instructor' }, { key: 'ct', header: 'Computer Teacher' }, { key: 'verified', header: 'Last Verified' }],
        rows: rows.map((r) => {
          const d = r.data, c = d?.computers, dev = (cat) => d?.devices.find((x) => x.category === cat)?.totalInstalled ?? (d ? 0 : '');
          return { ...schoolCells(r.school), category: r.school.category || '', status: r.status, lab: d?.lab.available || '', labStatus: d?.lab.status || '',
            computers: c?.total ?? '', working: c?.working ?? '', notWorking: c?.notWorking ?? '', underRepair: c?.underRepair ?? '', unused: c?.unused ?? '',
            pct: c?.total ? Math.round((c.working / c.total) * 1000) / 10 : '', smartTv: dev('Smart TV'), ifp: dev('Interactive Flat Panel'),
            internet: d ? (r.derived.internetConnected ? 'Yes' : 'No') : '', types: d ? d.internet.connections.map((x) => x.type).join(', ') : '',
            ict: r.derived?.ictInstructorAvailable || '', ct: r.derived?.computerTeacherAvailable || '', verified: d2(r.sub?.verifiedOn) };
        }),
      };
    },
  },
  'computers': {
    title: 'Computer Inventory & Functionality',
    async build(user, f) {
      const { rows } = await dataset(user, f);
      return {
        columns: [...SCHOOL_COLS, { key: 'total', header: 'Total' }, { key: 'desktop', header: 'Desktop' }, { key: 'laptop', header: 'Laptop' },
          { key: 'working', header: 'Working' }, { key: 'notWorking', header: 'Not Working' }, { key: 'underRepair', header: 'Under Repair' },
          { key: 'unused', header: 'Unused / Stored' }, { key: 'pct', header: 'Functionality %' }, { key: 'date', header: 'Verification Date' }, { key: 'by', header: 'Verified By' }],
        rows: rows.filter((r) => r.data).map((r) => {
          const c = r.data.computers;
          return { ...schoolCells(r.school), ...c, pct: c.total ? Math.round((c.working / c.total) * 1000) / 10 : '', date: d2(c.verificationDate), by: c.verifiedBy };
        }),
      };
    },
  },
  'devices': {
    title: 'Smart TV / Interactive Panel / Projector',
    async build(user, f) {
      const { rows } = await dataset(user, f);
      const out = [];
      for (const r of rows.filter((x) => x.data)) for (const d of r.data.devices) {
        if (f.deviceCategory && d.category !== f.deviceCategory) continue;
        out.push({ ...schoolCells(r.school), ...d, warrantyEnd: d2(d.warrantyEnd), verificationDate: d2(d.verificationDate) });
      }
      return {
        columns: [...SCHOOL_COLS, { key: 'category', header: 'Device Category', width: 20 }, { key: 'totalInstalled', header: 'Installed' },
          { key: 'working', header: 'Working' }, { key: 'notWorking', header: 'Not Working' }, { key: 'underRepair', header: 'Under Repair' },
          { key: 'installationPending', header: 'Installation Pending' }, { key: 'make', header: 'Make / Brand' }, { key: 'model', header: 'Model' },
          { key: 'installationYear', header: 'Installation Year' }, { key: 'warrantyEnd', header: 'Warranty End' }, { key: 'touchWorking', header: 'Touch Working' },
          { key: 'opsWorking', header: 'OPS Working' }, { key: 'verificationDate', header: 'Verified On' }],
        rows: out,
      };
    },
  },
  'internet': {
    title: 'Internet Connectivity',
    async build(user, f) {
      const { rows } = await dataset(user, f);
      const out = [];
      for (const r of rows.filter((x) => x.data)) {
        const i = r.data.internet;
        if (i.available !== 'Yes' || !i.connections.length) out.push({ ...schoolCells(r.school), available: i.available || '', type: 'No Connection', wifi: i.wifi, verified: d2(i.verifiedDate) });
        else for (const c of i.connections) out.push({ ...schoolCells(r.school), available: 'Yes', type: c.type === 'Other' && c.typeOther ? `Other (${c.typeOther})` : c.type,
          provider: c.provider === 'Other' && c.providerOther ? `Other (${c.providerOther})` : c.provider, status: c.status, count: c.count ?? '', speed: c.speedMbps ?? '', wifi: i.wifi, verified: d2(i.verifiedDate) });
      }
      return {
        columns: [...SCHOOL_COLS, { key: 'available', header: 'Internet Available' }, { key: 'type', header: 'Connection Type', width: 22 },
          { key: 'provider', header: 'Provider' }, { key: 'status', header: 'Status' }, { key: 'count', header: 'No. of Connections' },
          { key: 'speed', header: 'Speed (Mbps)' }, { key: 'wifi', header: 'Wi-Fi' }, { key: 'verified', header: 'Last Verified' }],
        rows: out,
      };
    },
  },
  'staff': {
    title: 'ICT Instructor / Computer Teacher',
    async build(user, f) {
      const { rows } = await dataset(user, f);
      const out = [];
      for (const r of rows.filter((x) => x.data)) {
        if (!r.data.staff.members.length) out.push({ ...schoolCells(r.school), name: '(no staff recorded)', ict: r.derived.ictInstructorAvailable, ct: r.derived.computerTeacherAvailable });
        for (const m of r.data.staff.members) out.push({ ...schoolCells(r.school), ...m, classes: m.classes.join(', '), joiningDate: d2(m.joiningDate),
          ict: r.derived.ictInstructorAvailable, ct: r.derived.computerTeacherAvailable });
      }
      return {
        columns: [...SCHOOL_COLS, { key: 'name', header: 'Staff Name', width: 24 }, { key: 'role', header: 'Role', width: 16 },
          { key: 'employmentStatus', header: 'Employment Status' }, { key: 'engagementType', header: 'Engagement' }, { key: 'mobile', header: 'Mobile' },
          { key: 'joiningDate', header: 'Joining Date' }, { key: 'classes', header: 'Classes' }, { key: 'weeklyPeriods', header: 'Weekly Periods' },
          { key: 'ict', header: 'School has ICT Instructor' }, { key: 'ct', header: 'School has Computer Teacher' }],
        rows: out,
      };
    },
  },
  'submission-status': {
    title: 'Data Submission Status',
    async build(user, f) {
      const { rows } = await dataset(user, f);
      return {
        columns: [...SCHOOL_COLS, { key: 'status', header: 'Status' }, { key: 'updated', header: 'Last Saved' }, { key: 'submitted', header: 'Submitted On' },
          { key: 'approved', header: 'Approved On' }, { key: 'verified', header: 'Last Physical Verification' }],
        rows: rows.map((r) => ({ ...schoolCells(r.school), status: r.status, updated: d2(r.sub?.updatedAt), submitted: d2(r.sub?.submittedAt),
          approved: d2(r.sub?.approvedAt), verified: d2(r.sub?.verifiedOn) })),
      };
    },
  },
  'not-verified': {
    title: 'Schools Not Verified Recently',
    async build(user, f, q) {
      const months = [3, 6, 12, 24].includes(Number(q.months)) ? Number(q.months) : 6;
      const cutoff = monthsAgo(months);
      const { rows } = await dataset(user, f);
      return {
        title: `Schools Not Verified in the Last ${months} Months`,
        columns: [...SCHOOL_COLS, { key: 'status', header: 'Submission Status' }, { key: 'verified', header: 'Last Physical Verification' }, { key: 'age', header: 'Days Since Verification' }],
        rows: rows.filter((r) => !r.sub?.verifiedOn || r.sub.verifiedOn < cutoff).map((r) => ({ ...schoolCells(r.school), status: r.status,
          verified: r.sub?.verifiedOn ? d2(r.sub.verifiedOn) : 'Never', age: r.sub?.verifiedOn ? Math.floor((Date.now() - new Date(r.sub.verifiedOn).getTime()) / 86400e3) : '' })),
      };
    },
  },
  'pending-repairs': {
    title: 'Pending Repairs (open issues and complaints)',
    async build(user, f) {
      const { rows } = await dataset(user, { ...f, schoolStatus: f.schoolStatus || 'all' });
      const list = await pendingRepairs(user, rows.map((r) => r.school._id));
      return {
        columns: [{ key: 'source', header: 'Source' }, { key: 'ref', header: 'Reference', width: 16 }, ...SCHOOL_COLS, { key: 'date', header: 'Reported On' },
          { key: 'ageDays', header: 'Age (days)' }, { key: 'category', header: 'Category / Component', width: 20 }, { key: 'device', header: 'Device' },
          { key: 'quantity', header: 'Qty' }, { key: 'issue', header: 'Issue', width: 40 }, { key: 'status', header: 'Status' },
          { key: 'vendor', header: 'Vendor / Agency' }, { key: 'ticket', header: 'Ticket / Asset No.' }, { key: 'action', header: 'Action / Remarks', width: 30 }],
        rows: list.map((x) => ({ ...x, ...schoolCells(x.school), date: d2(x.date) })),
      };
    },
  },
  'inspections': {
    title: 'Inspections & Repairs',
    async build(user, f, q) {
      const { rows } = await dataset(user, { ...f, schoolStatus: f.schoolStatus || 'all' });
      const filter = { school: { $in: rows.map((r) => r.school._id) } };
      if (ENUMS.issueStatus.includes(str(q.status))) filter.status = str(q.status);
      if (/^\d{4}-\d{2}-\d{2}$/.test(str(q.from)) || /^\d{4}-\d{2}-\d{2}$/.test(str(q.to)))
        filter.inspectionDate = { ...(str(q.from) && { $gte: str(q.from) }), ...(str(q.to) && { $lte: str(q.to) }) };
      const list = await Inspection.find(filter).populate('school', 'name udiseCode district block').sort({ inspectionDate: -1 }).lean();
      return {
        columns: [{ key: 'refNo', header: 'Reference', width: 16 }, ...SCHOOL_COLS, { key: 'date', header: 'Inspection Date' }, { key: 'inspectedBy', header: 'Inspected By', width: 22 },
          { key: 'issueCategory', header: 'Issue Category' }, { key: 'deviceCategory', header: 'Device' }, { key: 'quantityAffected', header: 'Qty' },
          { key: 'description', header: 'Issue Description', width: 40 }, { key: 'ticketNumber', header: 'Ticket No.' }, { key: 'actionTaken', header: 'Action Taken', width: 30 },
          { key: 'status', header: 'Status' }, { key: 'vendor', header: 'Vendor / Agency' }, { key: 'resolution', header: 'Resolution Date' }, { key: 'evidence', header: 'Evidence Files' }],
        rows: list.map((i) => ({ ...i, ...schoolCells(i.school), date: d2(i.inspectionDate), resolution: d2(i.resolutionDate), evidence: i.evidence.length })),
      };
    },
  },
  'district-summary': {
    title: 'District-wise Summary',
    async build(user, f) {
      const { rows } = await dataset(user, f);
      return { columns: GEO_COLS('District'), rows: groupBy(rows, (r) => r.school.district, f.deviceCategory) };
    },
  },
  'block-summary': {
    title: 'Block-wise Summary',
    async build(user, f) {
      const { rows } = await dataset(user, f);
      return { columns: GEO_COLS('District / Block'), rows: groupBy(rows, (r) => (r.school.district ? `${r.school.district} / ${r.school.block || '(no block)'}` : ''), f.deviceCategory) };
    },
  },
};

module.exports = { REPORTS, d2 };
