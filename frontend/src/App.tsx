import { useState } from "react";
import {
  Activity,
  ArrowRight,
  Bell,
  Building2,
  ChevronDown,
  CircleHelp,
  Command,
  Compass,
  Database,
  Globe2,
  Layers3,
  LayoutDashboard,
  Menu,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";

type PageKey = "overview" | "companies" | "industries" | "admin";

const navigation: { key: PageKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "companies", label: "Company discovery", icon: Building2 },
  { key: "industries", label: "Industry explorer", icon: Layers3 },
];

const pageCopy: Record<PageKey, { eyebrow: string; title: string; description: string }> = {
  overview: {
    eyebrow: "WORKSPACE OVERVIEW",
    title: "Your research, in one place.",
    description: "A clear view of the intelligence you’re building across markets.",
  },
  companies: {
    eyebrow: "DISCOVERY",
    title: "Find the companies worth knowing.",
    description: "Explore a trusted, evidence-led view of businesses across global markets.",
  },
  industries: {
    eyebrow: "CLASSIFICATION",
    title: "Explore the industry landscape.",
    description: "Navigate sectors and subcategories with a consistent global taxonomy.",
  },
  admin: {
    eyebrow: "WORKSPACE SETTINGS",
    title: "Keep your workspace reliable.",
    description: "Manage research quality, access, and the foundations behind Atlas.",
  },
};

function App() {
  const [page, setPage] = useState<PageKey>("companies");
  const [menuOpen, setMenuOpen] = useState(false);
  const current = pageCopy[page];

  const navigate = (nextPage: PageKey) => {
    setPage(nextPage);
    setMenuOpen(false);
  };

  return (
    <div className="app-shell">
      {menuOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><Compass size={21} strokeWidth={2.2} /></div>
          <div className="brand-name">atlas<span>.</span><small>INTELLIGENCE WORKSPACE</small></div>
          <button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>

        <button className="workspace-switcher">
          <span className="workspace-avatar">N</span>
          <span className="workspace-label"><strong>Northstar Research</strong><small>Research workspace</small></span>
          <ChevronDown size={15} />
        </button>

        <div className="nav-section-label">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map(({ key, label, icon: Icon }) => (
            <button key={key} className={`nav-link ${page === key ? "active" : ""}`} onClick={() => navigate(key)}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
              {key === "companies" && <span className="nav-count">⌘ K</span>}
            </button>
          ))}
        </nav>

        <div className="nav-section-label tools-label">YOUR TOOLS</div>
        <button className="nav-link" onClick={() => navigate("admin")}><Database size={17} strokeWidth={1.8} /><span>Research sources</span></button>
        <button className="nav-link" onClick={() => navigate("admin")}><Activity size={17} strokeWidth={1.8} /><span>Verification queue</span><span className="status-dot" /></button>

        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <div className="note-icon"><Sparkles size={16} /></div>
            <strong>Built for better research.</strong>
            <p>Every insight starts with a source you can trust.</p>
            <button onClick={() => navigate("admin")}>How Atlas works <ArrowRight size={13} /></button>
          </div>
          <button className={`nav-link admin-link ${page === "admin" ? "active" : ""}`} onClick={() => navigate("admin")}><Settings2 size={17} strokeWidth={1.8} /><span>Admin settings</span></button>
          <div className="user-profile">
            <div className="user-avatar">NK</div>
            <div className="user-copy"><strong>Nitish Kumar</strong><small>Workspace admin</small></div>
            <button className="icon-button" aria-label="Profile options"><ChevronDown size={15} /></button>
          </div>
        </div>
      </aside>

      <main className="main-column">
        <header className="topbar">
          <div className="breadcrumbs">
            <button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open navigation"><Menu size={19} /></button>
            <span>Northstar Research</span><span className="crumb-slash">/</span><strong>{page === "companies" ? "Discovery" : page === "industries" ? "Industries" : page === "admin" ? "Settings" : "Overview"}</strong>
          </div>
          <div className="topbar-actions">
            <button className="shortcut-search" onClick={() => navigate("companies")}><Search size={15} /><span>Quick search</span><kbd><Command size={11} /> K</kbd></button>
            <button className="icon-button notification-button" aria-label="Notifications"><Bell size={17} /><i /></button>
            <div className="topbar-divider" />
            <button className="help-button"><CircleHelp size={16} /><span>Help</span></button>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" />{current.eyebrow}</div>
              <h1>{current.title}</h1>
              <p>{current.description}</p>
            </div>
            <div className="heading-actions">
              <button className="button button-secondary"><Globe2 size={15} /> Global <ChevronDown size={14} /></button>
              <button className="button button-primary"><Plus size={16} /> New research</button>
            </div>
          </div>

          <section className="search-panel" aria-label="Company discovery search">
            <div className="search-panel-top">
              <div className="search-title"><div className="search-symbol"><Search size={18} /></div><div><h2>Start with a company, sector, or signal</h2><p>Search across the global business landscape</p></div></div>
              <button className="text-button"><SlidersHorizontal size={15} /> Advanced filters</button>
            </div>
            <div className="search-input-wrap">
              <Search size={18} className="input-search-icon" />
              <input aria-label="Search companies" placeholder="Try a company name, industry, or location…" />
              <button className="search-submit">Explore <ArrowRight size={15} /></button>
            </div>
            <div className="search-footer"><span><span className="live-dot" /> Evidence-led company intelligence</span><span>Search is ready when your research data is connected</span></div>
          </section>

          <section className="signal-strip" aria-label="Workspace principles">
            <div className="signal-item"><ShieldCheck size={17} /><span><strong>Source-first</strong><small>Every fact traceable</small></span></div>
            <div className="signal-rule" />
            <div className="signal-item"><Globe2 size={17} /><span><strong>Global by design</strong><small>Built for cross-market research</small></span></div>
            <div className="signal-rule" />
            <div className="signal-item"><Layers3 size={17} /><span><strong>Structured insight</strong><small>Consistent industry taxonomy</small></span></div>
          </section>

          {page === "companies" && <DiscoverySection onBrowse={() => navigate("industries")} />}
          {page === "industries" && <PlaceholderSection icon={Layers3} title="Industry explorer" text="Industry classifications will appear here once an authoritative taxonomy has been configured." />}
          {page === "admin" && <PlaceholderSection icon={Settings2} title="Admin workspace" text="Workspace administration, source management, and verification workflows are part of the next implementation phase." />}
          {page === "overview" && <OverviewSection onDiscover={() => navigate("companies")} />}

          <footer className="page-footer"><span>ATLAS RESEARCH PLATFORM <span className="footer-dot">·</span> FOUNDATION PREVIEW</span><span>Designed for decisions grounded in evidence.</span></footer>
        </div>
      </main>
    </div>
  );
}

function DiscoverySection({ onBrowse }: { onBrowse: () => void }) {
  return (
    <section className="lower-grid">
      <div className="section-main">
        <div className="section-heading"><div><div className="eyebrow">YOUR RESEARCH</div><h2>A considered starting point</h2></div><button className="quiet-button">View saved research <ArrowRight size={14} /></button></div>
        <div className="empty-research">
          <div className="empty-illustration">
            <div className="orbit orbit-one" /><div className="orbit orbit-two" />
            <div className="illustration-core"><Compass size={27} strokeWidth={1.5} /></div>
            <span className="orbit-node node-one"><Building2 size={13} /></span><span className="orbit-node node-two"><Globe2 size={13} /></span><span className="orbit-node node-three"><Database size={13} /></span>
          </div>
          <div className="empty-copy"><span className="empty-kicker">A CLEAN SLATE, BY DESIGN</span><h3>Your next discovery starts here.</h3><p>When company research is added, your saved searches and recent discoveries will be ready to pick up right where you left off.</p><button className="text-button" onClick={onBrowse}>Explore industry classifications <ArrowRight size={14} /></button></div>
        </div>
      </div>
      <aside className="side-card">
        <div className="side-card-heading"><div className="side-card-icon"><ShieldCheck size={17} /></div><span>Research principles</span></div>
        <div className="principle"><span className="principle-index">01</span><div><strong>Evidence before assertion</strong><p>Company details should be supported by traceable, credible sources.</p></div></div>
        <div className="principle"><span className="principle-index">02</span><div><strong>Clear verification state</strong><p>Know what’s verified, what’s pending, and what needs a closer look.</p></div></div>
        <div className="principle"><span className="principle-index">03</span><div><strong>Global context matters</strong><p>Keep jurisdiction and operating locations distinct and explicit.</p></div></div>
        <button className="side-card-link" onClick={onBrowse}>Our approach to classification <ArrowRight size={14} /></button>
      </aside>
    </section>
  );
}

function OverviewSection({ onDiscover }: { onDiscover: () => void }) {
  return (
    <section className="overview-card">
      <div className="overview-icon"><Compass size={22} /></div>
      <div><h2>A purposeful foundation for business intelligence.</h2><p>Atlas brings company research, trusted sources, and industry context into one carefully structured workspace.</p></div>
      <button className="button button-primary" onClick={onDiscover}>Discover companies <ArrowRight size={15} /></button>
    </section>
  );
}

function PlaceholderSection({ icon: Icon, title, text }: { icon: typeof Layers3; title: string; text: string }) {
  return <section className="placeholder-card"><div className="placeholder-icon"><Icon size={22} /></div><div><span className="empty-kicker">FOUNDATION PREVIEW</span><h2>{title}</h2><p>{text}</p></div><span className="coming-soon">IN FOUNDATION</span></section>;
}

export default App;
