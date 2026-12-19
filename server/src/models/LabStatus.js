const mongoose = require('mongoose');

// Quick "lab status" survey: one row per school (computers + Smart TVs working / not working).
// Teachers fill it for their own school and can edit it; office users see and export all.
const count = { type: Number, min: 0, max: 10000, default: 0 };
const labStatusSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    computersTotal: count,
    computersWorking: count,
    computersNotWorking: count,
    computersIssues: { type: String, trim: true, maxlength: 1000, default: '' },
    tvTotal: count,
    tvWorking: count,
    tvNotWorking: count,
    tvIssues: { type: String, trim: true, maxlength: 1000, default: '' },
    extraComponents: { type: String, trim: true, maxlength: 1000, default: '' },
    remark: { type: String, trim: true, maxlength: 1000, default: '' },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    submittedAt: Date,
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

labStatusSchema.index({ school: 1 }, { unique: true });

module.exports = mongoose.model('LabStatus', labStatusSchema);
