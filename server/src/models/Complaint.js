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
    // One teacher submission can cover many devices ("5 computers, 2 printers, 2 TVs").
    // Each device is its own complaint (own status, photo, remarks) so a partial repair is tracked
    // per device; all of them share this request number. Old single complaints have none.
    requestNo: { type: String, trim: true, maxlength: 30 },
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    component: { type: mongoose.Schema.Types.ObjectId, ref: 'Component', required: true },
    systemNumber: { type: String, trim: true, maxlength: 50 },
    // Tapped symptom chips ("No power light", "Screen partly visible"); one device can have several.
    problems: { type: [{ type: String, trim: true, maxlength: 80 }], default: undefined },
    // Teacher's own words. `description` stays the full readable text (problems + note) for search,
    // CSV export and older clients (Android app) that only know `description`.
    note: { type: String, trim: true, maxlength: 1000 },
    // Several identical units with the same problem ("4 mice not working") in one entry;
    // fixedQty lets the admin record a partial repair ("3 of 4 fixed").
    quantity: { type: Number, min: 1, max: 100, default: 1 },
    fixedQty: { type: Number, min: 0, max: 100, default: 0 },
    reopenCount: { type: Number, default: 0 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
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
complaintSchema.index({ requestNo: 1 }, { sparse: true });
complaintSchema.index({ status: 1, createdAt: -1 });

complaintSchema.pre('save', async function () {
  if (this.complaintId) return;
  const year = new Date().getFullYear();
  const seq = await Counter.next(`complaint-${year}`);
  this.complaintId = `DNH-${year}-${String(seq).padStart(5, '0')}`;
});

complaintSchema.statics.STATUSES = STATUSES;
complaintSchema.statics.nextRequestNo = async function () {
  const year = new Date().getFullYear();
  const seq = await Counter.next(`request-${year}`);
  return `REQ-${year}-${String(seq).padStart(5, '0')}`;
};

module.exports = mongoose.model('Complaint', complaintSchema);
