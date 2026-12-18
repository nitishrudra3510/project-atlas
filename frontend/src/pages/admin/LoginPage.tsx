import { useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router";
import { ApiError, errorMessage } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { Notice } from "../../components/ui";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";

/** Only paths inside the admin area are accepted as a return target. */
function returnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === "string" && from.startsWith("/admin/") && !from.startsWith("/admin/login") ? from : "/admin/companies";
}

export function LoginPage() {
  useDocumentTitle("Admin sign in");
  const { session, login, endedBecause } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  if (session) return <Navigate to={returnPath(location.state)} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    const found = {
      email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) ? undefined : "Enter a valid e-mail address",
      password: password ? undefined : "Enter your password",
    };
    setErrors(found);
    setProblem(null);
    if (found.email || found.password) {
      document.getElementById(found.email ? "login-email" : "login-password")?.focus();
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (error) {
      setPassword("");
      setProblem(
        error instanceof ApiError && error.code === "AUTH_NOT_CONFIGURED"
          ? "Admin sign in is not set up on this server. Ask the operator to configure it."
          : errorMessage(error),
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="card login-card">
      <h1>Admin sign in</h1>
      <p>For research administrators. Accounts are created by the system operator.</p>
      {endedBecause === "expired" && !problem && <Notice tone="warning">Your session has ended. Sign in again to continue.</Notice>}
      {problem && <Notice tone="error">{problem}</Notice>}
      <form onSubmit={(event) => void submit(event)} noValidate>
        <div className="field">
          <label htmlFor="login-email">E-mail</label>
          <input id="login-email" type="email" autoComplete="username" maxLength={320} value={email} disabled={busy} aria-invalid={errors.email ? true : undefined} aria-describedby={errors.email ? "login-email-error" : undefined} onChange={(event) => setEmail(event.target.value)} />
          {errors.email && <span className="field-error" id="login-email-error">{errors.email}</span>}
        </div>
        <div className="field">
          <label htmlFor="login-password">Password</label>
          <input id="login-password" type="password" autoComplete="current-password" maxLength={256} value={password} disabled={busy} aria-invalid={errors.password ? true : undefined} aria-describedby={errors.password ? "login-password-error" : undefined} onChange={(event) => setPassword(event.target.value)} />
          {errors.password && <span className="field-error" id="login-password-error">{errors.password}</span>}
        </div>
        <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </section>
  );
}
