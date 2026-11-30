
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    mobile: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    countryCode: {
      type: String,
      trim: true,
    },
    mobileVerified: { type: Boolean, default: false },
    whatsappConsentAt: Date,
    smsConsentAt: Date,

    password: {
      type: String,
      // Google-only customers do not have a local password.
      required: false,
      select: false,
    },

    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("User", userSchema);
