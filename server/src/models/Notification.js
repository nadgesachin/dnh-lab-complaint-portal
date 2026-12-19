const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['complaint_created', 'status_changed', 'comment', 'submission', 'inspection', 'announcement'], required: true },
    title: { type: String, required: true, maxlength: 150 },
    message: { type: String, maxlength: 500 },
    complaint: { type: mongoose.Schema.Types.ObjectId, ref: 'Complaint' },
    link: { type: String, maxlength: 200 }, // in-app path to open (for non-complaint notifications)
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, read: 1, createdAt: -1 });
// Old notifications clean themselves up after 90 days
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

module.exports = mongoose.model('Notification', notificationSchema);
