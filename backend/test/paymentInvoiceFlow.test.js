const assert = require("node:assert/strict");
const test = require("node:test");
const { withModuleMocks, response } = require("../testSupport/featureTestHelpers");

const customerId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const attemptId = "bbbbbbbbbbbbbbbbbbbbbbbb";
const orderData = () => ({
  _id: attemptId,
  customerId,
  idempotencyKey: "safe-unit-test-key-001",
  products: [{ productId: "cccccccccccccccccccccccc", name: "Test item", price: 15, quantity: 2 }],
  totalAmount: 30,
  customerName: "Test Customer",
  email: "customer@example.invalid",
  address: "Test delivery address",
  paymentMode: "CHECKOUT",
  razorpayOrderId: "order_test_123",
  status: "PENDING",
  save: async function save() { return this; },
});

const paymentMocks = ({ eventType = "checkout", paymentStatus = "captured" } = {}) => {
  const attempt = orderData();
  let savedOrder = null;
  let invoiceCalls = 0;
  let stockDeductions = 0;
  let orderCreates = 0;
  let attemptUpdates = 0;
  const session = { withTransaction: async (callback) => callback(), endSession: async () => {} };
  const mongoose = { Types: { ObjectId: { isValid: () => true } }, startSession: async () => session };

  class Order {
    constructor(data) {
      Object.assign(this, data);
      this._id = "dddddddddddddddddddddddd";
      this.createdAt = new Date("2026-01-01T00:00:00.000Z");
    }
    async save() { orderCreates += 1; savedOrder = this; }
    static async findOne() { return savedOrder; }
    static async findById() { return savedOrder; }
  }

  const PaymentAttempt = {
    findOne: (query) => {
      if (query.$or || query.customerId) return Promise.resolve(attempt);
      return { session: async () => attempt };
    },
    updateOne: async (_filter, update) => { attemptUpdates += 1; if (update.$set) Object.assign(attempt, update.$set); return {}; },
  };
  const Product = { findOneAndUpdate: async () => { stockDeductions += 1; return { _id: "cccccccccccccccccccccccc" }; } };
  const providerPayment = {
    id: "pay_test_123",
    order_id: attempt.razorpayOrderId,
    status: paymentStatus,
    captured: paymentStatus === "captured",
    amount: 3000,
    currency: "INR",
  };
  const razorpay = { payments: { fetch: async () => providerPayment } };
  const invoiceService = { deliverInvoiceEmail: async () => { invoiceCalls += 1; return { sent: true }; } };
  const mocks = {
    mongoose,
    "models/Order.js": Order,
    "models/PaymentAttempt.js": PaymentAttempt,
    "models/Product.js": Product,
    "./orderController.js": {
      createInvoiceNumber: () => "SZ-20260101-DDDDDDDDDDDDDDDDDDDDDDDD",
      getProductQuantities: () => new Map(),
      validIdempotencyKey: () => true,
    },
    "../services/invoiceService.js": invoiceService,
    "../services/razorpayService.js": {
      amountToPaise: (amount) => Math.round(amount * 100),
      getRazorpayErrorDiagnostics: () => ({}),
      getRazorpayClient: () => razorpay,
      verifyCheckoutSignature: () => true,
      verifyWebhookSignature: () => true,
    },
    "../services/notificationService.js": { sendOrderEvent: async () => [] },
  };
  return { attempt, mocks, getState: () => ({ invoiceCalls, stockDeductions, orderCreates, attemptUpdates, savedOrder }), eventType };
};

test("captured checkout callback emails one PDF invoice after server verification", async () => {
  const setup = paymentMocks();
  await withModuleMocks("controllers/paymentController.js", setup.mocks, async ({ verifyRazorpayPayment }) => {
    const request = { user: { _id: customerId }, body: {
      paymentAttemptId: attemptId,
      razorpay_order_id: "order_test_123",
      razorpay_payment_id: "pay_test_123",
      razorpay_signature: "mock-valid-signature",
    } };
    const first = response(); await verifyRazorpayPayment(request, first);
    const duplicate = response(); await verifyRazorpayPayment(request, duplicate);
    const state = setup.getState();
    assert.equal(first.statusCode, 201);
    assert.equal(duplicate.statusCode, 200);
    assert.equal(state.savedOrder.paymentStatus, "PAID");
    assert.equal(state.invoiceCalls, 1);
    assert.equal(state.orderCreates, 1);
    assert.equal(state.stockDeductions, 1);
  });
});

test("duplicate captured-payment webhooks do not send duplicate invoice emails", async () => {
  const setup = paymentMocks({ eventType: "webhook" });
  await withModuleMocks("controllers/paymentController.js", setup.mocks, async ({ razorpayWebhook }) => {
    const request = {
      rawBody: Buffer.from("mock webhook payload"),
      get: () => "mock-valid-webhook-signature",
      body: { event: "payment.captured", payload: { payment: { entity: {
        id: "pay_test_123", order_id: "order_test_123", status: "captured", captured: true, amount: 3000, currency: "INR",
      } } } },
    };
    const first = response(); await razorpayWebhook(request, first);
    const duplicate = response(); await razorpayWebhook(request, duplicate);
    const state = setup.getState();
    assert.equal(first.statusCode, 200); assert.equal(duplicate.statusCode, 200);
    assert.equal(state.invoiceCalls, 1); assert.equal(state.orderCreates, 1); assert.equal(state.stockDeductions, 1);
  });
});

test("failed Razorpay payment does not create an order or send an invoice", async () => {
  const setup = paymentMocks({ paymentStatus: "failed" });
  await withModuleMocks("controllers/paymentController.js", setup.mocks, async ({ razorpayWebhook }) => {
    const request = {
      rawBody: Buffer.from("mock webhook payload"), get: () => "mock-valid-webhook-signature",
      body: { event: "payment.failed", payload: { payment: { entity: { id: "pay_test_123", order_id: "order_test_123", error_code: "PAYMENT_FAILED" } } } },
    };
    const res = response(); await razorpayWebhook(request, res);
    const state = setup.getState();
    assert.equal(res.statusCode, 200); assert.equal(state.invoiceCalls, 0); assert.equal(state.orderCreates, 0);
    assert.equal(state.stockDeductions, 0); assert.equal(setup.attempt.status, "FAILED");
  });
});
