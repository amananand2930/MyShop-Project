import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import "./Cart.css";
import { CART_UPDATED_EVENT, readCart, saveCart } from "./cartStorage.js";

function Cart() {
  const [cart, setCart] = useState(() => readCart());

  useEffect(() => {
    const syncCart = () => setCart(readCart());
    window.addEventListener(CART_UPDATED_EVENT, syncCart);
    window.addEventListener("storage", syncCart);
    return () => {
      window.removeEventListener(CART_UPDATED_EVENT, syncCart);
      window.removeEventListener("storage", syncCart);
    };
  }, []);

  const updateCart = (updatedCart) => {
    setCart(updatedCart);
    saveCart(updatedCart);
  };

  const increaseQuantity = (id) => {
    const updatedCart = cart.map((item) =>
      item._id === id
        ? { ...item, quantity: item.quantity + 1 }
        : item
    );

    updateCart(updatedCart);
  };

  const decreaseQuantity = (id) => {
    const updatedCart = cart
      .map((item) =>
        item._id === id
          ? { ...item, quantity: item.quantity - 1 }
          : item
      )
      .filter((item) => item.quantity > 0);

    updateCart(updatedCart);
  };

  const removeProduct = (id) => {
    const updatedCart = cart.filter((item) => item._id !== id);
    updateCart(updatedCart);
  };

  const totalPrice = cart.reduce(
    (total, item) => total + item.price * item.quantity,
    0
  );
  const deliveryCharge = 0;
  const orderTotal = totalPrice + deliveryCharge;
  const itemCount = cart.reduce((total, item) => total + item.quantity, 0);
  const formatPrice = (price) => new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(price);

  return (
    <div className="myshop-cart">
      <div className="cart-breadcrumb"><Link to="/">MyShop</Link><span>/</span><span>Shopping bag</span></div>

      <header className="cart-heading">
        <div>
          <span className="cart-eyebrow">MYSHOP / SHOPPING BAG</span>
          <h1>Your shopping bag</h1>
          <p>Review your items, then continue to checkout.</p>
        </div>
        <div className="cart-heading-count"><strong>{String(itemCount).padStart(2, "0")}</strong><span>{itemCount === 1 ? "ITEM" : "ITEMS"}<br />IN YOUR BAG</span></div>
      </header>

      {cart.length === 0 ? (
        <section className="cart-empty-state">
          <div className="cart-empty-icon" aria-hidden="true"><span>MS</span></div>
          <span className="cart-eyebrow">A LITTLE SPACE FOR SOMETHING GOOD</span>
          <h2>Your bag is taking a breather.</h2>
          <p>Explore the collection and find something made for your everyday.</p>
          <Link className="cart-continue-button" to="/products">Explore the collection <span aria-hidden="true">↗</span></Link>
        </section>
      ) : (
        <div className="cart-layout">
          <section className="cart-items-panel" aria-label="Items in your shopping bag">
            <div className="cart-list-heading"><h2>Your pieces <span>({cart.length})</span></h2><Link to="/products">Continue shopping <span aria-hidden="true">→</span></Link></div>

            <div className="cart-items-list">
              {cart.map((item) => (
                <article className="cart-product-row" key={item._id}>
                  <div className="cart-product-photo">
                    <img
                      src={item.image || "https://placehold.co/400x400?text=MyShop"}
                      alt={item.name}
                      onError={(event) => { event.currentTarget.src = "https://placehold.co/400x400?text=MyShop"; }}
                    />
                  </div>

                  <div className="cart-product-details">
                    <div className="cart-product-topline">
                      <span className="cart-product-category">{item.category || "MYSHOP PICK"}</span>
                      <button className="cart-remove-button" type="button" onClick={() => removeProduct(item._id)} aria-label={`Remove ${item.name} from bag`}>
                        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 6.2h11M8 6.2V4.4h4v1.8m-5.7 0 .6 9.2h6.2l.6-9.2M8.5 8.7v4.5m3-4.5v4.5" /></svg>
                        <span>Remove</span>
                      </button>
                    </div>
                    <h3>{item.name}</h3>
                    <p className="cart-unit-price">{formatPrice(item.price)} <span>each</span></p>

                    <div className="cart-product-bottom">
                      <div className="cart-quantity-control" aria-label={`Quantity for ${item.name}`}>
                        <button type="button" onClick={() => decreaseQuantity(item._id)} aria-label={`Decrease ${item.name} quantity`}>−</button>
                        <span aria-live="polite">{item.quantity}</span>
                        <button type="button" onClick={() => increaseQuantity(item._id)} disabled={item.quantity >= item.stock} aria-label={`Increase ${item.name} quantity`} title={item.quantity >= item.stock ? "Maximum available stock reached" : `Increase ${item.name} quantity`}>+</button>
                      </div>
                      <span className="cart-stock-note">{item.stock} available</span>
                      <strong className="cart-line-total">{formatPrice(item.price * item.quantity)}</strong>
                    </div>
                  </div>
                </article>
              ))}
            </div>

          </section>

          <aside className="cart-summary-panel" aria-label="Order summary">
            <div className="cart-summary-heading"><span>MYSHOP</span><span>SUMMARY</span></div>
            <h2>Order summary</h2>
            <p className="cart-summary-intro">{itemCount} {itemCount === 1 ? "item" : "items"} in your bag</p>

            <div className="cart-summary-divider" />
            <div className="cart-summary-line"><span>Subtotal</span><strong>{formatPrice(totalPrice)}</strong></div>
            <div className="cart-summary-line cart-shipping-line"><span>Delivery charges</span><strong>{formatPrice(deliveryCharge)}</strong></div>
            <div className="cart-summary-divider cart-summary-divider-spaced" />
            <div className="cart-total-line"><span>Total</span><strong>{formatPrice(orderTotal)}</strong></div>
            <p className="cart-total-caption">No delivery fee is added to the current order total.</p>

            <Link className="cart-checkout-button" to="/checkout">Go to checkout <span aria-hidden="true">↗</span></Link>
            <Link className="cart-continue-link" to="/products">Continue browsing</Link>

            <div className="cart-secure-note"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 8V6a4.5 4.5 0 0 1 9 0v2m-10 0h11v8h-11zM10 11v2" /></svg><span>Secure checkout<br /><b>Protected customer checkout</b></span></div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default Cart;
