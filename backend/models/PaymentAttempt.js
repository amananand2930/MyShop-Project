const mongoose = require("mongoose");

const paymentAttemptSchema = new mongoose.Schema(
  {
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
    },
    products: [
      {
        productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true, min: 0 },
        quantity: { type: Number, required: true, min: 1 },
      },
    ],
    totalAmount: { type: Number, required: true, min: 0 },
    customerName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    address: { type: String, required: true, trim: true },
    paymentMode: { type: String, enum: ["CHECKOUT", "UPI_QR"], default: "CHECKOUT" },
    razorpayOrderId: { type: String, unique: true, sparse: true },
    razorpayQrCodeId: { type: String, unique: true, sparse: true },
    razorpayQrImageUrl: String,
    razorpayQrExpiresAt: Date,
    razorpayQrLastCheckedAt: Date,
    razorpayPaymentId: { type: String, unique: true, sparse: true },
    status: {
      type: String,
      enum: ["CREATING", "PENDING", "FAILED", "PAID", "PAID_NEEDS_REVIEW", "ERROR"],
      default: "CREATING",
    },
    lastFailureCode: String,
    lastFailureDiagnostics: {
      status: String,
      code: String,
      description: String,
      field: String,
      reason: String,
    },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
  },
  { timestamps: true }
);

paymentAttemptSchema.index({ customerId: 1, idempotencyKey: 1 }, { unique: true });

module.exports = mongoose.model("PaymentAttempt", paymentAttemptSchema);
