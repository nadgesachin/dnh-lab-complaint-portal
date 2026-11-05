// Excel helpers: generic report export, and the 8-sheet "School Data Collection Template"
// (same sheet names and headers as the department's template, so files round-trip: export -> edit -> import).
const ExcelJS = require('exceljs');
const { ENUMS } = require('./spec');

const SHEETS = {
  master: { name: 'School Master', headers: ['UDISE+ School Code', 'School Name', 'District', 'Block', 'Village / Locality', 'School Category', 'School Management', 'School Status', 'Head of School Name', 'Official Mobile Number', 'Official Email', 'Data Entry Contact Name', 'Data Entry Contact Designation', 'Data Entry Contact Mobile', 'Latitude', 'Longitude', 'Academic Year', 'Submission Status', 'Last Updated Date', 'Remarks'] },
  lab: { name: 'ICT Lab', headers: ['UDISE+ School Code', 'ICT Lab Available', 'ICT Lab Status', 'Year of Approval', 'Year of Establishment', 'Lab Room Available', 'Electricity Status', 'Power Backup Type', 'Furniture Status', 'Last Physical Verification Date', 'Verified By Name', 'Verified By Designation', 'Remarks'] },
  computers: { name: 'Computer Summary', headers: ['UDISE+ School Code', 'Total Computers', 'Desktop Computers', 'Laptop Computers', 'Working Computers', 'Not Working Computers', 'Under Repair Computers', 'Unused / Stored Computers', 'Last Verification Date', 'Verified By', 'Remarks'] },
  devices: { name: 'Device Summary', headers: ['UDISE+ School Code', 'Device Category', 'Total Installed', 'Working', 'Not Working', 'Under Repair', 'Installation Pending', 'Make / Brand', 'Model', 'Installation Year', 'Warranty End Date', 'Touch Function Working', 'OPS / Mini PC Working', 'Last Verification Date', 'Remarks'] },
  internet: { name: 'Internet Connections', headers: ['UDISE+ School Code', 'Internet Available', 'Connection Type', 'Internet Service Provider', 'Connection Status', 'Number of Connections', 'Plan Speed (Mbps)', 'Wi-Fi Available', 'Last Verified Date', 'Remarks'] },
  staff: { name: 'Staff Details', headers: ['UDISE+ School Code', 'Staff Name', 'Role / Designation', 'Employment Status', 'Engagement Type', 'Official Mobile Number', 'Joining Date', 'Classes Covered', 'Weekly ICT Periods', 'Last Verified Date', 'Remarks'] },
  inspections: { name: 'Inspection & Repairs', headers: ['UDISE+ School Code', 'Inspection Date', 'Inspected By', 'Issue Category', 'Device Category', 'Quantity Affected', 'Issue Description', 'Complaint / Ticket Number', 'Action Taken', 'Issue Status', 'Vendor / Agency', 'Resolution Date', 'Evidence File Name / Reference', 'Remarks'] },
};

// Dropdown lists per sheet/column (same as the department template)
const LISTS = {
  master: { 3: ENUMS.district, 6: ENUMS.category, 7: ENUMS.management, 8: ENUMS.schoolStatus, 18: ENUMS.submissionStatus },
  lab: { 2: ENUMS.yesNo, 3: ENUMS.labStatus, 6: ENUMS.yesNo, 7: ENUMS.electricity, 9: ENUMS.furniture },
  devices: { 2: ['Computer', ...ENUMS.deviceCategory], 12: ENUMS.yesNoNA, 13: ENUMS.yesNoNA },
  internet: { 2: ENUMS.yesNo, 3: ENUMS.connectionType, 4: ENUMS.isp, 5: ENUMS.connectionStatus, 8: ENUMS.yesNo },
  staff: { 3: ENUMS.staffRole, 4: ENUMS.employmentStatus, 5: ENUMS.engagementType, 8: ENUMS.classes },
  inspections: { 4: ENUMS.issueCategory, 5: ENUMS.inspDeviceCategory, 10: ENUMS.issueStatus },
};

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2A5B' } };

function styleSheet(ws, widths) {
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = HEADER_FILL;
  head.alignment = { vertical: 'middle', wrapText: true };
  head.height = 32;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.columns.forEach((c, i) => { c.width = widths?.[i] || Math.min(40, Math.max(12, String(c.header || '').length + 2)); });
  if (ws.rowCount > 1) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
}

// Long lists do not fit Excel's 255-char inline list limit, so lists live on a hidden sheet
function addDropdowns(wb, ws, key, rows = 500) {
  const lists = LISTS[key];
  if (!lists) return;
  let ref = wb.getWorksheet('Lists');
  if (!ref) { ref = wb.addWorksheet('Lists', { state: 'veryHidden' }); ref._next = 1; }
  for (const [col, values] of Object.entries(lists)) {
    const c = ref._next++;
    values.forEach((v, i) => { ref.getCell(i + 1, c).value = v; });
    const letter = ref.getColumn(c).letter;
    for (let r = 2; r <= rows; r++)
      ws.getCell(r, Number(col)).dataValidation = { type: 'list', allowBlank: true, formulae: [`Lists!$${letter}$1:$${letter}$${values.length}`] };
  }
}

async function reportWorkbook({ title, columns, rows, filters, generatedBy }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DNH ICT Lab Portal';
  wb.created = new Date();
  const ws = wb.addWorksheet(title.slice(0, 31).replace(/[\\/?*[\]:]/g, '-'));
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key }));
  for (const r of rows) ws.addRow(columns.map((c) => (r[c.key] === undefined || r[c.key] === null ? '' : r[c.key])));
  styleSheet(ws, columns.map((c) => c.width));
  const info = wb.addWorksheet('Filters');
  info.addRow(['Report', title]);
  info.addRow(['Generated', new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })]);
  info.addRow(['Generated by', generatedBy || '']);
  for (const [k, v] of Object.entries(filters || {})) if (v) info.addRow([k, v]);
  info.getColumn(1).width = 18; info.getColumn(2).width = 50;
  return wb.xlsx.writeBuffer();
}

// sheets: { master: [[...]], lab: [[...]], ... } rows as arrays in header order
async function templateWorkbook(sheets) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DNH ICT Lab Portal';
  const readme = wb.addWorksheet('Read Me');
  [['ICT LAB MANAGEMENT SYSTEM – SCHOOL DATA COLLECTION TEMPLATE', ''],
    ['Purpose', 'Collect verified school-wise ICT Lab, computer, Smart TV/IFP, internet and staff data.'],
    ['How to use', 'Fill one row per school in School Master, ICT Lab and Computer Summary; one row per school per device category in Device Summary.'],
    ['Repeatable records', 'Use Internet Connections and Staff Details tabs for one or more rows per school.'],
    ['Key', 'UDISE+ Code is the common key across every sheet. Enter it as text; do not remove leading zeros.'],
    ['Counts', 'All counts must be whole numbers ≥ 0. Working + Not Working + Under Repair (+ Unused for computers) must equal the total.'],
    ['Dates', 'Use DD-MM-YYYY. Enter the date the school physically checked the information.'],
    ['Smart devices', 'Report Smart TV and Interactive Flat Panel separately (one row each).'],
    ['Privacy', 'Do not enter student personal data. Staff contact information should be official/necessary only.'],
    ['Upload', 'Upload the filled file in the portal: Data Submissions → Import Excel. Imported data is saved as a Draft for review.'],
  ].forEach((r) => readme.addRow(r));
  readme.getColumn(1).width = 22; readme.getColumn(2).width = 110; readme.getRow(1).font = { bold: true, size: 13 };
  for (const [key, def] of Object.entries(SHEETS)) {
    const ws = wb.addWorksheet(def.name);
    ws.addRow(def.headers);
    for (const r of sheets?.[key] || []) ws.addRow(r);
    ws.getColumn(1).numFmt = '@'; // UDISE as text
    styleSheet(ws);
    addDropdowns(wb, ws, key, Math.max(500, (sheets?.[key]?.length || 0) + 100));
  }
  return wb.xlsx.writeBuffer();
}

/* ---------- reading an uploaded template ---------- */
function cellText(v) {
  if (v == null) return '';
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((t) => t.text).join('').trim();
    if (v.text !== undefined) return String(v.text).trim();
    if (v.result !== undefined) return cellText(v.result);
    if (v.error) return '';
  }
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  return String(v).trim();
}
const normHead = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

async function readTemplate(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const out = {};
  const missing = [];
  for (const [key, def] of Object.entries(SHEETS)) {
    const ws = wb.worksheets.find((w) => w.name.trim().toLowerCase() === def.name.toLowerCase());
    if (!ws) { missing.push(def.name); out[key] = []; continue; }
    const head = (ws.getRow(1).values || []).map((v) => normHead(cellText(v)));
    const idx = def.headers.map((h) => head.indexOf(normHead(h)));
    if (idx[0] < 0) throw Object.assign(new Error(`Sheet "${def.name}" must have "UDISE+ School Code" in the first row`), { status: 400 });
    out[key] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;
      const vals = def.headers.map((h, i) => (idx[i] > 0 ? cellText(row.getCell(idx[i]).value) : ''));
      const first = vals[0] instanceof Date ? '' : String(vals[0]);
      if (!first || /^instructions?$/i.test(first)) return;
      if (vals.every((v) => v === '' || v == null)) return;
      out[key].push({ row: rowNumber, values: Object.fromEntries(def.headers.map((h, i) => [h, vals[i]])) });
    });
  }
  if (missing.length === Object.keys(SHEETS).length) throw Object.assign(new Error('This does not look like the ICT Lab data collection template (no matching sheets found)'), { status: 400 });
  return { sheets: out, missing };
}

module.exports = { SHEETS, reportWorkbook, templateWorkbook, readTemplate };
