// ICT Lab data definitions: dropdown values, sanitising and the validation rules from the
// "ICT Lab Management & Monitoring System" requirement document (sections 6 and 8).
// One place for the rules so the API, Excel import and reports always agree.

const ENUMS = {
  district: ['Diu', 'DAMAN', 'DNH'],
  category: ['Primary with Upper Primary', 'Secondary with Higher Secondary', 'Secondary Only', 'Pr. Up Pr. and Secondary Only', 'Upper Primary only', 'Upper Pr. and Secondary', 'Primary'],
  management: ['Department of Education'],
  schoolStatus: ['Active', 'Merged'],
  yesNo: ['Yes', 'No'],
  scheme: ['Under Samagra Shiksha', 'Department of Education', 'District Panchayat', 'NGO'],
  labStatus: ['Functional', 'Establishment in Progress', 'NA'],
  approvalYear: ['2005-2018', '2016-2017', '2018-2019', '2020-2021', '2021-2022', '2022-2023', '2023-2024', '2024-2025', '2025-2026', '0'],
  electricity: ['Available', 'Not Available', 'Intermittent'],
  powerBackup: ['UPS', 'Inverter', 'Generator', 'None', 'Other'],
  furniture: ['Adequate', 'Inadequate', 'Not Available'],
  deviceCategory: ['Smart TV', 'Interactive Flat Panel'],
  yesNoNA: ['Yes', 'No', 'Not Applicable'],
  connectionType: ['3-Telephone line with modem', '1-Broadband/Leased Line', '5-Any Other type of connection', '2-USB Modem/dongle/Portable Hotspot', '4-Mobile phone Internet'],
  isp: ['BSNL', 'Jio', 'Airtel', 'Other', 'Not Known'],
  connectionStatus: ['Working', 'Not Working', 'Intermittent', 'Temporarily Disconnected', 'Not Applicable'],
  staffRole: ['ICT Instructor Samagra Shiksha', 'Computer Instructor Outsource', 'Part Time Computer Instructor', 'Computer Teacher'],
  employmentStatus: ['In Position', 'Vacant', 'On Leave', 'Resigned', 'Contract Ended', 'Other'],
  engagementType: ['Contractual', 'Guest faculty / Part Time', 'Regular'],
  classes: ['I-V', 'VI-VIII', 'IX-X', 'XI-XII', 'Multiple', 'Other'],
  issueCategory: ['Computer', 'Smart TV / IFP', 'Internet', 'Power', 'Network', 'Furniture', 'Other'],
  inspDeviceCategory: ['Computer', 'Smart TV', 'Interactive Flat Panel', 'Projector', 'Other'],
  issueStatus: ['Open', 'In Progress', 'Resolved', 'Closed', 'Not Applicable'],
  submissionStatus: ['Not Started', 'Draft', 'Submitted', 'Returned', 'Approved'],
};

// Schools in these states count as "active" in UT totals (Merged / Closed do not).
const ACTIVE_STATUSES = ['Active', 'Upgraded', 'Downgraded'];
// Older records/clients use "Closed"; still accepted by the API and the model, but not offered in dropdowns.
const LEGACY_SCHOOL_STATUSES = ['Closed'];
const SCHOOL_STATUSES = [...ENUMS.schoolStatus, ...LEGACY_SCHOOL_STATUSES];
// "Other" connection types that need a description
const OTHER_CONNECTION = (t) => t === 'Other' || /any other/i.test(t || '');
// A staff member counts as "available" only while actually in position.
const STAFF_ACTIVE = ['In Position', 'On Leave'];
const INTERNET_CONNECTED = ['Working', 'Intermittent'];

/* ---------- primitive cleaners (never throw; invalid -> undefined so validation can report it) ---------- */
const text = (v, max = 200) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const longText = (v, max = 1000) => (v == null ? '' : String(v).trim().slice(0, max));
const oneOf = (list) => (v) => { const s = text(v); const hit = list.find((x) => x.toLowerCase() === s.toLowerCase()); return hit || (s ? s : ''); };
const int = (v) => {
  if (v === '' || v == null) return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  return Number.isFinite(n) ? n : NaN; // NaN is reported by validation as "must be a whole number"
};
const num = (v) => { if (v === '' || v == null) return null; const n = Number(v); return Number.isFinite(n) ? n : NaN; };
// Dates are stored as YYYY-MM-DD. Accepts YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY and Date objects (Excel).
const date = (v) => {
  if (v == null || v === '') return '';
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s; // invalid -> validation reports it
};
const bool = (v) => v === true || v === 'true' || v === 'Yes' || v === 1;
const multi = (list) => (v) => {
  const arr = Array.isArray(v) ? v : String(v || '').split(/[,;/]/);
  return [...new Set(arr.map((x) => oneOf(list)(x)).filter(Boolean))];
};
const yearOr = (word) => (v) => { const s = text(v, 20); if (!s) return ''; if (s.toLowerCase() === word.toLowerCase()) return word; return s; };

const isValidDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
};
// "today" in India, so a date entered on the evening of the 5th is not "in the future" on a UTC server
const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const MOBILE = /^[6-9]\d{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UDISE = /^\d{11}$/;

/* ---------- sanitise a whole submission payload into the canonical shape ---------- */
function sanitize(input = {}) {
  const s = input.school || {}, l = input.lab || {}, c = input.computers || {}, i = input.internet || {}, st = input.staff || {}, d = input.declaration || {};
  const rows = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
  return {
    school: {
      udiseCode: text(s.udiseCode, 20), district: oneOf(ENUMS.district)(s.district), block: text(s.block, 100),
      village: text(s.village, 150), category: oneOf(ENUMS.category)(s.category), management: oneOf(ENUMS.management)(s.management),
      headName: text(s.headName, 100), mobile: text(s.mobile, 15), email: text(s.email, 120).toLowerCase(),
      dataEntryName: text(s.dataEntryName, 100), dataEntryDesignation: text(s.dataEntryDesignation, 100), dataEntryMobile: text(s.dataEntryMobile, 15),
      latitude: num(s.latitude), longitude: num(s.longitude),
    },
    lab: {
      available: oneOf(ENUMS.yesNo)(l.available), scheme: oneOf(ENUMS.scheme)(l.scheme), status: oneOf(ENUMS.labStatus)(l.status),
      approvalYear: yearOr('Not Known')(l.approvalYear), establishmentYear: yearOr('Not Established')(l.establishmentYear),
      roomAvailable: oneOf(ENUMS.yesNo)(l.roomAvailable), upsCount: int(l.upsCount), electricity: oneOf(ENUMS.electricity)(l.electricity),
      powerBackup: multi(ENUMS.powerBackup)(l.powerBackup), furniture: oneOf(ENUMS.furniture)(l.furniture),
      verificationDate: date(l.verificationDate), verifiedByName: text(l.verifiedByName, 100), verifiedByDesignation: text(l.verifiedByDesignation, 100),
      remarks: longText(l.remarks, 500),
    },
    computers: {
      total: int(c.total), desktop: int(c.desktop), working: int(c.working), notWorking: int(c.notWorking),
      tablet: int(c.tablet), tabletWorking: int(c.tabletWorking), tabletNotWorking: int(c.tabletNotWorking),
      laptop: int(c.laptop), laptopWorking: int(c.laptopWorking), laptopNotWorking: int(c.laptopNotWorking),
      underRepair: int(c.underRepair), unused: int(c.unused), verificationDate: date(c.verificationDate), verifiedBy: text(c.verifiedBy, 100),
      remarks: longText(c.remarks, 500),
    },
    devices: rows(input.devices, 10).map((x = {}) => ({
      category: oneOf(ENUMS.deviceCategory)(x.category), totalInstalled: int(x.totalInstalled), working: int(x.working),
      notWorking: int(x.notWorking), underRepair: int(x.underRepair), installationPending: int(x.installationPending),
      make: text(x.make, 100), model: text(x.model, 100), installationYear: text(x.installationYear, 4), warrantyEnd: date(x.warrantyEnd),
      touchWorking: oneOf(ENUMS.yesNoNA)(x.touchWorking), opsWorking: oneOf(ENUMS.yesNoNA)(x.opsWorking),
      verificationDate: date(x.verificationDate), remarks: longText(x.remarks, 300),
    })),
    internet: {
      available: oneOf(ENUMS.yesNo)(i.available), wifi: oneOf(ENUMS.yesNo)(i.wifi), verifiedDate: date(i.verifiedDate),
      connections: rows(i.connections, 10).map((x = {}) => ({
        type: oneOf(ENUMS.connectionType)(x.type), typeOther: text(x.typeOther, 100), provider: oneOf(ENUMS.isp)(x.provider),
        providerOther: text(x.providerOther, 100), status: oneOf(ENUMS.connectionStatus)(x.status), count: int(x.count),
        speedMbps: num(x.speedMbps), remarks: longText(x.remarks, 300),
      })),
      remarks: longText(i.remarks, 500),
    },
    staff: {
      verifiedDate: date(st.verifiedDate),
      members: rows(st.members, 30).map((x = {}) => ({
        name: text(x.name, 100), role: oneOf(ENUMS.staffRole)(x.role), employmentStatus: oneOf(ENUMS.employmentStatus)(x.employmentStatus),
        engagementType: oneOf(ENUMS.engagementType)(x.engagementType), mobile: text(x.mobile, 15), joiningDate: date(x.joiningDate),
        classes: multi(ENUMS.classes)(x.classes), weeklyPeriods: int(x.weeklyPeriods), remarks: longText(x.remarks, 300),
      })),
      remarks: longText(st.remarks, 500),
    },
    declaration: {
      name: text(d.name, 100), designation: text(d.designation, 100), mobile: text(d.mobile, 15), accepted: bool(d.accepted),
    },
    remarks: longText(input.remarks, 1000),
  };
}

/* ---------- derived, school-level indicators ---------- */
function derive(data) {
  const m = data?.staff?.members || [];
  const has = (role) => m.some((x) => {
    const isInstructor = role === 'ICT Instructor' && /ICT Instructor Samagra Shiksha|Part Time Computer Instructor/i.test(x.role || '');
    const isTeacher = role === 'Computer Teacher' && /Computer Instructor Outsource|Computer Teacher/i.test(x.role || '');
    return (isInstructor || isTeacher) && STAFF_ACTIVE.includes(x.employmentStatus) && x.name;
  });
  return {
    ictInstructorAvailable: has('ICT Instructor') ? 'Yes' : 'No',
    computerTeacherAvailable: has('Computer Teacher') ? 'Yes' : 'No',
    internetConnected: data?.internet?.available === 'Yes' && (data.internet.connections || []).some((c) => INTERNET_CONNECTED.includes(c.status)),
  };
}

/* ---------- full validation (run on Submit / Approve). Returns [{ section, field, message }] ---------- */
function validate(data, { blocks = [], today = todayIST() } = {}) {
  const errs = [];
  const add = (section, field, message) => errs.push({ section, field, message });
  const req = (section, field, v, label) => { if (v === '' || v == null || (Array.isArray(v) && !v.length)) add(section, field, `${label} is required`); };
  const oneOfErr = (section, field, v, list, label) => { if (v && !list.includes(v)) add(section, field, `${label}: "${v}" is not an allowed value`); };
  const count = (section, field, v, label, required = true) => {
    if (v == null) { if (required) add(section, field, `${label} is required`); return; }
    if (!Number.isInteger(v) || v < 0) add(section, field, `${label} must be a whole number (0 or more)`);
  };
  const dateErr = (section, field, v, label, { required = false, future = false } = {}) => {
    if (!v) { if (required) add(section, field, `${label} is required`); return; }
    if (!isValidDate(v)) add(section, field, `${label} is not a valid date`);
    else if (!future && v > today) add(section, field, `${label} cannot be in the future`);
  };
  const year = (section, field, v, label, word) => {
    if (!v || v === word) return;
    const y = Number(v);
    if (!/^\d{4}$/.test(v) || y < 1980 || y > Number(today.slice(0, 4))) add(section, field, `${label} must be a year like 2019${word ? ` or "${word}"` : ''}`);
  };
  const mobile = (section, field, v, label, required) => {
    if (!v) { if (required) add(section, field, `${label} is required`); return; }
    if (!MOBILE.test(v)) add(section, field, `${label} must be a valid 10-digit mobile number`);
  };

  // A. School
  const s = data.school;
  if (!s.udiseCode) add('school', 'udiseCode', 'UDISE+ code is required');
  else if (!UDISE.test(s.udiseCode)) add('school', 'udiseCode', 'UDISE+ code must be exactly 11 digits');
  req('school', 'district', s.district, 'District'); oneOfErr('school', 'district', s.district, ENUMS.district, 'District');
  req('school', 'block', s.block, 'Block');
  if (s.block && s.district && blocks.length && !blocks.some((b) => b.district === s.district && b.name === s.block))
    add('school', 'block', `Block "${s.block}" is not in the approved block list for ${s.district}`);
  req('school', 'category', s.category, 'School category'); oneOfErr('school', 'category', s.category, ENUMS.category, 'School category');
  oneOfErr('school', 'management', s.management, ENUMS.management, 'School management');
  req('school', 'headName', s.headName, 'Head of School name');
  mobile('school', 'mobile', s.mobile, 'Official mobile number', true);
  if (s.email && !EMAIL.test(s.email)) add('school', 'email', 'Official email is not valid');
  mobile('school', 'dataEntryMobile', s.dataEntryMobile, 'Data entry contact mobile', false);
  if (Number.isNaN(s.latitude) || (s.latitude != null && (s.latitude < -90 || s.latitude > 90))) add('school', 'latitude', 'Latitude must be a decimal between -90 and 90');
  if (Number.isNaN(s.longitude) || (s.longitude != null && (s.longitude < -180 || s.longitude > 180))) add('school', 'longitude', 'Longitude must be a decimal between -180 and 180');

  // B. ICT Lab
  const l = data.lab;
  req('lab', 'available', l.available, 'ICT Lab available');
  oneOfErr('lab', 'status', l.status, ENUMS.labStatus, 'ICT Lab status');
  if (l.available === 'Yes') {
    req('lab', 'status', l.status, 'ICT Lab status');
    if (l.status === 'NA') add('lab', 'status', 'Lab is marked available, so status cannot be "NA"');
    req('lab', 'approvalYear', l.approvalYear, 'Year of approval');
    req('lab', 'establishmentYear', l.establishmentYear, 'Year of establishment');
  } else if (l.available === 'No' && l.status && !['NA', 'Establishment in Progress'].includes(l.status))
    add('lab', 'status', 'Lab is marked not available, so status must be "NA" or "Establishment in Progress"');
  year('lab', 'approvalYear', l.approvalYear, 'Year of approval', 'Not Known');
  year('lab', 'establishmentYear', l.establishmentYear, 'Year of establishment', 'Not Established');
  if (/^\d{4}$/.test(l.approvalYear) && /^\d{4}$/.test(l.establishmentYear) && Number(l.establishmentYear) < Number(l.approvalYear))
    add('lab', 'establishmentYear', 'Year of establishment cannot be before the year of approval');
  req('lab', 'roomAvailable', l.roomAvailable, 'Lab room available');
  req('lab', 'electricity', l.electricity, 'Electricity status');
  oneOfErr('lab', 'electricity', l.electricity, ENUMS.electricity, 'Electricity status');
  oneOfErr('lab', 'furniture', l.furniture, ENUMS.furniture, 'Furniture status');
  dateErr('lab', 'verificationDate', l.verificationDate, 'Lab verification date');
  if (l.powerBackup.includes('None') && l.powerBackup.length > 1) add('lab', 'powerBackup', 'Power backup cannot be "None" together with other options');

  // C. Computers: mutually exclusive statuses must add up to the total
  const c = data.computers;
  count('computers', 'total', c.total, 'Total computers');
  count('computers', 'working', c.working, 'Working computers');
  count('computers', 'notWorking', c.notWorking, 'Not working computers');
  count('computers', 'underRepair', c.underRepair, 'Under repair computers');
  count('computers', 'unused', c.unused, 'Unused / stored computers', false);
  count('computers', 'desktop', c.desktop, 'Desktop computers', false);
  count('computers', 'laptop', c.laptop, 'Laptop computers', false);
  const ok = (v) => Number.isInteger(v) && v >= 0;
  if ([c.total, c.working, c.notWorking, c.underRepair].every(ok) && (c.unused == null || ok(c.unused))) {
    const sum = c.working + c.notWorking + c.underRepair + (c.unused || 0);
    if (sum !== c.total) add('computers', 'total', `Working + Not working + Under repair + Unused = ${sum}, but Total computers is ${c.total}. They must be equal.`);
  }
  if (ok(c.total) && ok(c.desktop) && ok(c.laptop) && c.desktop + c.laptop !== c.total)
    add('computers', 'desktop', `Desktop (${c.desktop}) + Laptop (${c.laptop}) must equal Total computers (${c.total})`);

  dateErr('computers', 'verificationDate', c.verificationDate, 'Computers verification date');

  // D. Smart TV / IFP / Projector (one row per category, never combined)
  const seen = new Set();
  data.devices.forEach((x, i) => {
    const sec = 'devices', f = (k) => `devices.${i}.${k}`, lbl = `Device row ${i + 1}`;
    req(sec, f('category'), x.category, `${lbl}: device category`);
    oneOfErr(sec, f('category'), x.category, ENUMS.deviceCategory, `${lbl}: device category`);
    if (x.category && seen.has(x.category)) add(sec, f('category'), `${x.category} is entered twice. Use one row per device category.`);
    seen.add(x.category);
    count(sec, f('totalInstalled'), x.totalInstalled, `${lbl}: total installed`);
    count(sec, f('working'), x.working, `${lbl}: working`);
    count(sec, f('notWorking'), x.notWorking, `${lbl}: not working`);
    count(sec, f('underRepair'), x.underRepair, `${lbl}: under repair`);
    count(sec, f('installationPending'), x.installationPending, `${lbl}: installation pending`, false);
    if ([x.totalInstalled, x.working, x.notWorking, x.underRepair].every(ok) && x.working + x.notWorking + x.underRepair !== x.totalInstalled)
      add(sec, f('totalInstalled'), `${lbl} (${x.category || 'device'}): Working + Not working + Under repair must equal Total installed (${x.totalInstalled}). Do not include installation-pending devices.`);
    if (x.category === 'Interactive Flat Panel') {
      req(sec, f('touchWorking'), x.touchWorking, `${lbl}: touch function working`);
      req(sec, f('opsWorking'), x.opsWorking, `${lbl}: OPS / Mini PC working`);
    }
    if (x.installationYear) year(sec, f('installationYear'), x.installationYear, `${lbl}: installation year`);
    dateErr(sec, f('warrantyEnd'), x.warrantyEnd, `${lbl}: warranty end date`, { future: true });
    dateErr(sec, f('verificationDate'), x.verificationDate, `${lbl}: last verification date`, { required: true });
  });

  // E. Internet
  const n = data.internet;
  req('internet', 'available', n.available, 'Internet available');
  dateErr('internet', 'verifiedDate', n.verifiedDate, 'Internet verification date');
  if (n.available === 'No' && n.connections.some((x) => x.type && x.type !== 'No Connection'))
    add('internet', 'connections', 'Internet is marked "No", so remove the connection rows (connection type is "No Connection")');
  if (n.available === 'Yes') {
    if (!n.connections.length) add('internet', 'connections', 'Add at least one internet connection');
    n.connections.forEach((x, i) => {
      const f = (k) => `internet.connections.${i}.${k}`, lbl = `Connection ${i + 1}`;
      req('internet', f('type'), x.type, `${lbl}: connection type`);
      oneOfErr('internet', f('type'), x.type, ENUMS.connectionType, `${lbl}: connection type`);
      if (x.type === 'No Connection') add('internet', f('type'), `${lbl}: "No Connection" cannot be used when internet is available`);
      if (OTHER_CONNECTION(x.type) && !x.typeOther) add('internet', f('typeOther'), `${lbl}: please describe the "Other" connection type`);
      req('internet', f('provider'), x.provider, `${lbl}: service provider`);
      oneOfErr('internet', f('provider'), x.provider, ENUMS.isp, `${lbl}: service provider`);
      req('internet', f('status'), x.status, `${lbl}: connection status`);
      oneOfErr('internet', f('status'), x.status, ENUMS.connectionStatus, `${lbl}: connection status`);
      if (x.status === 'Not Applicable') add('internet', f('status'), `${lbl}: status cannot be "Not Applicable" for an existing connection`);
      count('internet', f('count'), x.count, `${lbl}: number of connections`, false);
      if (Number.isNaN(x.speedMbps) || (x.speedMbps != null && (x.speedMbps <= 0 || x.speedMbps > 100000))) add('internet', f('speedMbps'), `${lbl}: speed must be a number in Mbps`);
    });
  }

  // F. Staff
  const st = data.staff;
  dateErr('staff', 'verifiedDate', st.verifiedDate, 'Staff verification date');
  st.members.forEach((x, i) => {
    const f = (k) => `staff.members.${i}.${k}`, lbl = `Staff row ${i + 1}`;
    req('staff', f('role'), x.role, `${lbl}: role / designation`);
    oneOfErr('staff', f('role'), x.role, ENUMS.staffRole, `${lbl}: role`);
    req('staff', f('employmentStatus'), x.employmentStatus, `${lbl}: employment status`);
    oneOfErr('staff', f('employmentStatus'), x.employmentStatus, ENUMS.employmentStatus, `${lbl}: employment status`);
    if (x.employmentStatus !== 'Vacant') req('staff', f('name'), x.name, `${lbl}: name`);
    mobile('staff', f('mobile'), x.mobile, `${lbl}: mobile`, false);
    dateErr('staff', f('joiningDate'), x.joiningDate, `${lbl}: joining date`);
    count('staff', f('weeklyPeriods'), x.weeklyPeriods, `${lbl}: weekly ICT periods`, false);
  });
  const keys = st.members.filter((x) => x.name).map((x) => `${x.name.toLowerCase()}|${x.role}`);
  if (new Set(keys).size !== keys.length) add('staff', 'members', 'The same person is listed twice for the same role');

  // H. Declaration
  const d = data.declaration;
  req('declaration', 'name', d.name, 'Declarant name');
  req('declaration', 'designation', d.designation, 'Declarant designation');
  mobile('declaration', 'mobile', d.mobile, 'Declarant mobile', true);
  if (!d.accepted) add('declaration', 'accepted', 'Please tick the declaration to confirm the information is correct');

  return errs;
}

// Light checks while saving a draft: only things that are plainly wrong (not "missing").
function draftProblems(data) {
  return validate(data).filter((e) => !/is required|Please tick|Add at least one/.test(e.message) && !/must equal|= \d+, but/.test(e.message));
}

module.exports = { toISODate: date, ENUMS, ACTIVE_STATUSES, SCHOOL_STATUSES, STAFF_ACTIVE, INTERNET_CONNECTED, sanitize, validate, draftProblems, derive, isValidDate, todayIST, MOBILE, UDISE, EMAIL };
