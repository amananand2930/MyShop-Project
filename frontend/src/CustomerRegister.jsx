import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import "./CustomerRegister.css";
import GoogleSignIn from "./GoogleSignIn.jsx";
import { saveCustomerSession } from "./customerSession.js";

function CustomerRegister() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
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

  const handleRegister = async (event) => {
    event.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match. Please check both password fields.");
      return;
    }
    const normalizedPhone = phone.replace(/\D/g, "");
    if (!countryCode || normalizedPhone.length < 4 || normalizedPhone.length > 14 || `${countryCode}${normalizedPhone}`.replace(/\D/g, "").length > 15) {
      setError("Choose a country code and enter a valid mobile number.");
      return;
    }

    try {
      setLoading(true);
      const response = await fetch("http://localhost:5000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          confirmPassword,
          phone: `${countryCode}${normalizedPhone}`,
          countryCode,
          whatsappConsent,
          smsConsent,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Registration failed.");
      }

      navigate("/login", { replace: true, state: { registrationSuccess: "Your account was created. Sign in to continue." } });
    } catch (registerError) {
      setError(registerError.message || "Registration nahi ho paya.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="customer-register-page">
      <header className="register-page-header">
        <Link to="/" className="register-brand-mark">myshop<span>.</span></Link>
        <span className="register-header-label">A GOOD PLACE TO START</span>
        <p>Already have an account? <Link to="/login">Sign in <span aria-hidden="true">↗</span></Link></p>
      </header>

      <section className="register-composition">
        <div className="register-form-panel">
          <div className="register-title-block">
            <span className="register-kicker">JOIN THE MYSHOP EDIT</span>
            <h1>Create your account<span>.</span></h1>
            <p>Set up your account to keep all your good finds close.</p>
          </div>

          {error && <div className="customer-register-error" role="alert">{error}</div>}

          <form className="customer-register-form" onSubmit={handleRegister}>
            <label className="register-field" htmlFor="customer-register-name">
              <span>Full name</span>
              <input id="customer-register-name" type="text" placeholder="e.g. Aanya Sharma" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required />
            </label>

            <label className="register-field" htmlFor="customer-register-email">
              <span>Email address</span>
              <input id="customer-register-email" type="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
            </label>

            <label className="register-field register-field-wide" htmlFor="customer-register-phone">
              <span>Mobile number <i>Required</i></span>
              <span className="register-phone-row">
                <select id="customer-register-country-code" aria-label="Country code" value={countryCode} onChange={(event) => setCountryCode(event.target.value)} required>
                  <option value="">Code</option>
                  <option value="+91">India (+91)</option>
                  <option value="+1">United States / Canada (+1)</option>
                  <option value="+44">United Kingdom (+44)</option>
                  <option value="+61">Australia (+61)</option>
                  <option value="+971">United Arab Emirates (+971)</option>
                  <option value="+65">Singapore (+65)</option>
                </select>
                <input id="customer-register-phone" type="tel" placeholder="9876543210" value={phone} onChange={(event) => setPhone(event.target.value.replace(/[^0-9\s()-]/g, ""))} autoComplete="tel-national" inputMode="tel" pattern="[0-9\s()-]{4,18}" title="Enter a valid mobile number" required />
              </span>
            </label>

            <label className="register-field" htmlFor="customer-register-password">
              <span>Password <i>8–72 characters</i></span>
              <span className="register-password-wrap">
                <input id="customer-register-password" type={showPassword ? "text" : "password"} placeholder="Create a password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required />
                <button className="register-password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button>
              </span>
            </label>

            <label className="register-field" htmlFor="customer-register-confirm-password">
              <span>Confirm password</span>
              <span className="register-password-wrap">
                <input id="customer-register-confirm-password" type={showConfirmPassword ? "text" : "password"} placeholder="Enter your password again" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required />
                <button className="register-password-toggle" type="button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} aria-pressed={showConfirmPassword}>{showConfirmPassword ? "Hide" : "Show"}</button>
              </span>
            </label>

            <p className="register-password-hint">Use at least 8 characters. Your password must match in both fields.</p>

            <div className="register-notification-consents">
              <label><input type="checkbox" checked={whatsappConsent} onChange={(event) => setWhatsappConsent(event.target.checked)} /> <span>WhatsApp order updates (optional preference)</span></label>
              <label><input type="checkbox" checked={smsConsent} onChange={(event) => setSmsConsent(event.target.checked)} /> <span>SMS order updates (optional preference)</span></label>
              <p>These preferences are saved to your account. Message delivery depends on MyShop’s notification services being configured.</p>
            </div>

            <button className="register-submit-button" type="submit" disabled={loading || googleLoading}>
              <span>{loading ? "Creating account..." : "Create account"}</span><b aria-hidden="true">↗</b>
            </button>
          </form>

          <div className="register-google-divider"><span>OR CONTINUE WITH</span></div>
          <GoogleSignIn onCredential={handleGoogleCredential} disabled={googleLoading || loading} buttonText="signup_with" />

          <p className="register-form-footer">By creating an account, you agree to use your details for your MyShop orders.</p>
        </div>

        <aside className="register-story-panel">
          <div className="register-story-orbit register-story-orbit-one" />
          <div className="register-story-orbit register-story-orbit-two" />
          <div className="register-story-label"><span>MYSHOP / 001</span><span>WELCOME IN</span></div>
          <div className="register-story-copy"><span>GOOD THINGS, FOUND</span><h2>Make room<br />for <em>your kind</em><br />of good.</h2><p>A thoughtful collection for the little upgrades and everyday favourites.</p></div>
          <div className="register-story-footer"><span>MYSHOP</span><span>THOUGHTFULLY FOUND <b>↗</b></span></div>
        </aside>
      </section>
    </div>
  );
}

export default CustomerRegister;
