const mongoose = require('mongoose');

// One ICT data submission per school per academic year.
//  data      - the working copy the school/operator edits (sanitised by ict/spec.js)
//  approved  - snapshot of the last APPROVED data; the only thing dashboards and reports use.
// Correcting an approved record re-opens `data` as a Draft, while the old `approved` snapshot keeps
// feeding official totals until the correction is approved again.
const eventSchema = new mongoose.Schema(
  {
    action: { type: String, enum: ['created', 'saved', 'submitted', 'returned', 'approved', 'reopened', 'imported'] },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    byName: String,
    comment: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const submissionSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    academicYear: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    status: { type: String, enum: ['Draft', 'Submitted', 'Returned', 'Approved'], default: 'Draft' },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    approved: { type: mongoose.Schema.Types.Mixed, default: null },
    approvedAt: Date,
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedVersion: { type: Number, default: 0 },
    // latest physical verification date in the approved snapshot (for the "not verified recently" report)
    verifiedOn: String,
    submittedAt: Date,
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    returnComment: String,
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    events: [eventSchema],
  },
  { timestamps: true, minimize: false }
);

submissionSchema.index({ school: 1, academicYear: 1 }, { unique: true });
submissionSchema.index({ academicYear: 1, status: 1 });

module.exports = mongoose.model('Submission', submissionSchema);
