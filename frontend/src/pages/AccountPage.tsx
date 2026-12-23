import { LogOut, Moon, Sun } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/ThemeContext";
import { Notice, PageHeading } from "../components/ui";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

export function AccountPage() {
  useDocumentTitle("Account and preferences");
  const { session, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  if (!session) return null;
  const initials = session.admin.display_name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();
  return (
    <>
      <PageHeading title="Account and preferences">View your current workspace identity and manage this browser's display preference.</PageHeading>
      <section className="account-grid">
        <article className="card account-profile">
          <div className="account-avatar" aria-hidden="true">{initials}</div>
          <p className="eyebrow">Operator-provisioned account</p>
          <h2>{session.admin.display_name}</h2>
          <p>{session.admin.email}</p>
          <dl className="account-summary">
            <div><dt>Access level</dt><dd>Administrator</dd></div>
            <div><dt>Session expires</dt><dd>{new Date(session.expiresAt).toLocaleString()}</dd></div>
          </dl>
        </article>
        <article className="card account-settings">
          <p className="eyebrow">Preferences</p>
          <h2>Appearance</h2>
          <p className="muted">This preference is stored in this browser only. It does not change account permissions.</p>
          <button type="button" className="button button-secondary" onClick={toggleTheme}>
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            Switch to {theme === "dark" ? "light" : "dark"} theme
          </button>
          <div className="account-limitations">
            <h3>Account security</h3>
            <p>Password changes, active-session management, email verification, and password recovery are not available in the current backend. Contact the system operator for account assistance.</p>
          </div>
          <button type="button" className="button button-danger" onClick={logout}><LogOut size={16} /> Sign out</button>
        </article>
      </section>
      <Notice tone="info">The current API has administrator accounts only; it does not expose profile editing or researcher/viewer roles.</Notice>
    </>
  );
}
