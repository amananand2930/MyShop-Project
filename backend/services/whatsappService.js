const API_VERSION = process.env.META_GRAPH_API_VERSION || "v27.0";

const sendWhatsAppTemplate = async ({ phone, template, language = "en_US", order, invoiceUrl }) => {
  const token = process.env.META_WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId || !template) {
    const error = new Error("WHATSAPP_CONFIGURATION_MISSING");
    error.code = "WHATSAPP_CONFIGURATION_MISSING";
    throw error;
  }
  const orderRef = order.invoiceNumber || String(order._id).slice(-8).toUpperCase();
  const components = [{
    type: "body",
    parameters: [
      { type: "text", text: String(order.customerName).slice(0, 100) },
      { type: "text", text: orderRef },
      { type: "text", text: Number(order.totalAmount).toFixed(2) },
      { type: "text", text: String(order.paymentStatus || "PENDING") },
    ],
  }];
  if (invoiceUrl) components.push({
    type: "button",
    sub_type: "url",
    index: "0",
    parameters: [{ type: "text", text: invoiceUrl.split("/").at(-1) }],
  });

  let response;
  try {
    response = await fetch(`https://graph.facebook.com/${API_VERSION}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone.replace(/\D/g, ""),
        type: "template",
        template: { name: template, language: { code: language }, components },
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    const safeError = new Error("WHATSAPP_PROVIDER_UNAVAILABLE");
    safeError.code = error.name === "TimeoutError" ? "WHATSAPP_PROVIDER_TIMEOUT" : "WHATSAPP_PROVIDER_UNAVAILABLE";
    safeError.ambiguous = true;
    throw safeError;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !Array.isArray(data.messages) || !data.messages[0]?.id) {
    const error = new Error("WHATSAPP_PROVIDER_REJECTED");
    error.code = data.error?.code ? `META_${String(data.error.code).slice(0, 30)}` : `HTTP_${response.status}`;
    error.providerStatus = response.status;
    error.ambiguous = response.status >= 500 || response.ok;
    throw error;
  }
  return { messageId: String(data.messages[0].id).slice(0, 200), status: "accepted" };
};

module.exports = { sendWhatsAppTemplate };
