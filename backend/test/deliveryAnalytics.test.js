const assert = require("node:assert/strict");
const test = require("node:test");
const { withModuleMocks, response } = require("../testSupport/featureTestHelpers");

const mockServices = {
  "../services/invoiceService.js": { deliverInvoiceEmail: async () => ({ sent: true }), generateInvoicePdf: async () => Buffer.from("%PDF"), verifyInvoiceDownloadToken: () => null },
  "../services/notificationService.js": { sendOrderEvent: async () => [] },
};

test("delivery analytics aggregates real status groups for daily, weekly, monthly, and yearly periods", async (t) => {
  for (const [period, expectedUnit, expectedBuckets] of [["daily", "day", 7], ["weekly", "week", 8], ["monthly", "month", 12], ["yearly", "year", 5]]) {
    await t.test(period, async () => {
      let pipeline;
      const Order = {
        aggregate: async (value) => {
          pipeline = value;
          const unit = value[1].$project.bucket.$dateTrunc.unit;
          const firstBucket = value[0].$match.createdAt.$gte;
          return [
            { _id: { bucket: firstBucket, status: "delivered" }, count: 2 },
            { _id: { bucket: firstBucket, status: "pending" }, count: 1 },
            { _id: { bucket: firstBucket, status: "shipped" }, count: 3 },
            { _id: { bucket: firstBucket, status: "failed" }, count: 1 },
            { _id: { bucket: firstBucket, status: "cancelled" }, count: 1 },
          ];
        },
      };
      await withModuleMocks("controllers/orderController.js", {
        "models/Order.js": Order, "models/Product.js": {}, "models/Notification.js": {}, ...mockServices,
      }, async ({ getDeliveryAnalytics }) => {
        const res = response();
        await getDeliveryAnalytics({ query: { period } }, res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.buckets.length, expectedBuckets);
        assert.equal(pipeline[1].$project.bucket.$dateTrunc.unit, expectedUnit);
        assert.deepEqual(pipeline[1].$project.bucket.$dateTrunc.timezone, "UTC");
        assert.ok(pipeline[1].$project.deliveryStatus.$switch.branches.some((branch) => JSON.stringify(branch).includes("Processing")));
        assert.deepEqual(res.body.summary, {
          totalOrders: 8, delivered: 2, pending: 1, shipped: 3, failed: 1, cancelled: 1,
          failedCancelled: 2, deliverySuccessRate: 25,
        });
        assert.equal(res.body.buckets[0].delivered, 2);
        assert.equal(res.body.buckets[0].pending, 1);
      });
    });
  }
});

test("delivery analytics rejects unknown filters without querying orders", async () => {
  let aggregateCalls = 0;
  await withModuleMocks("controllers/orderController.js", {
    "models/Order.js": { aggregate: async () => { aggregateCalls += 1; return []; } }, "models/Product.js": {}, "models/Notification.js": {}, ...mockServices,
  }, async ({ getDeliveryAnalytics }) => {
    const res = response(); await getDeliveryAnalytics({ query: { period: "all-time" } }, res);
    assert.equal(res.statusCode, 400); assert.equal(aggregateCalls, 0);
  });
});

test("admin order status update accepts Failed and persists it for analytics", async () => {
  const order = { _id: "507f1f77bcf86cd799439011", status: "Shipped" };
  let savedStatus;
  await withModuleMocks("controllers/orderController.js", {
    "models/Order.js": {
      findById: async () => order,
      findByIdAndUpdate: async (_id, update) => { savedStatus = update.status; return { ...order, status: update.status }; },
    },
    "models/Product.js": {}, "models/Notification.js": {}, ...mockServices,
  }, async ({ updateOrderStatus }) => {
    const res = response();
    await updateOrderStatus({ params: { id: order._id }, body: { status: "Failed" } }, res);
    assert.equal(res.statusCode, 200); assert.equal(savedStatus, "Failed"); assert.equal(res.body.order.status, "Failed");
  });
});

test("delivery analytics route is protected by authentication and admin authorization", async () => {
  const noop = (_req, _res, next) => next?.();
  await withModuleMocks("routes/orderRoutes.js", {
    "../controllers/orderController.js": {
      createOrder: noop, getAllOrders: noop, getMyOrders: noop, getCustomerInvoice: noop, downloadCustomerInvoice: noop,
      getDeliveryAnalytics: noop, updateOrderStatus: noop, confirmCodPayment: noop,
      retryInvoiceEmail: noop, retryOrderNotification: noop, downloadOrderInvoice: noop,
    },
    "../controllers/paymentController.js": {
      createRazorpayOrder: noop, razorpayWebhook: noop, verifyRazorpayPayment: noop, createRazorpayQrOrder: noop, getRazorpayQrStatus: noop,
    },
    "../middleware/authMiddleware.js": { protect: noop, adminOnly: noop },
  }, async (router) => {
    const route = router.stack.find((layer) => layer.route?.path === "/analytics/delivery");
    assert.ok(route);
    assert.deepEqual(route.route.stack.map((layer) => layer.handle), [noop, noop, noop]);
  });
});
