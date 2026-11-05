const mongoose = require('mongoose');
const Counter = require('./Counter');
const { ENUMS } = require('../ict/spec');

// Inspection, fault & repair tracking (requirement 6.7). Each inspection issue is its own record.
const inspectionSchema = new mongoose.Schema(
  {
    refNo: { type: String, unique: true },
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    inspectionDate: { type: String, required: [true, 'Inspection date is required'] }, // YYYY-MM-DD
    inspectedBy: { type: String, required: [true, 'Inspected by (name + designation) is required'], trim: true, maxlength: 150 },
    issueCategory: { type: String, enum: ['', ...ENUMS.issueCategory], default: '' },
    deviceCategory: { type: String, enum: ['', ...ENUMS.inspDeviceCategory], default: '' },
    quantityAffected: { type: Number, min: 0, validate: { validator: Number.isInteger, message: 'Quantity affected must be a whole number' } },
    description: { type: String, trim: true, maxlength: 1000 },
    ticketNumber: { type: String, trim: true, maxlength: 100 },
    actionTaken: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: ENUMS.issueStatus, required: true, default: 'Open' },
    vendor: { type: String, trim: true, maxlength: 150 },
    resolutionDate: String,
    remarks: { type: String, trim: true, maxlength: 500 },
    evidence: [{ id: String, name: String, type: { type: String }, _id: false }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);
inspectionSchema.index({ school: 1, inspectionDate: -1 });
inspectionSchema.index({ status: 1 });

inspectionSchema.pre('save', async function (next) {
  if (this.refNo) return next();
  const year = new Date().getFullYear();
  this.refNo = `INS-${year}-${String(await Counter.next(`inspection-${year}`)).padStart(5, '0')}`;
  next();
});

module.exports = mongoose.model('Inspection', inspectionSchema);
