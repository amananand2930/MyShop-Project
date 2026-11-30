
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "./Checkout.css";
import { clearCartAfterConfirmedOrder, readCart } from "./cartStorage.js";
import { clearCustomerSession } from "./customerSession.js";

function Checkout() {
  const navigate = useNavigate();
  const [cartItems, setCartItems] = useState(() => readCart());
  const [customerName, setCustomerName] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [sessionChecking, setSessionChecking] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [qrPayment, setQrPayment] = useState(null);

  const verifyCustomerSession = useCallback(async (showLoading = false) => {
    const token = localStorage.getItem("customerToken");

    if (!token) {
      navigate("/login", { replace: true, state: { from: "/checkout" } });
      return;
    }

    if (showLoading) {
      setSessionChecking(true);
      setSessionError("");
    }

    try {
      const response = await fetch("http://localhost:5000/api/auth/customer/session", {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 401 || response.status === 403) {
        clearCustomerSession();
        navigate("/login", { replace: true, state: { from: "/checkout" } });
        return;
      }

      if (!response.ok) {
        throw new Error("Could not verify your login right now. Please try again.");
      }
      const data = await response.json();
      if (data.user) {
        setCustomerName(data.user.name || "");
        setEmail(data.user.email || "");
      }
    } catch (error) {
      setSessionError(error.message || "Could not verify your login right now.");
    } finally {
      setSessionChecking(false);
    }
  }, [navigate]);

  useEffect(() => {
    const verificationTimer = window.setTimeout(() => {
      verifyCustomerSession();
    }, 0);

    return () => window.clearTimeout(verificationTimer);
  }, [verifyCustomerSession]);
  const subtotal = cartItems.reduce(
    (total, item) => total + item.price * item.quantity,
    0
  );
  const itemCount = cartItems.reduce((total, item) => total + item.quantity, 0);
  const formatPrice = (price) => new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

  const getIdempotencyKey = (cart, mode) => {
    const signature = `${mode}:${cart.map((item) => `${item._id || item.productId}:${item.quantity || 1}`).sort().join("|")}`;
    let stored;
    try {
      stored = JSON.parse(sessionStorage.getItem("myshopCheckoutIntent") || "null");
    } catch {
      stored = null;
    }
    if (stored?.signature === signature && stored.key) return stored.key;
    const key = window.crypto.randomUUID();
    sessionStorage.setItem("myshopCheckoutIntent", JSON.stringify({ signature, key }));
    return key;
  };

  const loadRazorpayCheckout = () => new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existingScript = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    const script = existingScript || document.createElement("script");
    let settled = false;
    const finish = (ready) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      resolve(ready);
    };
    const onLoad = () => finish(Boolean(window.Razorpay));
    const timeout = window.setTimeout(() => finish(Boolean(window.Razorpay)), 10000);
    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", () => finish(false), { once: true });
    if (!existingScript) {
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      document.body.appendChild(script);
    }
  });

  const clearCartAfterSuccess = useCallback((paymentType, order) => {
    const cleared = clearCartAfterConfirmedOrder({ paymentMethod: paymentType, order, updateCart: setCartItems });
    if (!cleared) return false;
    setCustomerName("");
    setEmail("");
    setAddress("");
    sessionStorage.removeItem("myshopCheckoutIntent");
    return true;
  }, []);

  const placeCodOrder = async ({ token, products, address: deliveryAddress, idempotencyKey }) => {
    const response = await fetch("http://localhost:5000/api/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ products, address: deliveryAddress }),
    });
    const data = await response.json();
    if (response.status === 401 || response.status === 403) {
      clearCustomerSession();
      navigate("/login", { replace: true, state: { from: "/checkout" } });
      return null;
    }
    if (!response.ok) throw new Error(data.message || "Order failed.");
    return data;
  };

  const placeRazorpayOrder = async ({ token, products, address: deliveryAddress, idempotencyKey }) => {
    const createResponse = await fetch("http://localhost:5000/api/orders/razorpay/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ products, address: deliveryAddress }),
    });
    const paymentOrder = await createResponse.json();
    if (!createResponse.ok) throw new Error(paymentOrder.message || "Could not start online payment.");
    if (paymentOrder.alreadyPaid) return { order: paymentOrder.order, message: "Your order was already confirmed." };

    const scriptReady = await loadRazorpayCheckout();
    if (!scriptReady) throw new Error("The secure payment window could not be loaded. Please try again.");

    return new Promise((resolve, reject) => {
      const checkout = new window.Razorpay({
        key: paymentOrder.keyId,
        amount: paymentOrder.amount,
        currency: paymentOrder.currency,
        name: "MyShop",
        description: "MyShop order payment",
        order_id: paymentOrder.orderId,
        prefill: { name: customerName, email },
        theme: { color: "#176B65" },
        handler: async (gatewayResponse) => {
          try {
            const verifyResponse = await fetch("http://localhost:5000/api/orders/razorpay/verify", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ paymentAttemptId: paymentOrder.paymentAttemptId, ...gatewayResponse }),
            });
            const result = await verifyResponse.json();
            if (!verifyResponse.ok) throw new Error(result.message || "Payment verification failed.");
            resolve(result);
          } catch (verificationError) {
            reject(verificationError);
          }
        },
        modal: { ondismiss: () => reject(new Error("Payment was not completed. Your cart is still saved.")) },
      });
      checkout.on("payment.failed", (failure) => {
        const savedIntent = sessionStorage.getItem("myshopCheckoutIntent");
        try {
          if (JSON.parse(savedIntent || "null")?.key === idempotencyKey) sessionStorage.removeItem("myshopCheckoutIntent");
        } catch {
          sessionStorage.removeItem("myshopCheckoutIntent");
        }
        const reason = failure?.error?.description;
        reject(new Error(reason || "Payment failed. Your cart is still saved."));
      });
      checkout.open();
    });
  };

  const placeRazorpayQrOrder = async ({ token, products, address: deliveryAddress, idempotencyKey }) => {
    const response = await fetch("http://localhost:5000/api/orders/razorpay/qr/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ products, address: deliveryAddress }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "UPI QR payment could not be started.");
    if (!data.alreadyPaid) setQrPayment(data);
    return data;
  };

  useEffect(() => {
    if (!qrPayment?.paymentAttemptId || qrPayment.state !== "PENDING") return undefined;
    let cancelled = false;
    let checking = false;
    const checkStatus = async () => {
      if (checking) return;
      checking = true;
      try {
        const token = localStorage.getItem("customerToken");
        const response = await fetch(`http://localhost:5000/api/orders/razorpay/qr/${qrPayment.paymentAttemptId}/status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Payment status could not be checked.");
        if (cancelled) return;
        if (result.state === "SUCCESS") {
          if (!clearCartAfterSuccess("UPI_QR", result.order)) {
            throw new Error("Payment is not yet confirmed. Your cart is still saved.");
          }
          navigate(`/order-success/${result.order._id}`, { state: { checkoutSuccess: true } });
        } else if (result.state !== "PENDING") {
          if (result.state === "EXPIRED" || (result.state === "FAILED" && !result.canRetry)) sessionStorage.removeItem("myshopCheckoutIntent");
          setQrPayment((current) => ({ ...current, state: result.state, canRetry: Boolean(result.canRetry) }));
        }
      } catch (error) {
        if (!cancelled) setQrPayment((current) => ({ ...current, statusMessage: error.message || "Payment status could not be checked." }));
      } finally {
        checking = false;
      }
    };
    checkStatus();
    const timer = window.setInterval(checkStatus, 3000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [qrPayment?.paymentAttemptId, qrPayment?.state, clearCartAfterSuccess, navigate]);

  const handlePlaceOrder = async (e) => {
    e.preventDefault();

    const cart = readCart();

    if (cart.length === 0) {
      alert("Your cart is empty!");
      return;
    }

    const token = localStorage.getItem("customerToken");

    if (!token) {
      navigate("/login", { replace: true, state: { from: "/checkout" } });
      return;
    }

    try {
      setLoading(true);

      const products = cart.map((item) => ({
        productId: item._id || item.productId,
        quantity: item.quantity || 1,
      }));

      const idempotencyKey = getIdempotencyKey(cart, paymentMethod);
      if (paymentMethod === "UPI_QR") {
        const qrResult = await placeRazorpayQrOrder({ token, products, address, idempotencyKey });
        if (qrResult.alreadyPaid) {
          if (!clearCartAfterSuccess("UPI_QR", qrResult.order)) {
            throw new Error("Payment is not yet confirmed. Your cart is still saved.");
          }
          navigate(`/order-success/${qrResult.order._id}`, { state: { checkoutSuccess: true } });
        }
        return;
      }
      const result = paymentMethod === "RAZORPAY"
        ? await placeRazorpayOrder({ token, products, address, idempotencyKey })
        : await placeCodOrder({ token, products, address, idempotencyKey });
      if (!result) return;
      if (!clearCartAfterSuccess(paymentMethod, result.order)) {
        throw new Error(paymentMethod === "RAZORPAY"
          ? "Payment is not yet confirmed. Your cart is still saved."
          : "Order creation could not be confirmed. Your cart is still saved.");
      }
      navigate(`/order-success/${result.order._id}`, { state: { checkoutSuccess: true } });
    } catch (error) {
      alert(error.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  if (sessionChecking) {
    return <div className="checkout-session-state" role="status">Checking your customer login...</div>;
  }

  if (sessionError) {
    return (
      <div className="checkout-session-state checkout-session-error" role="alert">
        <p>{sessionError}</p>
        <button type="button" onClick={() => verifyCustomerSession(true)}>Try again</button>
      </div>
    );
  }

  if (cartItems.length === 0 && !qrPayment) {
    return <div className="myshop-checkout"><div className="checkout-breadcrumb"><Link to="/">MyShop</Link><span>/</span><span>Checkout</span></div><section className="checkout-empty-cart"><span className="checkout-eyebrow">MYSHOP / YOUR BAG</span><h1>Your cart is empty.</h1><p>Add something to your bag before continuing to checkout.</p><Link to="/products" className="checkout-empty-cart-link">Explore the collection</Link></section></div>;
  }

  return (
    <div className="myshop-checkout">
      <div className="checkout-breadcrumb"><Link to="/">MyShop</Link><span>/</span><Link to="/cart">Shopping bag</Link><span>/</span><span>Checkout</span></div>

      <header className="checkout-page-heading">
        <div><span className="checkout-eyebrow">MYSHOP / CHECKOUT</span><h1>Almost <em>yours.</em></h1><p>Share your details and we’ll prepare your order.</p></div>
        <div className="checkout-heading-mark" aria-hidden="true"><span>MS</span><i /></div>
      </header>

      <div className="checkout-layout">
        <form className="checkout-form" onSubmit={handlePlaceOrder}>
          <section className="checkout-form-section" aria-labelledby="checkout-contact-title">
            <div className="checkout-section-heading"><span>01</span><div><h2 id="checkout-contact-title">Contact details</h2><p>Where should we send your order updates?</p></div></div>
            <div className="checkout-fields-grid">
              <label className="checkout-field checkout-field-wide" htmlFor="checkout-name"><span>Full name</span><input id="checkout-name" type="text" placeholder="e.g. Aanya Sharma" value={customerName} onChange={(e) => setCustomerName(e.target.value)} autoComplete="name" required /></label>
              <label className="checkout-field checkout-field-wide" htmlFor="checkout-email"><span>Account email for invoice</span><input id="checkout-email" type="email" value={email} autoComplete="email" readOnly required /></label>
            </div>
          </section>

          <section className="checkout-form-section checkout-address-section" aria-labelledby="checkout-address-title">
            <div className="checkout-section-heading"><span>02</span><div><h2 id="checkout-address-title">Delivery address</h2><p>Enter the address where your order should arrive.</p></div></div>
            <label className="checkout-field" htmlFor="checkout-address"><span>Street address and delivery details</span><textarea id="checkout-address" placeholder="House / flat, street, area, city, state and PIN code" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" rows="5" required /></label>
          </section>

          <section className="checkout-form-section checkout-payment-section" aria-labelledby="checkout-payment-title">
            <div className="checkout-section-heading"><span>03</span><div><h2 id="checkout-payment-title">Payment method</h2><p>Choose how you would like to pay for this order.</p></div></div>
            <div className="checkout-payment-options">
              <label className={`checkout-payment-option${paymentMethod === "COD" ? " is-selected" : ""}`}>
                <input type="radio" name="paymentMethod" value="COD" checked={paymentMethod === "COD"} onChange={() => setPaymentMethod("COD")} />
                <span className="checkout-payment-radio" aria-hidden="true" />
                <span className="checkout-payment-copy"><strong>Cash on Delivery</strong><small>Pay when your order arrives</small></span>
                <span className="checkout-payment-tag">PAY LATER</span>
              </label>
              <label className={`checkout-payment-option${paymentMethod === "RAZORPAY" ? " is-selected" : ""}`}>
                <input type="radio" name="paymentMethod" value="RAZORPAY" checked={paymentMethod === "RAZORPAY"} onChange={() => setPaymentMethod("RAZORPAY")} />
                <span className="checkout-payment-radio" aria-hidden="true" />
                <span className="checkout-payment-copy"><strong>Pay Online</strong><small>Secure payment with Razorpay</small></span>
                <span className="checkout-payment-tag">SECURE</span>
              </label>
              <label className={`checkout-payment-option${paymentMethod === "UPI_QR" ? " is-selected" : ""}`}>
                <input type="radio" name="paymentMethod" value="UPI_QR" checked={paymentMethod === "UPI_QR"} onChange={() => setPaymentMethod("UPI_QR")} />
                <span className="checkout-payment-radio" aria-hidden="true" />
                <span className="checkout-payment-copy"><strong>UPI QR Code</strong><small>Scan with any supported UPI app</small></span>
                <span className="checkout-payment-tag">SCAN TO PAY</span>
              </label>
            </div>
          </section>

          <div className="checkout-form-note"><span aria-hidden="true">i</span><p>Your order is connected to your signed-in MyShop account. Online payments are confirmed securely before an order is marked paid.</p></div>
          <button className="checkout-place-order" type="submit" disabled={loading}>
            <span>{loading ? (paymentMethod === "COD" ? "Placing your order..." : "Starting secure payment...") : (paymentMethod === "RAZORPAY" ? "Continue to secure payment" : paymentMethod === "UPI_QR" ? "Create secure UPI QR" : "Place COD order")}</span><b aria-hidden="true">{loading ? "…" : "↗"}</b>
          </button>
          <p className="checkout-submit-caption">By placing your order, you confirm that your contact and delivery details are correct.</p>
        </form>

        <aside className="checkout-order-summary" aria-label="Order summary">
          <div className="checkout-summary-topline"><span>MYSHOP ORDER</span><span>{String(itemCount).padStart(2, "0")} {itemCount === 1 ? "ITEM" : "ITEMS"}</span></div>
          <h2>Order summary</h2>
          <p className="checkout-summary-intro">A final look at your selection.</p>

          {cartItems.length > 0 ? (
            <div className="checkout-summary-products">
              {cartItems.map((item) => (
                <article className="checkout-summary-product" key={item._id}>
                  <div className="checkout-summary-image"><img src={item.image || "https://placehold.co/160x160?text=MyShop"} alt={item.name} onError={(event) => { event.currentTarget.src = "https://placehold.co/160x160?text=MyShop"; }} /></div>
                  <div className="checkout-summary-product-info"><span>{item.category || "MYSHOP PICK"}</span><h3>{item.name}</h3><p>Qty {item.quantity} <i>·</i> {formatPrice(item.price)} each</p></div>
                  <strong className="checkout-summary-line-price">{formatPrice(item.price * item.quantity)}</strong>
                </article>
              ))}
            </div>
          ) : (
            <div className="checkout-summary-empty"><span>MS</span><p>Your shopping bag is empty.</p><Link to="/products">Browse products <b aria-hidden="true">↗</b></Link></div>
          )}

          <div className="checkout-summary-divider" />
          <div className="checkout-summary-total-row"><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></div>
          <div className="checkout-summary-total-row checkout-summary-grand-total"><span>Total</span><strong>{formatPrice(subtotal)}</strong></div>
          <p className="checkout-summary-caption">Total reflects the products and quantities currently in your bag.</p>
          <Link className="checkout-back-to-cart" to="/cart"><span aria-hidden="true">←</span> Return to shopping bag</Link>
        </aside>
      </div>
      {qrPayment && <div className="checkout-qr-backdrop" role="presentation">
        <section className="checkout-qr-dialog" role="dialog" aria-modal="true" aria-labelledby="checkout-qr-title">
          <button type="button" className="checkout-qr-close" aria-label="Close payment QR" onClick={() => setQrPayment(null)}>×</button>
          <span className="checkout-eyebrow">MYSHOP / SECURE UPI</span>
          <h2 id="checkout-qr-title">{qrPayment.state === "SUCCESS" ? "Payment confirmed" : qrPayment.state === "EXPIRED" ? "QR expired" : qrPayment.state === "FAILED" ? "Payment not completed" : "Scan to pay"}</h2>
          {qrPayment.state === "PENDING" && <>
            <p>Scan this Razorpay QR with your UPI app. Keep this page open while we confirm your payment.</p>
            <img className="checkout-qr-image" src={qrPayment.imageUrl} alt="Razorpay UPI payment QR code" />
            <strong className="checkout-qr-amount">{formatPrice(qrPayment.amount / 100)}</strong>
            <p className="checkout-qr-pending" role="status">Payment pending · checking securely</p>
            {qrPayment.statusMessage && <p className="checkout-qr-error" role="alert">{qrPayment.statusMessage}</p>}
          </>}
          {qrPayment.state === "FAILED" && <>
            <p role="status">{qrPayment.canRetry ? "The payment attempt failed. You may scan the same order QR again." : "Payment could not be completed. Your cart is still saved."}</p>
            {qrPayment.canRetry && <img className="checkout-qr-image" src={qrPayment.imageUrl} alt="Razorpay UPI payment QR code" />}
            {qrPayment.canRetry && <button className="checkout-qr-action" type="button" onClick={() => setQrPayment((current) => ({ ...current, state: "PENDING" }))}>Check payment again</button>}
          </>}
          {qrPayment.state === "EXPIRED" && <p role="status">This QR has expired. Your cart is saved; start checkout again to create a new one.</p>}
          {qrPayment.state === "SUCCESS" && <p role="status">Your payment was verified and your order is confirmed.</p>}
        </section>
      </div>}
    </div>
  );
}

export default Checkout;
