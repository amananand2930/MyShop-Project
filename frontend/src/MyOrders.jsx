import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "./CustomerOrders.css";
import { clearCustomerSession } from "./customerSession.js";

const API_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");
const formatPrice = (amount) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(amount) || 0);
const formatDate = (date) => date ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(date)) : "Date unavailable";

function MyOrders() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadOrders = useCallback(async () => {
    const token = localStorage.getItem("customerToken");
    if (!token) {
      navigate("/login", { replace: true, state: { from: "/my-orders" } });
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/orders/mine`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 401) {
        clearCustomerSession();
        navigate("/login", { replace: true, state: { from: "/my-orders" } });
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Orders could not be loaded.");
      setOrders(Array.isArray(result) ? result : []);
    } catch (loadError) {
      setError(loadError.message || "Orders could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => { loadOrders(); }, [loadOrders]);

  return (
    <section className="customer-orders-page">
      <div className="customer-orders-heading"><span className="customer-orders-eyebrow">SHOPZONE / ACCOUNT</span><h1>My <em>orders.</em></h1><p>Your order history and downloadable invoices.</p></div>
      {loading ? <div className="customer-orders-state" role="status">Loading your orders…</div>
        : error ? <div className="customer-orders-state is-error" role="alert"><p>{error}</p><button type="button" onClick={loadOrders}>Try again</button></div>
          : orders.length === 0 ? <div className="customer-orders-empty"><strong>No orders yet</strong><p>Your confirmed orders will appear here.</p><Link to="/products">Explore the collection</Link></div>
            : <div className="customer-orders-list">{orders.map((order) => <article className="customer-order-card" key={order._id}>
              <div className="customer-order-topline"><div><span className="customer-orders-eyebrow">ORDER PLACED</span><strong>{formatDate(order.createdAt)}</strong></div><span className={`customer-order-status status-${String(order.status || "pending").toLowerCase()}`}>{order.status || "Pending"}</span></div>
              <div className="customer-order-main"><div><span className="customer-orders-eyebrow">ORDER NUMBER</span><strong>#{String(order._id).slice(-8).toUpperCase()}</strong></div><div><span className="customer-orders-eyebrow">PAYMENT</span><strong>{order.paymentMethod === "COD" ? "Cash on Delivery" : "Razorpay"} · {order.paymentStatus === "PAID" ? "PAID" : "PENDING PAYMENT"}</strong></div><div><span className="customer-orders-eyebrow">TOTAL</span><strong>{formatPrice(order.totalAmount)}</strong></div></div>
              <div className="customer-order-footer"><span>{order.products?.reduce((total, item) => total + (Number(item.quantity) || 0), 0) || 0} item(s) · Invoice {order.invoiceNumber || "available"}</span><Link to={`/orders/${order._id}/invoice`}>View invoice <span aria-hidden="true">↗</span></Link></div>
            </article>)}</div>}
    </section>
  );
}

export default MyOrders;
