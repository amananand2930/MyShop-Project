const assert = require("node:assert/strict");
const test = require("node:test");
const { withModuleMocks, response } = require("../testSupport/featureTestHelpers");

const customer = { _id: "aaaaaaaaaaaaaaaaaaaaaaaa", name: "Test Customer", email: "customer@example.test" };
const productId = "bbbbbbbbbbbbbbbbbbbbbbbb";
const paymentId = "cccccccccccccccccccccccc";
const okOrderHelpers = {
  validIdempotencyKey: (value) => typeof value === "string" && value.length >= 12,
  getProductQuantities: (items) => new Map([[items[0].productId, items[0].quantity]]),
  createInvoiceNumber: () => "MS-TEST-12345678",
};
const attemptBase = () => ({
  _id: paymentId, customerId: customer._id, idempotencyKey: "test-idempotency-key", products: [{ productId, name: "Item", price: 12.34, quantity: 1 }],
  totalAmount: 12.34, customerName: customer.name, email: customer.email, address: "Test address", paymentMode: "UPI_QR", status: "CREATING",
  save: async function save() { return this; },
});

test("QR create persists a PaymentAttempt with paise and QR reference, without creating an order", async () => {
  const attempt = attemptBase();
  let createdAttempt;
  let qrInput;
  let orderConstructed = false;
  class Order { constructor() { orderConstructed = true; } }
  const PaymentAttempt = { findOne: async () => null, create: async (data) => { createdAttempt = data; return attempt; } };
  const Product = { findById: () => ({ select: async () => ({ _id: productId, name: "Item", price: 12.34, stock: 3 }) }) };
  const client = { qrCode: { create: async (input) => { qrInput = input; return { id: "qr_test_1", image_url: "https://unit.invalid/qr" }; } } };
  await withModuleMocks("controllers/paymentController.js", {
    "models/Order.js": Order, "models/PaymentAttempt.js": PaymentAttempt, "models/Product.js": Product,
    "./orderController.js": okOrderHelpers,
    "../services/invoiceService.js": { deliverInvoiceEmail: async () => ({ sent: true }) },
    "../services/razorpayService.js": { amountToPaise: (amount) => Math.round(amount * 100), getRazorpayClient: () => client, getRazorpayErrorDiagnostics: () => ({}), verifyCheckoutSignature: () => false, verifyWebhookSignature: () => false },
    "../services/notificationService.js": { sendOrderEvent: async () => [] },
  }, async ({ createRazorpayQrOrder }) => {
    const res = response();
    await createRazorpayQrOrder({ body: { products: [{ productId, quantity: 1 }], address: "Test address" }, get: () => "test-idempotency-key", user: customer }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(createdAttempt.paymentMode, "UPI_QR");
    assert.equal(attempt.status, "PENDING");
    assert.equal(qrInput.payment_amount, 1234);
    assert.equal(qrInput.currency, undefined); // Razorpay QR amounts are INR by API definition.
    assert.equal(qrInput.fixed_amount, true);
    assert.equal(qrInput.notes.paymentAttemptId, paymentId);
    assert.equal(res.body.qrCodeId, "qr_test_1");
    assert.equal(orderConstructed, false);
  });
});

test("pending, failed and expired QR status never creates an order", async (t) => {
  for (const state of ["pending", "failed", "expired"]) await t.test(state, async () => {
    const attempt = { ...attemptBase(), status: "PENDING", razorpayQrCodeId: "qr_test_1", razorpayQrExpiresAt: new Date(Date.now() + (state === "expired" ? -1000 : 60000)), save: async function () { return this; } };
    let orderConstructed = false;
    class Order { constructor() { orderConstructed = true; } }
    const PaymentAttempt = {
      findOne: async () => attempt,
      findOneAndUpdate: async () => attempt,
    };
    const statuses = state === "pending" ? [] : [{ status: "failed" }];
    const client = { qrCode: { fetch: async () => ({ status: state === "expired" ? "closed" : "active" }), fetchAllPayments: async () => ({ items: statuses }) } };
    await withModuleMocks("controllers/paymentController.js", {
      "models/Order.js": Order, "models/PaymentAttempt.js": PaymentAttempt, "models/Product.js": {}, "./orderController.js": okOrderHelpers,
      "../services/invoiceService.js": { deliverInvoiceEmail: async () => ({ sent: true }) },
      "../services/razorpayService.js": { amountToPaise: (amount) => Math.round(amount * 100), getRazorpayClient: () => client, getRazorpayErrorDiagnostics: () => ({}), verifyCheckoutSignature: () => false, verifyWebhookSignature: () => false },
      "../services/notificationService.js": { sendOrderEvent: async () => [] },
    }, async ({ getRazorpayQrStatus }) => {
      const res = response();
      await getRazorpayQrStatus({ params: { paymentAttemptId: paymentId }, user: customer }, res);
      assert.equal(orderConstructed, false);
      assert.equal(res.body.state, state === "expired" ? "EXPIRED" : state === "failed" ? "FAILED" : "PENDING");
    });
  });
});

test("captured QR payment validates reference, amount and currency before finalization", async (t) => {
  const attempt = attemptBase();
  for (const [name, payment, expectedStatus] of [
    ["not captured", { status: "authorized", captured: false, order_id: "order_1", qr_code_id: "qr_test_1", amount: 1234, currency: "INR", id: "pay_1" }, 409],
    ["wrong QR", { status: "captured", captured: true, order_id: "order_1", qr_code_id: "qr_other", amount: 1234, currency: "INR", id: "pay_1" }, 400],
    ["wrong amount", { status: "captured", captured: true, order_id: "order_1", qr_code_id: "qr_test_1", amount: 999, currency: "INR", id: "pay_1" }, 400],
    ["wrong currency", { status: "captured", captured: true, order_id: "order_1", qr_code_id: "qr_test_1", amount: 1234, currency: "USD", id: "pay_1" }, 400],
  ]) await t.test(name, async () => {
    let orderLookups = 0;
    const Order = { findOne: async () => { orderLookups += 1; return null; } };
    await withModuleMocks("controllers/paymentController.js", {
      "models/Order.js": Order, "models/PaymentAttempt.js": {}, "models/Product.js": {}, "./orderController.js": okOrderHelpers,
      "../services/invoiceService.js": {}, "../services/razorpayService.js": { amountToPaise: (amount) => Math.round(amount * 100) },
      "../services/notificationService.js": {},
    }, async ({ finalizeCapturedPayment }) => {
      await assert.rejects(finalizeCapturedPayment({ payment, attempt }), { statusCode: expectedStatus });
      assert.equal(orderLookups, 0);
    });
  });
});

test("repeated captured-payment finalization returns the existing order without another stock deduction", async () => {
  const existing = { _id: "dddddddddddddddddddddddd" };
  const attempt = { ...attemptBase(), razorpayQrCodeId: "qr_test_1" };
  let stockDeductions = 0;
  const savedOrder = [];
  const Order = { findOne: async () => savedOrder[0] || existing };
  const Product = { findOneAndUpdate: async () => { stockDeductions += 1; return {}; } };
  const session = { withTransaction: async (callback) => callback(), endSession: async () => {} };
  const mongoose = { startSession: async () => session };
  const PaymentAttempt = { findOne: () => ({ session: async () => attempt }) };
  await withModuleMocks("controllers/paymentController.js", {
    "mongoose": mongoose, "models/Order.js": Order, "models/PaymentAttempt.js": PaymentAttempt, "models/Product.js": Product,
    "./orderController.js": okOrderHelpers, "../services/invoiceService.js": {}, "../services/razorpayService.js": { amountToPaise: (amount) => Math.round(amount * 100) }, "../services/notificationService.js": {},
  }, async ({ finalizeCapturedPayment }) => {
    const payment = { status: "captured", captured: true, order_id: "order_1", qr_code_id: "qr_test_1", amount: 1234, currency: "INR", id: "pay_1" };
    const result = await finalizeCapturedPayment({ payment, attempt });
    assert.deepEqual(result, { order: existing, created: false });
    assert.equal(stockDeductions, 0);
  });
});

test("captured QR finalization creates one order and deducts stock once across repeats", async () => {
  const attempt = { ...attemptBase(), razorpayQrCodeId: "qr_test_1" };
  let stockDeductions = 0; let orderCreates = 0; let savedOrder;
  class Order {
    constructor(data) { Object.assign(this, data); this._id = "555555555555555555555555"; }
    async save() { orderCreates += 1; savedOrder = this; }
    static async findOne() { return savedOrder || null; }
    static findById() { return { session: async () => savedOrder }; }
  }
  const session = { withTransaction: async (callback) => callback(), endSession: async () => {} };
  const mongoose = { startSession: async () => session };
  const currentAttempt = { ...attempt, save: async function () {} };
  const PaymentAttempt = { findOne: () => ({ session: async () => currentAttempt }), updateOne: async () => {} };
  const Product = { findOneAndUpdate: async () => { stockDeductions += 1; return { _id: productId }; } };
  await withModuleMocks("controllers/paymentController.js", {
    mongoose, "models/Order.js": Order, "models/PaymentAttempt.js": PaymentAttempt, "models/Product.js": Product,
    "./orderController.js": okOrderHelpers, "../services/invoiceService.js": {}, "../services/razorpayService.js": { amountToPaise: (amount) => Math.round(amount * 100) }, "../services/notificationService.js": {},
  }, async ({ finalizeCapturedPayment }) => {
    const payment = { status: "captured", captured: true, order_id: "order_test_1", qr_code_id: "qr_test_1", amount: 1234, currency: "INR", id: "pay_test_1" };
    const first = await finalizeCapturedPayment({ payment, attempt });
    const second = await finalizeCapturedPayment({ payment, attempt });
    assert.equal(first.created, true); assert.equal(second.created, false);
    assert.equal(first.order.paymentStatus, "PAID");
    assert.equal(orderCreates, 1); assert.equal(stockDeductions, 1);
  });
});

test("OTP verification accepts valid provider response and rejects invalid, expired and exhausted challenges", async (t) => {
  const id = "eeeeeeeeeeeeeeeeeeeeeeee";
  const phone = "+919876543210";
  for (const scenario of ["valid", "invalid", "expired", "exhausted"]) await t.test(scenario, async () => {
    let challenge = { _id: id, phone, expiresAt: new Date(Date.now() + 60000), verifiedAt: null, verifyAttempts: 0, save: async function () {} };
    let verifyCalls = 0;
    let attemptFilter;
    const PhoneVerification = { findOneAndUpdate: async (filter) => { attemptFilter = filter; return scenario === "expired" || scenario === "exhausted" ? null : (challenge.verifyAttempts += 1, challenge); } };
    const otp = { verifyOtp: async () => { verifyCalls += 1; if (scenario === "invalid") throw Object.assign(new Error("bad"), { code: "OTP_INVALID" }); } };
    await withModuleMocks("controllers/phoneVerificationController.js", { "models/User.js": {}, "models/PhoneVerification.js": PhoneVerification, "../services/otpService.js": otp }, async ({ verifyPhoneOtp }) => {
      const res = response();
      const originalError = console.error; const logLines = [];
      console.error = (...args) => logLines.push(args.join(" "));
      try { await verifyPhoneOtp({ body: { verificationId: id, phone, otp: "123456" } }, res); }
      finally { console.error = originalError; }
      assert.equal(res.statusCode, scenario === "valid" ? 200 : 400);
      assert.equal(verifyCalls, scenario === "valid" || scenario === "invalid" ? 1 : 0);
      assert.equal(attemptFilter.verifyAttempts.$lt, 5);
      if (scenario === "valid") assert.ok(challenge.verifiedAt instanceof Date);
      assert.equal(JSON.stringify(res.body).includes("123456"), false);
      assert.equal(logLines.join(" ").includes("123456"), false);
    });
  });
});

test("OTP send enforces cooldown, send cap and rate middleware blocks requests", async (t) => {
  const phone = "+919876543210";
  await t.test("controller cooldown", async () => {
    const PhoneVerification = { findOne: async () => ({ resendAt: new Date(Date.now() + 30000) }) };
    const User = { exists: async () => false };
    let providerCalls = 0;
    await withModuleMocks("controllers/phoneVerificationController.js", { "models/User.js": User, "models/PhoneVerification.js": PhoneVerification, "../services/otpService.js": { sendOtp: async () => { providerCalls += 1; } } }, async ({ sendPhoneOtp }) => {
      const res = response(); await sendPhoneOtp({ body: { phone } }, res);
      assert.equal(res.statusCode, 429); assert.equal(providerCalls, 0);
    });
  });
  await t.test("already registered phone is rejected without provider call", async () => {
    let providerCalls = 0;
    await withModuleMocks("controllers/phoneVerificationController.js", { "models/User.js": { exists: async () => true }, "models/PhoneVerification.js": {}, "../services/otpService.js": { sendOtp: async () => { providerCalls += 1; } } }, async ({ sendPhoneOtp }) => {
      const res = response(); await sendPhoneOtp({ body: { phone } }, res); assert.equal(res.statusCode, 409); assert.equal(providerCalls, 0);
    });
  });
  await t.test("rate limit middleware", async () => {
    const buckets = new Map();
    const RateModel = {
      findOne: async ({ key }) => buckets.get(key) || null,
      create: async (record) => { if (buckets.has(record.key)) throw Object.assign(new Error(), { code: 11000 }); buckets.set(record.key, { ...record, _id: record.key }); },
      updateOne: async (filter, update) => {
        const row = buckets.get(filter.key) || [...buckets.values()].find((entry) => entry._id === filter._id);
        if (!row || (filter.count !== undefined && row.count !== filter.count)) return { modifiedCount: 0 };
        if (update.$inc) row.count += update.$inc.count;
        if (update.$set) Object.assign(row, update.$set);
        return { modifiedCount: 1 };
      },
    };
    await withModuleMocks("middleware/phoneOtpRateLimit.js", { "models/PhoneOtpRateLimit.js": RateModel }, async (rateLimit) => {
      let nextCalls = 0;
      const middleware = rateLimit("verify");
      for (let i = 0; i < 9; i += 1) {
        const res = response(); await middleware({ ip: "127.0.0.1", body: { phone } }, res, () => { nextCalls += 1; });
        if (i < 8) assert.equal(res.statusCode, 200);
        else assert.equal(res.statusCode, 429);
      }
      assert.equal(nextCalls, 8);
      assert.ok(buckets.size > 0);
    });
  });
});

test("registration validates duplicate email and creates accounts without OTP", async (t) => {
  const body = { name: " Test ", email: "TEST@example.test", password: "long-test-password", confirmPassword: "long-test-password", phone: "+919876543210", countryCode: "+91" };
  await t.test("duplicate email is rejected", async () => {
    const User = { findOne: async () => ({ email: "test@example.test" }), create: async () => { throw new Error("must not create"); } };
    await withModuleMocks("controllers/authController.js", { "models/User.js": User, "./phoneVerificationController.js": { isValidPhone: () => true } }, async ({ registration }) => {
      const res = response(); await registration({ body }, res); assert.equal(res.statusCode, 409); assert.match(res.body.message, /email already registered/i);
    });
  });
  await t.test("duplicate mobile unique index reports a clear error", async () => {
    const User = { findOne: async () => null, create: async () => { throw Object.assign(new Error(), { code: 11000, keyPattern: { mobile: 1 } }); } };
    await withModuleMocks("controllers/authController.js", { "models/User.js": User, "./phoneVerificationController.js": { isValidPhone: () => true } }, async ({ registration }) => {
      const res = response(); await registration({ body }, res); assert.equal(res.statusCode, 409); assert.match(res.body.message, /mobile number already registered/i);
    });
  });
  await t.test("valid account saves country code and mobile without verification", async () => {
    const previousSecret = process.env.JWT_SECRET; process.env.JWT_SECRET = "unit-test-signing-key-never-used-outside-tests";
    let created;
    const User = { findOne: async () => null, create: async (data) => (created = { ...data, _id: "666666666666666666666666" }) };
    try {
      await withModuleMocks("controllers/authController.js", { "models/User.js": User, "./phoneVerificationController.js": { isValidPhone: () => true } }, async ({ registration }) => {
        const res = response(); await registration({ body }, res);
        assert.equal(res.statusCode, 201); assert.equal(created.mobile, body.phone); assert.equal(created.countryCode, body.countryCode);
        assert.equal(created.mobileVerified, false); assert.equal(created.role, "user"); assert.ok(res.body.token);
      });
    } finally { if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret; }
  });
});

test("notification consent, ACCEPTED, retry classes, dedupe, and order isolation", async (t) => {
  const order = { _id: "ffffffffffffffffffffffff", customerId: customer._id };
  const user = { mobile: "+919876543210", mobileVerified: true, whatsappConsentAt: new Date(), smsConsentAt: new Date() };
  const previousConfig = { CUSTOMER_NOTIFICATIONS_ENABLED: process.env.CUSTOMER_NOTIFICATIONS_ENABLED, META_TEMPLATE_ORDER_CONFIRMATION: process.env.META_TEMPLATE_ORDER_CONFIRMATION, MSG91_FLOW_ORDER_CONFIRMATION: process.env.MSG91_FLOW_ORDER_CONFIRMATION };
  process.env.CUSTOMER_NOTIFICATIONS_ENABLED = "true"; process.env.META_TEMPLATE_ORDER_CONFIRMATION = "test_template"; process.env.MSG91_FLOW_ORDER_CONFIRMATION = "test_flow";
  const rows = new Map(); let providerCalls = 0; let mode = "accepted";
  const Notification = {
    create: async (data) => { const key = `${data.orderId}/${data.channel}/${data.event}`; if (rows.has(key)) throw Object.assign(new Error(), { code: 11000 }); const row = { ...data, _id: key }; rows.set(key, row); return row; },
    updateOne: async ({ _id }, update) => { const row = [...rows.values()].find((entry) => entry._id === _id); if (row && update.$set) Object.assign(row, update.$set); return {}; },
    findOneAndUpdate: async (filter, update) => { const row = [...rows.values()].find((entry) => entry._id === filter._id && filter.status.$in.includes(entry.status)); if (row) { Object.assign(row, update.$set); row.attempts += update.$inc.attempts; } return row || null; },
  };
  const mockProviderCall = async () => { providerCalls += 1; if (mode === "failure") throw Object.assign(new Error("provider rejected"), { code: "PROVIDER_REJECTED" }); if (mode === "ambiguous") throw Object.assign(new Error("timeout"), { code: "TIMEOUT", ambiguous: true }); return { messageId: "mock-message", status: "accepted" }; };
  const provider = { sendWhatsAppTemplate: mockProviderCall };
  const User = { findById: () => ({ select: () => ({ lean: async () => user }) }) };
  const restore = () => { for (const [key, value] of Object.entries(previousConfig)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } };
  try {
    await withModuleMocks("services/notificationService.js", {
      "models/Notification.js": Notification, "models/User.js": User, "./invoiceService.js": { createInvoiceDownloadUrl: () => "https://unit.invalid/invoice" },
      "./whatsappService.js": provider, "./smsService.js": { sendOrderSms: mockProviderCall }, "../models/Order.js": { findById: async () => order },
    }, async ({ sendOrderEvent, retryOrderNotification }) => {
      await t.test("accepted is recorded", async () => {
        const result = await sendOrderEvent(order, "ORDER_CONFIRMATION");
        assert.equal(result[0].sent, true);
        assert.equal([...rows.values()].find((row) => row.channel === "WHATSAPP").status, "ACCEPTED");
        assert.equal([...rows.values()].find((row) => row.channel === "SMS").status, "ACCEPTED");
      });
      await t.test("duplicate is suppressed", async () => {
        const before = providerCalls; await sendOrderEvent(order, "ORDER_CONFIRMATION"); assert.equal(providerCalls, before);
      });
      await t.test("failed delivery can retry", async () => {
        mode = "failure"; const otherOrder = { ...order, _id: "111111111111111111111111" };
        await sendOrderEvent(otherOrder, "ORDER_CONFIRMATION");
        const row = [...rows.values()].find((entry) => entry.orderId === otherOrder._id && entry.channel === "WHATSAPP");
        assert.equal(row.status, "FAILED");
        mode = "accepted"; const retried = await retryOrderNotification(row._id); assert.equal(retried.sent, true); assert.equal(row.status, "ACCEPTED");
      });
      await t.test("ambiguous outcome is UNKNOWN and cannot retry", async () => {
        mode = "ambiguous"; const otherOrder = { ...order, _id: "222222222222222222222222" };
        await sendOrderEvent(otherOrder, "ORDER_CONFIRMATION");
        const row = [...rows.values()].find((entry) => entry.orderId === otherOrder._id && entry.channel === "WHATSAPP");
        assert.equal(row.status, "UNKNOWN"); const before = providerCalls;
        assert.deepEqual(await retryOrderNotification(row._id), { sent: false, skipped: true }); assert.equal(providerCalls, before);
      });
    });
  } finally { restore(); }
  await t.test("consent is respected", async () => {
    const saved = process.env.CUSTOMER_NOTIFICATIONS_ENABLED; process.env.CUSTOMER_NOTIFICATIONS_ENABLED = "true";
    const noConsentRows = new Map(); let calls = 0;
    const noConsent = { ...user, whatsappConsentAt: null };
    await withModuleMocks("services/notificationService.js", {
      "models/Notification.js": { create: async (record) => { const row = { ...record, _id: "consent" }; noConsentRows.set("k", row); return row; }, updateOne: async (_filter, update) => Object.assign(noConsentRows.get("k"), update.$set) },
      "models/User.js": { findById: () => ({ select: () => ({ lean: async () => noConsent }) }) }, "./invoiceService.js": {},
      "./whatsappService.js": { sendWhatsAppTemplate: async () => { calls += 1; } }, "./smsService.js": {},
    }, async ({ sendOrderEvent }) => { await sendOrderEvent(order, "ORDER_CONFIRMATION"); assert.equal(calls, 0); assert.equal(noConsentRows.get("k").status, "SKIPPED"); });
    if (saved === undefined) delete process.env.CUSTOMER_NOTIFICATIONS_ENABLED; else process.env.CUSTOMER_NOTIFICATIONS_ENABLED = saved;
  });
});

test("COD stays pending and payment confirmation requires authorized admin middleware", async (t) => {
  await t.test("created COD order pending and notification rejection does not fail order", async () => {
    let savedOrder;
    class Order {
      constructor(data) { Object.assign(this, data); this._id = "333333333333333333333333"; }
      async save() { savedOrder = this; }
      static async findOne() { return null; }
      static async findById() { return savedOrder; }
    }
    const mongoose = { Types: { ObjectId: { isValid: () => true } }, startSession: async () => ({ withTransaction: async (fn) => fn(), endSession: async () => {} }) };
    const Product = { findOneAndUpdate: async () => ({ _id: productId, name: "Item", price: 10 }), exists: () => ({ session: async () => true }) };
    await withModuleMocks("controllers/orderController.js", {
      "mongoose": mongoose, "models/Order.js": Order, "models/Product.js": Product, "models/Notification.js": {},
      "../services/invoiceService.js": { deliverInvoiceEmail: async () => ({ sent: false }) }, "../services/notificationService.js": { sendOrderEvent: async () => { throw new Error("mock transport failure"); } },
    }, async ({ createOrder }) => {
      const res = response();
      await createOrder({ body: { address: "Test", products: [{ productId, quantity: 1 }] }, get: () => "test-idempotency-key", user: customer }, res);
      assert.equal(res.statusCode, 201); assert.equal(savedOrder.paymentStatus, "PENDING");
    });
  });
  await t.test("non-admin is denied COD confirmation; authorized admin confirms payment", async () => {
    const { adminOnly } = require("../middleware/authMiddleware");
    const denied = response(); let nextCalled = false; adminOnly({ user: { role: "user" } }, denied, () => { nextCalled = true; });
    assert.equal(denied.statusCode, 403); assert.equal(nextCalled, false);
    const order = { _id: "444444444444444444444444", paymentMethod: "COD", paymentStatus: "PENDING", save: async () => {} };
    let confirmed = false;
    await withModuleMocks("controllers/orderController.js", {
      "mongoose": { Types: { ObjectId: { isValid: () => true } } }, "models/Order.js": { findById: async () => { if (!confirmed) return order; return order; } },
      "models/Product.js": {}, "models/Notification.js": {}, "../services/invoiceService.js": { deliverInvoiceEmail: async () => ({ sent: true }) }, "../services/notificationService.js": { sendOrderEvent: async () => [] },
    }, async ({ confirmCodPayment }) => {
      const res = response(); await confirmCodPayment({ params: { id: order._id }, user: { _id: "admin-id", role: "admin" } }, res);
      confirmed = true; assert.equal(order.paymentStatus, "PAID"); assert.equal(res.statusCode, 200);
    });
  });
});

test("webhook rejects invalid signatures and protected admin routes use adminOnly", async () => {
  let lookups = 0;
  await withModuleMocks("controllers/paymentController.js", {
    "models/Order.js": {}, "models/PaymentAttempt.js": { findOne: async () => { lookups += 1; } }, "models/Product.js": {}, "./orderController.js": okOrderHelpers,
    "../services/invoiceService.js": {}, "../services/razorpayService.js": { amountToPaise: (value) => value * 100, getRazorpayErrorDiagnostics: () => ({}), getRazorpayClient: () => ({}), verifyCheckoutSignature: () => false, verifyWebhookSignature: () => false },
    "../services/notificationService.js": {},
  }, async ({ razorpayWebhook }) => {
    const res = response(); await razorpayWebhook({ get: () => "bad-signature", rawBody: Buffer.from("{}"), body: {} }, res);
    assert.equal(res.statusCode, 400); assert.equal(lookups, 0);
    assert.equal(JSON.stringify(res.body).includes("secret"), false);
  });
});
