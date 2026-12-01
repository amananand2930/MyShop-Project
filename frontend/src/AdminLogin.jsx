
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "./AdminLogin.css";
import { apiUrl } from "./api.js";

function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();

    try {
      setLoading(true);

      const response = await fetch(
        apiUrl("auth/admin/login"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email,
            password,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Admin login failed.");
      }

      if (data.user?.role !== "admin" || !data.token) {
        throw new Error("Admin access not available.");
      }

      localStorage.setItem("token", data.token);
      localStorage.setItem("adminUser", JSON.stringify(data.user));

      alert("Admin login successful!");

      navigate("/admin/dashboard");
    } catch (error) {
      alert(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login-page">
      <section className="admin-login-shell">
        <aside className="admin-login-visual"><Link to="/" className="admin-login-brand">MyShop<span>.</span></Link><div className="admin-login-visual-copy"><span>MYSHOP / BACK OFFICE</span><h1>Keep the<br />good things<br /><em>moving.</em></h1><p>Store operations, orders, and catalogue management in one place.</p></div><div className="admin-login-art" aria-hidden="true"><span className="admin-login-orbit" /><strong>M</strong><i>STUDIO<br />01</i></div><span className="admin-login-visual-foot">INTERNAL ACCESS / ADMINISTRATORS</span></aside>
        <div className="admin-login-form-panel"><span className="admin-login-kicker">ADMINISTRATOR ACCESS</span><h2>Welcome back.</h2><p>Sign in to continue to the MyShop studio.</p><form onSubmit={handleLogin}><label htmlFor="admin-email">Admin email<input id="admin-email" type="email" placeholder="admin@myshop.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></label><label htmlFor="admin-password">Password<input id="admin-password" type="password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label><button type="submit" disabled={loading}>{loading ? "Signing in..." : "Enter admin studio"}<span aria-hidden="true">&#8599;</span></button></form><Link to="/" className="admin-login-back">&#8592; Return to MyShop</Link><div className="admin-login-form-foot"><span>PRIVATE ADMIN AREA</span><span>MYSHOP STUDIO</span></div></div>
      </section>
    </div>
  );
}

export default AdminLogin;
