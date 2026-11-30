const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  channel: { type: String, enum: ["WHATSAPP", "SMS"], required: true },
  event: { type: String, enum: ["ORDER_CONFIRMATION", "PAYMENT_CONFIRMATION", "COD_ORDER_CONFIRMATION", "ORDER_SHIPPED", "ORDER_DELIVERED", "INVOICE_AVAILABLE"], required: true },
  status: { type: String, enum: ["SKIPPED", "SENDING", "ACCEPTED", "FAILED", "UNKNOWN"], required: true },
  attempts: { type: Number, default: 0, min: 0 },
  providerMessageId: String,
  providerStatus: String,
  lastErrorCode: String,
  sentAt: Date,
}, { timestamps: true });

notificationSchema.index({ orderId: 1, channel: 1, event: 1 }, { unique: true });

module.exports = mongoose.model("Notification", notificationSchema);
