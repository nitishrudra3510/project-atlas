import { Building2, Compass, Database, Layers3, LogIn, LogOut, Menu, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { useAuth } from "../auth/AuthContext";

export function AppLayout() {
  const { session, logout } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(pathname);

  // A new page starts at the top, with keyboard and screen-reader focus on its content.
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    setMenuOpen(false);
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuOpen]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="mobile-bar">
        <button type="button" className="icon-button" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={20} /></button>
        <Brand />
      </header>
      {menuOpen && <button type="button" className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-top">
          <Brand />
          <button type="button" className="icon-button mobile-close" aria-label="Close menu" onClick={() => setMenuOpen(false)}><X size={18} /></button>
        </div>
        <nav aria-label="Main navigation">
          <NavLink className="nav-link" to="/companies"><Building2 size={18} aria-hidden="true" />Company discovery</NavLink>
          <NavLink className="nav-link" to="/industries"><Layers3 size={18} aria-hidden="true" />Industry explorer</NavLink>
          <h2 className="nav-heading">Administration</h2>
          {session ? (
            <>
              <NavLink className={({ isActive }) => `nav-link ${isActive && pathname !== "/admin/companies/new" ? "active" : "idle"}`} to="/admin/companies"><Database size={18} aria-hidden="true" />Manage companies</NavLink>
              <NavLink className="nav-link" to="/admin/companies/new"><Plus size={18} aria-hidden="true" />Add a company</NavLink>
            </>
          ) : (
            <NavLink className="nav-link" to="/admin/login"><LogIn size={18} aria-hidden="true" />Admin sign in</NavLink>
          )}
        </nav>
        {session && (
          <div className="user-panel">
            <strong>{session.admin.display_name}</strong>
            <span>{session.admin.email}</span>
            <span>Session ends at {new Date(session.expiresAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
            <button type="button" className="button button-secondary" onClick={logout}><LogOut size={15} aria-hidden="true" /> Sign out</button>
          </div>
        )}
      </aside>
      <main id="main" className="page" ref={main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}

const Brand = () => (
  <Link to="/companies" className="brand" aria-label="Project Atlas, company discovery">
    <span className="brand-mark"><Compass size={20} strokeWidth={2.2} aria-hidden="true" /></span>
    <span className="brand-name">atlas<span>.</span></span>
  </Link>
);
