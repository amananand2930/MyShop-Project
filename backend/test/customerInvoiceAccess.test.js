const assert = require("node:assert/strict");
const test = require("node:test");
const { withModuleMocks, response } = require("../testSupport/featureTestHelpers");

const orderId = "507f1f77bcf86cd799439011";
const customerId = "507f1f77bcf86cd799439012";
const makeOrder = () => ({
  _id: orderId,
  customerId,
  invoiceNumber: "SZ-20260101-507F1F77BCF86CD799439011",
  createdAt: new Date("2026-01-01T10:00:00.000Z"),
  customerName: "Invoice Customer",
  email: "customer@example.invalid",
  address: "42 Example Road",
  products: [{ productId: "507f1f77bcf86cd799439013", name: "Sample item", price: 50, quantity: 2 }],
  totalAmount: 100,
  paymentMethod: "COD",
  paymentStatus: "PENDING",
  status: "Pending",
  invoiceEmailStatus: "sent",
  deliveryCharge: 0,
  discount: 0,
  save: async function save() {},
  toObject() { return { ...this }; },
});
const serviceMocks = { deliverInvoiceEmail: async () => ({ sent: true }), generateInvoicePdf: async () => Buffer.from("%PDF-test"), paymentStatusLabel: (status) => status === "PAID" ? "PAID" : "PAYMENT PENDING / NOT PAID", verifyInvoiceDownloadToken: () => false };

test("customer invoice details are loaded only using the authenticated customer ID", async () => {
  const order = makeOrder();
  let query;
  await withModuleMocks("controllers/orderController.js", {
    "models/Order.js": { findOne: async (value) => { query = value; return order; } },
    "models/Product.js": {}, "models/Notification.js": {}, "../services/invoiceService.js": serviceMocks,
    "../services/notificationService.js": { sendOrderEvent: async () => [], retryOrderNotification: async () => ({}) },
  }, async ({ getCustomerInvoice }) => {
    const res = response();
    await getCustomerInvoice({ params: { id: orderId }, user: { _id: customerId, mobile: "+919876543210", mobileVerified: true } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(query._id, orderId); assert.equal(query.customerId, customerId);
    assert.equal(res.body.invoiceNumber, order.invoiceNumber);
    assert.equal(res.body.customer.mobile, "+919876543210");
    assert.equal(res.body.paymentStatus, "PENDING");
    assert.equal(res.body.paymentStatusLabel, "PAYMENT PENDING / NOT PAID");
    assert.equal(res.body.subtotal, 100); assert.equal(res.body.totalAmount, 100);
  });
});

test("customer cannot view or download another customer's invoice", async (t) => {
  for (const controllerName of ["getCustomerInvoice", "downloadCustomerInvoice"]) await t.test(controllerName, async () => {
    let pdfCalls = 0;
    const mocks = { ...serviceMocks, generateInvoicePdf: async () => { pdfCalls += 1; return Buffer.from("%PDF"); } };
    await withModuleMocks("controllers/orderController.js", {
      "models/Order.js": { findOne: async () => null }, "models/Product.js": {}, "models/Notification.js": {},
      "../services/invoiceService.js": mocks, "../services/notificationService.js": { sendOrderEvent: async () => [], retryOrderNotification: async () => ({}) },
    }, async (controller) => {
      const res = response(); res.setHeader = () => {}; res.send = (body) => { res.body = body; return res; };
      await controller[controllerName]({ params: { id: orderId }, user: { _id: "507f1f77bcf86cd799439099", mobileVerified: false } }, res);
      assert.equal(res.statusCode, 404); assert.equal(pdfCalls, 0);
    });
  });
});

test("customer PDF endpoint uses the existing invoice PDF generator", async () => {
  const order = makeOrder(); let pdfCalls = 0;
  await withModuleMocks("controllers/orderController.js", {
    "models/Order.js": { findOne: async () => order }, "models/Product.js": {}, "models/Notification.js": {},
    "../services/invoiceService.js": { ...serviceMocks, generateInvoicePdf: async (invoiceOrder) => { pdfCalls += 1; assert.equal(invoiceOrder.mobile, "+919876543210"); return Buffer.from("%PDF-test"); } },
    "../services/notificationService.js": { sendOrderEvent: async () => [], retryOrderNotification: async () => ({}) },
  }, async ({ downloadCustomerInvoice }) => {
    const res = response(); res.setHeader = (name, value) => { (res.headers ||= {})[name] = value; }; res.send = (body) => { res.body = body; return res; };
    await downloadCustomerInvoice({ params: { id: orderId }, user: { _id: customerId, mobile: "+919876543210", mobileVerified: true } }, res);
    assert.equal(res.statusCode, 200); assert.equal(pdfCalls, 1);
    assert.match(res.headers["Content-Disposition"], /SZ-20260101/);
    assert.equal(res.headers["Cache-Control"], "private, no-store");
    assert.equal(res.body.subarray(0, 4).toString(), "%PDF");
  });
});

test("customer order list is scoped to the authenticated account", async () => {
  const orders = [makeOrder()]; let query;
  await withModuleMocks("controllers/orderController.js", {
    "models/Order.js": { find: (value) => { query = value; return { select: () => ({ sort: () => ({ lean: async () => orders }) }) }; } },
    "models/Product.js": {}, "models/Notification.js": {}, "../services/invoiceService.js": serviceMocks,
    "../services/notificationService.js": { sendOrderEvent: async () => [], retryOrderNotification: async () => ({}) },
  }, async ({ getMyOrders }) => {
    const res = response(); await getMyOrders({ user: { _id: customerId } }, res);
    assert.equal(res.statusCode, 200); assert.equal(query.customerId, customerId); assert.deepEqual(res.body, orders);
  });
});

test("invoice routes require authentication and customer role", async () => {
  const protect = (_req, _res, next) => next();
  const handler = (_req, _res) => {};
  await withModuleMocks("routes/orderRoutes.js", {
    "../controllers/orderController.js": {
      createOrder: handler, getAllOrders: handler, getMyOrders: handler, getCustomerInvoice: handler,
      downloadCustomerInvoice: handler, getDeliveryAnalytics: handler, updateOrderStatus: handler,
      confirmCodPayment: handler, retryInvoiceEmail: handler, retryOrderNotification: handler,
      downloadOrderInvoice: handler,
    },
    "../controllers/paymentController.js": {
      createRazorpayOrder: handler, razorpayWebhook: handler, verifyRazorpayPayment: handler,
      createRazorpayQrOrder: handler, getRazorpayQrStatus: handler,
    },
    "../middleware/authMiddleware.js": { protect, adminOnly: protect },
  }, async (router) => {
    for (const path of ["/mine", "/:id/invoice", "/:id/invoice/pdf"]) {
      const route = router.stack.find((layer) => layer.route?.path === path);
      assert.ok(route, `${path} route exists`);
      assert.equal(route.route.stack[0].handle, protect);
      assert.equal(route.route.stack.at(-1).handle, handler);
      const customerOnly = route.route.stack[1].handle;
      const res = response();
      customerOnly({ user: { role: "admin" } }, res, () => assert.fail("admin must be denied"));
      assert.equal(res.statusCode, 403);
    }
  });
});
