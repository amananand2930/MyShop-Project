import { useEffect, useRef, useState } from "react";
import "./GoogleSignIn.css";

const GOOGLE_SCRIPT = "https://accounts.google.com/gsi/client";

function GoogleSignIn({ onCredential, disabled, buttonText = "continue_with" }) {
  const buttonRef = useRef(null);
  const callbackRef = useRef(onCredential);
  const [scriptReady, setScriptReady] = useState(Boolean(window.google?.accounts?.id));
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  useEffect(() => { callbackRef.current = onCredential; }, [onCredential]);

  useEffect(() => {
    if (window.google?.accounts?.id) {
      return undefined;
    }
    let script = document.querySelector(`script[src="${GOOGLE_SCRIPT}"]`);
    const onLoad = () => setScriptReady(true);
    if (!script) {
      script = document.createElement("script");
      script.src = GOOGLE_SCRIPT;
      script.async = true;
      script.defer = true;
      script.addEventListener("load", onLoad);
      script.addEventListener("error", onLoad);
      document.head.appendChild(script);
    } else {
      script.addEventListener("load", onLoad);
    }
    return () => script?.removeEventListener("load", onLoad);
  }, []);

  useEffect(() => {
    if (!scriptReady || !buttonRef.current || !clientId || !window.google?.accounts?.id) return;
    const google = window.google.accounts.id;
    google.initialize({
      client_id: clientId,
      callback: ({ credential }) => callbackRef.current(credential),
      ux_mode: "popup",
    });
    google.renderButton(buttonRef.current, {
      type: "standard",
      theme: "outline",
      size: "large",
      text: buttonText,
      shape: "rectangular",
      logo_alignment: "left",
      width: Math.max(220, Math.floor(buttonRef.current.getBoundingClientRect().width)),
    });
  }, [scriptReady, clientId, buttonText]);

  if (!clientId) return <p className="google-signin-config" role="status">Google sign-in is not configured yet.</p>;
  return <div className={`google-signin-wrap${disabled ? " is-disabled" : ""}`} aria-busy={disabled}>
    {disabled && <span className="google-signin-loading">Signing in with Google…</span>}
    <div ref={buttonRef} />
  </div>;
}

export default GoogleSignIn;
