const mongoose = require('mongoose');

// Simple key/value settings (e.g. the current academic year)
const settingSchema = new mongoose.Schema({ _id: String, value: mongoose.Schema.Types.Mixed }, { timestamps: true });

// Indian academic year starts in April: Nov 2026 -> "2026-27"
const defaultYear = (d = new Date()) => {
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
};

settingSchema.statics.academicYear = async function () {
  const s = await this.findById('academicYear').lean();
  return s?.value || defaultYear();
};
settingSchema.statics.defaultYear = defaultYear;

module.exports = mongoose.model('Setting', settingSchema);
