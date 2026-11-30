import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import "./CustomerOrders.css";
import { clearCustomerSession } from "./customerSession.js";

const API_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");
const formatPrice = (amount) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(amount) || 0);
const formatDate = (date) => date ? new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeStyle: "short" }).format(new Date(date)) : "Date unavailable";

function InvoicePage() {
  const { orderId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const isOrderSuccess = location.pathname.startsWith("/order-success/");
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  const loadInvoice = useCallback(async () => {
    const token = localStorage.getItem("customerToken");
    if (!token) {
      navigate("/login", { replace: true, state: { from: location.pathname } });
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/orders/${encodeURIComponent(orderId)}/invoice`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 401) {
        clearCustomerSession();
        navigate("/login", { replace: true, state: { from: location.pathname } });
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Invoice could not be loaded.");
      setInvoice(result);
    } catch (loadError) {
      setError(loadError.message || "Invoice could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [location.pathname, navigate, orderId]);

  useEffect(() => { loadInvoice(); }, [loadInvoice]);

  const downloadPdf = async () => {
    setDownloading(true);
    setError("");
    try {
      const token = localStorage.getItem("customerToken");
      const response = await fetch(`${API_URL}/orders/${encodeURIComponent(orderId)}/invoice/pdf`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || "Invoice PDF could not be downloaded.");
      }
      if (!(response.headers.get("content-type") || "").toLowerCase().includes("application/pdf")) throw new Error("The server did not return a PDF invoice.");
      const pdf = await response.blob();
      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${invoice.invoiceNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(downloadError.message || "Invoice PDF could not be downloaded.");
    } finally {
      setDownloading(false);
    }
  };

  if (loading) return <div className="invoice-page-state" role="status">Loading your invoice…</div>;
  if (error && !invoice) return <div className="invoice-page-state is-error" role="alert"><p>{error}</p><button type="button" onClick={loadInvoice}>Try again</button><Link to="/my-orders">Back to My Orders</Link></div>;
  if (!invoice) return null;

  const paid = invoice.paymentStatus === "PAID";
  return (
    <section className="customer-invoice-page">
      {isOrderSuccess && <div className={`invoice-success-banner${paid ? " is-paid" : ""}`} role="status"><strong>{paid ? "Payment confirmed. Your order is placed." : "Your order is placed."}</strong><span>{paid ? "Your invoice is ready below." : "Payment is due when your Cash on Delivery order arrives."}</span></div>}
      <div className="invoice-actions"><Link to="/my-orders" className="invoice-back-link">← My orders</Link><div><button type="button" className="invoice-secondary-button" onClick={() => window.print()}>Print invoice</button><button type="button" className="invoice-primary-button" onClick={downloadPdf} disabled={downloading}>{downloading ? "Preparing PDF…" : "Download PDF"}</button></div></div>
      {error && <p className="invoice-inline-error" role="alert">{error}</p>}
      <article className="invoice-document">
        <header className="invoice-document-header"><div><strong>ShopZone</strong><span>ONLINE STORE / CUSTOMER INVOICE</span></div><div className="invoice-heading-label"><b>INVOICE</b><span>{invoice.invoiceNumber}</span></div></header>
        <div className="invoice-document-meta"><section><span className="invoice-label">BILLED TO</span><strong>{invoice.customer.name}</strong><span>{invoice.customer.email}</span>{invoice.customer.mobile && <span>{invoice.customer.mobile}</span>}<span>{invoice.customer.address}</span></section><section><span className="invoice-label">ORDER DETAILS</span><div><span>Order ID</span><strong>{invoice.orderId}</strong></div><div><span>Order date</span><strong>{formatDate(invoice.orderDate)}</strong></div><div><span>Payment method</span><strong>{invoice.paymentMethod === "COD" ? "Cash on Delivery" : "Razorpay"}</strong></div><div><span>Payment status</span><strong className={paid ? "invoice-paid" : "invoice-pending"}>{paid ? "PAID" : "PENDING PAYMENT"}</strong></div></section></div>
        <div className="invoice-items-wrap"><table className="invoice-items"><thead><tr><th>PRODUCT</th><th>QTY</th><th>PRICE</th><th>SUBTOTAL</th></tr></thead><tbody>{invoice.products.map((item, index) => <tr key={`${item.productId || item.name}-${index}`}><td>{item.name}</td><td>{item.quantity}</td><td>{formatPrice(item.price)}</td><td>{formatPrice(Number(item.price) * Number(item.quantity))}</td></tr>)}</tbody></table></div>
        <div className="invoice-totals"><div><span>Subtotal</span><strong>{formatPrice(invoice.subtotal)}</strong></div><div><span>Delivery charges</span><strong>{formatPrice(invoice.deliveryCharges)}</strong></div><div><span>Discount</span><strong>−{formatPrice(invoice.discount)}</strong></div><div className="invoice-final-total"><span>Final amount</span><strong>{formatPrice(invoice.totalAmount)}</strong></div></div>
        <footer className="invoice-document-footer">Thank you for shopping with ShopZone.</footer>
      </article>
    </section>
  );
}

export default InvoicePage;
