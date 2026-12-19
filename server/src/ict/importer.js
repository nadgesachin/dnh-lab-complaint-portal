// Import the filled "School Data Collection Template" workbook.
//  - School Master rows: UT admin can add/update schools directly (official master import).
//  - ICT Lab / Computers / Devices / Internet / Staff rows: saved as a DRAFT submission per school,
//    so the normal verify -> approve workflow still applies. Submitted/Approved records are never overwritten.
//  - Inspection rows: created as inspection records (exact duplicates are skipped).
const School = require('../models/School');
const Submission = require('../models/Submission');
const Inspection = require('../models/Inspection');
const Block = require('../models/Block');
const { sanitize, validate, ENUMS, ACTIVE_STATUSES, toISODate, isValidDate } = require('./spec');
const { schoolScope } = require('./scope');
const { audit } = require('./audit');
const { readTemplate } = require('./workbook');

const yes = (v) => String(v || '').trim().toLowerCase() === 'yes';
const clean = (v) => (v instanceof Date ? v : String(v ?? '').trim());
const dateOf = (v) => toISODate(v);
const maxDate = (list) => list.map(toISODate).filter(isValidDate).sort().pop() || '';

async function importWorkbook(req, buffer, { year, submit = false }) {
  const { sheets, missing } = await readTemplate(buffer);
  const isAdmin = req.user.role === 'admin';
  const errors = [];
  const err = (sheet, row, udise, message) => errors.push({ sheet, row, udise, message });
  const result = { schoolsCreated: 0, schoolsUpdated: 0, drafts: 0, submitted: 0, skipped: 0, inspections: 0, inspectionsSkipped: 0, missingSheets: missing };

  // Group every data row by UDISE
  const by = new Map();
  const bucket = (u) => { if (!by.has(u)) by.set(u, { master: null, lab: null, computers: null, devices: [], internet: [], staff: [], inspections: [] }); return by.get(u); };
  const sheetNames = { master: 'School Master', lab: 'ICT Lab', computers: 'Computer Summary', devices: 'Device Summary', internet: 'Internet Connections', staff: 'Staff Details', inspections: 'Inspection & Repairs' };
  for (const [key, rows] of Object.entries(sheets)) for (const r of rows) {
    const udise = String(r.values['UDISE+ School Code'] || '').replace(/\s/g, '');
    if (!/^\d{11}$/.test(udise)) { err(sheetNames[key], r.row, udise, 'UDISE+ code must be exactly 11 digits'); continue; }
    const b = bucket(udise);
    if (['master', 'lab', 'computers'].includes(key)) {
      if (b[key]) { err(sheetNames[key], r.row, udise, 'Duplicate row for this school (only one row per school is allowed); later row ignored'); continue; }
      b[key] = r;
    } else b[key].push(r);
  }
  if (!by.size) throw Object.assign(new Error('No school rows found. Fill at least one row (UDISE+ code in column A).'), { status: 400 });
  if (by.size > 2000) throw Object.assign(new Error('Maximum 2000 schools per file'), { status: 400 });

  const blocks = await Block.find({ isActive: true }).select('district name').lean();
  for (const [udise, b] of by) {
    let school = await School.findOne({ udiseCode: udise, ...schoolScope(req.user) }).lean();
    const m = b.master?.values;

    // 1. School master
    if (m) {
      const v = (h) => clean(m[h]);
      const masterSet = {
        name: v('School Name'), district: ENUMS.district.find((x) => x.toLowerCase() === v('District').toLowerCase()) || v('District'),
        block: v('Block'), village: v('Village / Locality'), category: ENUMS.category.find((x) => x.toLowerCase() === v('School Category').toLowerCase()) || v('School Category'),
        management: ENUMS.management.find((x) => x.toLowerCase() === v('School Management').toLowerCase()) || v('School Management'),
        status: ENUMS.schoolStatus.find((x) => x.toLowerCase() === v('School Status').toLowerCase()) || v('School Status'),
        principalName: v('Head of School Name'), contactNumber: v('Official Mobile Number'), email: v('Official Email').toLowerCase(),
        dataEntryName: v('Data Entry Contact Name'), dataEntryDesignation: v('Data Entry Contact Designation'), dataEntryMobile: v('Data Entry Contact Mobile'),
      };
      const lat = Number(v('Latitude')), lng = Number(v('Longitude'));
      if (v('Latitude') && Number.isFinite(lat)) masterSet.latitude = lat;
      if (v('Longitude') && Number.isFinite(lng)) masterSet.longitude = lng;
      for (const k of Object.keys(masterSet)) if (masterSet[k] === '') delete masterSet[k];
      const bad = (masterSet.district && !ENUMS.district.includes(masterSet.district) && 'District') ||
        (masterSet.category && !ENUMS.category.includes(masterSet.category) && 'School Category') ||
        (masterSet.management && !ENUMS.management.includes(masterSet.management) && 'School Management') ||
        (masterSet.status && !ENUMS.schoolStatus.includes(masterSet.status) && 'School Status');
      if (bad) { err('School Master', b.master.row, udise, `${bad} "${masterSet[{ District: 'district', 'School Category': 'category', 'School Management': 'management', 'School Status': 'status' }[bad]]}" is not an allowed value`); continue; }
      if (masterSet.block && masterSet.district && !blocks.some((x) => x.district === masterSet.district && x.name === masterSet.block)) {
        err('School Master', b.master.row, udise, `Block "${masterSet.block}" is not in the approved block list for ${masterSet.district} (add it under Masters first)`); continue;
      }
      if (isAdmin) {
        if (masterSet.status) masterSet.isActive = ACTIVE_STATUSES.includes(masterSet.status);
        if (!school) {
          if (!masterSet.name) { err('School Master', b.master.row, udise, 'School Name is required for a new school'); continue; }
          // A legacy school without UDISE but with the same name gets its code instead of a duplicate
          const sameName = await School.findOne({ name: masterSet.name, udiseCode: { $exists: false } }).lean();
          try {
            if (sameName) { school = await School.findByIdAndUpdate(sameName._id, { $set: { ...masterSet, udiseCode: udise } }, { returnDocument: 'after', runValidators: true }).lean(); result.schoolsUpdated++; }
            else { school = (await School.create({ ...masterSet, udiseCode: udise })).toObject(); result.schoolsCreated++; }
          } catch (e) { err('School Master', b.master.row, udise, e.errors ? Object.values(e.errors).map((x) => x.message).join('; ') : e.message); continue; }
        } else {
          try { school = await School.findByIdAndUpdate(school._id, { $set: masterSet }, { returnDocument: 'after', runValidators: true }).lean(); result.schoolsUpdated++; }
          catch (e) { err('School Master', b.master.row, udise, e.errors ? Object.values(e.errors).map((x) => x.message).join('; ') : e.message); continue; }
        }
      }
    }
    if (!school) {
      err('—', null, udise, isAdmin ? 'School not found. Add it in the School Master sheet (with School Name) first.' : 'School not found in your district/block');
      continue;
    }

    // 2. ICT data -> draft submission
    if (b.lab || b.computers || b.devices.length || b.internet.length || b.staff.length) {
      const sub = await Submission.findOne({ school: school._id, academicYear: year });
      if (sub && ['Submitted', 'Approved'].includes(sub.status)) {
        result.skipped++;
        err('—', null, udise, `${school.name}: data not imported because the ${year} record is already ${sub.status}${sub.status === 'Approved' ? ' (re-open it for correction first)' : ''}`);
      } else {
        const base = sanitize(sub?.data || {});
        if (m) Object.assign(base.school, {
          udiseCode: udise, district: school.district || '', block: school.block || '', village: school.village || '', category: school.category || '',
          management: school.management || '', headName: school.principalName || '', mobile: school.contactNumber || '', email: school.email || '',
          dataEntryName: school.dataEntryName || '', dataEntryDesignation: school.dataEntryDesignation || '', dataEntryMobile: school.dataEntryMobile || '',
          latitude: school.latitude ?? null, longitude: school.longitude ?? null,
        });
        if (!base.school.udiseCode) base.school.udiseCode = udise;
        if (b.lab) {
          const v = b.lab.values;
          base.lab = { ...base.lab, available: v['ICT Lab Available'], status: v['ICT Lab Status'], approvalYear: v['Year of Approval'], establishmentYear: v['Year of Establishment'],
            roomAvailable: v['Lab Room Available'], electricity: v['Electricity Status'], powerBackup: v['Power Backup Type'], furniture: v['Furniture Status'],
            verificationDate: dateOf(v['Last Physical Verification Date']), verifiedByName: v['Verified By Name'], verifiedByDesignation: v['Verified By Designation'], remarks: v.Remarks };
        }
        if (b.computers) {
          const v = b.computers.values;
          base.computers = { total: v['Total Computers'], desktop: v['Desktop Computers'], laptop: v['Laptop Computers'], working: v['Working Computers'],
            notWorking: v['Not Working Computers'], underRepair: v['Under Repair Computers'], unused: v['Unused / Stored Computers'],
            verificationDate: dateOf(v['Last Verification Date']), verifiedBy: v['Verified By'], remarks: v.Remarks };
        }
        if (b.devices.length) {
          base.devices = [];
          for (const r of b.devices) {
            const v = r.values;
            if (String(v['Device Category']).toLowerCase() === 'computer') { err('Device Summary', r.row, udise, 'Computers are reported in the Computer Summary sheet; this row was ignored'); continue; }
            base.devices.push({ category: v['Device Category'], totalInstalled: v['Total Installed'], working: v.Working, notWorking: v['Not Working'], underRepair: v['Under Repair'],
              installationPending: v['Installation Pending'], make: v['Make / Brand'], model: v.Model, installationYear: v['Installation Year'], warrantyEnd: dateOf(v['Warranty End Date']),
              touchWorking: v['Touch Function Working'], opsWorking: v['OPS / Mini PC Working'], verificationDate: dateOf(v['Last Verification Date']), remarks: v.Remarks });
          }
        }
        if (b.internet.length) {
          const rows = b.internet.map((r) => r.values);
          const conns = rows.filter((v) => yes(v['Internet Available']) && v['Connection Type'] && String(v['Connection Type']).toLowerCase() !== 'no connection');
          base.internet = {
            available: rows.some((v) => yes(v['Internet Available'])) ? 'Yes' : 'No',
            wifi: rows.some((v) => yes(v['Wi-Fi Available'])) ? 'Yes' : rows.some((v) => String(v['Wi-Fi Available']).toLowerCase() === 'no') ? 'No' : '',
            verifiedDate: maxDate(rows.map((v) => v['Last Verified Date'])),
            connections: conns.map((v) => ({ type: v['Connection Type'], provider: v['Internet Service Provider'], status: v['Connection Status'],
              count: v['Number of Connections'], speedMbps: v['Plan Speed (Mbps)'], remarks: v.Remarks })),
            remarks: base.internet.remarks,
          };
        }
        if (b.staff.length) {
          const rows = b.staff.map((r) => r.values);
          base.staff = { verifiedDate: maxDate(rows.map((v) => v['Last Verified Date'])), remarks: base.staff.remarks,
            members: rows.map((v) => ({ name: v['Staff Name'], role: v['Role / Designation'], employmentStatus: v['Employment Status'], engagementType: v['Engagement Type'],
              mobile: v['Official Mobile Number'], joiningDate: dateOf(v['Joining Date']), classes: v['Classes Covered'], weeklyPeriods: v['Weekly ICT Periods'], remarks: v.Remarks })) };
        }
        const data = sanitize(base);
        const doc = sub || new Submission({ school: school._id, academicYear: year, events: [] });
        doc.data = data; doc.status = 'Draft'; doc.updatedBy = req.user._id; doc.markModified('data');
        doc.events.push({ action: 'imported', by: req.user._id, byName: req.user.name, comment: 'Imported from Excel template' });
        const problems = validate(data, { blocks });
        let submitted = false;
        if (submit && !problems.length) {
          doc.status = 'Submitted'; doc.submittedAt = new Date(); doc.submittedBy = req.user._id; submitted = true;
          doc.events.push({ action: 'submitted', by: req.user._id, byName: req.user.name, comment: 'Submitted on import' });
        }
        await doc.save();
        result.drafts++; if (submitted) result.submitted++;
        if (problems.length) err('—', null, udise, `${school.name}: saved as Draft with ${problems.length} problem(s) to fix, e.g. ${problems.slice(0, 2).map((p) => p.message).join('; ')}`);
      }
    }

    // 3. Inspections
    for (const r of b.inspections) {
      const v = r.values;
      const rec = { school: school._id, inspectionDate: toISODate(v['Inspection Date']), inspectedBy: clean(v['Inspected By']),
        issueCategory: ENUMS.issueCategory.find((x) => x.toLowerCase() === clean(v['Issue Category']).toLowerCase()) || '',
        deviceCategory: ENUMS.inspDeviceCategory.find((x) => x.toLowerCase() === clean(v['Device Category']).toLowerCase()) || '',
        quantityAffected: v['Quantity Affected'] === '' ? undefined : Number(v['Quantity Affected']), description: clean(v['Issue Description']),
        ticketNumber: clean(v['Complaint / Ticket Number']), actionTaken: clean(v['Action Taken']),
        status: ENUMS.issueStatus.find((x) => x.toLowerCase() === clean(v['Issue Status']).toLowerCase()) || 'Open', vendor: clean(v['Vendor / Agency']),
        resolutionDate: toISODate(v['Resolution Date']),
        remarks: [clean(v.Remarks), clean(v['Evidence File Name / Reference']) && `Evidence ref: ${clean(v['Evidence File Name / Reference'])}`].filter(Boolean).join(' | '),
        createdBy: req.user._id, updatedBy: req.user._id };
      if (!isValidDate(rec.inspectionDate) || !rec.inspectedBy) { err('Inspection & Repairs', r.row, udise, 'Inspection Date (DD-MM-YYYY) and Inspected By are required'); continue; }
      if (['Resolved', 'Closed'].includes(rec.status) && !rec.resolutionDate) { err('Inspection & Repairs', r.row, udise, 'Resolution Date is required for Resolved / Closed issues'); continue; }
      if (await Inspection.exists({ school: school._id, inspectionDate: rec.inspectionDate, description: rec.description, ticketNumber: rec.ticketNumber })) { result.inspectionsSkipped++; continue; }
      try { await Inspection.create(rec); result.inspections++; }
      catch (e) { err('Inspection & Repairs', r.row, udise, e.errors ? Object.values(e.errors).map((x) => x.message).join('; ') : e.message); }
    }
  }
  await audit(req, { action: 'import', entity: 'Submission', summary: `Excel import (${year}): ${result.schoolsCreated} schools added, ${result.schoolsUpdated} updated, ${result.drafts} drafts saved, ${result.submitted} submitted, ${result.inspections} inspections, ${errors.length} messages` });
  return { ...result, errors: errors.slice(0, 300), totalMessages: errors.length };
}

module.exports = { importWorkbook };
