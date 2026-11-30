const mongoose = require("mongoose");
const Order = require("../models/Order");
const Product = require("../models/Product");
const Notification = require("../models/Notification");
const { deliverInvoiceEmail, generateInvoicePdf, paymentStatusLabel, verifyInvoiceDownloadToken } = require("../services/invoiceService");
const { sendOrderEvent, retryOrderNotification: retryNotificationDelivery } = require("../services/notificationService");

const validIdempotencyKey = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{12,128}$/.test(value);

const createInvoiceNumber = (order) => {
  const date = new Date(order.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, "");
  return `SZ-${date}-${String(order._id).replace(/[^a-f0-9]/gi, "").toUpperCase()}`;
};

const getProductQuantities = (items) => {
  if (!Array.isArray(items) || !items.length) {
    const error = new Error("Please provide products for this order.");
    error.statusCode = 400;
    throw error;
  }

  const quantities = new Map();
  for (const item of items) {
    if (!item?.productId || !mongoose.Types.ObjectId.isValid(item.productId) || !Number.isInteger(item.quantity) || item.quantity < 1) {
      const error = new Error("Invalid product ID or quantity.");
      error.statusCode = 400;
      throw error;
    }
    const id = String(item.productId);
    const quantity = (quantities.get(id) || 0) + item.quantity;
    if (!Number.isSafeInteger(quantity)) {
      const error = new Error("Invalid product quantity.");
      error.statusCode = 400;
      throw error;
    }
    quantities.set(id, quantity);
  }
  return quantities;
};

const placeCodOrder = async ({ customer, address, items, idempotencyKey }) => {
  const quantities = getProductQuantities(items);
  const session = await mongoose.startSession();
  let savedOrder;
  try {
    await session.withTransaction(async () => {
      const products = [];
      let totalAmount = 0;
      for (const [productId, quantity] of quantities) {
        const product = await Product.findOneAndUpdate(
          { _id: productId, stock: { $gte: quantity } },
          { $inc: { stock: -quantity } },
          { new: true, session }
        );
        if (!product) {
          const exists = await Product.exists({ _id: productId }).session(session);
          const error = new Error(exists ? `Insufficient stock for product ID: ${productId}` : `Product not found: ${productId}`);
          error.statusCode = exists ? 400 : 404;
          throw error;
        }
        products.push({ productId: product._id, name: product.name, price: product.price, quantity });
        totalAmount += product.price * quantity;
      }

      const order = new Order({
        products,
        totalAmount,
        customerName: customer.name,
        email: customer.email,
        customerId: customer._id,
        address,
        paymentMethod: "COD",
        paymentStatus: "PENDING",
        idempotencyKey,
      });
      order.invoiceNumber = createInvoiceNumber(order);
      await order.save({ session });
      savedOrder = order;
    });
    return savedOrder;
  } finally {
    await session.endSession();
  }
};

const createOrder = async (req, res) => {
  const { address, products } = req.body || {};
  const idempotencyKey = req.get("Idempotency-Key");
  if (typeof address !== "string" || !address.trim()) {
    return res.status(400).json({ message: "Please provide a delivery address." });
  }
  if (!validIdempotencyKey(idempotencyKey)) {
    return res.status(400).json({ message: "Invalid order request key." });
  }

  try {
    const existing = await Order.findOne({ customerId: req.user._id, idempotencyKey });
    if (existing) return res.status(200).json({ message: "Order was already placed.", order: existing });

    const order = await placeCodOrder({
      customer: req.user,
      address: address.trim(),
      items: products,
      idempotencyKey,
    });
    const emailResult = await deliverInvoiceEmail(order._id);
    const freshOrder = await Order.findById(order._id);
    for (const event of ["COD_ORDER_CONFIRMATION", "INVOICE_AVAILABLE"]) sendOrderEvent(freshOrder || order, event).catch(() => {});
    return res.status(201).json({
      message: "Order placed successfully.",
      invoiceEmailStatus: emailResult.sent ? "sent" : (freshOrder?.invoiceEmailStatus || "failed"),
      order: freshOrder || order,
    });
  } catch (error) {
    if (error.code === 11000 && idempotencyKey) {
      const existing = await Order.findOne({ customerId: req.user._id, idempotencyKey });
      if (existing) return res.status(200).json({ message: "Order was already placed.", order: existing });
    }
    console.error("Create order error:", error.message);
    return res.status(error.statusCode || 500).json({
      message: error.statusCode ? error.message : "Failed to place order.",
    });
  }
};

const getAllOrders = async (req, res) => {
  try {
    await Notification.updateMany(
      { status: "SENDING", updatedAt: { $lt: new Date(Date.now() - 10 * 60 * 1000) } },
      { $set: { status: "UNKNOWN", lastErrorCode: "DELIVERY_OUTCOME_UNKNOWN" } }
    );
    const orders = await Order.find().sort({ createdAt: -1 });
    const notifications = await Notification.find({ orderId: { $in: orders.map((order) => order._id) } })
      .select("orderId channel event status attempts lastErrorCode providerStatus sentAt")
      .lean();
    const byOrder = new Map();
    for (const notification of notifications) {
      const key = String(notification.orderId);
      byOrder.set(key, [...(byOrder.get(key) || []), notification]);
    }
    return res.status(200).json(orders.map((order) => ({ ...order.toObject(), notifications: byOrder.get(String(order._id)) || [] })));
  } catch (error) {
    console.error("Get orders error:", error.message);
    return res.status(500).json({ message: "Failed to fetch orders." });
  }
};

const getMyOrders = async (req, res) => {
  try {
    const orders = await Order.find({ customerId: req.user._id })
      .select("invoiceNumber createdAt totalAmount paymentMethod paymentStatus status invoiceEmailStatus products")
      .sort({ createdAt: -1 })
      .lean();
    return res.status(200).json(orders);
  } catch (error) {
    console.error("Customer order list failed", { code: error.code || "CUSTOMER_ORDERS_FAILED" });
    return res.status(500).json({ message: "Your orders could not be loaded." });
  }
};

const findCustomerOrder = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ message: "Invalid order ID." });
    return null;
  }
  const order = await Order.findOne({ _id: req.params.id, customerId: req.user._id });
  if (!order) {
    res.status(404).json({ message: "Order not found." });
    return null;
  }
  if (!order.invoiceNumber) {
    order.invoiceNumber = createInvoiceNumber(order);
    await order.save();
  }
  return order;
};

const getCustomerInvoice = async (req, res) => {
  try {
    const order = await findCustomerOrder(req, res);
    if (!order) return;
    const subtotal = (order.products || []).reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);
    const invoice = {
      invoiceNumber: order.invoiceNumber,
      orderId: String(order._id),
      orderDate: order.createdAt,
      customer: {
        name: order.customerName,
        email: order.email,
        mobile: req.user.mobileVerified ? req.user.mobile : "",
        address: order.address,
      },
      products: order.products,
      subtotal,
      deliveryCharges: Number(order.deliveryCharges ?? order.deliveryCharge ?? 0),
      discount: Number(order.discountAmount ?? order.discount ?? 0),
      totalAmount: order.totalAmount,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      paymentStatusLabel: paymentStatusLabel(order.paymentStatus),
      fulfilmentStatus: order.status,
      invoiceEmailStatus: order.invoiceEmailStatus,
    };
    return res.status(200).json(invoice);
  } catch (error) {
    console.error("Customer invoice lookup failed", { code: error.code || "CUSTOMER_INVOICE_FAILED" });
    return res.status(500).json({ message: "Invoice could not be loaded." });
  }
};

const downloadCustomerInvoice = async (req, res) => {
  try {
    const order = await findCustomerOrder(req, res);
    if (!order) return;
    const pdf = await generateInvoicePdf({
      ...(order.toObject ? order.toObject() : order),
      mobile: req.user.mobileVerified ? req.user.mobile : "",
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${order.invoiceNumber}.pdf"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).send(pdf);
  } catch (error) {
    console.error("Customer invoice download failed", { code: error.code || "CUSTOMER_INVOICE_DOWNLOAD_FAILED" });
    return res.status(500).json({ message: "Invoice PDF could not be downloaded." });
  }
};

const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const allowedStatuses = ["Pending", "Processing", "Shipped", "Delivered", "Failed", "Cancelled"];
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid order ID." });
    if (!allowedStatuses.includes(status)) return res.status(400).json({ message: "Invalid order status." });
    const previous = await Order.findById(id);
    if (!previous) return res.status(404).json({ message: "Order not found." });
    const order = await Order.findByIdAndUpdate(id, { status }, { new: true, runValidators: true });
    if (!order) return res.status(404).json({ message: "Order not found." });
    if (previous.status !== status && status === "Shipped") sendOrderEvent(order, "ORDER_SHIPPED").catch(() => {});
    if (previous.status !== status && status === "Delivered") sendOrderEvent(order, "ORDER_DELIVERED").catch(() => {});
    return res.status(200).json({ message: "Order status updated successfully.", order });
  } catch (error) {
    console.error("Update order error:", error.message);
    return res.status(500).json({ message: "Failed to update order status." });
  }
};

const DELIVERY_PERIODS = {
  daily: { unit: "day", count: 7 },
  weekly: { unit: "week", count: 8 },
  monthly: { unit: "month", count: 12 },
  yearly: { unit: "year", count: 5 },
};

const startOfUtcPeriod = (date, unit) => {
  const start = new Date(date);
  if (unit === "day") start.setUTCHours(0, 0, 0, 0);
  if (unit === "week") {
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  }
  if (unit === "month") {
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(1);
  }
  if (unit === "year") {
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCMonth(0, 1);
  }
  return start;
};

const shiftUtcPeriod = (date, unit, amount) => {
  const shifted = new Date(date);
  if (unit === "day") shifted.setUTCDate(shifted.getUTCDate() + amount);
  if (unit === "week") shifted.setUTCDate(shifted.getUTCDate() + amount * 7);
  if (unit === "month") shifted.setUTCMonth(shifted.getUTCMonth() + amount);
  if (unit === "year") shifted.setUTCFullYear(shifted.getUTCFullYear() + amount);
  return shifted;
};

const deliveryBucketLabel = (date, unit) => {
  if (unit === "day") return new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: "UTC" }).format(date);
  if (unit === "month") return new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" }).format(date);
  if (unit === "year") return new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: "UTC" }).format(date);
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(date);
};

const getDeliveryAnalytics = async (req, res) => {
  const period = req.query.period || "monthly";
  const configuration = DELIVERY_PERIODS[period];
  if (!configuration) return res.status(400).json({ message: "Choose daily, weekly, monthly, or yearly analytics." });

  try {
    const { unit, count } = configuration;
    const currentStart = startOfUtcPeriod(new Date(), unit);
    const rangeStart = shiftUtcPeriod(currentStart, unit, -(count - 1));
    const rangeEnd = shiftUtcPeriod(currentStart, unit, 1);
    const rows = await Order.aggregate([
      { $match: { createdAt: { $gte: rangeStart, $lt: rangeEnd } } },
      {
        $project: {
          bucket: { $dateTrunc: { date: "$createdAt", unit, ...(unit === "week" ? { startOfWeek: "monday" } : {}), timezone: "UTC" } },
          deliveryStatus: {
            $switch: {
              branches: [
                { case: { $in: ["$status", ["Pending", "Processing"]] }, then: "pending" },
                { case: { $eq: ["$status", "Delivered"] }, then: "delivered" },
                { case: { $eq: ["$status", "Shipped"] }, then: "shipped" },
                { case: { $eq: ["$status", "Failed"] }, then: "failed" },
                { case: { $eq: ["$status", "Cancelled"] }, then: "cancelled" },
              ],
              default: null,
            },
          },
        },
      },
      { $match: { deliveryStatus: { $ne: null } } },
      { $group: { _id: { bucket: "$bucket", status: "$deliveryStatus" }, count: { $sum: 1 } } },
      { $sort: { "_id.bucket": 1 } },
    ]);

    const statusKeys = ["delivered", "pending", "shipped", "failed", "cancelled"];
    const byBucket = new Map();
    for (const row of rows) {
      const key = new Date(row._id.bucket).toISOString();
      if (!byBucket.has(key)) byBucket.set(key, Object.fromEntries(statusKeys.map((status) => [status, 0])));
      byBucket.get(key)[row._id.status] = row.count;
    }
    const buckets = Array.from({ length: count }, (_, index) => {
      const date = shiftUtcPeriod(rangeStart, unit, index);
      const key = date.toISOString();
      return { key, label: deliveryBucketLabel(date, unit), ...(byBucket.get(key) || Object.fromEntries(statusKeys.map((status) => [status, 0]))) };
    });
    const summary = Object.fromEntries(statusKeys.map((status) => [status, buckets.reduce((total, bucket) => total + bucket[status], 0)]));
    const totalOrders = statusKeys.reduce((total, status) => total + summary[status], 0);
    return res.status(200).json({
      period,
      range: { start: rangeStart, end: rangeEnd },
      buckets,
      summary: {
        totalOrders,
        ...summary,
        failedCancelled: summary.failed + summary.cancelled,
        deliverySuccessRate: totalOrders ? Number(((summary.delivered / totalOrders) * 100).toFixed(1)) : 0,
      },
    });
  } catch (error) {
    console.error("Delivery analytics failed", { code: error.code || "DELIVERY_ANALYTICS_FAILED" });
    return res.status(500).json({ message: "Delivery analytics could not be loaded." });
  }
};

const confirmCodPayment = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid order ID." });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found." });
    if (order.paymentMethod !== "COD") return res.status(400).json({ message: "Only Cash on Delivery orders can be confirmed here." });
    if ((order.paymentStatus || "PENDING") === "PENDING") {
      order.paymentStatus = "PAID";
      order.paymentConfirmedAt = new Date();
      order.paymentConfirmedBy = req.user._id;
      order.invoiceEmailStatus = "pending";
      order.invoiceEmailSendingAt = null;
      await order.save();
      await deliverInvoiceEmail(order._id);
      for (const event of ["PAYMENT_CONFIRMATION", "INVOICE_AVAILABLE"]) sendOrderEvent(order, event).catch(() => {});
    }
    const updatedOrder = await Order.findById(order._id);
    return res.status(200).json({ message: "COD collection confirmed.", order: updatedOrder || order });
  } catch (error) {
    console.error("Confirm COD payment error:", error.message);
    return res.status(500).json({ message: "Failed to confirm COD collection." });
  }
};

const retryOrderNotification = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id) || !mongoose.Types.ObjectId.isValid(req.params.notificationId)) return res.status(400).json({ message: "Invalid order or notification ID." });
    const belongsToOrder = await Notification.exists({ _id: req.params.notificationId, orderId: req.params.id });
    if (!belongsToOrder) return res.status(404).json({ message: "Notification not found for this order." });
    const result = await retryNotificationDelivery(req.params.notificationId);
    const notification = await Notification.findById(req.params.notificationId)
      .select("orderId channel event status attempts lastErrorCode providerStatus sentAt");
    if (!notification) return res.status(404).json({ message: "Notification not found." });
    return res.status(result.sent ? 200 : result.skipped ? 409 : 503).json({
      message: result.sent ? "Notification was accepted by the provider." : "Notification could not be retried safely.",
      notification,
    });
  } catch (error) {
    console.error("Order notification retry failed", { code: error.code || "NOTIFICATION_RETRY_FAILED" });
    return res.status(500).json({ message: "Notification retry failed." });
  }
};

const retryInvoiceEmail = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid order ID." });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found." });
    const result = await deliverInvoiceEmail(order._id);
    const updated = await Order.findById(order._id);
    if (!result.sent) {
      return res.status(result.skipped ? 409 : 503).json({
        message: result.skipped ? "Invoice email is already being sent or was already delivered." : "Invoice email could not be sent. Check email configuration and retry.",
        order: updated,
      });
    }
    return res.status(200).json({ message: "Invoice email sent successfully.", order: updated });
  } catch (error) {
    console.error("Invoice email retry error:", error.message);
    return res.status(500).json({ message: "Failed to retry invoice email." });
  }
};

const downloadOrderInvoice = async (req, res) => {
  try {
    const orderId = verifyInvoiceDownloadToken(req.params.token);
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(401).json({ message: "Invoice link is invalid or expired." });
    }
    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ message: "Invoice not found." });
    if (!order.invoiceNumber) {
      order.invoiceNumber = createInvoiceNumber(order);
      await order.save();
    }
    const pdf = await generateInvoicePdf(order);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${order.invoiceNumber}.pdf"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).send(pdf);
  } catch (error) {
    console.error("Invoice download failed", { code: error.code || "INVOICE_DOWNLOAD_FAILED" });
    return res.status(500).json({ message: "Invoice could not be downloaded." });
  }
};

module.exports = {
  createOrder,
  confirmCodPayment,
  getAllOrders,
  getMyOrders,
  getCustomerInvoice,
  downloadCustomerInvoice,
  getDeliveryAnalytics,
  DELIVERY_PERIODS,
  retryInvoiceEmail,
  retryOrderNotification,
  downloadOrderInvoice,
  updateOrderStatus,
  placeCodOrder,
  validIdempotencyKey,
  createInvoiceNumber,
  getProductQuantities,
};
