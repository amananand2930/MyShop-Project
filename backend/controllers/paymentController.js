const mongoose = require("mongoose");
const Order = require("../models/Order");
const PaymentAttempt = require("../models/PaymentAttempt");
const Product = require("../models/Product");
const { createInvoiceNumber, getProductQuantities, validIdempotencyKey } = require("./orderController");
const { deliverInvoiceEmail } = require("../services/invoiceService");
const {
  amountToPaise,
  getRazorpayErrorDiagnostics,
  getRazorpayClient,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} = require("../services/razorpayService");
const { sendOrderEvent } = require("../services/notificationService");

const orderResponse = (attempt) => ({
  keyId: process.env.RAZORPAY_KEY_ID,
  orderId: attempt.razorpayOrderId,
  paymentMode: attempt.paymentMode || "CHECKOUT",
  amount: amountToPaise(attempt.totalAmount),
  currency: "INR",
  paymentAttemptId: String(attempt._id),
});

const qrOrderResponse = (attempt) => ({
  paymentAttemptId: String(attempt._id),
  qrCodeId: attempt.razorpayQrCodeId,
  imageUrl: attempt.razorpayQrImageUrl,
  amount: amountToPaise(attempt.totalAmount),
  currency: "INR",
  expiresAt: attempt.razorpayQrExpiresAt,
  state: attempt.status === "PAID" ? "SUCCESS" : "PENDING",
});

const createRazorpayOrder = async (req, res) => {
  const { products, address } = req.body || {};
  const idempotencyKey = req.get("Idempotency-Key");
  if (!validIdempotencyKey(idempotencyKey)) {
    return res.status(400).json({ message: "A valid order request key is required." });
  }
  if (typeof address !== "string" || !address.trim()) {
    return res.status(400).json({ message: "Please provide a delivery address." });
  }

  try {
    const razorpay = getRazorpayClient();
    const existing = await PaymentAttempt.findOne({ customerId: req.user._id, idempotencyKey });
    if (existing) {
      if (existing.status === "PENDING" && existing.razorpayOrderId) {
        return res.status(200).json(orderResponse(existing));
      }
      if (existing.orderId) {
        const order = await Order.findById(existing.orderId);
        return res.status(200).json({ order, alreadyPaid: true });
      }
      return res.status(409).json({ message: "This checkout attempt cannot be reused. Please start checkout again." });
    }

    const quantities = getProductQuantities(products);
    const snapshots = [];
    let totalAmount = 0;
    for (const [productId, quantity] of quantities) {
      const product = await Product.findById(productId).select("name price stock");
      if (!product) return res.status(404).json({ message: "A product in your cart is no longer available." });
      if (product.stock < quantity) return res.status(400).json({ message: `${product.name} does not have enough stock.` });
      snapshots.push({ productId: product._id, name: product.name, price: product.price, quantity });
      totalAmount += product.price * quantity;
    }
    const amount = amountToPaise(totalAmount);

    const attempt = await PaymentAttempt.create({
      customerId: req.user._id,
      idempotencyKey,
      products: snapshots,
      totalAmount,
      customerName: req.user.name,
      email: req.user.email,
      address: address.trim(),
      status: "CREATING",
    });

    try {
      const gatewayOrder = await razorpay.orders.create({
        amount,
        currency: "INR",
        receipt: `ms-${String(attempt._id).slice(-20)}`,
        notes: { paymentAttemptId: String(attempt._id), customerId: String(req.user._id) },
      });
      attempt.razorpayOrderId = gatewayOrder.id;
      attempt.status = "PENDING";
      await attempt.save();
      return res.status(201).json(orderResponse(attempt));
    } catch (gatewayError) {
      const diagnostics = getRazorpayErrorDiagnostics(gatewayError);
      attempt.status = "ERROR";
      attempt.lastFailureCode = diagnostics.code || gatewayError.code || "GATEWAY_ORDER_CREATE_FAILED";
      attempt.lastFailureDiagnostics = diagnostics;
      await attempt.save();
      console.error("Razorpay order creation failed", {
        attemptId: String(attempt._id),
        code: attempt.lastFailureCode,
        ...diagnostics,
      });
      return res.status(502).json({ message: "Online payment could not be started. Please try again." });
    }
  } catch (error) {
    if (error.code === 11000) {
      const existing = await PaymentAttempt.findOne({ customerId: req.user._id, idempotencyKey });
      if (existing?.status === "PENDING" && existing.razorpayOrderId) return res.status(200).json(orderResponse(existing));
      return res.status(409).json({ message: "This checkout request is already being processed." });
    }
    console.error("Razorpay order setup failed", { code: error.code || "PAYMENT_SETUP_FAILED" });
    return res.status(error.statusCode || (error.code === "RAZORPAY_CONFIGURATION_MISSING" || error.code === "RAZORPAY_TEST_MODE_REQUIRED" ? 503 : 500)).json({
      message: error.statusCode ? error.message : "Online payment could not be started.",
    });
  }
};

const createRazorpayQrOrder = async (req, res) => {
  const { products, address } = req.body || {};
  const idempotencyKey = req.get("Idempotency-Key");
  if (!validIdempotencyKey(idempotencyKey)) return res.status(400).json({ message: "A valid order request key is required." });
  if (typeof address !== "string" || !address.trim()) return res.status(400).json({ message: "Please provide a delivery address." });

  try {
    const razorpay = getRazorpayClient();
    let attempt = await PaymentAttempt.findOne({ customerId: req.user._id, idempotencyKey });
    if (attempt) {
      if (attempt.paymentMode === "UPI_QR" && attempt.status === "PENDING" && attempt.razorpayQrCodeId) return res.status(200).json(qrOrderResponse(attempt));
      if (attempt.orderId) return res.status(200).json({ order: await Order.findById(attempt.orderId), alreadyPaid: true });
      return res.status(409).json({ message: "This checkout attempt cannot be reused. Please start checkout again." });
    }

    const quantities = getProductQuantities(products);
    const snapshots = [];
    let totalAmount = 0;
    for (const [productId, quantity] of quantities) {
      const product = await Product.findById(productId).select("name price stock");
      if (!product) return res.status(404).json({ message: "A product in your cart is no longer available." });
      if (product.stock < quantity) return res.status(400).json({ message: `${product.name} does not have enough stock.` });
      snapshots.push({ productId: product._id, name: product.name, price: product.price, quantity });
      totalAmount += product.price * quantity;
    }
    const amount = amountToPaise(totalAmount);
    attempt = await PaymentAttempt.create({
      customerId: req.user._id,
      idempotencyKey,
      products: snapshots,
      totalAmount,
      customerName: req.user.name,
      email: req.user.email,
      address: address.trim(),
      paymentMode: "UPI_QR",
      status: "CREATING",
    });

    const expiresAt = new Date(Date.now() + 20 * 60 * 1000);
    let qr;
    try {
      qr = await razorpay.qrCode.create({
        type: "upi_qr",
        name: "MyShop checkout",
        usage: "single_use",
        fixed_amount: true,
        payment_amount: amount,
        description: `MyShop ${String(attempt._id).slice(-8)}`,
        close_by: Math.ceil(expiresAt.getTime() / 1000),
        notes: { paymentAttemptId: String(attempt._id), customerId: String(req.user._id) },
      });
      if (!qr.id || !qr.image_url) throw Object.assign(new Error("QR_PROVIDER_RESPONSE_INVALID"), { code: "QR_PROVIDER_RESPONSE_INVALID" });
      attempt.razorpayQrCodeId = qr.id;
      attempt.razorpayQrImageUrl = qr.image_url;
      attempt.razorpayQrExpiresAt = expiresAt;
      attempt.status = "PENDING";
      await attempt.save();
      return res.status(201).json(qrOrderResponse(attempt));
    } catch (gatewayError) {
      const diagnostics = getRazorpayErrorDiagnostics(gatewayError);
      if (qr?.id) {
        try {
          await razorpay.qrCode.close(qr.id);
        } catch (closeError) {
          console.error("Razorpay QR cleanup failed", { code: closeError.code || "QR_CLEANUP_FAILED" });
        }
      }
      attempt.status = "ERROR";
      attempt.lastFailureCode = diagnostics.code || gatewayError.code || "GATEWAY_QR_CREATE_FAILED";
      attempt.lastFailureDiagnostics = diagnostics;
      await attempt.save();
      console.error("Razorpay QR creation failed", { attemptId: String(attempt._id), code: attempt.lastFailureCode, ...diagnostics });
      return res.status(502).json({ message: "UPI QR payment could not be started. Please try again." });
    }
  } catch (error) {
    if (error.code === 11000) {
      const existing = await PaymentAttempt.findOne({ customerId: req.user._id, idempotencyKey });
      if (existing?.paymentMode === "UPI_QR" && existing?.status === "PENDING" && existing.razorpayQrCodeId) return res.status(200).json(qrOrderResponse(existing));
      return res.status(409).json({ message: "This checkout request is already being processed." });
    }
    console.error("Razorpay QR setup failed", { code: error.code || "QR_PAYMENT_SETUP_FAILED" });
    return res.status(error.statusCode || (error.code === "RAZORPAY_CONFIGURATION_MISSING" || error.code === "RAZORPAY_TEST_MODE_REQUIRED" ? 503 : 500)).json({ message: "UPI QR payment could not be started." });
  }
};

const getRazorpayQrStatus = async (req, res) => {
  try {
    let attempt = await PaymentAttempt.findOne({ _id: req.params.paymentAttemptId, customerId: req.user._id, paymentMode: "UPI_QR" });
    if (!attempt) return res.status(404).json({ message: "UPI QR payment was not found." });
    if (attempt.status === "PAID" && attempt.orderId) return res.status(200).json({ state: "SUCCESS", order: await Order.findById(attempt.orderId) });
    if (attempt.status !== "PENDING" || !attempt.razorpayQrCodeId) return res.status(200).json({ state: "FAILED" });

    const now = new Date();
    attempt = await PaymentAttempt.findOneAndUpdate({
      _id: attempt._id,
      status: "PENDING",
      $or: [
        { razorpayQrLastCheckedAt: { $exists: false } },
        { razorpayQrLastCheckedAt: { $lte: new Date(now.getTime() - 5000) } },
      ],
    }, { $set: { razorpayQrLastCheckedAt: now } }, { new: true });
    if (!attempt) return res.status(200).json({ state: "PENDING" });

    const razorpay = getRazorpayClient();
    const qr = await razorpay.qrCode.fetch(attempt.razorpayQrCodeId);
    const paymentList = await razorpay.qrCode.fetchAllPayments(attempt.razorpayQrCodeId, { count: 100 });
    const payments = Array.isArray(paymentList?.items) ? paymentList.items : [];
    const successfulPayment = payments.find((payment) => payment.status === "captured");
    if (successfulPayment) {
      const payment = await razorpay.payments.fetch(successfulPayment.id);
      if (payment.qr_code_id !== attempt.razorpayQrCodeId) return res.status(502).json({ message: "Payment could not be verified." });
      const finalized = await finalizeCapturedPayment({ payment, attempt });
      if (finalized.created) {
        await deliverInvoiceEmail(finalized.order._id);
        for (const event of ["ORDER_CONFIRMATION", "PAYMENT_CONFIRMATION", "INVOICE_AVAILABLE"]) {
          sendOrderEvent(finalized.order, event).catch(() => {});
        }
      }
      return res.status(200).json({ state: "SUCCESS", order: finalized.order });
    }

    if (payments.some((payment) => payment.status === "authorized")) {
      return res.status(200).json({ state: "PENDING", expiresAt: attempt.razorpayQrExpiresAt });
    }

    if (new Date(attempt.razorpayQrExpiresAt).getTime() <= Date.now() || qr.status === "closed") {
      if (qr.status === "active") await razorpay.qrCode.close(attempt.razorpayQrCodeId);
      attempt.status = "FAILED";
      attempt.lastFailureCode = "QR_EXPIRED";
      await attempt.save();
      return res.status(200).json({ state: "EXPIRED" });
    }
    if (payments.some((payment) => payment.status === "failed")) return res.status(200).json({ state: "FAILED", canRetry: true });
    return res.status(200).json({ state: "PENDING", expiresAt: attempt.razorpayQrExpiresAt });
  } catch (error) {
    console.error("Razorpay QR status check failed", { code: error.code || "QR_STATUS_CHECK_FAILED" });
    return res.status(502).json({ message: "UPI QR payment status could not be checked." });
  }
};

const finalizeCapturedPayment = async ({ payment, attempt, paymentSignature }) => {
  if (!payment || payment.status !== "captured" || payment.captured !== true) {
    const error = new Error("Payment has not been captured yet.");
    error.statusCode = 409;
    throw error;
  }
  const orderMatches = attempt.paymentMode === "UPI_QR"
    ? Boolean(payment.order_id && payment.qr_code_id === attempt.razorpayQrCodeId)
    : payment.order_id === attempt.razorpayOrderId;
  if (!orderMatches || Number(payment.amount) !== amountToPaise(attempt.totalAmount) || payment.currency !== "INR") {
    const error = new Error("Payment details do not match this checkout.");
    error.statusCode = 400;
    throw error;
  }

  const existingOrder = await Order.findOne({ paymentAttemptId: attempt._id });
  if (existingOrder) return { order: existingOrder, created: false };

  const session = await mongoose.startSession();
  let createdOrder;
  let createdNewOrder = false;
  try {
    await session.withTransaction(async () => {
      const currentAttempt = await PaymentAttempt.findOne({ _id: attempt._id }).session(session);
      if (!currentAttempt) {
        const error = new Error("Payment attempt was not found.");
        error.statusCode = 404;
        throw error;
      }
      if (currentAttempt.orderId) {
        createdOrder = await Order.findById(currentAttempt.orderId).session(session);
        createdNewOrder = false;
        return;
      }

      for (const item of currentAttempt.products) {
        const product = await Product.findOneAndUpdate(
          { _id: item.productId, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { new: true, session }
        );
        if (!product) {
          const error = new Error("Payment was captured, but an item is no longer in stock. Contact support for help.");
          error.statusCode = 409;
          error.code = "PAID_STOCK_CONFLICT";
          throw error;
        }
      }

      const order = new Order({
        products: currentAttempt.products,
        totalAmount: currentAttempt.totalAmount,
        customerName: currentAttempt.customerName,
        email: currentAttempt.email,
        customerId: currentAttempt.customerId,
        address: currentAttempt.address,
        paymentMethod: "RAZORPAY",
        paymentStatus: "PAID",
        razorpayOrderId: currentAttempt.razorpayOrderId,
        razorpayPaymentId: payment.id,
        paymentAttemptId: currentAttempt._id,
        idempotencyKey: currentAttempt.idempotencyKey,
      });
      order.invoiceNumber = createInvoiceNumber(order);
      await order.save({ session });
      currentAttempt.status = "PAID";
      if (currentAttempt.paymentMode === "UPI_QR") currentAttempt.razorpayOrderId = payment.order_id;
      currentAttempt.razorpayPaymentId = payment.id;
      currentAttempt.orderId = order._id;
      currentAttempt.lastFailureCode = undefined;
      currentAttempt.lastFailureDiagnostics = undefined;
      await currentAttempt.save({ session });
      createdOrder = order;
      createdNewOrder = true;
    });
    return { order: createdOrder, created: createdNewOrder };
  } catch (error) {
    if (error.code === 11000) {
      const duplicate = await Order.findOne({ $or: [{ paymentAttemptId: attempt._id }, { razorpayPaymentId: payment.id }] });
      if (duplicate) return { order: duplicate, created: false };
    }
    if (error.code === "PAID_STOCK_CONFLICT") {
      await PaymentAttempt.updateOne({ _id: attempt._id, status: { $ne: "PAID" } }, {
        $set: { status: "PAID_NEEDS_REVIEW", razorpayPaymentId: payment.id, lastFailureCode: "PAID_STOCK_CONFLICT" },
      });
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

const captureIfAuthorized = async (razorpay, paymentId, expectedAmount) => {
  let payment = await razorpay.payments.fetch(paymentId);
  if (payment.status === "authorized" && payment.captured !== true) {
    try {
      await razorpay.payments.capture(paymentId, expectedAmount, "INR");
    } catch (captureError) {
      const afterCaptureAttempt = await razorpay.payments.fetch(paymentId);
      if (afterCaptureAttempt.status !== "captured" || afterCaptureAttempt.captured !== true) throw captureError;
    }
    payment = await razorpay.payments.fetch(paymentId);
  }
  return payment;
};

const verifyRazorpayPayment = async (req, res) => {
  const {
    paymentAttemptId,
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signature,
  } = req.body || {};
  if (!mongoose.Types.ObjectId.isValid(paymentAttemptId) || !orderId || !paymentId || !signature) {
    return res.status(400).json({ message: "Payment verification details are incomplete." });
  }
  if (!verifyCheckoutSignature({ orderId, paymentId, signature })) {
    return res.status(400).json({ message: "Payment signature verification failed." });
  }

  try {
    const attempt = await PaymentAttempt.findOne({ _id: paymentAttemptId, customerId: req.user._id, razorpayOrderId: orderId });
    if (!attempt) return res.status(404).json({ message: "Payment attempt was not found." });
    const razorpay = getRazorpayClient();
    const payment = await captureIfAuthorized(razorpay, paymentId, amountToPaise(attempt.totalAmount));
    const finalized = await finalizeCapturedPayment({ payment, attempt });
    if (finalized.created) {
      await deliverInvoiceEmail(finalized.order._id);
      for (const event of ["ORDER_CONFIRMATION", "PAYMENT_CONFIRMATION", "INVOICE_AVAILABLE"]) {
        sendOrderEvent(finalized.order, event).catch(() => {});
      }
    }
    const order = await Order.findById(finalized.order._id);
    return res.status(finalized.created ? 201 : 200).json({ message: "Payment verified and order placed.", order });
  } catch (error) {
    console.error("Razorpay payment verification failed", { code: error.code || "PAYMENT_VERIFY_FAILED" });
    return res.status(error.statusCode || 502).json({ message: error.statusCode ? error.message : "Payment verification could not be completed. Please contact support before trying again." });
  }
};

const razorpayWebhook = async (req, res) => {
  const signature = req.get("X-Razorpay-Signature");
  if (!verifyWebhookSignature({ rawBody: req.rawBody, signature })) {
    return res.status(400).json({ message: "Invalid Razorpay webhook signature." });
  }
  try {
    const event = req.body?.event;
    const payment = req.body?.payload?.payment?.entity;
    if (!payment?.order_id || !payment?.id) return res.status(200).json({ received: true });
    const lookup = [];
    if (payment.order_id) lookup.push({ razorpayOrderId: payment.order_id });
    if (payment.qr_code_id) lookup.push({ razorpayQrCodeId: payment.qr_code_id });
    const attempt = lookup.length ? await PaymentAttempt.findOne({ $or: lookup }) : null;
    if (!attempt) return res.status(200).json({ received: true });

    if (event === "payment.captured") {
      if (Number(payment.amount) !== amountToPaise(attempt.totalAmount) || payment.currency !== "INR") {
        return res.status(400).json({ message: "Webhook payment amount does not match." });
      }
      const finalized = await finalizeCapturedPayment({ payment, attempt });
      if (finalized.created) {
        await deliverInvoiceEmail(finalized.order._id);
        for (const notificationEvent of ["ORDER_CONFIRMATION", "PAYMENT_CONFIRMATION", "INVOICE_AVAILABLE"]) {
          sendOrderEvent(finalized.order, notificationEvent).catch(() => {});
        }
      }
    } else if (event === "payment.failed") {
      if (attempt.paymentMode !== "UPI_QR") {
        await PaymentAttempt.updateOne(
          { _id: attempt._id, status: { $nin: ["PAID", "PAID_NEEDS_REVIEW"] } },
          { $set: { status: "FAILED", lastFailureCode: payment.error_code || "PAYMENT_FAILED" } }
        );
      }
    }
    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("Razorpay webhook processing failed", { code: error.code || "WEBHOOK_PROCESS_FAILED" });
    return res.status(500).json({ message: "Webhook processing failed." });
  }
};

module.exports = { createRazorpayOrder, createRazorpayQrOrder, getRazorpayQrStatus, razorpayWebhook, verifyRazorpayPayment, finalizeCapturedPayment };
