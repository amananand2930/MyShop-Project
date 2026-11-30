const crypto = require("crypto");
const Razorpay = require("razorpay");

let razorpayClient;

const safeDiagnosticValue = (value) => {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const normalized = String(value).replace(/[\r\n\t]/g, " ").trim().slice(0, 500);
  if (!normalized) return undefined;
  // Provider error fields are allowlisted, and credential-like text is redacted
  // in case a provider response ever echoes sensitive request data.
  let redacted = normalized.replace(/\b(authorization|bearer|api[_ -]?(?:key|secret)|token|password)\b\s*[:=]?\s*[^\s,;]+/gi, "$1=[REDACTED]");
  for (const credential of [process.env.RAZORPAY_KEY_ID, process.env.RAZORPAY_KEY_SECRET]) {
    if (credential) redacted = redacted.split(credential).join("[REDACTED]");
  }
  return redacted;
};

const getRazorpayErrorDiagnostics = (error) => {
  const providerError = error?.error && typeof error.error === "object" ? error.error : {};
  const diagnostics = {
    status: safeDiagnosticValue(error?.statusCode ?? error?.status),
    code: safeDiagnosticValue(providerError.code ?? error?.code),
    description: safeDiagnosticValue(providerError.description),
    field: safeDiagnosticValue(providerError.field),
    reason: safeDiagnosticValue(providerError.reason),
  };
  return Object.fromEntries(Object.entries(diagnostics).filter(([, value]) => value !== undefined));
};

const getRazorpayClient = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    const error = new Error("RAZORPAY_CONFIGURATION_MISSING");
    error.code = "RAZORPAY_CONFIGURATION_MISSING";
    throw error;
  }
  if (!keyId.startsWith("rzp_test_")) {
    const error = new Error("RAZORPAY_TEST_MODE_REQUIRED");
    error.code = "RAZORPAY_TEST_MODE_REQUIRED";
    throw error;
  }
  if (!razorpayClient) {
    razorpayClient = new Razorpay({ key_id: keyId, key_secret: keySecret });
  }
  return razorpayClient;
};

const isValidHmac = (expectedHex, actualHex) => {
  if (typeof actualHex !== "string" || !/^[a-f0-9]{64}$/i.test(actualHex)) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = Buffer.from(actualHex, "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
};

const verifyCheckoutSignature = ({ orderId, paymentId, signature }) => {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  return isValidHmac(expected, signature);
};

const verifyWebhookSignature = ({ rawBody, signature }) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !Buffer.isBuffer(rawBody) || typeof signature !== "string") return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return isValidHmac(expected, signature);
};

const amountToPaise = (amount) => {
  const paise = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(paise) || paise < 1) {
    const error = new Error("Order amount is invalid.");
    error.statusCode = 400;
    throw error;
  }
  return paise;
};

module.exports = {
  amountToPaise,
  getRazorpayErrorDiagnostics,
  getRazorpayClient,
  verifyCheckoutSignature,
  verifyWebhookSignature,
};
