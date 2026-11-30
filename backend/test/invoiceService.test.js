const assert = require("node:assert/strict");
const test = require("node:test");
const Order = require("../models/Order");
const User = require("../models/User");
const { deliverInvoiceEmail, generateInvoicePdf, paymentStatusLabel } = require("../services/invoiceService");

const sampleOrder = () => ({
  _id: "507f1f77bcf86cd799439011",
  customerId: "507f1f77bcf86cd799439012",
  invoiceNumber: "MS-20260101-439011",
  createdAt: new Date("2026-01-01T10:00:00.000Z"),
  customerName: "Test Customer",
  email: "customer@example.invalid",
  address: "123 Sample Street, Pune",
  paymentMethod: "COD",
  paymentStatus: "PENDING",
  totalAmount: 1250,
  products: [{ name: "Test Product", price: 1250, quantity: 1 }],
});

test("invoice PDF includes a valid PDF header and COD payment label", async () => {
  const order = sampleOrder();
  const pdf = await generateInvoicePdf(order);
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  assert.equal(paymentStatusLabel(order.paymentStatus), "PAYMENT PENDING / NOT PAID");
  assert.equal(paymentStatusLabel("PAID"), "PAID / PAYMENT COMPLETED");
  assert.equal(paymentStatusLabel("FAILED"), "PAYMENT FAILED");
});

test("invoice email failures are recorded and a safe retry sends the PDF without touching orders", async (t) => {
  const originalFindOneAndUpdate = Order.findOneAndUpdate;
  const originalUpdateOne = Order.updateOne;
  const originalFindUserById = User.findById;
  const updates = [];
  const order = sampleOrder();
  order.invoiceNumber = "";
  order.save = async () => {};
  Order.findOneAndUpdate = async () => order;
  Order.updateOne = async (_filter, update) => { updates.push(update.$set); };
  User.findById = () => ({ select: () => ({ lean: async () => ({ mobile: "+919876543210", mobileVerified: true }) }) });
  t.after(() => {
    Order.findOneAndUpdate = originalFindOneAndUpdate;
    Order.updateOne = originalUpdateOne;
    User.findById = originalFindUserById;
  });

  const first = await deliverInvoiceEmail(order._id, {
    transportFactory: () => ({ sendMail: async () => { throw Object.assign(new Error("SMTP unavailable"), { code: "ECONNECTION" }); } }),
  });
  assert.equal(first.sent, false);
  assert.equal(first.errorCode, "ECONNECTION");
  assert.equal(updates.at(-1).invoiceEmailStatus, "failed");

  let attachmentIsPdf = false;
  const retry = await deliverInvoiceEmail(order._id, {
    transportFactory: () => ({ sendMail: async (message) => {
      attachmentIsPdf = message.attachments[0].content.subarray(0, 4).toString() === "%PDF";
      assert.equal(message.to, order.email);
      assert.match(message.subject, /^ShopZone invoice /);
      assert.match(message.html, /\+919876543210/);
      assert.equal(message.attachments[0].contentType, "application/pdf");
      assert.match(message.attachments[0].filename, /^SZ-20260101-507F1F77BCF86CD799439011\.pdf$/);
      return { accepted: [order.email] };
    } }),
  });
  assert.equal(retry.sent, true);
  assert.equal(attachmentIsPdf, true);
  assert.equal(updates.at(-1).invoiceEmailStatus, "sent");
  assert.equal(order._id, "507f1f77bcf86cd799439011");
});

test("invoice email refuses failed and unconfirmed Razorpay payments", async (t) => {
  const originalFindOneAndUpdate = Order.findOneAndUpdate;
  let claimedFilter;
  let mailCalls = 0;
  Order.findOneAndUpdate = async (filter) => { claimedFilter = filter; return null; };
  t.after(() => { Order.findOneAndUpdate = originalFindOneAndUpdate; });
  const { deliverInvoiceEmail } = require("../services/invoiceService");

  await t.test("unconfirmed Razorpay attempt cannot be emailed", async () => {
    const result = await deliverInvoiceEmail("507f1f77bcf86cd799439011", { transportFactory: () => ({ sendMail: async () => { mailCalls += 1; } }) });
    assert.equal(result.skipped, true);
    assert.deepEqual(claimedFilter.$and, [{ $or: [{ paymentMethod: { $ne: "RAZORPAY" } }, { paymentStatus: "PAID" }] }]);
    assert.equal(mailCalls, 0);
  });
});
