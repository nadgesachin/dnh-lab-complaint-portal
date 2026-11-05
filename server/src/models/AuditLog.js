const mongoose = require('mongoose');

// Who did what, when, from where - including logins, failed logins, exports and every data change.
const auditSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    userName: String,
    username: String,
    role: String,
    action: { type: String, required: true }, // login, login_failed, create, update, delete, submit, approve, return, reopen, export, import, password_change
    entity: String, // School, User, Submission, Inspection, Complaint, Block, Setting, Report
    entityId: String,
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School' },
    summary: String,
    changes: [{ field: String, from: mongoose.Schema.Types.Mixed, to: mongoose.Schema.Types.Mixed, _id: false }],
    reason: String,
    ip: String,
  },
  { versionKey: false }
);
auditSchema.index({ at: -1 });
auditSchema.index({ entity: 1, entityId: 1, at: -1 });
auditSchema.index({ action: 1, at: -1 });
auditSchema.index({ user: 1, at: -1 });

module.exports = mongoose.model('AuditLog', auditSchema);
