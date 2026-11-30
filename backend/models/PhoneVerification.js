const mongoose = require("mongoose");

const phoneVerificationSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true },
  requestId: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  resendAt: { type: Date, required: true },
  windowStartedAt: { type: Date, required: true },
  sendsInWindow: { type: Number, default: 1, min: 0 },
  verifyAttempts: { type: Number, default: 0, min: 0 },
  verifiedAt: Date,
  consumedAt: Date,
  deleteAt: { type: Date, default: () => new Date(Date.now() + 24 * 60 * 60 * 1000), index: { expires: 0 } },
}, { timestamps: true });

module.exports = mongoose.model("PhoneVerification", phoneVerificationSchema);
