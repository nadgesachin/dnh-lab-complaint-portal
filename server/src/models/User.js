const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 50,
      match: [/^[a-z0-9._-]{3,50}$/, 'Username may only contain letters, numbers, dot, dash and underscore (min 3)'] },
    password: { type: String, required: true, select: false },
    // admin = UT Super Admin, operator = District/Block data operator, teacher = School data entry user,
    // viewer = senior officer (read-only), auditor = read-only + change history
    role: { type: String, enum: ['admin', 'operator', 'teacher', 'viewer', 'auditor'], required: true },
    phone: { type: String, trim: true, maxlength: 15 },
    email: { type: String, trim: true, lowercase: true, maxlength: 120 },
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School' },
    // Geography assigned to an operator (block empty = whole district)
    district: { type: String, trim: true, maxlength: 20 },
    block: { type: String, trim: true, maxlength: 100 },
    designation: { type: String, trim: true, maxlength: 100 },
    isActive: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false }, // set true explicitly when admin issues a password
    passwordChangedAt: Date,
    // Bumped on every password change/reset; tokens carry it, so older tokens stop working at once
    tokenVersion: { type: Number, default: 0 },
    // Brute-force protection (see routes/auth.js)
    failedLogins: { type: Number, default: 0 },
    lockUntil: Date,
    lastLoginAt: Date,
  },
  { timestamps: true }
);

userSchema.index({ role: 1, school: 1 });

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
  // Tokens issued before this moment become invalid (see auth middleware)
  if (!this.isNew) {
    this.passwordChangedAt = new Date(Date.now() - 1000);
    this.tokenVersion = (this.tokenVersion || 0) + 1;
  }
});

userSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(String(plain || ''), this.password);
};

module.exports = mongoose.model('User', userSchema);
