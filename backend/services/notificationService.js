const Notification = require("../models/Notification");
const User = require("../models/User");
const { createInvoiceDownloadUrl } = require("./invoiceService");
const { sendWhatsAppTemplate } = require("./whatsappService");
const { sendOrderSms } = require("./smsService");

const EVENT_NAMES = new Set([
  "ORDER_CONFIRMATION", "PAYMENT_CONFIRMATION", "COD_ORDER_CONFIRMATION",
  "ORDER_SHIPPED", "ORDER_DELIVERED", "INVOICE_AVAILABLE",
]);

const configFor = (channel, event) => channel === "WHATSAPP"
  ? process.env[`META_TEMPLATE_${event}`]
  : process.env[`MSG91_FLOW_${event}`];

const deliver = async (channel, event, user, order) => {
  if (process.env.CUSTOMER_NOTIFICATIONS_ENABLED !== "true") {
    const error = new Error("CUSTOMER_NOTIFICATIONS_DISABLED");
    error.code = "CUSTOMER_NOTIFICATIONS_DISABLED";
    error.skipped = true;
    throw error;
  }
  const template = configFor(channel, event);
  const validMobile = typeof user.mobile === "string" && /^\+[1-9]\d{7,14}$/.test(user.mobile);
  if (!validMobile || !user.mobileVerified || !(channel === "WHATSAPP" ? user.whatsappConsentAt : user.smsConsentAt)) {
    const error = new Error("CUSTOMER_NOT_OPTED_IN_OR_MOBILE_UNVERIFIED");
    error.code = "CUSTOMER_NOT_OPTED_IN_OR_MOBILE_UNVERIFIED";
    error.skipped = true;
    throw error;
  }
  if (!template) {
    const error = new Error("NOTIFICATION_TEMPLATE_NOT_CONFIGURED");
    error.code = "NOTIFICATION_TEMPLATE_NOT_CONFIGURED";
    error.skipped = true;
    throw error;
  }
  if (channel === "WHATSAPP") {
    const invoiceUrl = event === "INVOICE_AVAILABLE" ? createInvoiceDownloadUrl(order) : undefined;
    return sendWhatsAppTemplate({
      phone: user.mobile,
      template,
      language: process.env.META_WHATSAPP_TEMPLATE_LANGUAGE || "en_US",
      order,
      invoiceUrl,
    });
  }
  return sendOrderSms({ phone: user.mobile, event, order });
};

const sendOrderNotification = async (order, event, channel) => {
  if (!order?.customerId || !EVENT_NAMES.has(event) || !["WHATSAPP", "SMS"].includes(channel)) return { skipped: true };
  let notification;
  try {
    notification = await Notification.create({
      orderId: order._id,
      customerId: order.customerId,
      channel,
      event,
      status: "SENDING",
      attempts: 1,
    });
  } catch (error) {
    if (error.code === 11000) return { skipped: true };
    throw error;
  }

  let providerAccepted = false;
  try {
    const user = await User.findById(order.customerId).select("mobile mobileVerified whatsappConsentAt smsConsentAt").lean();
    if (!user) throw Object.assign(new Error("CUSTOMER_NOT_FOUND"), { code: "CUSTOMER_NOT_FOUND", skipped: true });
    const result = await deliver(channel, event, user, order);
    providerAccepted = true;
    await Notification.updateOne({ _id: notification._id, status: "SENDING" }, {
      $set: { status: "ACCEPTED", providerMessageId: result.messageId, providerStatus: result.status, sentAt: new Date() },
    });
    return { sent: true };
  } catch (error) {
    const status = providerAccepted || error.ambiguous ? "UNKNOWN" : (error.skipped ? "SKIPPED" : "FAILED");
    const code = String(error.code || "NOTIFICATION_DELIVERY_FAILED").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
    await Notification.updateOne({ _id: notification._id, status: "SENDING" }, {
      $set: { status, lastErrorCode: code, providerStatus: error.providerStatus ? String(error.providerStatus) : undefined },
    });
    console.error("Customer notification delivery failed", { notificationId: String(notification._id), channel, event, code });
    return { sent: false, status, code };
  }
};

const sendOrderEvent = async (order, event) => Promise.all([
  sendOrderNotification(order, event, "WHATSAPP"),
  sendOrderNotification(order, event, "SMS"),
]);

const retryOrderNotification = async (notificationId) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, status: { $in: ["FAILED", "SKIPPED"] } },
    { $set: { status: "SENDING", lastErrorCode: "" }, $inc: { attempts: 1 } },
    { new: true }
  );
  if (!notification) return { sent: false, skipped: true };
  const Order = require("../models/Order");
  let providerAccepted = false;
  try {
    const order = await Order.findById(notification.orderId);
    const user = await User.findById(notification.customerId).select("mobile mobileVerified whatsappConsentAt smsConsentAt").lean();
    if (!order || !user) throw Object.assign(new Error("NOTIFICATION_RECIPIENT_NOT_FOUND"), { code: "NOTIFICATION_RECIPIENT_NOT_FOUND" });
    const result = await deliver(notification.channel, notification.event, user, order);
    providerAccepted = true;
    await Notification.updateOne({ _id: notification._id, status: "SENDING" }, {
      $set: { status: "ACCEPTED", providerMessageId: result.messageId, providerStatus: result.status, sentAt: new Date() },
    });
    return { sent: true };
  } catch (error) {
    const status = providerAccepted || error.ambiguous ? "UNKNOWN" : (error.skipped ? "SKIPPED" : "FAILED");
    const code = String(error.code || "NOTIFICATION_DELIVERY_FAILED").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
    await Notification.updateOne({ _id: notification._id, status: "SENDING" }, { $set: { status, lastErrorCode: code } });
    console.error("Customer notification retry failed", { notificationId: String(notification._id), channel: notification.channel, event: notification.event, code });
    return { sent: false, status, code };
  }
};

module.exports = { sendOrderEvent, retryOrderNotification };
