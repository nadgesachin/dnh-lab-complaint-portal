const router = require('express').Router();
const mongoose = require('mongoose');
const School = require('../models/School');
const User = require('../models/User');
const Complaint = require('../models/Complaint');
const Submission = require('../models/Submission');
const Inspection = require('../models/Inspection');
const Setting = require('../models/Setting');
const { asyncH } = require('../utils');

const OPEN = ['Pending', 'In Progress'];
const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

router.get('/', asyncH(async (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const match = isAdmin ? {} : { teacher: new mongoose.Types.ObjectId(req.user._id) };

  const [byStatus, recent] = await Promise.all([
    Complaint.aggregate([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Complaint.find(match).sort({ createdAt: -1 }).limit(6)
      .populate('school', 'name').populate('component', 'name').populate('teacher', 'name').lean(),
  ]);
  const status = { Pending: 0, 'In Progress': 0, Resolved: 0, Rejected: 0 };
  byStatus.forEach((s) => { status[s._id] = s.n; });
  const out = { complaints: Object.values(status).reduce((a, b) => a + b, 0), status, recent };

  if (isAdmin) {
    const [schools, teachers, byComponent, topSchools] = await Promise.all([
      School.countDocuments(),
      User.countDocuments({ role: 'teacher' }),
      Complaint.aggregate([
        { $group: { _id: '$component', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 6 },
        { $lookup: { from: 'components', localField: '_id', foreignField: '_id', as: 'c' } },
        { $project: { n: 1, name: { $first: '$c.name' } } },
      ]),
      Complaint.aggregate([
        { $match: { status: { $in: ['Pending', 'In Progress'] } } },
        { $group: { _id: '$school', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 5 },
        { $lookup: { from: 'schools', localField: '_id', foreignField: '_id', as: 's' } },
        { $project: { n: 1, name: { $first: '$s.name' } } },
      ]),
    ]);
    Object.assign(out, { schools, teachers, byComponent, topSchools });
  }
  res.json(out);
}));

// Admin "work queue": everything that is waiting for the admin, in one call, for the home page
router.get('/work', asyncH(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'You do not have permission to do this' });
  const year = await Setting.academicYear();
  const today = todayIST();
  const weekAgo = new Date(Date.now() - 7 * 86400e3);
  const [pending, inProgress, overdue, reopened, unassigned, resolvedWeek, newWeek, oldest,
    activeSchools, subs, inspOpen, recentSubs] = await Promise.all([
    Complaint.countDocuments({ status: 'Pending' }),
    Complaint.countDocuments({ status: 'In Progress' }),
    Complaint.countDocuments({ status: { $in: OPEN }, dueDate: { $gt: '', $lt: today } }),
    Complaint.countDocuments({ status: { $in: OPEN }, reopenCount: { $gt: 0 } }),
    Complaint.countDocuments({ status: { $in: OPEN }, $or: [{ assignedTo: { $exists: false } }, { assignedTo: '' }] }),
    Complaint.countDocuments({ status: 'Resolved', updatedAt: { $gte: weekAgo } }),
    Complaint.countDocuments({ createdAt: { $gte: weekAgo } }),
    Complaint.find({ status: { $in: OPEN } }).sort({ createdAt: 1 }).limit(6)
      .select('complaintId requestNo status createdAt dueDate reopenCount school component systemNumber quantity')
      .populate('school', 'name').populate('component', 'name').lean(),
    School.countDocuments({ isActive: true }),
    Submission.aggregate([{ $match: { academicYear: year } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Inspection.countDocuments({ status: { $in: ['Open', 'In Progress'] } }),
    Submission.find({ academicYear: year, status: 'Submitted' }).sort({ submittedAt: 1 }).limit(5)
      .select('school submittedAt').populate('school', 'name').lean(),
  ]);
  const sub = { Draft: 0, Submitted: 0, Returned: 0, Approved: 0 };
  subs.forEach((x) => { if (x._id in sub) sub[x._id] = x.n; });
  const started = sub.Draft + sub.Submitted + sub.Returned + sub.Approved;
  res.json({
    year,
    complaints: { pending, inProgress, overdue, reopened, unassigned, resolvedWeek, newWeek, oldest },
    submissions: { ...sub, notStarted: Math.max(0, activeSchools - started), schools: activeSchools, awaiting: recentSubs },
    inspections: { open: inspOpen },
  });
}));

module.exports = router;
