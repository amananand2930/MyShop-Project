import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import GoogleSignIn from "./GoogleSignIn.jsx";
import "./CustomerLogin.css";
import { saveCustomerSession } from "./customerSession.js";

function CustomerLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [googleLoading, setGoogleLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const handleGoogleCredential = async (credential) => {
    setError("");
    setGoogleLoading(true);
    try {
      const response = await fetch("http://localhost:5000/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Google sign-in failed.");
      if (data.user?.role !== "user" || !data.token) throw new Error("Customer account login response invalid hai.");
      saveCustomerSession(data.user, data.token);
      navigate(location.state?.from || "/checkout", { replace: true });
    } catch (googleError) {
      setError(googleError.message || "Google sign-in failed. Please try again.");
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    setError("");

    try {
      setLoading(true);
      const response = await fetch("http://localhost:5000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Customer login failed.");
      }

      if (data.user?.role !== "user" || !data.token) {
        throw new Error("Customer account login response invalid hai.");
      }

      saveCustomerSession(data.user, data.token);
      navigate(location.state?.from || "/checkout", { replace: true });
    } catch (loginError) {
      setError(loginError.message || "Login nahi ho paya.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="customer-login-page">
      <section className="customer-login-shell">
        <aside className="login-brand-panel">
          <Link to="/" className="login-brand-mark">myshop<span>.</span></Link>
          <div className="login-brand-copy">
            <span className="login-panel-kicker">A LITTLE MORE YOU</span>
            <h2>Good things<br />look good<br /><em>on you.</em></h2>
            <p>Your favourites, your finds, your everyday made a little better.</p>
          </div>
          <div className="login-brand-art" aria-hidden="true">
            <span className="login-art-ring login-art-ring-one" />
            <span className="login-art-ring login-art-ring-two" />
            <span className="login-art-orbit-dot" />
            <span className="login-art-monogram">M</span>
            <div className="login-art-note"><span>THE MYSHOP EDIT</span><strong>Made for<br />your everyday.</strong><i>01 — 04</i></div>
          </div>
          <div className="login-brand-foot"><span>MYSHOP / EST. FOR EVERYDAY</span><span>01</span></div>
        </aside>

        <div className="login-form-panel">
          <div className="login-mobile-brand"><Link to="/">myshop<span>.</span></Link><span>01 / CUSTOMER</span></div>
          <div className="login-form-heading">
            <span className="login-form-kicker">YOUR MYSHOP ACCOUNT</span>
            <h1>Welcome back</h1>
            <p>Sign in to pick up right where you left off.</p>
          </div>

          {error && <div className="customer-auth-error" role="alert">{error}</div>}
          {location.state?.registrationSuccess && <div className="customer-auth-success" role="status">{location.state.registrationSuccess}</div>}

          <form className="customer-login-form" onSubmit={handleLogin}>
            <label className="customer-auth-field" htmlFor="customer-login-email">
              <span>Email address</span>
              <input
                id="customer-login-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </label>

            <label className="customer-auth-field" htmlFor="customer-login-password">
              <span>Password</span>
              <span className="customer-password-wrap">
                <input
                  id="customer-login-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button className="customer-password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
                  {showPassword ? "Hide" : "Show"}
                </button>
              </span>
            </label>

            <button className="customer-auth-submit" type="submit" disabled={loading || googleLoading}>
              <span>{loading ? "Signing in..." : "Sign in to MyShop"}</span><b aria-hidden="true">↗</b>
            </button>
          </form>

          <div className="customer-auth-divider"><span>OR CONTINUE WITH</span></div>
          <GoogleSignIn onCredential={handleGoogleCredential} disabled={googleLoading || loading} />

          <p className="customer-auth-switch">New to MyShop? <Link to="/register">Create an account <span aria-hidden="true">→</span></Link></p>
          <div className="login-form-bottom"><span>MYSHOP</span><span>GOOD THINGS, THOUGHTFULLY FOUND</span></div>
        </div>
      </section>
    </div>
  );
}

export default CustomerLogin;
