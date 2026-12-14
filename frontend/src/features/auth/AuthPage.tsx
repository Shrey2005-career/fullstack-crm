import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiError } from "../../shared/api/client";
import { useAuth, type AuthMode } from "./session";
import { returnDestination } from "./returnDestination";
import "./auth.css";

export function AuthPage({ mode }: { mode: AuthMode }) {
  const { user } = useAuth();
  const { state } = useLocation();
  if (user) return <Navigate replace to={returnDestination(state, window.location.origin)} />;
  return <CredentialsForm key={mode} mode={mode} />;
}

function CredentialsForm({ mode }: { mode: AuthMode }) {
  const { authenticate, expired } = useAuth();
  const { state } = useLocation();
  const registering = mode === "register";
  const title = registering ? "Create an account" : "Sign in";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);

  function showFields(errors: Record<string, string>) {
    setFields(errors);
    if (errors.email) emailInput.current?.focus();
    else if (errors.password) passwordInput.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setMessage("");
    const normalized = email.trim();
    const errors: Record<string, string> = {};
    if (normalized.length > 254 || !/^[^\s\x00-\x1f\x7f@]+@[^\s\x00-\x1f\x7f@]+\.[^\s\x00-\x1f\x7f@]+$/.test(normalized)) {
      errors.email = "Enter a valid email address.";
    }
    if (!password) errors.password = "Enter your password.";
    else if (registering && Array.from(password).length < 15) errors.password = "Use at least 15 characters.";
    else if (new TextEncoder().encode(password).length > 1024) errors.password = "Use a password of up to 1024 bytes.";
    showFields(errors);
    if (Object.keys(errors).length) return;

    setBusy(true);
    try {
      await authenticate(mode, normalized, password);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Unable to reach the server. Try again.");
      if (error instanceof ApiError && error.fields) showFields(error.fields);
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-panel">
    <h1>{title}</h1>
    {expired && <p role="status">Your session has ended. Sign in again to continue.</p>}
    <form onSubmit={submit} noValidate aria-busy={busy}>
      <label htmlFor="auth-email">Email address</label>
      <input id="auth-email" type="email" name="email" autoComplete="email" required
        ref={emailInput} value={email} onChange={e => setEmail(e.target.value)}
        aria-invalid={!!fields.email} aria-describedby={fields.email ? "auth-email-error" : undefined} />
      {fields.email && <p className="auth-error" id="auth-email-error" role="alert">{fields.email}</p>}
      <label htmlFor="auth-password">Password</label>
      <input id="auth-password" type="password" name="password" required
        autoComplete={registering ? "new-password" : "current-password"}
        ref={passwordInput} value={password} onChange={e => setPassword(e.target.value)}
        aria-invalid={!!fields.password} aria-describedby={fields.password ? "auth-password-error" : registering ? "auth-password-hint" : undefined} />
      {fields.password ? <p className="auth-error" id="auth-password-error" role="alert">{fields.password}</p>
        : registering && <small id="auth-password-hint">Use at least 15 characters.</small>}
      {message && <p className="auth-error" role="alert">{message}</p>}
      <button disabled={busy} type="submit">{busy ? (registering ? "Creating account…" : "Signing in…") : title}</button>
    </form>
    <p>{registering ? "Already have an account? " : "New to the CRM? "}
      <Link to={registering ? "/login" : "/register"} state={state}>{registering ? "Sign in" : "Create an account"}</Link>
    </p>
  </main>;
}

export function LogoutButton() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function signOut() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Couldn’t sign out. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="auth-logout">
    <button type="button" onClick={signOut} disabled={busy}>{busy ? "Signing out…" : "Sign out"}</button>
    {message && <p className="auth-error" role="alert">{message}</p>}
  </div>;
}
