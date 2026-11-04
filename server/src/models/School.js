const mongoose = require('mongoose');

const schoolSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    // Optional (can be filled in later), but must be 11 digits and unique when present
    udiseCode: { type: String, trim: true, match: [/^\d{11}$/, 'UDISE code must be 11 digits'] },
    block: { type: String, trim: true, maxlength: 100 },
    address: { type: String, trim: true, maxlength: 300 },
    principalName: { type: String, trim: true, maxlength: 100 },
    contactNumber: { type: String, trim: true, maxlength: 15 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

schoolSchema.index({ udiseCode: 1 }, { unique: true, partialFilterExpression: { udiseCode: { $type: 'string' } } });
schoolSchema.index({ name: 1 });

module.exports = mongoose.model('School', schoolSchema);
