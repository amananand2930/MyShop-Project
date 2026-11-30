
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const { isValidPhone } = require("./phoneVerificationController");
const googleClient = new OAuth2Client();

// List customer-safe fields for the protected admin workspace.
const getAdminCustomers = async (req, res) => {
  try {
    const customers = await User.find({ role: "user" })
      .select("name email mobile mobileVerified whatsappConsentAt smsConsentAt createdAt")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json(customers);
  } catch (error) {
    console.error("Get customers error:", error.message);
    return res.status(500).json({ message: "Failed to fetch customers." });
  }
};

// Generate JWT Token
const generateToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing in .env file");
  }

  return jwt.sign(
    {
      id: user._id.toString(),
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "1d",
    }
  );
};

// User Registration
const registration = async (req, res) => {
  try {
    const { name, email, password, confirmPassword, phone, countryCode, whatsappConsent, smsConsent } = req.body;

    if (typeof name !== "string" || !name.trim() || typeof email !== "string" || !email.trim() || typeof password !== "string") {
      return res.status(400).json({
        message: "Please provide your name, email, mobile number and password.",
      });
    }
    if (typeof countryCode !== "string" || !/^\+[1-9]\d{0,2}$/.test(countryCode) || !isValidPhone(phone) || !phone.startsWith(countryCode) || phone.length <= countryCode.length + 3) {
      return res.status(400).json({ message: "Enter a valid mobile number and country code." });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({
        message: "Please enter a valid email address.",
      });
    }

    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({
        message: "Password must be between 8 and 72 characters.",
      });
    }
    if (password !== confirmPassword) return res.status(400).json({ message: "Passwords do not match." });

    // Check existing user
    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        message: "Email already registered.",
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create normal user
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      mobile: phone,
      countryCode,
      mobileVerified: false,
      whatsappConsentAt: whatsappConsent === true ? new Date() : undefined,
      smsConsentAt: smsConsent === true ? new Date() : undefined,
      role: "user",
    });

    const token = generateToken(user);

    return res.status(201).json({
      message: "Registration successful.",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        countryCode: user.countryCode,
        mobileVerified: user.mobileVerified,
        role: user.role,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      const duplicateEmail = error.keyPattern?.email || error.keyValue?.email;
      return res.status(409).json({ message: duplicateEmail ? "Email already registered." : "Mobile number already registered." });
    }
    console.error("Registration failed", { code: error.code || "REGISTRATION_FAILED" });

    return res.status(500).json({
      message: "Registration failed.",
    });
  }
};

// User Login
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Please provide email and password.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({
      email: normalizedEmail,
    }).select("+password");

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    if (user.role !== "user") {
      return res.status(403).json({
        message: "Please use the correct login panel.",
      });
    }

    const isMatch = user.password && await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    const token = generateToken(user);

    return res.status(200).json({
      message: "Login successful.",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        mobileVerified: user.mobileVerified,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login failed", { code: error.code || "LOGIN_FAILED" });

    return res.status(500).json({
      message: "Login failed.",
    });
  }
};

// Google Identity Services sends a signed ID token; all identity fields are read
// from Google's verified payload, never from client supplied profile data.
const googleLogin = async (req, res) => {
  try {
    const { credential } = req.body;
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).json({ message: "Google sign-in is not configured." });
    if (typeof credential !== "string" || !credential) {
      return res.status(400).json({ message: "Google credential is required." });
    }

    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: clientId });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      return res.status(401).json({ message: "Google account could not be verified." });
    }
    const normalizedEmail = payload.email.trim().toLowerCase();
    let user = await User.findOne({ email: normalizedEmail });
    if (user?.role === "admin") {
      return res.status(403).json({ message: "Please use the correct login panel." });
    }
    if (!user) {
      return res.status(428).json({ message: "Please create your account with mobile verification first." });
    }
    if (!user || user.role !== "user") {
      return res.status(403).json({ message: "Please use the correct login panel." });
    }
    return res.status(200).json({
      message: "Google sign-in successful.",
      token: generateToken(user),
      user: { id: user._id, name: user.name, email: user.email, mobile: user.mobile, mobileVerified: user.mobileVerified, role: "user" },
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "An account with this email already exists. Please try again." });
    return res.status(401).json({ message: "Google sign-in could not be verified. Please try again." });
  }
};

// Admin Login
const adminLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Please provide email and password.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const admin = await User.findOne({
      email: normalizedEmail,
    }).select("+password");

    if (!admin || admin.role !== "admin") {
      return res.status(401).json({
        message: "Invalid admin credentials.",
      });
    }

    const isMatch = await bcrypt.compare(password, admin.password);

    if (!isMatch) {
      return res.status(401).json({
        message: "Invalid admin credentials.",
      });
    }

    const token = generateToken(admin);

    return res.status(200).json({
      message: "Admin login successful.",
      token,
      user: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
      },
    });
  } catch (error) {
    console.error("Admin login failed", { code: error.code || "ADMIN_LOGIN_FAILED" });

    return res.status(500).json({
      message: "Admin login failed.",
    });
  }
};

// Verify an existing customer session using the shared JWT middleware.
const customerSession = (req, res) => {
  if (req.user.role !== "user") {
    return res.status(403).json({
      message: "Customer login required.",
    });
  }

  return res.status(200).json({
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      mobile: req.user.mobile,
      mobileVerified: Boolean(req.user.mobileVerified),
      whatsappConsent: Boolean(req.user.whatsappConsentAt),
      smsConsent: Boolean(req.user.smsConsentAt),
      role: req.user.role,
    },
  });
};

// Export functions
module.exports = {
  registration,
  login,
  googleLogin,
  adminLogin,
  customerSession,
  getAdminCustomers,
};
