// Mongoose schema for civilian and driver accounts.
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { randomInt } = require('crypto');

const userSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true, minlength: 2, maxlength: 50 },
  mobile: { type: String, required: true, unique: true, match: [/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'] },
  role: { type: String, enum: ['civilian', 'driver'], required: true },
  ambulanceNumber: { type: String, trim: true, uppercase: true },
  licenseNumber: { type: String, trim: true },
  otp: {
    code: String, // bcrypt hash; never store a plaintext OTP
    expiresAt: Date,
    attempts: { type: Number, default: 0 },
  },
  isVerified: { type: Boolean, default: false },
  status: { type: String, enum: ['available', 'busy', 'offline'], default: 'offline' },
  location: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], default: [78.0766, 10.9601] },
  },
  lastAlertSentAt: Date,
  alertCount: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

userSchema.index({ location: '2dsphere' });
userSchema.index({ role: 1, status: 1 });
userSchema.pre('save', function (next) { this.updatedAt = Date.now(); next(); });

userSchema.methods.generateOTP = async function () {
  // Fixed OTP is deliberately limited to local mock mode.
  const code = process.env.OTP_MOCK === 'true' ? '123456' : randomInt(100000, 1000000).toString();
  const expiryMinutes = Math.min(Math.max(Number.parseInt(process.env.OTP_EXPIRY_MINUTES || '5', 10), 1), 10);
  this.otp = {
    code: await bcrypt.hash(code, 10),
    expiresAt: new Date(Date.now() + expiryMinutes * 60 * 1000),
    attempts: 0,
  };
  return code;
};

userSchema.methods.verifyOTP = async function (inputCode) {
  if (!this.otp || !this.otp.code) return { valid: false, reason: 'No OTP generated' };
  if (!this.otp.expiresAt || this.otp.expiresAt.getTime() < Date.now()) return { valid: false, reason: 'OTP expired' };
  if (this.otp.attempts >= 5) return { valid: false, reason: 'Too many attempts' };
  let matches = false;
  try {
    matches = await bcrypt.compare(String(inputCode), this.otp.code);
  } catch (_error) {
    // Old plaintext OTP records from before the hash migration are rejected safely.
    this.otp = undefined;
    return { valid: false, reason: 'OTP expired. Please request a new code.' };
  }
  if (!matches) {
    this.otp.attempts += 1;
    return { valid: false, reason: 'Invalid OTP' };
  }
  this.otp = undefined;
  this.isVerified = true;
  return { valid: true };
};

module.exports = mongoose.model('User', userSchema);
