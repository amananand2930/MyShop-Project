import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./AdminDashboard.css";

const API_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");
const LOW_STOCK_LIMIT = 5;
const ORDER_STATUSES = ["Pending", "Processing", "Shipped", "Delivered", "Failed", "Cancelled"];
const DELIVERY_STATUSES = [
  { key: "delivered", label: "Delivered", color: "delivered" },
  { key: "pending", label: "Pending", color: "pending" },
  { key: "shipped", label: "Shipped", color: "shipped" },
  { key: "failed", label: "Failed", color: "failed" },
  { key: "cancelled", label: "Cancelled", color: "cancelled" },
];
const DELIVERY_PERIODS = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];
const EMPTY_PRODUCT = { name: "", description: "", price: "", stock: "", category: "", image: "" };

const formatPrice = (amount) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
}).format(Number(amount) || 0);

const formatDate = (date, options = { dateStyle: "medium" }) => {
  if (!date || Number.isNaN(new Date(date).getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", options).format(new Date(date));
};

const readJsonResponse = async (response) => {
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error(`Analytics API returned a non-JSON response (HTTP ${response.status}). Check the backend API URL and proxy configuration.`);
  }
  return response.json();
};

function AdminDashboard() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [deliveryPeriod, setDeliveryPeriod] = useState("monthly");
  const [deliveryAnalytics, setDeliveryAnalytics] = useState(null);
  const [deliveryAnalyticsLoading, setDeliveryAnalyticsLoading] = useState(true);
  const [deliveryAnalyticsError, setDeliveryAnalyticsError] = useState("");
  const [deliveryAnalyticsRefresh, setDeliveryAnalyticsRefresh] = useState(0);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeSection, setActiveSection] = useState("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productCategory, setProductCategory] = useState("all");
  const [productSort, setProductSort] = useState("name");
  const [productStockFilter, setProductStockFilter] = useState("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");
  const [customerSearch, setCustomerSearch] = useState("");
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT);
  const [editingProductId, setEditingProductId] = useState("");
  const [productSaving, setProductSaving] = useState(false);
  const [productFormError, setProductFormError] = useState("");
  const [productNotice, setProductNotice] = useState("");
  const [savingOrderId, setSavingOrderId] = useState("");
  const [savingPaymentOrderId, setSavingPaymentOrderId] = useState("");
  const [retryingInvoiceOrderId, setRetryingInvoiceOrderId] = useState("");
  const [retryingNotificationId, setRetryingNotificationId] = useState("");
  const [orderActionNotice, setOrderActionNotice] = useState("");
  const [orderDrafts, setOrderDrafts] = useState({});
  const [stockDrafts, setStockDrafts] = useState({});
  const [savingStockId, setSavingStockId] = useState("");
  const [sectionError, setSectionError] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("adminUser");
    navigate("/admin/login", { replace: true });
  }, [navigate]);

  const loadDashboardData = useCallback(async () => {
    const token = localStorage.getItem("token");
    setLoading(true);
    setError("");

    try {
      const headers = { Authorization: `Bearer ${token}` };
      const responses = await Promise.all([
        fetch(`${API_URL}/orders`, { headers }),
        fetch(`${API_URL}/products`, { headers }),
        fetch(`${API_URL}/auth/customers`, { headers }),
      ]);

      if (responses.some((response) => response.status === 401 || response.status === 403)) {
        logout();
        return;
      }

      const payloads = await Promise.all(responses.map((response) => response.json()));
      const failedResponse = responses.find((response) => !response.ok);
      if (failedResponse) {
        const failedIndex = responses.indexOf(failedResponse);
        throw new Error(payloads[failedIndex]?.message || "Dashboard data could not be loaded.");
      }

      setOrders(Array.isArray(payloads[0]) ? payloads[0] : []);
      setProducts(Array.isArray(payloads[1]) ? payloads[1] : payloads[1]?.products || []);
      setCustomers(Array.isArray(payloads[2]) ? payloads[2] : []);
      setStockDrafts(Object.fromEntries((Array.isArray(payloads[1]) ? payloads[1] : payloads[1]?.products || []).map((product) => [product._id, String(product.stock ?? 0)])));
    } catch (loadError) {
      setError(loadError.message || "Dashboard data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    let adminUser;
    try {
      adminUser = JSON.parse(localStorage.getItem("adminUser") || "null");
    } catch {
      adminUser = null;
    }

    if (!token || adminUser?.role !== "admin") {
      navigate("/admin/login", { replace: true });
      return;
    }

    const loadTimer = window.setTimeout(() => loadDashboardData(), 0);
    return () => window.clearTimeout(loadTimer);
  }, [loadDashboardData, navigate]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return undefined;
    const controller = new AbortController();
    const loadDeliveryAnalytics = async () => {
      setDeliveryAnalyticsLoading(true);
      setDeliveryAnalyticsError("");
      try {
        const response = await fetch(`${API_URL}/orders/analytics/delivery?period=${deliveryPeriod}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (response.status === 401 || response.status === 403) {
          logout();
          return;
        }
        const result = await readJsonResponse(response);
        if (!response.ok) throw new Error(result.message || "Delivery analytics could not be loaded.");
        setDeliveryAnalytics(result);
      } catch (analyticsError) {
        if (analyticsError.name !== "AbortError") setDeliveryAnalyticsError(analyticsError.message || "Delivery analytics could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setDeliveryAnalyticsLoading(false);
      }
    };
    loadDeliveryAnalytics();
    return () => controller.abort();
  }, [deliveryPeriod, deliveryAnalyticsRefresh, logout]);

  const adminUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("adminUser") || "null");
    } catch {
      return null;
    }
  }, []);

  const monthlyAnalytics = useMemo(() => {
    const currentMonth = new Date();
    return Array.from({ length: 6 }, (_, index) => {
      const month = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 5 + index, 1);
      const monthOrders = orders.filter((order) => {
        const createdAt = new Date(order.createdAt);
        return !Number.isNaN(createdAt.getTime()) && createdAt.getFullYear() === month.getFullYear() && createdAt.getMonth() === month.getMonth();
      });
      const revenue = monthOrders.filter((order) => order.status === "Delivered")
        .reduce((sum, order) => sum + (Number(order.totalAmount) || 0), 0);
      return {
        key: `${month.getFullYear()}-${month.getMonth()}`,
        label: new Intl.DateTimeFormat("en", { month: "short" }).format(month),
        orderCount: monthOrders.length,
        revenue,
      };
    });
  }, [orders]);

  const deliveredRevenue = orders.filter((order) => order.status === "Delivered")
    .reduce((sum, order) => sum + (Number(order.totalAmount) || 0), 0);
  const lowStockProducts = products.filter((product) => Number(product.stock) > 0 && Number(product.stock) <= LOW_STOCK_LIMIT);
  const outOfStockProducts = products.filter((product) => Number(product.stock) === 0);
  const bestSellers = useMemo(() => {
    const quantities = new Map();
    orders.filter((order) => order.status !== "Cancelled").forEach((order) => order.products?.forEach((line) => {
      const id = String(line.productId?._id || line.productId || "");
      if (id) quantities.set(id, (quantities.get(id) || 0) + (Number(line.quantity) || 0));
    }));
    return products.map((product) => ({ ...product, unitsSold: quantities.get(String(product._id)) || 0 }))
      .filter((product) => product.unitsSold > 0)
      .sort((first, second) => second.unitsSold - first.unitsSold)
      .slice(0, 5);
  }, [orders, products]);
  const maxMonthlyOrders = Math.max(1, ...monthlyAnalytics.map((month) => month.orderCount));

  const visibleProducts = useMemo(() => products.filter((product) => {
    const query = productSearch.trim().toLowerCase();
    const matchesText = !query || [product.name, product.description, product.category].some((value) => value?.toLowerCase().includes(query));
    const matchesCategory = productCategory === "all" || product.category === productCategory;
    const stock = Number(product.stock) || 0;
    const matchesStock = productStockFilter === "all" ||
      (productStockFilter === "low" && stock > 0 && stock <= LOW_STOCK_LIMIT) ||
      (productStockFilter === "out" && stock === 0) ||
      (productStockFilter === "available" && stock > 0);
    return matchesText && matchesCategory && matchesStock;
  }).sort((first, second) => {
    if (productSort === "price-low") return Number(first.price) - Number(second.price);
    if (productSort === "price-high") return Number(second.price) - Number(first.price);
    if (productSort === "stock-low") return Number(first.stock) - Number(second.stock);
    return String(first.name).localeCompare(String(second.name));
  }), [products, productSearch, productCategory, productStockFilter, productSort]);

  const visibleOrders = useMemo(() => orders.filter((order) => {
    const query = orderSearch.trim().toLowerCase();
    const matchesSearch = !query || [order._id, order.customerName, order.email].some((value) => String(value || "").toLowerCase().includes(query));
    const matchesStatus = orderStatusFilter === "all" || order.status === orderStatusFilter;
    return matchesSearch && matchesStatus;
  }), [orders, orderSearch, orderStatusFilter]);

  const visibleCustomers = useMemo(() => customers.filter((customer) => {
    const query = customerSearch.trim().toLowerCase();
    return !query || [customer.name, customer.email].some((value) => value?.toLowerCase().includes(query));
  }), [customers, customerSearch]);

  const openProductModal = (product = null) => {
    setProductFormError("");
    setProductNotice("");
    if (product) {
      setEditingProductId(product._id);
      setProductForm({
        name: product.name || "",
        description: product.description || "",
        price: String(product.price ?? ""),
        stock: String(product.stock ?? 0),
        category: product.category || "",
        image: product.image || "",
      });
    } else {
      setEditingProductId("");
      setProductForm(EMPTY_PRODUCT);
    }
    setProductModalOpen(true);
  };

  const closeProductModal = () => {
    if (productSaving) return;
    setProductModalOpen(false);
    setEditingProductId("");
    setProductForm(EMPTY_PRODUCT);
    setProductFormError("");
  };

  const submitProduct = async (event) => {
    event.preventDefault();
    setProductFormError("");
    const price = Number(productForm.price);
    const stock = Number(productForm.stock);
    if (!Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) {
      setProductFormError("Price must be a valid amount and stock must be a whole number of zero or more.");
      return;
    }

    setProductSaving(true);
    const payload = { ...productForm, price, stock };
    try {
      const token = localStorage.getItem("token");
      const response = await fetch(editingProductId ? `${API_URL}/products/${editingProductId}` : `${API_URL}/products`, {
        method: editingProductId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (response.status === 401 || response.status === 403) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(result.message || "Product could not be saved.");

      if (editingProductId) {
        setProducts((current) => current.map((product) => product._id === editingProductId ? result.product : product));
        setProductNotice("Product updated successfully.");
      } else {
        setProducts((current) => [result.product, ...current]);
        setProductNotice("Product added successfully.");
      }
      setStockDrafts((current) => ({ ...current, [result.product._id]: String(result.product.stock ?? 0) }));
      setProductModalOpen(false);
      setEditingProductId("");
      setProductForm(EMPTY_PRODUCT);
    } catch (saveError) {
      setProductFormError(saveError.message || "Product could not be saved.");
    } finally {
      setProductSaving(false);
    }
  };

  const deleteProduct = async (product) => {
    if (!window.confirm(`Delete “${product.name}” from the catalogue? This cannot be undone.`)) return;
    setSectionError("");
    try {
      const response = await fetch(`${API_URL}/products/${product._id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      const result = await response.json();
      if (response.status === 401 || response.status === 403) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(result.message || "Product could not be deleted.");
      setProducts((current) => current.filter((item) => item._id !== product._id));
      setStockDrafts((current) => {
        const next = { ...current };
        delete next[product._id];
        return next;
      });
    } catch (deleteError) {
      setSectionError(deleteError.message || "Product could not be deleted.");
    }
  };

  const updateOrderStatus = async (order) => {
    const status = orderDrafts[order._id] || order.status;
    setSavingOrderId(order._id);
    setSectionError("");
    try {
      const response = await fetch(`${API_URL}/orders/${order._id}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (response.status === 401 || response.status === 403) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(result.message || "Order status could not be updated.");
      setOrders((current) => current.map((item) => item._id === order._id ? result.order : item));
      setDeliveryAnalyticsRefresh((current) => current + 1);
      setOrderDrafts((current) => {
        const next = { ...current };
        delete next[order._id];
        return next;
      });
    } catch (updateError) {
      setSectionError(updateError.message || "Order status could not be updated.");
    } finally {
      setSavingOrderId("");
    }
  };

  const confirmCodCollection = async (order) => {
    setSavingPaymentOrderId(order._id);
    setSectionError("");
    setOrderActionNotice("");
    try {
      const response = await fetch(`${API_URL}/orders/${order._id}/payment/confirm-cod`, {
        method: "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      const result = await response.json();
      if (response.status === 401 || response.status === 403) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(result.message || "COD collection could not be confirmed.");
      setOrders((current) => current.map((item) => item._id === order._id ? result.order : item));
      setSelectedOrder(result.order);
      setOrderActionNotice(result.order.invoiceEmailStatus === "sent"
        ? "COD collection confirmed and the paid invoice was emailed."
        : "COD collection confirmed. The paid invoice email failed and can be retried.");
    } catch (paymentError) {
      setSectionError(paymentError.message || "COD collection could not be confirmed.");
    } finally {
      setSavingPaymentOrderId("");
    }
  };

  const retryInvoice = async (order) => {
    setRetryingInvoiceOrderId(order._id);
    setSectionError("");
    setOrderActionNotice("");
    try {
      const response = await fetch(`${API_URL}/orders/${order._id}/invoice/retry`, {
        method: "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      const result = await response.json();
      if (response.status === 401 || response.status === 403) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(result.message || "Invoice email could not be sent.");
      setOrders((current) => current.map((item) => item._id === order._id ? result.order : item));
      setSelectedOrder(result.order);
      setOrderActionNotice("Invoice email sent successfully.");
    } catch (retryError) {
      setSectionError(retryError.message || "Invoice email could not be sent.");
    } finally {
      setRetryingInvoiceOrderId("");
    }
  };

  const retryNotification = async (order, notification) => {
    setRetryingNotificationId(notification._id);
    setSectionError("");
    try {
      const response = await fetch(`${API_URL}/orders/${order._id}/notifications/${notification._id}/retry`, {
        method: "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      const result = await response.json();
      if (response.status === 401 || response.status === 403) {
        logout();
        return;
      }
      if (!response.ok && response.status !== 409) throw new Error(result.message || "Notification could not be retried.");
      const updatedNotifications = (order.notifications || []).map((item) => item._id === notification._id ? result.notification : item);
      const updatedOrder = { ...order, notifications: updatedNotifications };
      setOrders((current) => current.map((item) => item._id === order._id ? updatedOrder : item));
      setSelectedOrder(updatedOrder);
    } catch (retryError) {
      setSectionError(retryError.message || "Notification could not be retried.");
    } finally {
      setRetryingNotificationId("");
    }
  };

  const updateStock = async (product) => {
    const stock = Number(stockDrafts[product._id]);
    if (!Number.isInteger(stock) || stock < 0) {
      setSectionError("Stock quantity must be a whole number of zero or more.");
      return;
    }
    setSavingStockId(product._id);
    setSectionError("");
    try {
      const response = await fetch(`${API_URL}/products/${product._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` },
        body: JSON.stringify({ stock }),
      });
      const result = await response.json();
      if (response.status === 401 || response.status === 403) {
        logout();
        return;
      }
      if (!response.ok) throw new Error(result.message || "Stock could not be updated.");
      setProducts((current) => current.map((item) => item._id === product._id ? result.product : item));
      setStockDrafts((current) => ({ ...current, [product._id]: String(result.product.stock) }));
    } catch (stockError) {
      setSectionError(stockError.message || "Stock could not be updated.");
    } finally {
      setSavingStockId("");
    }
  };

  const changeSection = (section) => {
    const nextSection = section === "add-product" ? "products" : section;
    setActiveSection(nextSection);
    setSectionError("");
    setSidebarOpen(false);
    if (section === "add-product") openProductModal();
  };

  const customerOrderHistory = selectedCustomer
    ? orders.filter((order) => order.email?.toLowerCase() === selectedCustomer.email?.toLowerCase())
    : [];

  const sectionTitle = {
    overview: "Overview",
    products: "Products",
    orders: "Orders",
    customers: "Customers",
    inventory: "Inventory",
    profile: "Admin profile",
  }[activeSection] || "Overview";

  if (loading) return <div className="admin-loading" role="status"><span className="admin-loader" />Loading your MyShop workspace...</div>;

  return (
    <div className={`admin-workspace${collapsed ? " is-collapsed" : ""}${sidebarOpen ? " mobile-nav-open" : ""}`}>
      <button className="admin-mobile-menu" type="button" onClick={() => setSidebarOpen((open) => !open)} aria-expanded={sidebarOpen} aria-label={sidebarOpen ? "Close dashboard navigation" : "Open dashboard navigation"}>
        <span /> <span /> <span />
      </button>
      {sidebarOpen && <button className="admin-nav-scrim" type="button" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}

      <aside className="admin-sidebar">
        <div className="admin-sidebar-top">
          <a className="admin-brand" href="#admin-main" onClick={() => changeSection("overview")}><span className="admin-brand-mark">M</span><span className="admin-brand-name">MyShop<small>ADMIN STUDIO</small></span></a>
          <button className="admin-collapse-button" type="button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? "›" : "‹"}</button>
        </div>
        <span className="admin-sidebar-caption">WORKSPACE</span>
        <nav className="admin-sidebar-nav" aria-label="Admin sections">
          <button className={activeSection === "overview" ? "is-active" : ""} type="button" onClick={() => changeSection("overview")}><span className="admin-nav-icon">⌂</span><span>Overview</span></button>
          <button className={activeSection === "products" ? "is-active" : ""} type="button" onClick={() => changeSection("products")}><span className="admin-nav-icon">▦</span><span>Products</span></button>
          <button type="button" onClick={() => changeSection("add-product")}><span className="admin-nav-icon">＋</span><span>Add product</span></button>
          <button className={activeSection === "orders" ? "is-active" : ""} type="button" onClick={() => changeSection("orders")}><span className="admin-nav-icon">▤</span><span>Orders</span></button>
          <button className={activeSection === "customers" ? "is-active" : ""} type="button" onClick={() => changeSection("customers")}><span className="admin-nav-icon">♙</span><span>Customers</span></button>
          <button className={activeSection === "inventory" ? "is-active" : ""} type="button" onClick={() => changeSection("inventory")}><span className="admin-nav-icon">▣</span><span>Inventory</span></button>
        </nav>
        <span className="admin-sidebar-caption admin-account-caption">ACCOUNT</span>
        <nav className="admin-sidebar-nav admin-account-nav" aria-label="Admin account">
          <button className={activeSection === "profile" ? "is-active" : ""} type="button" onClick={() => changeSection("profile")}><span className="admin-nav-icon">◎</span><span>Profile & settings</span></button>
        </nav>
        <div className="admin-sidebar-footer"><span className="admin-sidebar-status-dot" /><span>MyShop operations</span><small>ADMIN ACCESS</small></div>
        <button className="admin-logout-button" type="button" onClick={logout}><span className="admin-nav-icon">↪</span><span>Log out</span></button>
      </aside>

      <div className="admin-main-panel" id="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-title"><span>MYSHOP / ADMINISTRATION</span><h1>{sectionTitle}</h1></div>
          <div className="admin-profile-chip"><span className="admin-avatar">{adminUser?.name?.charAt(0)?.toUpperCase() || "M"}</span><span><strong>{adminUser?.name || "Store admin"}</strong><small>{adminUser?.email || "Administrator"}</small></span></div>
        </header>
        <main className="admin-content">
          {error && <section className="admin-alert" role="alert"><span>{error}</span><button type="button" onClick={loadDashboardData}>Retry loading</button></section>}
          {sectionError && <div className="admin-alert admin-action-alert" role="alert"><span>{sectionError}</span><button type="button" onClick={() => setSectionError("")} aria-label="Dismiss error">×</button></div>}
          {productNotice && <div className="admin-notice" role="status"><span>{productNotice}</span><button type="button" onClick={() => setProductNotice("")} aria-label="Dismiss message">×</button></div>}

          {activeSection === "overview" && (
            <section className="admin-overview-view">
              <div className="admin-welcome-row"><div><span className="admin-eyebrow">STORE PULSE / {formatDate(new Date(), { month: "long", year: "numeric" }).toUpperCase()}</span><h2>Your store, at a glance<span>.</span></h2><p>Live catalogue, customer and fulfilment information from MyShop.</p></div><button className="admin-primary-button" type="button" onClick={() => changeSection("add-product")}>＋ Add product</button></div>
              <div className="admin-metric-grid">
                <MetricCard label="PRODUCTS" value={products.length} detail="Current catalogue" icon="▦" />
                <MetricCard label="ORDERS" value={orders.length} detail="All recorded orders" icon="▤" />
                <MetricCard label="DELIVERED REVENUE" value={formatPrice(deliveredRevenue)} detail="Orders marked delivered" icon="₹" accent />
                <MetricCard label="CUSTOMERS" value={customers.length} detail="Registered customer accounts" icon="♙" />
              </div>
              <div className="admin-analytics-grid">
                <AnalyticsChart title="Order activity" note="ORDERS / LAST 6 MONTHS" months={monthlyAnalytics} max={maxMonthlyOrders} valueKey="orderCount" formatValue={(value) => String(value)} />
              </div>
              <DeliveryAnalytics
                data={deliveryAnalytics}
                period={deliveryPeriod}
                onPeriodChange={setDeliveryPeriod}
                loading={deliveryAnalyticsLoading}
                error={deliveryAnalyticsError}
                onRetry={() => setDeliveryAnalyticsRefresh((current) => current + 1)}
              />
              <div className="admin-overview-lower">
                <section className="admin-card admin-mini-table-card"><div className="admin-card-heading"><div><span className="admin-eyebrow">FULFILMENT</span><h3>Recent orders</h3></div><button type="button" className="admin-inline-link" onClick={() => changeSection("orders")}>All orders <span>→</span></button></div>
                  {orders.length === 0 ? <EmptyState title="No orders yet" description="Customer orders will show up here." /> : <div className="admin-recent-orders">{orders.slice(0, 5).map((order) => <button type="button" className="admin-recent-order" key={order._id} onClick={() => setSelectedOrder(order)}><span className="admin-recent-order-icon">↗</span><span className="admin-recent-order-main"><strong>{order.customerName || "Customer"}</strong><small>{order.email} · {formatDate(order.createdAt)}</small></span><strong>{formatPrice(order.totalAmount)}</strong><StatusBadge status={order.status} /></button>)}</div>}
                </section>
                <section className="admin-card admin-stock-card"><div className="admin-card-heading"><div><span className="admin-eyebrow">INVENTORY WATCH</span><h3>Stock attention</h3></div><button type="button" className="admin-inline-link" onClick={() => changeSection("inventory")}>Open inventory <span>→</span></button></div>
                  <div className="admin-stock-summary"><div><strong>{lowStockProducts.length}</strong><span>Low stock <small>≤ {LOW_STOCK_LIMIT} units</small></span></div><div><strong>{outOfStockProducts.length}</strong><span>Out of stock</span></div></div>
                  {[...outOfStockProducts, ...lowStockProducts].slice(0, 4).length ? <div className="admin-watch-list">{[...outOfStockProducts, ...lowStockProducts].slice(0, 4).map((product) => <div className="admin-watch-item" key={product._id}><span className="admin-watch-indicator" /><span>{product.name}</span><strong>{Number(product.stock) === 0 ? "Out" : `${product.stock} left`}</strong></div>)}</div> : <EmptyState title="Stock is looking good" description="No low or out-of-stock products." compact />}
                </section>
              </div>
              <section className="admin-card admin-best-sellers"><div className="admin-card-heading"><div><span className="admin-eyebrow">ORDER LINE DATA</span><h3>Best-selling products</h3></div><span className="admin-muted-note">Units summed from recorded order items</span></div>
                {bestSellers.length === 0 ? <EmptyState title="No sales data yet" description="Best sellers appear after orders contain product lines." /> : <div className="admin-best-seller-grid">{bestSellers.map((product, index) => <article className="admin-best-seller" key={product._id}><span className="admin-rank">0{index + 1}</span><img src={product.image || "https://placehold.co/120x120?text=MyShop"} alt="" onError={(event) => { event.currentTarget.src = "https://placehold.co/120x120?text=MyShop"; }} /><div><small>{product.category || "PRODUCT"}</small><strong>{product.name}</strong><span>{product.unitsSold} units ordered</span></div></article>)}</div>}
              </section>
            </section>
          )}

          {activeSection === "products" && (
            <section className="admin-section-view">
              <SectionIntro eyebrow="CATALOGUE MANAGEMENT" title="Products" description="Search, refine, and manage the products available in your store." action={<button className="admin-primary-button" type="button" onClick={() => openProductModal()}>＋ Add product</button>} />
              <div className="admin-toolbar"><label className="admin-search"><span>⌕</span><input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search products, descriptions..." aria-label="Search products" /></label><label><span className="sr-only">Category filter</span><select value={productCategory} onChange={(event) => setProductCategory(event.target.value)}><option value="all">All categories</option>{[...new Set(products.map((product) => product.category).filter(Boolean))].sort().map((category) => <option value={category} key={category}>{category}</option>)}</select></label><label><span className="sr-only">Stock filter</span><select value={productStockFilter} onChange={(event) => setProductStockFilter(event.target.value)}><option value="all">All stock</option><option value="available">In stock</option><option value="low">Low stock (≤ {LOW_STOCK_LIMIT})</option><option value="out">Out of stock</option></select></label><label><span className="sr-only">Sort products</span><select value={productSort} onChange={(event) => setProductSort(event.target.value)}><option value="name">Name A–Z</option><option value="price-low">Price low–high</option><option value="price-high">Price high–low</option><option value="stock-low">Stock low–high</option></select></label></div>
              {visibleProducts.length === 0 ? <EmptyState title="No matching products" description="Change your search or filters, or add a product." action={<button className="admin-primary-button" type="button" onClick={() => openProductModal()}>Add product</button>} /> : <div className="admin-card admin-table-card"><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>PRICE</th><th>STOCK STATUS</th><th>ACTIONS</th></tr></thead><tbody>{visibleProducts.map((product) => <tr key={product._id}><td><div className="admin-product-cell"><img src={product.image || "https://placehold.co/100x100?text=MS"} alt="" onError={(event) => { event.currentTarget.src = "https://placehold.co/100x100?text=MS"; }} /><span><strong>{product.name}</strong><small>{product.description}</small></span></div></td><td>{product.category || "—"}</td><td className="admin-table-emphasis">{formatPrice(product.price)}</td><td><StockBadge stock={product.stock} /></td><td><div className="admin-row-actions"><button type="button" onClick={() => openProductModal(product)}>Edit</button><button type="button" className="is-danger" onClick={() => deleteProduct(product)}>Delete</button></div></td></tr>)}</tbody></table></div><div className="admin-table-footer">Showing {visibleProducts.length} of {products.length} products</div></div>}
            </section>
          )}

          {activeSection === "orders" && (
            <section className="admin-section-view">
              <SectionIntro eyebrow="ORDER OPERATIONS" title="Orders" description="Review customer orders, inspect line items, and update fulfilment status." />
              {orderActionNotice && <div className="admin-notice" role="status"><span>{orderActionNotice}</span><button type="button" onClick={() => setOrderActionNotice("")} aria-label="Dismiss message">×</button></div>}
              <div className="admin-toolbar"><label className="admin-search"><span>⌕</span><input value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="Search order ID, customer, email..." aria-label="Search orders" /></label><label><span className="sr-only">Filter order status</span><select value={orderStatusFilter} onChange={(event) => setOrderStatusFilter(event.target.value)}><option value="all">All statuses</option>{ORDER_STATUSES.map((status) => <option value={status} key={status}>{status}</option>)}</select></label><span className="admin-toolbar-count">{visibleOrders.length} orders</span></div>
              {visibleOrders.length === 0 ? <EmptyState title="No matching orders" description="Orders will appear here when customers place them." /> : <div className="admin-card admin-table-card"><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>DATE</th><th>ITEMS</th><th>TOTAL</th><th>PAYMENT</th><th>FULFILMENT</th><th>UPDATE</th><th>DETAILS</th></tr></thead><tbody>{visibleOrders.map((order) => <tr key={order._id}><td><span className="admin-order-id">#{order._id.slice(-7).toUpperCase()}</span></td><td><span className="admin-customer-cell"><strong>{order.customerName}</strong><small>{order.email}</small></span></td><td>{formatDate(order.createdAt)}</td><td>{order.products?.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0) || 0}</td><td className="admin-table-emphasis">{formatPrice(order.totalAmount)}</td><td><span className="admin-payment-cell"><strong>{order.paymentMethod || "COD"}</strong><StatusBadge status={order.paymentStatus || "PENDING"} /></span></td><td><StatusBadge status={order.status} /></td><td><div className="admin-status-editor"><select aria-label={`Status for order ${order._id}`} value={orderDrafts[order._id] ?? order.status} onChange={(event) => setOrderDrafts((current) => ({ ...current, [order._id]: event.target.value }))}>{ORDER_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select><button type="button" onClick={() => updateOrderStatus(order)} disabled={savingOrderId === order._id || (orderDrafts[order._id] ?? order.status) === order.status}>{savingOrderId === order._id ? "Saving" : "Save"}</button></div></td><td><button className="admin-icon-button" type="button" aria-label={`View order ${order._id}`} onClick={() => setSelectedOrder(order)}>↗</button></td></tr>)}</tbody></table></div><div className="admin-table-footer">Showing {visibleOrders.length} of {orders.length} orders</div></div>}
            </section>
          )}

          {activeSection === "customers" && (
            <section className="admin-section-view">
              <SectionIntro eyebrow="CUSTOMER DIRECTORY" title="Customers" description="Customer contact and order history from registered accounts and recorded orders." />
              <div className="admin-toolbar"><label className="admin-search"><span>⌕</span><input value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value)} placeholder="Search customer name or email..." aria-label="Search customers" /></label><span className="admin-toolbar-count">{visibleCustomers.length} customers</span></div>
              {visibleCustomers.length === 0 ? <EmptyState title={customers.length ? "No matching customers" : "No customer accounts yet"} description="Registered customer accounts will appear here." /> : <div className="admin-card admin-table-card"><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>CUSTOMER</th><th>REGISTERED</th><th>ORDERS</th><th>ORDER VALUE</th><th>PROFILE</th></tr></thead><tbody>{visibleCustomers.map((customer) => { const history = orders.filter((order) => order.email?.toLowerCase() === customer.email?.toLowerCase()); const value = history.reduce((sum, order) => sum + (Number(order.totalAmount) || 0), 0); return <tr key={customer._id || customer.id}><td><span className="admin-customer-cell"><strong>{customer.name}</strong><small>{customer.email}</small></span></td><td>{formatDate(customer.createdAt)}</td><td>{history.length}</td><td className="admin-table-emphasis">{formatPrice(value)}</td><td><button className="admin-secondary-button admin-small-button" type="button" onClick={() => setSelectedCustomer(customer)}>View details</button></td></tr>; })}</tbody></table></div><div className="admin-table-footer">Customer list excludes passwords and authentication tokens</div></div>}
            </section>
          )}

          {activeSection === "inventory" && (
            <section className="admin-section-view">
              <SectionIntro eyebrow="STOCK CONTROL" title="Inventory" description={`Update product quantities. Low stock is defined as ${LOW_STOCK_LIMIT} units or fewer; zero units is out of stock.`} />
              <div className="admin-inventory-summary"><MetricCard label="TOTAL PRODUCTS" value={products.length} detail="Tracked catalogue items" icon="▦" /><MetricCard label="LOW STOCK" value={lowStockProducts.length} detail={`1–${LOW_STOCK_LIMIT} units`} icon="!" accent /><MetricCard label="OUT OF STOCK" value={outOfStockProducts.length} detail="Requires replenishment" icon="×" /></div>
              <div className="admin-toolbar"><label className="admin-search"><span>⌕</span><input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search inventory..." aria-label="Search inventory" /></label><label><span className="sr-only">Filter inventory</span><select value={productStockFilter} onChange={(event) => setProductStockFilter(event.target.value)}><option value="all">All inventory</option><option value="available">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></label><span className="admin-toolbar-count">{visibleProducts.length} items</span></div>
              {visibleProducts.length === 0 ? <EmptyState title="No inventory items found" description="Try another search or stock filter." /> : <div className="admin-card admin-table-card"><div className="admin-table-scroll"><table className="admin-table admin-inventory-table"><thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>CURRENT STATUS</th><th>QUANTITY</th><th>UPDATE</th></tr></thead><tbody>{visibleProducts.map((product) => <tr key={product._id}><td><div className="admin-product-cell"><img src={product.image || "https://placehold.co/100x100?text=MS"} alt="" onError={(event) => { event.currentTarget.src = "https://placehold.co/100x100?text=MS"; }} /><span><strong>{product.name}</strong><small>{product._id}</small></span></div></td><td>{product.category || "—"}</td><td><StockBadge stock={product.stock} /></td><td><label className="admin-stock-input"><span className="sr-only">Stock quantity for {product.name}</span><input type="number" min="0" step="1" value={stockDrafts[product._id] ?? product.stock ?? 0} onChange={(event) => setStockDrafts((current) => ({ ...current, [product._id]: event.target.value }))} /></label></td><td><button className="admin-secondary-button admin-small-button" type="button" onClick={() => updateStock(product)} disabled={savingStockId === product._id || Number(stockDrafts[product._id]) === Number(product.stock)}>{savingStockId === product._id ? "Saving..." : "Save stock"}</button></td></tr>)}</tbody></table></div></div>}
            </section>
          )}

          {activeSection === "profile" && (
            <section className="admin-section-view">
              <SectionIntro eyebrow="ACCOUNT" title="Profile & settings" description="Your current administrator identity and secure session." />
              <div className="admin-profile-settings"><span className="admin-profile-large-avatar">{adminUser?.name?.charAt(0)?.toUpperCase() || "M"}</span><div className="admin-profile-details"><span className="admin-eyebrow">SIGNED IN AS</span><h3>{adminUser?.name || "Store administrator"}</h3><p>{adminUser?.email || "Email not provided by the current login response"}</p><span className="admin-role-pill">ADMINISTRATOR</span></div></div>
              <div className="admin-settings-note"><strong>Profile editing is unavailable</strong><p>The current backend has no administrator profile update endpoint. This page shows only the non-sensitive identity returned by Admin Login.</p></div>
              <button className="admin-secondary-button" type="button" onClick={logout}>Log out of MyShop Admin</button>
            </section>
          )}

          <footer className="admin-content-footer"><span>MYSHOP / ADMIN OPERATIONS</span><span>Live catalogue · orders · customer records</span></footer>
        </main>
      </div>

      {productModalOpen && <ProductModal form={productForm} setForm={setProductForm} editing={Boolean(editingProductId)} saving={productSaving} error={productFormError} onSubmit={submitProduct} onClose={closeProductModal} />}
      {selectedOrder && <OrderDetailsModal order={selectedOrder} onClose={() => setSelectedOrder(null)} onConfirmCod={confirmCodCollection} onRetryInvoice={retryInvoice} onRetryNotification={retryNotification} savingPayment={savingPaymentOrderId === selectedOrder._id} retryingInvoice={retryingInvoiceOrderId === selectedOrder._id} retryingNotificationId={retryingNotificationId} />}
      {selectedCustomer && <CustomerDetailsModal customer={selectedCustomer} orders={customerOrderHistory} onClose={() => setSelectedCustomer(null)} />}
    </div>
  );
}

function MetricCard({ label, value, detail, icon, accent = false }) {
  return <article className={`admin-metric-card${accent ? " is-accent" : ""}`}><span className="admin-metric-icon" aria-hidden="true">{icon}</span><span className="admin-metric-label">{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function AnalyticsChart({ title, note, months, max, valueKey, formatValue, accent = false }) {
  const hasValues = months.some((month) => month[valueKey] > 0);
  return <article className={`admin-card admin-chart-card${accent ? " is-accent-chart" : ""}`}><div className="admin-card-heading"><div><span className="admin-eyebrow">ANALYTICS</span><h3>{title}</h3></div><span className="admin-chart-note">{note}</span></div>{hasValues ? <div className="admin-chart" role="img" aria-label={`${title}, last six months`}><div className="admin-chart-scale"><span>{formatValue(max)}</span><span>{formatValue(Math.round(max / 2))}</span><span>0</span></div><div className="admin-chart-bars">{months.map((month) => <div className="admin-chart-column" key={month.key}><span className="admin-chart-tooltip">{formatValue(month[valueKey])}</span><div className="admin-chart-track"><span style={{ height: `${Math.max(month[valueKey] ? 5 : 0, (month[valueKey] / max) * 100)}%` }} /></div><small>{month.label}</small></div>)}</div></div> : <div className="admin-chart-empty"><span>↗</span><strong>No chart data yet</strong><p>Recorded orders will populate this chart.</p></div>}</article>;
}

function DeliveryAnalytics({ data, period, onPeriodChange, loading, error, onRetry }) {
  const summary = data?.summary;
  const buckets = data?.buckets || [];
  const maxCount = Math.max(1, ...buckets.map((bucket) => DELIVERY_STATUSES.reduce((sum, status) => sum + (bucket[status.key] || 0), 0)));
  const cards = [
    { label: "TOTAL ORDERS", value: summary?.totalOrders, detail: "In selected period" },
    { label: "DELIVERED", value: summary?.delivered, detail: "Successfully delivered" },
    { label: "PENDING", value: summary?.pending, detail: "Pending or processing" },
    { label: "FAILED / CANCELLED", value: summary?.failedCancelled, detail: "Unsuccessful fulfilment" },
    { label: "DELIVERY SUCCESS", value: summary ? `${summary.deliverySuccessRate}%` : undefined, detail: "Delivered / total orders", accent: true },
  ];

  return (
    <section className="admin-card admin-delivery-card" aria-labelledby="delivery-analytics-title">
      <div className="admin-card-heading admin-delivery-heading">
        <div><span className="admin-eyebrow">FULFILMENT PERFORMANCE</span><h3 id="delivery-analytics-title">Delivery analytics</h3><p>Order status trends from recorded MongoDB orders.</p></div>
        <label className="admin-delivery-period"><span className="sr-only">Delivery analytics period</span><select value={period} onChange={(event) => onPeriodChange(event.target.value)}>{DELIVERY_PERIODS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      </div>

      <div className="admin-delivery-summary">
        {cards.map((card) => <article className={`admin-delivery-stat${card.accent ? " is-accent" : ""}`} key={card.label}><span>{card.label}</span><strong>{loading || error || !summary ? "—" : (card.value ?? 0)}</strong><small>{card.detail}</small></article>)}
      </div>

      {error ? <div className="admin-delivery-message is-error" role="alert"><span>{error}</span><button type="button" onClick={onRetry}>Retry</button></div> : loading ? <div className="admin-delivery-message" role="status">Loading delivery analytics…</div> : buckets.length === 0 || summary?.totalOrders === 0 ? <div className="admin-delivery-message" role="status">No orders are recorded in this period yet. Analytics will update as orders are placed.</div> : (
        <>
          <div className="admin-delivery-legend" aria-label="Chart statuses">{DELIVERY_STATUSES.map((status) => <span key={status.key}><i className={`is-${status.color}`} />{status.label}</span>)}</div>
          <div className="admin-delivery-chart" role="img" aria-label={`Delivery status counts, ${period}`}>
            <div className="admin-delivery-axis"><span>{maxCount}</span><span>{Math.ceil(maxCount / 2)}</span><span>0</span></div>
            <div className="admin-delivery-columns">
              {buckets.map((bucket) => {
                const total = DELIVERY_STATUSES.reduce((sum, status) => sum + (bucket[status.key] || 0), 0);
                const description = DELIVERY_STATUSES.map((status) => `${status.label}: ${bucket[status.key] || 0}`).join(", ");
                return <div className="admin-delivery-column" key={bucket.key} title={`${bucket.label} · ${description}`} aria-label={`${bucket.label}: ${description}`}>
                  <div className="admin-delivery-stack">
                    {DELIVERY_STATUSES.map((status) => <span key={status.key} className={`is-${status.color}`} style={{ height: `${(bucket[status.key] / maxCount) * 100}%` }} />)}
                  </div>
                  <small>{bucket.label}</small>
                  <b>{total}</b>
                </div>;
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function SectionIntro({ eyebrow, title, description, action }) {
  return <div className="admin-section-intro"><div><span className="admin-eyebrow">{eyebrow}</span><h2>{title}</h2><p>{description}</p></div>{action}</div>;
}

function EmptyState({ title, description, action, compact = false }) {
  return <div className={`admin-empty-state${compact ? " is-compact" : ""}`}><span className="admin-empty-mark">M</span><strong>{title}</strong><p>{description}</p>{action}</div>;
}

function StatusBadge({ status }) {
  const statusClass = String(status || "pending").toLowerCase().replace(/[^a-z]+/g, "-");
  return <span className={`admin-status-badge status-${statusClass}`}>{status || "Unknown"}</span>;
}

function StockBadge({ stock }) {
  const amount = Number(stock) || 0;
  if (amount === 0) return <span className="admin-stock-badge is-out">Out of stock</span>;
  if (amount <= LOW_STOCK_LIMIT) return <span className="admin-stock-badge is-low">Low · {amount} left</span>;
  return <span className="admin-stock-badge is-available">In stock · {amount}</span>;
}

function ProductModal({ form, setForm, editing, saving, error, onSubmit, onClose }) {
  return <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="admin-modal admin-product-modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title"><header className="admin-modal-header"><div><span className="admin-eyebrow">CATALOGUE EDITOR</span><h2 id="product-modal-title">{editing ? "Edit product" : "Add a product"}</h2></div><button type="button" className="admin-modal-close" onClick={onClose} aria-label="Close product form">×</button></header><form className="admin-modal-form" onSubmit={onSubmit}>{error && <div className="admin-alert" role="alert">{error}</div>}<label>Product name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required maxLength="120" /></label><label>Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} rows="4" required /></label><div className="admin-form-grid"><label>Price (INR)<input type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /></label><label>Stock quantity<input type="number" min="0" step="1" value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} required /></label></div><label>Category<input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} required /></label><label>Product image URL<input type="url" value={form.image} onChange={(event) => setForm({ ...form, image: event.target.value })} placeholder="https://..." /></label><footer className="admin-modal-actions"><button className="admin-secondary-button" type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="admin-primary-button" type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : "Create product"}</button></footer></form></section></div>;
}

function OrderDetailsModal({ order, onClose, onConfirmCod, onRetryInvoice, onRetryNotification, savingPayment, retryingInvoice, retryingNotificationId }) {
  const paymentMethod = order.paymentMethod || "COD";
  const paymentStatus = order.paymentStatus || "PENDING";
  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="order-modal-title">
        <header className="admin-modal-header">
          <div><span className="admin-eyebrow">ORDER DETAILS / {formatDate(order.createdAt)}</span><h2 id="order-modal-title">Order #{order._id.slice(-7).toUpperCase()}</h2></div>
          <button type="button" className="admin-modal-close" onClick={onClose} aria-label="Close order details">×</button>
        </header>
        <div className="admin-detail-block"><span className="admin-eyebrow">CUSTOMER</span><strong>{order.customerName}</strong><span>{order.email}</span><p>{order.address}</p></div>
        <div className="admin-order-lines"><h3>Items ordered</h3>{order.products?.map((line, index) => <div className="admin-order-line" key={`${line.productId}-${index}`}><span><strong>{line.name}</strong><small>Qty {line.quantity} × {formatPrice(line.price)}</small></span><strong>{formatPrice(Number(line.price) * Number(line.quantity))}</strong></div>)}</div>
        <div className="admin-modal-total"><span>Order total</span><strong>{formatPrice(order.totalAmount)}</strong></div>
        <div className="admin-order-modal-status"><span>Fulfilment status</span><StatusBadge status={order.status} /></div>
        <div className="admin-order-modal-status"><span>Payment · {paymentMethod}</span><StatusBadge status={paymentStatus} /></div>
        <div className="admin-order-modal-status"><span>Invoice email</span><StatusBadge status={order.invoiceEmailStatus || "pending"} /></div>
        {order.invoiceEmailLastError && <p className="admin-muted-note">Last email error code: {order.invoiceEmailLastError}</p>}
        {order.notifications?.length > 0 && <div className="admin-order-lines"><h3>Customer notifications</h3>{order.notifications.map((notification) => <div className="admin-order-line" key={notification._id}><span><strong>{notification.channel} · {notification.event.replaceAll("_", " ")}</strong><small>{notification.lastErrorCode || notification.providerStatus || "Provider status unavailable"}</small></span><span className="admin-customer-order-amount"><StatusBadge status={notification.status} />{["FAILED", "SKIPPED"].includes(notification.status) && <button className="admin-secondary-button" type="button" onClick={() => onRetryNotification(order, notification)} disabled={retryingNotificationId === notification._id}>{retryingNotificationId === notification._id ? "Retrying..." : "Retry"}</button>}</span></div>)}</div>}
        <div className="admin-order-payment-actions">
          {paymentMethod === "COD" && paymentStatus === "PENDING" && <button className="admin-primary-button" type="button" onClick={() => onConfirmCod(order)} disabled={savingPayment}>{savingPayment ? "Saving..." : "Confirm cash collected"}</button>}
          <button className="admin-secondary-button" type="button" onClick={() => onRetryInvoice(order)} disabled={retryingInvoice || order.invoiceEmailStatus === "sending" || order.invoiceEmailStatus === "sent"}>{retryingInvoice ? "Sending invoice..." : order.invoiceEmailStatus === "sent" ? "Invoice email sent" : "Retry invoice email"}</button>
        </div>
      </section>
    </div>
  );
}
function CustomerDetailsModal({ customer, orders, onClose }) {
  const orderValue = orders.reduce((sum, order) => sum + (Number(order.totalAmount) || 0), 0);
  return <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="customer-modal-title"><header className="admin-modal-header"><div><span className="admin-eyebrow">CUSTOMER PROFILE</span><h2 id="customer-modal-title">{customer.name}</h2></div><button type="button" className="admin-modal-close" onClick={onClose} aria-label="Close customer details">×</button></header><div className="admin-detail-block"><strong>{customer.email}</strong><span>Registered {formatDate(customer.createdAt)}</span></div><div className="admin-customer-order-summary"><div><span>ORDERS</span><strong>{orders.length}</strong></div><div><span>ORDER VALUE</span><strong>{formatPrice(orderValue)}</strong></div></div><div className="admin-order-lines"><h3>Order history</h3>{orders.length === 0 ? <p className="admin-muted-note">No orders are recorded for this customer.</p> : orders.map((order) => <div className="admin-order-line" key={order._id}><span><strong>#{order._id.slice(-7).toUpperCase()} · {formatDate(order.createdAt)}</strong><small>{order.products?.reduce((sum, line) => sum + Number(line.quantity || 0), 0) || 0} items</small></span><span className="admin-customer-order-amount"><strong>{formatPrice(order.totalAmount)}</strong><StatusBadge status={order.status} /></span></div>)}</div></section></div>;
}

export default AdminDashboard;
