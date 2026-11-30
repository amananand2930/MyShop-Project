
const express = require("express");

const {
  createOrder,
  getAllOrders,
  getMyOrders,
  getCustomerInvoice,
  downloadCustomerInvoice,
  getDeliveryAnalytics,
  updateOrderStatus,
  confirmCodPayment,
  retryInvoiceEmail,
  retryOrderNotification,
  downloadOrderInvoice,
} = require("../controllers/orderController");
const {
  createRazorpayOrder,
  razorpayWebhook,
  verifyRazorpayPayment,
  createRazorpayQrOrder,
  getRazorpayQrStatus,
} = require("../controllers/paymentController");

const {
  protect,
  adminOnly,
} = require("../middleware/authMiddleware");

const router = express.Router();

// Only customer accounts may create customer orders.
const customerOnly = (req, res, next) => {
  if (req.user && req.user.role === "user") {
    return next();
  }

  return res.status(403).json({
    message: "Customer login required to place an order.",
  });
};

// Customers can access invoices only for their own orders.
router.get("/mine", protect, customerOnly, getMyOrders);
router.get("/:id/invoice", protect, customerOnly, getCustomerInvoice);
router.get("/:id/invoice/pdf", protect, customerOnly, downloadCustomerInvoice);

// Logged-in users can place orders
router.post("/", protect, customerOnly, createOrder);

// Razorpay checkout setup and signature verification are customer-authenticated.
router.post("/razorpay/create", protect, customerOnly, createRazorpayOrder);
router.post("/razorpay/qr/create", protect, customerOnly, createRazorpayQrOrder);
router.get("/razorpay/qr/:paymentAttemptId/status", protect, customerOnly, getRazorpayQrStatus);
router.post("/razorpay/verify", protect, customerOnly, verifyRazorpayPayment);

// Razorpay signs webhook bodies with the separate webhook secret.
router.post("/razorpay/webhook", razorpayWebhook);

// Invoice links carry a short-lived signed token and return a PDF only for the matching order.
router.get("/invoice/download/:token", downloadOrderInvoice);

// Only admins can view all orders
router.get("/", protect, adminOnly, getAllOrders);
router.get("/analytics/delivery", protect, adminOnly, getDeliveryAnalytics);

// Only admins can update order status
router.put("/:id/status", protect, adminOnly, updateOrderStatus);

// Payment collection and invoice retries are administrator-only operations.
router.post("/:id/payment/confirm-cod", protect, adminOnly, confirmCodPayment);
router.post("/:id/invoice/retry", protect, adminOnly, retryInvoiceEmail);
router.post("/:id/notifications/:notificationId/retry", protect, adminOnly, retryOrderNotification);

module.exports = router;
