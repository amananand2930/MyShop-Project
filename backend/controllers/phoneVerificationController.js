const mongoose = require("mongoose");
const User = require("../models/User");
const PhoneVerification = require("../models/PhoneVerification");
const { sendOtp, verifyOtp } = require("../services/otpService");

const isValidPhone = (phone) => typeof phone === "string" && /^\+[1-9]\d{7,14}$/.test(phone);

const sendPhoneOtp = async (req, res) => {
  const { phone } = req.body || {};
  if (!isValidPhone(phone)) return res.status(400).json({ message: "Enter a valid mobile number with country code." });

  try {
    const now = new Date();
    if (await User.exists({ mobile: phone })) return res.status(409).json({ message: "This mobile number is already registered." });
    const existing = await PhoneVerification.findOne({ phone });
    if (existing?.consumedAt) return res.status(409).json({ message: "This mobile number is already registered." });
    if (existing?.resendAt > now) return res.status(429).json({ message: "Please wait before requesting another OTP." });
    const windowMs = 60 * 60 * 1000;
    if (existing && existing.windowStartedAt > new Date(now.getTime() - windowMs) && existing.sendsInWindow >= 3) {
      return res.status(429).json({ message: "OTP request limit reached. Please try again later." });
    }

    const requestId = await sendOtp(phone);
    const priorWindowIsCurrent = existing?.windowStartedAt > new Date(now.getTime() - windowMs);
    const challenge = await PhoneVerification.findOneAndUpdate(
      { phone },
      {
        $set: {
          requestId,
          expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
          resendAt: new Date(now.getTime() + 60 * 1000),
          windowStartedAt: priorWindowIsCurrent ? existing.windowStartedAt : now,
          sendsInWindow: priorWindowIsCurrent ? existing.sendsInWindow + 1 : 1,
          verifyAttempts: 0,
          verifiedAt: null,
          consumedAt: null,
          deleteAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );
    return res.status(200).json({ verificationId: String(challenge._id), expiresInSeconds: 300, resendInSeconds: 60 });
  } catch (error) {
    console.error("Mobile OTP send failed", { code: error.code || "OTP_SEND_FAILED" });
    return res.status(error.code === "OTP_CONFIGURATION_MISSING" ? 503 : 502).json({
      message: error.code === "OTP_CONFIGURATION_MISSING" ? "Mobile verification is not configured." : "OTP could not be sent. Please try again later.",
    });
  }
};

const verifyPhoneOtp = async (req, res) => {
  const { verificationId, phone, otp } = req.body || {};
  if (!mongoose.Types.ObjectId.isValid(verificationId) || !isValidPhone(phone) || typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
    return res.status(400).json({ message: "Enter the six-digit code sent to your mobile." });
  }
  try {
    const now = new Date();
    const challenge = await PhoneVerification.findOneAndUpdate(
      { _id: verificationId, phone, expiresAt: { $gt: now }, consumedAt: null, verifiedAt: null, verifyAttempts: { $lt: 5 } },
      { $inc: { verifyAttempts: 1 } },
      { new: true }
    );
    if (!challenge) return res.status(400).json({ message: "OTP has expired or verification attempts are exhausted. Request a new code." });

    await verifyOtp(phone, otp);
    challenge.verifiedAt = new Date();
    await challenge.save();
    return res.status(200).json({ message: "Mobile number verified." });
  } catch (error) {
    if (error.code === "OTP_CONFIGURATION_MISSING") return res.status(503).json({ message: "Mobile verification is not configured." });
    console.error("Mobile OTP verification failed", { code: error.code || "OTP_VERIFY_FAILED" });
    return res.status(400).json({ message: "That code could not be verified. Check it and try again." });
  }
};

module.exports = { sendPhoneOtp, verifyPhoneOtp, isValidPhone };
