const mongoose = require("mongoose");

const phoneOtpRateLimitSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  windowStartedAt: { type: Date, required: true },
  count: { type: Number, required: true, min: 1 },
  deleteAt: { type: Date, required: true, index: { expires: 0 } },
});

module.exports = mongoose.model("PhoneOtpRateLimit", phoneOtpRateLimitSchema);
