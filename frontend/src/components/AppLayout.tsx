import { Building2, ChevronRight, Compass, Database, Download, HelpCircle, Layers3, LogIn, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, Sun, Upload, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/ThemeContext";
import { GlobalSearch } from "./GlobalSearch";

const COLLAPSE_KEY = "atlas.sidebar.collapsed";

function readCollapsed() {
  try { return localStorage.getItem(COLLAPSE_KEY) === "true"; } catch { return false; }
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();
}

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="Project Atlas home">
      <span className="brand-mark"><Compass size={19} strokeWidth={2.2} aria-hidden="true" /></span>
      <span className="brand-name">Project <strong>Atlas</strong></span>
    </Link>
  );
}

function ThemeButton({ theme, toggleTheme }: { theme: "light" | "dark"; toggleTheme: () => void }) {
  const Icon = theme === "dark" ? Sun : Moon;
  return <button type="button" className="icon-button" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} onClick={toggleTheme}><Icon size={18} /></button>;
}

function WorkspaceCrumb({ pathname, authenticated }: { pathname: string; authenticated: boolean }) {
  const labels: Record<string, string> = {
    "/dashboard": "Workspace overview",
    "/companies": "Company discovery",
    "/industries": "Industry explorer",
    "/admin/companies": "Manage companies",
    "/admin/companies/new": "Add a company",
    "/admin/imports": "Import Companies",
    "/admin/exports": "Export and Download Center",
    "/account": "Account and preferences",
    "/help": "Help and documentation",
    "/onboarding": "Workspace introduction",
  };
  if (pathname === "/admin/companies/new" || pathname.startsWith("/companies/") || pathname.startsWith("/industries/") || (pathname.startsWith("/admin/companies/") && pathname !== "/admin/companies/new")) return null;
  const label = labels[pathname];
  if (!label || pathname === "/admin/login") return null;
  return <nav className="workspace-crumb" aria-label="Breadcrumb"><Link to={authenticated ? "/dashboard" : "/companies"}>Workspace</Link><ChevronRight size={13} aria-hidden="true" className="crumb-chevron" /><span aria-current="page">{label}</span></nav>;
}

export function AppLayout() {
  const { session, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const sidebar = useRef<HTMLElement>(null);
  const profileMenu = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const lastPath = useRef(pathname);

  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    setMenuOpen(false);
    setProfileOpen(false);
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen && !profileOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuOpen, profileOpen]);

  useEffect(() => {
    if (!profileOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!profileMenu.current?.contains(event.target as Node)) setProfileOpen(false);
    };
    window.addEventListener("pointerdown", closeOutside);
    return () => window.removeEventListener("pointerdown", closeOutside);
  }, [profileOpen]);

  const toggleSidebar = () => {
    setCollapsed((value) => {
      const next = !value;
      try { localStorage.setItem(COLLAPSE_KEY, String(next)); } catch { /* Optional display preference. */ }
      return next;
    });
  };

  return (
    <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      <a className="skip-link" href="#main">Skip to content</a>
      {menuOpen && <button type="button" className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`} id="workspace-sidebar" ref={sidebar}>
        <nav className="workspace-nav" aria-label="Workspace navigation" onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setMenuOpen(false);
        }}>
          <p className="nav-heading">Workspace</p>
          {session && <NavItem to="/dashboard" label="Dashboard" icon={<Compass size={18} />} collapsed={collapsed} />}
          <NavItem to="/companies" label="Companies" icon={<Building2 size={18} />} collapsed={collapsed} />
          <NavItem to="/industries" label="Industries" icon={<Layers3 size={18} />} collapsed={collapsed} />
          {session && (
            <>
              <p className="nav-heading nav-heading-spaced">Administration</p>
              <NavItem to="/admin/companies" label="Manage companies" icon={<Database size={18} />} collapsed={collapsed} end />
              <NavItem to="/admin/companies/new" label="Add a company" icon={<Plus size={18} />} collapsed={collapsed} />
              <p className="nav-heading nav-heading-spaced">Data management</p>
              <NavItem to="/admin/imports" label="Import Companies" icon={<Upload size={18} />} collapsed={collapsed} />
              <NavItem to="/admin/exports" label="Export & Download Center" icon={<Download size={18} />} collapsed={collapsed} />
            </>
          )}
        </nav>
        <div className="sidebar-bottom">
          <NavItem to="/help" label="Help & documentation" icon={<HelpCircle size={18} />} collapsed={collapsed} />
          {session && <div className="sidebar-account"><span className="account-avatar-small">{initials(session.admin.display_name)}</span><span className="sidebar-account-copy"><strong>{session.admin.display_name}</strong><small>Administrator</small></span></div>}
        </div>
      </aside>

      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="topbar-brand">
            <button type="button" className="icon-button sidebar-collapse-button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-controls="workspace-sidebar" onClick={toggleSidebar}>
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <button type="button" className="icon-button mobile-nav-button" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-sidebar" onClick={() => setMenuOpen(true)}><Menu size={19} /></button>
            <Brand />
          </div>
          <GlobalSearch />
          <div className="topbar-actions">
            <Link to="/help" className="icon-button topbar-help" aria-label="Help and documentation" title="Help"><HelpCircle size={18} /></Link>
            <ThemeButton theme={theme} toggleTheme={toggleTheme} />
            {session ? (
              <div className="profile-menu-wrap" ref={profileMenu}>
                <button type="button" className="profile-menu-trigger" aria-label={`Account menu for ${session.admin.display_name}`} aria-expanded={profileOpen} aria-controls="account-options" onClick={() => setProfileOpen((open) => !open)}>
                  <span className="profile-avatar">{initials(session.admin.display_name)}</span><span className="profile-trigger-name">{session.admin.display_name}</span>
                </button>
                <div className="profile-dropdown" id="account-options" hidden={!profileOpen}>
                  <div className="profile-dropdown-identity"><strong>{session.admin.display_name}</strong><span>{session.admin.email}</span><small>Administrator</small></div>
                  <Link to="/account" onClick={() => setProfileOpen(false)}><UserRound size={16} /> Account &amp; preferences</Link>
                  <button type="button" onClick={toggleTheme}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />} Switch to {theme === "dark" ? "light" : "dark"} theme</button>
                  <button type="button" onClick={() => { setProfileOpen(false); logout(); }}><LogOut size={16} /> Sign out</button>
                </div>
              </div>
            ) : <Link className="button button-primary topbar-signin" to="/admin/login"><LogIn size={15} /> Sign in</Link>}
          </div>
        </header>
        <WorkspaceCrumb pathname={pathname} authenticated={session !== null} />
        <main id="main" className="page" ref={main} tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function NavItem({ to, label, icon, collapsed, end = false }: { to: string; label: string; icon: ReactNode; collapsed: boolean; end?: boolean }) {
  return (
    <NavLink end={end} className={({ isActive }) => `nav-link ${isActive ? "active" : "idle"}`} to={to} title={collapsed ? label : undefined} aria-label={collapsed ? label : undefined}>
      {icon}<span className="nav-label">{label}</span>
    </NavLink>
  );
}
