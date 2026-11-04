// Minimal RFC-4180 CSV parser (handles quotes, commas and newlines inside quotes)
export function parseCsv(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

// Map flexible header names to school fields
const HEADERS = {
  name: ['name', 'school name', 'school'],
  udiseCode: ['udise', 'udise code', 'udisecode', 'udise_code'],
  block: ['block', 'cluster'],
  address: ['address', 'village', 'location'],
  principalName: ['principal', 'principal name', 'hm', 'head master'],
  contactNumber: ['contact', 'contact number', 'phone', 'mobile'],
};

export function rowsToSchools(rows) {
  const [head, ...data] = rows;
  const idx = {};
  head.forEach((h, i) => {
    const k = h.trim().toLowerCase();
    for (const [field, names] of Object.entries(HEADERS)) if (names.includes(k)) idx[field] = i;
  });
  if (idx.name === undefined) throw new Error('CSV must have a "School Name" column');
  return data.filter((r) => (r[idx.name] || '').trim()).map((r) => Object.fromEntries(Object.entries(idx).map(([f, i]) => [f, (r[i] || '').trim()])));
}

export const SCHOOL_TEMPLATE = 'School Name,UDISE Code,Block,Principal Name,Contact Number,Address\r\nGHS Example,26010100999,Silvassa,Shri A. Patel,9876543210,Near Bus Stand\r\n';
