const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const test = require("node:test");
const {
  amountToPaise,
  getRazorpayClient,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} = require("../services/razorpayService");

test("checkout signature validation accepts only the matching HMAC", () => {
  const previousSecret = process.env.RAZORPAY_KEY_SECRET;
  const unitSecret = "unit-test-only-secret-not-a-provider-credential";
  process.env.RAZORPAY_KEY_SECRET = unitSecret;
  try {
    const orderId = "order_test_1";
    const paymentId = "pay_test_1";
    const signature = crypto.createHmac("sha256", unitSecret).update(`${orderId}|${paymentId}`).digest("hex");
    assert.equal(verifyCheckoutSignature({ orderId, paymentId, signature }), true);
    assert.equal(verifyCheckoutSignature({ orderId, paymentId, signature: `${signature.slice(0, -1)}0` }), false);
  } finally {
    if (previousSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousSecret;
  }
});

test("webhook HMAC checks exact raw request bytes", () => {
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const unitSecret = "unit-test-only-webhook-secret-not-a-provider-credential";
  process.env.RAZORPAY_WEBHOOK_SECRET = unitSecret;
  try {
    const rawBody = Buffer.from('{"event":"payment.captured"}');
    const signature = crypto.createHmac("sha256", unitSecret).update(rawBody).digest("hex");
    assert.equal(verifyWebhookSignature({ rawBody, signature }), true);
    assert.equal(verifyWebhookSignature({ rawBody: Buffer.from('{"event":"payment.failed"}'), signature }), false);
  } finally {
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  }
});

test("amount conversion uses integer paise and client construction refuses live-mode keys", () => {
  assert.equal(amountToPaise(12.34), 1234);
  assert.throws(() => amountToPaise(-1), { statusCode: 400 });

  const previousKeyId = process.env.RAZORPAY_KEY_ID;
  const previousSecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_ID = "rzp_live_unit_test_only";
  process.env.RAZORPAY_KEY_SECRET = "unit-test-only-secret-not-a-provider-credential";
  try {
    assert.throws(() => getRazorpayClient(), { code: "RAZORPAY_TEST_MODE_REQUIRED" });
  } finally {
    if (previousKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previousKeyId;
    if (previousSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousSecret;
  }
});
