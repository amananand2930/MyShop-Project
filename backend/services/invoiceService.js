const PDFDocument = require("pdfkit");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const Order = require("../models/Order");
const User = require("../models/User");

const formatCurrency = (amount) => `INR ${Number(amount || 0).toFixed(2)}`;
const makeInvoiceNumber = (order) => {
  const date = new Date(order.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, "");
  return `SZ-${date}-${String(order._id).replace(/[^a-f0-9]/gi, "").toUpperCase()}`;
};
const escapeHtml = (value) => String(value || "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[character]));

const generateInvoicePdf = (order) => new Promise((resolve, reject) => {
  const document = new PDFDocument({ size: "A4", margin: 48, bufferPages: true });
  const chunks = [];
  document.on("data", (chunk) => chunks.push(chunk));
  document.on("error", reject);
  document.on("end", () => resolve(Buffer.concat(chunks)));

  const left = 48;
  const right = 547;
  const tableColumns = { item: left, qty: 350, price: 411, subtotal: 478 };
  const date = new Date(order.createdAt || Date.now());

  document.rect(0, 0, 595, 150).fill("#183D38");
  document.fillColor("#FFF8EF").font("Helvetica-Bold").fontSize(26).text("ShopZone", left, 43);
  document.fillColor("#FFF8EF").font("Helvetica").fontSize(9)
    .text("ONLINE STORE / CUSTOMER INVOICE", left, 78, { characterSpacing: 1.5 });
  document.fillColor("#FFF8EF").font("Helvetica-Bold").fontSize(22)
    .text("INVOICE", 390, 45, { align: "right", width: 157 });
  document.fillColor("#DCE9E2").font("Helvetica").fontSize(9)
    .text(order.invoiceNumber || "Invoice pending", 390, 78, { align: "right", width: 157 });

  let y = 178;
  document.fillColor("#176B65").font("Helvetica-Bold").fontSize(8)
    .text("BILLED TO", left, y, { characterSpacing: 1.1 });
  document.fillColor("#183D38").font("Helvetica-Bold").fontSize(12)
    .text(order.customerName, left, y + 17, { width: 235 });
  document.font("Helvetica").fontSize(9).fillColor("#536B60")
    .text(order.email, left, y + 34, { width: 235 });
  document.text(`Mobile: ${order.mobile || "Not provided"}`, left, y + 49, { width: 235 });
  document.text(order.address, left, y + 64, { width: 235, height: 50, lineGap: 2 });

  document.fillColor("#176B65").font("Helvetica-Bold").fontSize(8)
    .text("ORDER DETAILS", 340, y, { characterSpacing: 1.1 });
  document.fillColor("#536B60").font("Helvetica").fontSize(9)
    .text("Order ID", 340, y + 18).text(String(order._id), 405, y + 18, { width: 142, align: "right" })
    .text("Order date", 340, y + 35).text(date.toLocaleDateString("en-IN"), 405, y + 35, { width: 142, align: "right" })
    .text("Payment method", 340, y + 52).text(order.paymentMethod === "COD" ? "Cash on Delivery" : "Razorpay", 405, y + 52, { width: 142, align: "right" })
    .text("Payment status", 340, y + 69).text(paymentStatusLabel(order.paymentStatus), 405, y + 69, { width: 142, align: "right" });

  y = 300;
  document.roundedRect(left, y, right - left, 28, 5).fill("#EAF2EC");
  document.fillColor("#183D38").font("Helvetica-Bold").fontSize(8)
    .text("PRODUCT", tableColumns.item + 9, y + 10)
    .text("QTY", tableColumns.qty, y + 10, { width: 35, align: "right" })
    .text("PRICE", tableColumns.price, y + 10, { width: 55, align: "right" })
    .text("SUBTOTAL", tableColumns.subtotal, y + 10, { width: 60, align: "right" });
  y += 38;

  for (const item of order.products || []) {
    const nameHeight = document.font("Helvetica").fontSize(9).heightOfString(item.name || "Product", { width: 275 });
    const rowHeight = Math.max(27, nameHeight + 12);
    if (y + rowHeight > 690) {
      document.addPage();
      y = 55;
    }
    document.fillColor("#183D38").font("Helvetica").fontSize(9)
      .text(item.name || "Product", tableColumns.item + 9, y, { width: 275 });
    document.fillColor("#536B60")
      .text(String(item.quantity), tableColumns.qty, y, { width: 35, align: "right" })
      .text(formatCurrency(item.price), tableColumns.price, y, { width: 55, align: "right" })
      .text(formatCurrency(Number(item.price) * Number(item.quantity)), tableColumns.subtotal, y, { width: 60, align: "right" });
    y += rowHeight;
    document.moveTo(left, y).lineTo(right, y).lineWidth(0.5).strokeColor("#E3EAE4").stroke();
    y += 10;
  }

  y = Math.max(y + 10, 390);
  if (y > 660) {
    document.addPage();
    y = 65;
  }
  const subtotal = (order.products || []).reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);
  const deliveryCharges = Number(order.deliveryCharges ?? order.deliveryCharge ?? 0);
  const discount = Number(order.discountAmount ?? order.discount ?? 0);
  document.fillColor("#536B60").font("Helvetica").fontSize(9)
    .text("Subtotal", 350, y, { width: 135 })
    .text(formatCurrency(subtotal), 485, y, { width: 62, align: "right" });
  document.text("Delivery charges", 350, y + 19, { width: 135 })
    .text(formatCurrency(deliveryCharges), 485, y + 19, { width: 62, align: "right" });
  document.text("Discount", 350, y + 38, { width: 135 })
    .text(`-${formatCurrency(discount)}`, 485, y + 38, { width: 62, align: "right" });
  document.moveTo(350, y + 60).lineTo(right, y + 60).lineWidth(1).strokeColor("#176B65").stroke();
  document.fillColor("#183D38").font("Helvetica-Bold").fontSize(12)
    .text("FINAL AMOUNT", 350, y + 72, { width: 135 })
    .text(formatCurrency(order.totalAmount), 485, y + 72, { width: 62, align: "right" });

  const footerY = Math.min(Math.max(y + 134, 720), 755);
  document.moveTo(left, footerY).lineTo(right, footerY).lineWidth(0.7).strokeColor("#D8E4DA").stroke();
  document.fillColor("#176B65").font("Helvetica-Bold").fontSize(10)
    .text("Thank you for shopping with ShopZone.", left, footerY + 15, { align: "center", width: right - left });
  document.fillColor("#71847B").font("Helvetica").fontSize(8)
    .text("We appreciate your order and hope you enjoy your finds.", left, footerY + 31, { align: "center", width: right - left });
  document.fillColor("#71847B").fontSize(7)
    .text("Please retain this document for your order records.", left, footerY + 49, { align: "center", width: right - left });

  document.end();
});

const paymentStatusLabel = (status) => {
  if (status === "PAID") return "PAID / PAYMENT COMPLETED";
  if (status === "FAILED") return "PAYMENT FAILED";
  return "PAYMENT PENDING / NOT PAID";
};

const createInvoiceDownloadUrl = (order) => {
  if (!process.env.JWT_SECRET || !process.env.PUBLIC_API_BASE_URL) {
    const error = new Error("INVOICE_LINK_CONFIGURATION_MISSING");
    error.code = "INVOICE_LINK_CONFIGURATION_MISSING";
    throw error;
  }
  const token = jwt.sign({ orderId: String(order._id), purpose: "invoice-download" }, process.env.JWT_SECRET, {
    expiresIn: "24h",
    audience: "myshop-invoice",
  });
  let publicBase;
  try {
    publicBase = new URL(process.env.PUBLIC_API_BASE_URL);
  } catch {
    const error = new Error("INVOICE_LINK_CONFIGURATION_MISSING");
    error.code = "INVOICE_LINK_CONFIGURATION_MISSING";
    throw error;
  }
  if (publicBase.protocol !== "https:") {
    const error = new Error("INVOICE_LINK_CONFIGURATION_MISSING");
    error.code = "INVOICE_LINK_CONFIGURATION_MISSING";
    throw error;
  }
  const base = publicBase.toString().replace(/\/+$/, "");
  return `${base}/api/orders/invoice/download/${encodeURIComponent(token)}`;
};

const verifyInvoiceDownloadToken = (token) => {
  if (!process.env.JWT_SECRET || typeof token !== "string") return false;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { audience: "myshop-invoice" });
    return payload.purpose === "invoice-download" && typeof payload.orderId === "string" ? payload.orderId : false;
  } catch {
    return false;
  }
};

const createTransport = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) {
    throw new Error("EMAIL_CONFIGURATION_MISSING");
  }
  const port = Number(SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("EMAIL_CONFIGURATION_INVALID");
  }
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
};

const buildEmailHtml = (order) => `
  <div style="margin:0;padding:32px 12px;background:#f3f6f2;font-family:Arial,sans-serif;color:#183d38">
    <div style="max-width:600px;margin:0 auto;background:#fff8ef;border:1px solid #dce7df;border-radius:12px;overflow:hidden">
      <div style="padding:26px 30px;background:#183d38;color:#fff8ef">
        <div style="font-size:25px;font-weight:bold;letter-spacing:-1px">ShopZone</div>
        <div style="margin-top:8px;font-size:10px;letter-spacing:2px;color:#d9e8df">ONLINE STORE / CUSTOMER INVOICE</div>
      </div>
      <div style="padding:30px">
        <h1 style="margin:0 0 12px;font-size:22px">Your ShopZone invoice</h1>
        <p style="font-size:14px;line-height:1.6">Hi ${escapeHtml(order.customerName)}, thank you for your order. Your ShopZone invoice is attached as a PDF.</p>
        <div style="padding:16px;background:#eef4ee;border-radius:8px;font-size:13px;line-height:1.8">
          <strong>Invoice:</strong> ${escapeHtml(order.invoiceNumber)}<br>
          <strong>Order:</strong> ${escapeHtml(order._id)}<br>
          <strong>Total:</strong> ${escapeHtml(formatCurrency(order.totalAmount))}<br>
          <strong>Payment:</strong> ${escapeHtml(paymentStatusLabel(order.paymentStatus))}<br>
          <strong>Customer mobile:</strong> ${escapeHtml(order.mobile || "Not provided")}
        </div>
        <p style="margin:24px 0 0;color:#536b60;font-size:13px">We appreciate you shopping with us.</p>
      </div>
    </div>
  </div>`;

const deliverInvoiceEmail = async (orderId, { transportFactory = createTransport } = {}) => {
  const staleSendingTime = new Date(Date.now() - 10 * 60 * 1000);
  const order = await Order.findOneAndUpdate(
    {
      _id: orderId,
      paymentStatus: { $ne: "FAILED" },
      $and: [{ $or: [{ paymentMethod: { $ne: "RAZORPAY" } }, { paymentStatus: "PAID" }] }],
      $or: [
        { invoiceEmailStatus: { $in: ["pending", "failed"] } },
        { invoiceEmailStatus: { $exists: false } },
        { invoiceEmailStatus: "sending", invoiceEmailSendingAt: { $lt: staleSendingTime } },
      ],
    },
    {
      $set: { invoiceEmailStatus: "sending", invoiceEmailSendingAt: new Date(), invoiceEmailLastError: "" },
      $inc: { invoiceEmailAttempts: 1 },
    },
    { new: true }
  );

  if (!order) return { sent: false, skipped: true };

  try {
    if (!order.invoiceNumber) {
      order.invoiceNumber = makeInvoiceNumber(order);
      await order.save();
    }
    const invoiceOrder = order.toObject ? order.toObject() : { ...order };
    if (!invoiceOrder.mobile && order.customerId) {
      try {
        const customer = await User.findById(order.customerId).select("mobile mobileVerified").lean();
        invoiceOrder.mobile = customer?.mobileVerified ? customer.mobile : "";
      } catch {
        invoiceOrder.mobile = "";
      }
    }
    const transport = transportFactory();
    const pdf = await generateInvoicePdf(invoiceOrder);
    await transport.sendMail({
      from: process.env.SMTP_FROM,
      to: order.email,
      subject: `ShopZone invoice ${order.invoiceNumber}`,
      html: buildEmailHtml(invoiceOrder),
      text: `Thank you for shopping with ShopZone. Invoice ${order.invoiceNumber} is attached. Payment status: ${paymentStatusLabel(order.paymentStatus)}.`,
      attachments: [{ filename: `${order.invoiceNumber}.pdf`, content: pdf, contentType: "application/pdf" }],
    });
    await Order.updateOne(
      { _id: order._id, invoiceEmailStatus: "sending" },
      { $set: { invoiceEmailStatus: "sent", invoiceEmailSentAt: new Date(), invoiceEmailSendingAt: null, invoiceEmailLastError: "" } }
    );
    return { sent: true };
  } catch (error) {
    const safeCode = error.message === "EMAIL_CONFIGURATION_MISSING" || error.message === "EMAIL_CONFIGURATION_INVALID"
      ? error.message
      : (error.code || "EMAIL_DELIVERY_FAILED");
    await Order.updateOne(
      { _id: order._id, invoiceEmailStatus: "sending" },
      { $set: { invoiceEmailStatus: "failed", invoiceEmailSendingAt: null, invoiceEmailLastError: String(safeCode).slice(0, 100) } }
    );
    console.error("Invoice email failed", { orderId: String(order._id), code: safeCode });
    return { sent: false, errorCode: safeCode };
  }
};

module.exports = { createInvoiceDownloadUrl, deliverInvoiceEmail, generateInvoicePdf, paymentStatusLabel, verifyInvoiceDownloadToken };
