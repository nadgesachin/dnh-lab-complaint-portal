const router = require('express').Router();
const mongoose = require('mongoose');
const School = require('../models/School');
const User = require('../models/User');
const Complaint = require('../models/Complaint');
const { asyncH } = require('../utils');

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

module.exports = router;
