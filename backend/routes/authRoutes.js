
const express = require("express");

const {
  adminLogin,
  registration,
  login,
  googleLogin,
  customerSession,
  getAdminCustomers,
} = require("../controllers/authController");
const { sendPhoneOtp, verifyPhoneOtp } = require("../controllers/phoneVerificationController");
const phoneOtpRateLimit = require("../middleware/phoneOtpRateLimit");
const { protect, adminOnly } = require("../middleware/authMiddleware");

const router = express.Router();

// Normal user registration
router.post("/register", registration);
router.post("/phone/send-otp", phoneOtpRateLimit("send"), sendPhoneOtp);
router.post("/phone/verify-otp", phoneOtpRateLimit("verify"), verifyPhoneOtp);

// Normal user login
router.post("/login", login);

// Google customer sign-in; only verified Google identities can reach this path.
router.post("/google", googleLogin);

// Admin login
router.post("/admin/login", adminLogin);

// Verify that the current bearer token belongs to a customer.
router.get("/customer/session", protect, customerSession);

// Customer directory returns only non-sensitive fields and is admin-only.
router.get("/customers", protect, adminOnly, getAdminCustomers);

module.exports = router;
