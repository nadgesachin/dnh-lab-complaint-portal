const mongoose = require('mongoose');
const Counter = require('./Counter');

const STATUSES = ['Pending', 'In Progress', 'Resolved', 'Rejected'];

const historySchema = new mongoose.Schema(
  {
    status: { type: String, enum: STATUSES },
    remarks: String,
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const complaintSchema = new mongoose.Schema(
  {
    complaintId: { type: String, unique: true },
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    component: { type: mongoose.Schema.Types.ObjectId, ref: 'Component', required: true },
    systemNumber: { type: String, trim: true, maxlength: 50 },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    image: String,
    imageUrl: String,
    status: { type: String, enum: STATUSES, default: 'Pending' },
    assignedTo: { type: String, trim: true, maxlength: 100 },
    dueDate: { type: String, trim: true, maxlength: 20 },
    remarks: { type: String, trim: true, maxlength: 1000 },
    comments: [
      {
        text: { type: String, required: true, trim: true, maxlength: 1000 },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        byName: String,
        role: String,
        at: { type: Date, default: Date.now },
      },
    ],
    history: [historySchema],
  },
  { timestamps: true }
);

complaintSchema.index({ school: 1, status: 1 });
complaintSchema.index({ teacher: 1, createdAt: -1 });
complaintSchema.index({ createdAt: -1 });
complaintSchema.index({ status: 1, createdAt: -1 });

complaintSchema.pre('save', async function (next) {
  if (this.complaintId) return next();
  const year = new Date().getFullYear();
  const seq = await Counter.next(`complaint-${year}`);
  this.complaintId = `DNH-${year}-${String(seq).padStart(5, '0')}`;
  next();
});

complaintSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.model('Complaint', complaintSchema);
