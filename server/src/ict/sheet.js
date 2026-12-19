// Excel round-trip for the admin "Export / Import" buttons of every module.
// Export and import use the same column headers, so an admin can export, edit in Excel and import the file back.
const multer = require('multer');
const ExcelJS = require('exceljs');
const { reportWorkbook } = require('./workbook');

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MAX_ROWS = 5000;

const xlsxUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (req, file, cb) => (/\.xlsx$/i.test(file.originalname) ? cb(null, true)
    : cb(Object.assign(new Error('Please upload an Excel file (.xlsx)'), { status: 400 }))),
});

const istStamp = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

async function sendSheet(res, req, { title, file, columns, rows, filters }) {
  const buf = await reportWorkbook({ title, columns, rows, filters, generatedBy: `${req.user.name} (${req.user.role})` });
  res.setHeader('Content-Type', XLSX);
  res.setHeader('Content-Disposition', `attachment; filename="${file}_${istStamp()}.xlsx"`);
  res.send(Buffer.from(buf));
}

// Plain text of any cell (rich text, hyperlinks, formulas, dates -> YYYY-MM-DD)
function cellText(v) {
  if (v == null) return '';
  if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('').trim();
    if (v.text != null) return cellText(v.text);
    if (v.result != null) return cellText(v.result);
    return '';
  }
  return String(v).trim();
}

// Reads the first sheet. Returns [{ row, data: { <field>: text } }] using `columns` ({ key, header }) to map headers.
async function readSheet(file, columns) {
  if (!file) throw Object.assign(new Error('Please choose an Excel file (.xlsx)'), { status: 400 });
  // .xlsx is a zip file: check the signature, not only the name
  if (file.buffer.subarray(0, 2).toString() !== 'PK') throw Object.assign(new Error('This is not a valid .xlsx file'), { status: 400 });
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(file.buffer); } catch {
    throw Object.assign(new Error('Could not read the Excel file. Save it again as .xlsx and retry.'), { status: 400 });
  }
  const ws = wb.worksheets[0];
  if (!ws) throw Object.assign(new Error('The Excel file has no sheet'), { status: 400 });
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const byHeader = Object.fromEntries(columns.map((c) => [norm(c.header), c.key]));
  const idx = {};
  ws.getRow(1).eachCell((cell, col) => { const k = byHeader[norm(cellText(cell.value))]; if (k) idx[k] = col; });
  if (!Object.keys(idx).length) throw Object.assign(new Error('No known column headers found in row 1. Export the data first and use that file as the template.'), { status: 400 });
  const out = [];
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const data = Object.fromEntries(Object.entries(idx).map(([k, col]) => [k, cellText(r.getCell(col).value)]));
    if (Object.values(data).some(Boolean)) out.push({ row: n, data });
  });
  if (out.length > MAX_ROWS) throw Object.assign(new Error(`Maximum ${MAX_ROWS} rows per import`), { status: 400 });
  return out;
}

const yes = (v) => /^(yes|y|true|1|active)$/i.test(String(v || '').trim());

module.exports = { xlsxUpload, sendSheet, readSheet, cellText, yes, istStamp };
