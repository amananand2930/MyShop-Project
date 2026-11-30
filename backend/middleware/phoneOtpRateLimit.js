const crypto = require("crypto");
const PhoneOtpRateLimit = require("../models/PhoneOtpRateLimit");

const fingerprint = (kind, value) => crypto.createHmac("sha256", process.env.JWT_SECRET || "myshop-rate-limit")
  .update(`${kind}\0${value}`)
  .digest("hex");

const consumeBucket = async (key, max, windowMs) => {
  const now = new Date();
  const cutoff = new Date(now.getTime() - windowMs);
  for (let tries = 0; tries < 5; tries += 1) {
    const current = await PhoneOtpRateLimit.findOne({ key });
    if (!current) {
      try {
        await PhoneOtpRateLimit.create({ key, windowStartedAt: now, count: 1, deleteAt: new Date(now.getTime() + windowMs) });
        return true;
      } catch (error) {
        if (error.code === 11000) continue;
        throw error;
      }
    }
    if (current.windowStartedAt <= cutoff) {
      const reset = await PhoneOtpRateLimit.updateOne(
        { _id: current._id, windowStartedAt: current.windowStartedAt },
        { $set: { windowStartedAt: now, count: 1, deleteAt: new Date(now.getTime() + windowMs) } }
      );
      if (reset.modifiedCount) return true;
      continue;
    }
    if (current.count >= max) return false;
    const incremented = await PhoneOtpRateLimit.updateOne(
      { _id: current._id, count: current.count },
      { $inc: { count: 1 } }
    );
    if (incremented.modifiedCount) return true;
  }
  return false;
};

const phoneOtpRateLimit = (action) => async (req, res, next) => {
  const limits = action === "send"
    ? { windowMs: 60 * 60 * 1000, ipMax: 20, phoneMax: 3 }
    : { windowMs: 15 * 60 * 1000, ipMax: 30, phoneMax: 8 };
  try {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const phone = typeof req.body?.phone === "string" ? req.body.phone : "invalid";
    if (action === "send" && !await consumeBucket(fingerprint("send:phone-cooldown", phone), 1, 60 * 1000)) {
      return res.status(429).json({ message: "Please wait before requesting another OTP." });
    }
    const ipAllowed = await consumeBucket(fingerprint(`${action}:ip`, ip), limits.ipMax, limits.windowMs);
    const phoneAllowed = await consumeBucket(fingerprint(`${action}:phone`, phone), limits.phoneMax, limits.windowMs);
    if (!ipAllowed || !phoneAllowed) return res.status(429).json({ message: "Too many mobile verification requests. Please try again later." });
    return next();
  } catch {
    return res.status(503).json({ message: "Mobile verification is temporarily unavailable." });
  }
};

module.exports = phoneOtpRateLimit;
