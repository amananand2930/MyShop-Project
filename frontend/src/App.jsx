
import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Link, Navigate } from "react-router-dom";

import "./Home.css";
import "./App.css";

import Checkout from "./Checkout.jsx";
import Cart from "./Cart.jsx";
import Products from "./Products.jsx";
import AdminLogin from "./AdminLogin.jsx";
import AdminDashboard from "./AdminDashboard.jsx";
import CustomerLogin from "./CustomerLogin.jsx";
import CustomerRegister from "./CustomerRegister.jsx";
import MyOrders from "./MyOrders.jsx";
import InvoicePage from "./InvoicePage.jsx";

import { CART_UPDATED_EVENT, readCart } from "./cartStorage.js";

import {
  CUSTOMER_AUTH_CHANGED_EVENT,
  CUSTOMER_TOKEN_KEY,
  clearCustomerSession,
  hasCustomerSession,
  isValidCustomerSessionResponse
} from "./customerSession.js";

import { getNavbarModel } from "./navbarModel.js";
import { API_BASE_URL as API_URL } from "./api.js";

function Home() {
  const [products, setProducts] = useState([]);

  useEffect(() => {
    fetch(`${API_URL}/products`)
      .then((response) => {
        if (!response.ok) {
          throw new Error("Products request failed");
        }

        return response.json();
      })
      .then((data) => {
        setProducts(
          Array.isArray(data) ? data : data.products || []
        );
      })
      .catch(() => setProducts([]));
  }, []);

  const categories = [
    ...new Set(
      products
        .map((product) => product.category)
        .filter(Boolean)
    )
  ].slice(0, 4);

  const featuredProducts = products.slice(0, 4);

  const formatPrice = (price) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0
    }).format(price);

  const imageFallback = (event) => {
    event.currentTarget.src =
      "https://placehold.co/500x500?text=MyShop";
  };

  return (
    <div className="home-storefront">

      <section
        className="home-hero"
        aria-labelledby="home-hero-title"
      >
        <div className="home-hero-copy">
          <span className="home-eyebrow">
            <span />
            Curated for your everyday
          </span>

          <h1 id="home-hero-title">
            Good finds.
            <br />
            <em>Better living.</em>
          </h1>

          <p>
            Thoughtful essentials, standout style, and little upgrades
            that make every day feel better.
          </p>

          <div className="home-hero-actions">
            <Link
              className="home-primary-button"
              to="/products"
            >
              Explore the collection
              <span aria-hidden="true">↗</span>
            </Link>

            <span className="home-delivery-note">
              Thoughtful picks, ready for your everyday
            </span>
          </div>

          <div className="home-proof-row">
            <div
              className="home-proof-avatars"
              aria-hidden="true"
            >
              <span>M</span>
              <span>S</span>
              <span>+</span>
            </div>

            <p>
              <strong>Thoughtfully selected</strong>
              <br />
              For everyday living
            </p>
          </div>
        </div>

        <div
          className="home-hero-art"
          aria-label="A selection of products from MyShop"
        >
          <div className="home-art-orbit home-art-orbit-one" />
          <div className="home-art-orbit home-art-orbit-two" />

          <div className="home-art-label">
            THE EVERYDAY EDIT
            <span>MYSHOP</span>
          </div>

          {featuredProducts.slice(0, 3).map((product, index) => (
            <div
              className={`home-floating-product home-floating-product-${index + 1}`}
              key={product._id}
            >
              <img
                src={
                  product.image ||
                  "https://placehold.co/500x500?text=MyShop"
                }
                alt={product.name}
                onError={imageFallback}
              />

              <span>{product.name}</span>
            </div>
          ))}

          {featuredProducts.length === 0 && (
            <div className="home-art-fallback">
              <span>MS</span>
              <p>
                Made for your
                <br />
                everyday.
              </p>
            </div>
          )}

          <div className="home-art-stamp">
            <strong>
              {String(products.length).padStart(2, "0")}
            </strong>

            <span>
              PRODUCTS
              <br />
              TO EXPLORE
            </span>
          </div>

          <div className="home-art-caption">
            <span>MYSHOP / THE EDIT</span>
            <span>Small things. Big upgrades.</span>
          </div>
        </div>
      </section>

      <section
        className="home-category-section"
        aria-labelledby="home-category-title"
      >
        <div className="home-section-heading">
          <div>
            <span className="home-section-kicker">
              Find your next favourite
            </span>

            <h2 id="home-category-title">
              Shop by category
            </h2>
          </div>

          <Link
            to="/products"
            className="home-text-link"
          >
            View everything
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="home-category-grid">
          {(
            categories.length
              ? categories
              : [
                  "Electronics",
                  "Fashion",
                  "Home & Kitchen",
                  "Accessories"
                ]
          ).map((category, index) => (
            <Link
              className={`home-category-tile home-category-tile-${index + 1}`}
              to={`/products?category=${encodeURIComponent(category)}`}
              key={category}
            >
              <span className="home-category-number">
                0{index + 1}
              </span>

              <span
                className="home-category-symbol"
                aria-hidden="true"
              >
                {category.charAt(0)}
              </span>

              <span className="home-category-name">
                {category}
              </span>

              <span
                className="home-category-arrow"
                aria-hidden="true"
              >
                ↗
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="home-feature-banner">
        <div
          className="home-banner-mark"
          aria-hidden="true"
        >
          M<span>.</span>
        </div>

        <div className="home-banner-copy">
          <span>THE MYSHOP PROMISE</span>

          <h2>
            Good taste.
            <br />
            No guesswork.
          </h2>

          <p>
            Quality picks, thoughtful details, and a little joy
            in every delivery.
          </p>
        </div>

        <div className="home-banner-side">
          <span>MADE FOR REAL LIFE</span>

          <span className="home-banner-line" />

          <Link to="/products">
            Find your thing
            <b aria-hidden="true">↗</b>
          </Link>
        </div>

        <span
          className="home-banner-decoration"
          aria-hidden="true"
        >
          M
        </span>
      </section>

      <section
        className="home-featured-section"
        aria-labelledby="home-featured-title"
      >
        <div className="home-section-heading">
          <div>
            <span className="home-section-kicker">
              The MyShop edit
            </span>

            <h2 id="home-featured-title">
              Featured finds
            </h2>
          </div>

          <Link
            to="/products"
            className="home-text-link"
          >
            Shop all products
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        {featuredProducts.length > 0 ? (
          <div className="home-featured-grid">
            {featuredProducts.map((product, index) => (
              <Link
                className="home-featured-card"
                to="/products"
                key={product._id}
              >
                <div className="home-featured-image-wrap">
                  <img
                    src={
                      product.image ||
                      "https://placehold.co/500x500?text=MyShop"
                    }
                    alt={product.name}
                    loading="lazy"
                    onError={imageFallback}
                  />

                  <span className="home-featured-index">
                    0{index + 1}
                  </span>

                  <span className="home-featured-quick">
                    Discover
                    <b aria-hidden="true">↗</b>
                  </span>
                </div>

                <div className="home-featured-info">
                  <span>
                    {product.category || "MYSHOP PICK"}
                  </span>

                  <h3>{product.name}</h3>

                  <strong>
                    {formatPrice(Number(product.price || 0))}
                  </strong>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="home-featured-empty">
            <p>Our picks are getting ready.</p>

            <Link to="/products">
              Browse the collection
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
      </section>

      {products.length > 4 && (
        <section className="home-featured-section home-arrivals-section">
          <div className="home-section-heading">
            <div>
              <span className="home-section-kicker">
                Recently added
              </span>

              <h2 id="home-arrivals-title">
                Fresh from the shelves
              </h2>
            </div>

            <Link
              to="/products"
              className="home-text-link"
            >
              Explore all
              <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="home-featured-grid">
            {products.slice(4, 8).map((product, index) => (
              <Link
                className="home-featured-card"
                to="/products"
                key={product._id}
              >
                <div className="home-featured-image-wrap">
                  <img
                    src={
                      product.image ||
                      "https://placehold.co/500x500?text=MyShop"
                    }
                    alt={product.name}
                    loading="lazy"
                    onError={imageFallback}
                  />

                  <span className="home-featured-index">
                    0{index + 5}
                  </span>

                  <span className="home-featured-quick">
                    Discover
                    <b aria-hidden="true">↗</b>
                  </span>
                </div>

                <div className="home-featured-info">
                  <span>
                    {product.category || "MYSHOP PICK"}
                  </span>

                  <h3>{product.name}</h3>

                  <strong>
                    {formatPrice(Number(product.price || 0))}
                  </strong>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

    </div>
  );
}

function App() {
  const [cartCount, setCartCount] = useState(() =>
    readCart().reduce(
      (total, item) => total + (Number(item.quantity) || 0),
      0
    )
  );

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // A persisted token is only a candidate session.
  // Keep protected routes gated until the backend confirms it.
  const [customerLoggedIn, setCustomerLoggedIn] = useState(null);

  useEffect(() => {
    const updateCartCount = () => {
      setCartCount(
        readCart().reduce(
          (total, item) => total + (Number(item.quantity) || 0),
          0
        )
      );
    };

    window.addEventListener(CART_UPDATED_EVENT, updateCartCount);
    window.addEventListener("storage", updateCartCount);

    return () => {
      window.removeEventListener(CART_UPDATED_EVENT, updateCartCount);
      window.removeEventListener("storage", updateCartCount);
    };
  }, []);

  useEffect(() => {
    let active = true;

    const verifyStoredCustomerSession = async () => {
      const token = localStorage.getItem(CUSTOMER_TOKEN_KEY);

      if (!token) {
        if (active) setCustomerLoggedIn(false);
        return;
      }

      try {
        const response = await fetch(
          `${API_URL}/auth/customer/session`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (localStorage.getItem(CUSTOMER_TOKEN_KEY) !== token) {
          return;
        }

        if (response.status === 401 || response.status === 403) {
          clearCustomerSession();
          return;
        }

        if (!response.ok) return;

        const result = await response.json();

        if (
          !active ||
          localStorage.getItem(CUSTOMER_TOKEN_KEY) !== token
        ) {
          return;
        }

        if (!isValidCustomerSessionResponse(result)) {
          clearCustomerSession();
          return;
        }

        setCustomerLoggedIn(true);
      } catch {
        // The token could not be validated.
        // Fail closed until it can be checked.
        if (
          active &&
          localStorage.getItem(CUSTOMER_TOKEN_KEY) === token
        ) {
          setCustomerLoggedIn(false);
        }
      }
    };

    // Login responses are already role checked by the existing
    // customer login endpoints.
    const updateCustomerSession = () => {
      const token = localStorage.getItem(CUSTOMER_TOKEN_KEY);

      if (!token) {
        setCustomerLoggedIn(false);
        return;
      }

      setCustomerLoggedIn(true);
    };

    const handleStorageChange = (event) => {
      if (
        event.key &&
        event.key !== CUSTOMER_TOKEN_KEY &&
        event.key !== "customerUser"
      ) {
        return;
      }

      if (!hasCustomerSession()) {
        setCustomerLoggedIn(false);
        return;
      }

      setCustomerLoggedIn(null);
      void verifyStoredCustomerSession();
    };

    void verifyStoredCustomerSession();

    window.addEventListener(
      CUSTOMER_AUTH_CHANGED_EVENT,
      updateCustomerSession
    );

    window.addEventListener("storage", handleStorageChange);

    return () => {
      active = false;

      window.removeEventListener(
        CUSTOMER_AUTH_CHANGED_EVENT,
        updateCustomerSession
      );

      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  const navbar = getNavbarModel(customerLoggedIn);

  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <BrowserRouter>
      <div className="myshop-app-shell">

        <header
          className={`navbar${mobileMenuOpen ? " is-mobile-menu-open" : ""}`}
        >
          <Link
            to="/"
            className="logo"
            onClick={closeMobileMenu}
          >
            MyShop<span>.</span>
          </Link>

          <button
            className="navbar-menu-toggle"
            type="button"
            aria-label={
              mobileMenuOpen
                ? "Close navigation menu"
                : "Open navigation menu"
            }
            aria-expanded={mobileMenuOpen}
            aria-controls="primary-navigation account-navigation"
            onClick={() =>
              setMobileMenuOpen((open) => !open)
            }
          >
            <span />
            <span />
            <span />
          </button>

          <nav
            id="primary-navigation"
            className="nav-links"
            aria-label="Main navigation"
          >
            {navbar.mainLinks.map((item) => (
              <Link
                key={item.kind}
                to={item.to}
                onClick={closeMobileMenu}
              >
                {item.label}

                {item.kind === "bag" && (
                  <span
                    className="navbar-cart-count"
                    aria-label={`${cartCount} items`}
                  >
                    {cartCount}
                  </span>
                )}
              </Link>
            ))}
          </nav>

          <div
            id="account-navigation"
            className="navbar-account-links"
          >
            {navbar.accountLinks.map((item) => (
              <Link
                key={item.kind}
                to={item.to}
                className={
                  item.kind === "sign-up"
                    ? "navbar-register-link"
                    : item.kind === "sign-out"
                    ? "navbar-signout-link"
                    : item.kind === "orders"
                    ? "navbar-orders-link"
                    : item.kind === "admin"
                    ? "navbar-admin-link"
                    : undefined
                }
                onClick={
                  item.kind === "sign-out"
                    ? () => {
                        closeMobileMenu();
                        clearCustomerSession();
                      }
                    : closeMobileMenu
                }
              >
                {item.label}
              </Link>
            ))}
          </div>
        </header>

        <main className="main-content">
          <Routes>
            <Route
              path="/"
              element={<Home />}
            />

            <Route
              path="/products"
              element={<Products />}
            />

            <Route
              path="/cart"
              element={<Cart />}
            />

            <Route
              path="/checkout"
              element={<Checkout />}
            />

            <Route
              path="/order-success/:orderId"
              element={
                customerLoggedIn === null ? (
                  <div role="status">
                    Checking customer session...
                  </div>
                ) : customerLoggedIn ? (
                  <InvoicePage />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />

            <Route
              path="/orders/:orderId/invoice"
              element={
                customerLoggedIn === null ? (
                  <div role="status">
                    Checking customer session...
                  </div>
                ) : customerLoggedIn ? (
                  <InvoicePage />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />

            <Route
              path="/my-orders"
              element={
                customerLoggedIn === null ? (
                  <div role="status">
                    Checking customer session...
                  </div>
                ) : customerLoggedIn ? (
                  <MyOrders />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />

            <Route
              path="/login"
              element={<CustomerLogin />}
            />

            <Route
              path="/register"
              element={<CustomerRegister />}
            />

            <Route
              path="/admin/login"
              element={<AdminLogin />}
            />

            <Route
              path="/admin/dashboard"
              element={<AdminDashboard />}
            />
          </Routes>
        </main>

        <footer className="site-footer">
          <div className="site-footer-main">
            <Link
              to="/"
              className="site-footer-brand"
            >
              myshop<span>.</span>
            </Link>

            <p>
              Good things, thoughtfully found.
              <br />
              A considered collection for everyday living.
            </p>

            <div className="site-footer-links">
              <Link to="/products">Shop collection</Link>
              <Link to="/cart">Your bag</Link>
              <Link to="/admin/login">Admin</Link>
            </div>
          </div>

          <div className="site-footer-bottom">
            <span>MYSHOP / MADE FOR EVERYDAY</span>

            <span>
              © {new Date().getFullYear()} MYSHOP
            </span>
          </div>
        </footer>

      </div>
    </BrowserRouter>
  );
}

export default App;
