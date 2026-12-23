import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { ApiError, errorMessage } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { hasCompletedOnboarding } from "../../auth/onboarding";
import { Notice } from "../../components/ui";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";

/** Only known same-origin workspace routes are accepted as a return target. */
function returnPath(state: unknown, adminId: string): string {
  const from = typeof state === "object" && state !== null && "from" in state
    ? (state as { from?: unknown }).from
    : undefined;
  if (typeof from === "string" && from.startsWith("/") && !from.startsWith("//") && !from.includes("\\")) {
    try {
      const target = new URL(from, window.location.origin);
      const safePath = target.origin === window.location.origin && (
        target.pathname === "/dashboard" ||
        target.pathname === "/account" ||
        target.pathname === "/onboarding" ||
        target.pathname === "/admin" ||
        /^\/admin\/companies(?:\/new|\/[0-9a-f-]{36})?$/.test(target.pathname)
      );
      if (safePath) {
        if (target.pathname === "/onboarding" && hasCompletedOnboarding(adminId)) return "/dashboard";
        return `${target.pathname}${target.search}${target.hash}`;
      }
    } catch {
      // Invalid return targets fall through to the normal post-login destination.
    }
  }
  return hasCompletedOnboarding(adminId) ? "/dashboard" : "/onboarding";
}

export function LoginPage() {
  useDocumentTitle("Admin sign in");
  const { session, login, endedBecause } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  if (session) return <Navigate to={returnPath(location.state, session.admin.id)} replace />;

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
    <section className="auth-page">
      <div className="auth-aside">
        <Link className="landing-brand" to="/"><span className="brand-mark"><ShieldCheck size={19} /></span><span>Project <strong>Atlas</strong></span></Link>
        <div><p className="eyebrow">Research workspace</p><p className="auth-aside-title">Keep the evidence close to the insight.</p><p>Sign in to manage company research records and their supporting sources.</p></div>
        <p className="auth-aside-foot">Administrator access is provisioned by your system operator.</p>
      </div>
      <section className="card login-card">
      <p className="eyebrow">Administrator workspace</p>
      <h1>Welcome back</h1>
      <p>Sign in with the account provided by your Project Atlas system operator.</p>
      {endedBecause === "expired" && !problem && <Notice tone="warning">Your session has ended. Sign in again to continue.</Notice>}
      {problem && <Notice tone="error">{problem}</Notice>}
      <form onSubmit={(event) => void submit(event)} noValidate>
        <div className="field">
          <label htmlFor="login-email">E-mail</label>
          <input id="login-email" name="email" type="email" autoComplete="username" maxLength={320} value={email} disabled={busy} aria-invalid={errors.email ? true : undefined} aria-describedby={errors.email ? "login-email-error" : undefined} onChange={(event) => setEmail(event.target.value)} />
          {errors.email && <span className="field-error" id="login-email-error">{errors.email}</span>}
        </div>
        <div className="field">
          <label htmlFor="login-password">Password</label>
          <div className="password-control">
            <input id="login-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" maxLength={256} value={password} disabled={busy} aria-invalid={errors.password ? true : undefined} aria-describedby={errors.password ? "login-password-error" : undefined} onChange={(event) => setPassword(event.target.value)} />
            <button type="button" className="password-visibility" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} disabled={busy} onClick={() => setShowPassword((shown) => !shown)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
          </div>
          {errors.password && <span className="field-error" id="login-password-error">{errors.password}</span>}
        </div>
        <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in to Project Atlas"}</button>
      </form>
      <p className="login-help">Forgot your password or need an account? Contact your system operator. Self-service signup, password recovery, and email verification are not available.</p>
      <Link to="/help" className="login-help-link">Help and documentation</Link>
      </section>
    </section>
  );
}
