const sendOrderSms = async ({ phone, event, order }) => {
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateId = process.env[`MSG91_FLOW_${event}`];
  if (!authKey || !templateId) {
    const error = new Error("MSG91_SMS_CONFIGURATION_MISSING");
    error.code = "MSG91_SMS_CONFIGURATION_MISSING";
    throw error;
  }
  const orderRef = order.invoiceNumber || String(order._id).slice(-8).toUpperCase();
  const invoiceLink = event === "INVOICE_AVAILABLE" ? require("./invoiceService").createInvoiceDownloadUrl(order) : "";
  let response;
  try {
    response = await fetch("https://control.msg91.com/api/v5/flow", {
      method: "POST",
      headers: { authkey: authKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        template_id: templateId,
        recipients: [{
          mobiles: phone.replace(/\D/g, ""),
          VAR1: String(order.customerName).slice(0, 100),
          VAR2: orderRef,
          VAR3: Number(order.totalAmount).toFixed(2),
          VAR4: String(order.paymentStatus || "PENDING"),
          VAR5: invoiceLink,
        }],
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    const safeError = new Error("MSG91_SMS_PROVIDER_UNAVAILABLE");
    safeError.code = error.name === "TimeoutError" ? "MSG91_SMS_PROVIDER_TIMEOUT" : "MSG91_SMS_PROVIDER_UNAVAILABLE";
    safeError.ambiguous = true;
    throw safeError;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !["success", "ok"].includes(String(data.type || data.message || "").toLowerCase())) {
    const error = new Error("MSG91_SMS_PROVIDER_REJECTED");
    error.code = data.code ? `MSG91_${String(data.code).slice(0, 30)}` : `HTTP_${response.status}`;
    error.providerStatus = response.status;
    error.ambiguous = response.status >= 500 || (response.ok && !data.type);
    throw error;
  }
  return { messageId: String(data.request_id || data.message || "accepted").slice(0, 200), status: "accepted" };
};

module.exports = { sendOrderSms };
