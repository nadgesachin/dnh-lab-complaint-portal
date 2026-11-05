const mongoose = require('mongoose');
const { ENUMS, ACTIVE_STATUSES } = require('../ict/spec');

// School master (requirement 6.1). UDISE+ code is the common key across every sheet/record.
const schoolSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    // Must be 11 digits and unique when present (legacy schools may not have it yet)
    udiseCode: { type: String, trim: true, match: [/^\d{11}$/, 'UDISE code must be 11 digits'] },
    district: { type: String, enum: ['', ...ENUMS.district], default: '' },
    block: { type: String, trim: true, maxlength: 100 },
    village: { type: String, trim: true, maxlength: 150 },
    address: { type: String, trim: true, maxlength: 300 },
    category: { type: String, enum: ['', ...ENUMS.category], default: '' },
    management: { type: String, enum: ['', ...ENUMS.management], default: '' },
    status: { type: String, enum: ENUMS.schoolStatus, default: 'Active' },
    principalName: { type: String, trim: true, maxlength: 100 }, // Head of School
    contactNumber: { type: String, trim: true, maxlength: 15 }, // official mobile
    email: { type: String, trim: true, lowercase: true, maxlength: 120 },
    dataEntryName: { type: String, trim: true, maxlength: 100 },
    dataEntryDesignation: { type: String, trim: true, maxlength: 100 },
    dataEntryMobile: { type: String, trim: true, maxlength: 15 },
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    // Derived from status: Merged/Closed schools are excluded from active totals
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

schoolSchema.index({ udiseCode: 1 }, { unique: true, partialFilterExpression: { udiseCode: { $type: 'string' } } });
schoolSchema.index({ name: 1 });
schoolSchema.index({ district: 1, block: 1 });

schoolSchema.pre('validate', function (next) {
  if (this.isModified('status') || this.isNew) this.isActive = ACTIVE_STATUSES.includes(this.status);
  next();
});

module.exports = mongoose.model('School', schoolSchema);
