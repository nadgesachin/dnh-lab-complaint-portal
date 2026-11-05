const mongoose = require('mongoose');
const { ENUMS } = require('../ict/spec');

// Block master (dropdown depends on the district). Maintained centrally by the UT admin.
const blockSchema = new mongoose.Schema(
  {
    district: { type: String, enum: ENUMS.district, required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
blockSchema.index({ district: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Block', blockSchema);
