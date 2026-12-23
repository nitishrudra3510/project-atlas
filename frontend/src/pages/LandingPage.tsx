import { ArrowDown, ArrowRight, BadgeCheck, BookOpenCheck, Compass, Database, Search, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const capabilities = [
  { icon: Search, title: "Company discovery", text: "Explore a structured directory with company, industry, location and profile filters." },
  { icon: BookOpenCheck, title: "Research context", text: "Review company profiles alongside the research sources and evidence that support them." },
  { icon: BadgeCheck, title: "Verification history", text: "Distinguish company identity from field-level review and see recorded verification history." },
  { icon: Database, title: "Structured intelligence", text: "Browse normalized company, industry, product, service and location information." },
];

const questions = [
  ["What is Project Atlas?", "Project Atlas is a business research and discovery platform for organising company information with its source evidence and verification history."],
  ["What company information can I explore?", "The directory can include names, websites, industries, locations, products and services, public contacts, sources and field-level evidence. A value is shown only when it is present in the research record."],
  ["How does verification work?", "Company identity, the original research status and field-level evidence are separate. A verified identity does not automatically verify every field."],
  ["Who can use the workspace?", "Company discovery is publicly available. Administrative accounts are provisioned by a system operator; self-registration and researcher/viewer roles are not currently available."],
  ["How is research evidence managed?", "The company profile links source records, evidence statements, field evidence and verification history where those records exist."],
];

export function LandingPage() {
  useDocumentTitle("Business research and intelligence");
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="landing">
      <a className="skip-link" href="#landing-main">Skip to content</a>
      <header className="landing-header">
        <Link className="landing-brand" to="/" aria-label="Project Atlas home">
          <span className="brand-mark"><Compass size={19} aria-hidden="true" /></span>
          <span>Project <strong>Atlas</strong></span>
        </Link>
        <button className="icon-button landing-menu-toggle" type="button" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="landing-nav" onClick={() => setMenuOpen((open) => !open)}>
          <span aria-hidden="true">{menuOpen ? "×" : "☰"}</span>
        </button>
        <nav id="landing-nav" className={`landing-nav ${menuOpen ? "landing-nav-open" : ""}`} aria-label="Public navigation">
          <a href="#product" onClick={() => setMenuOpen(false)}>Product</a>
          <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
          <a href="#workflow" onClick={() => setMenuOpen(false)}>How it works</a>
          <a href="#about" onClick={() => setMenuOpen(false)}>About</a>
          <a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a>
          <Link className="landing-signin" to="/admin/login" onClick={() => setMenuOpen(false)}>Sign in</Link>
          <Link className="button button-primary landing-cta" to="/admin/login" onClick={() => setMenuOpen(false)}>Get started <ArrowRight size={15} /></Link>
        </nav>
      </header>

      <main id="landing-main">
        <section className="landing-hero" id="product">
          <div className="landing-hero-copy">
            <p className="eyebrow"><Sparkles size={14} /> Business research, made structured</p>
            <h1>Discover. Research.<br /><span>Understand businesses.</span></h1>
            <p className="landing-lead">Project Atlas brings company discovery, research sources and verification history together in one considered workspace.</p>
            <div className="landing-actions">
              <Link className="button button-primary" to="/admin/login">Get started <ArrowRight size={16} /></Link>
              <Link className="button button-secondary" to="/companies">Browse the directory <Search size={16} /></Link>
              <a className="button button-secondary" href="#features">Explore the platform <ArrowDown size={16} /></a>
            </div>
            <p className="access-note"><ShieldCheck size={15} /> Admin accounts are provisioned by your system operator. Self-registration is not currently available.</p>
          </div>
          <div className="landing-preview" aria-label="Illustrative interface preview, not live company data">
            <div className="preview-window">
              <div className="preview-chrome"><span /><span /><span /><b>Project Atlas workspace</b></div>
              <div className="preview-body">
                <aside className="preview-sidebar"><i /><i /><i /><i /></aside>
                <div className="preview-content">
                  <div className="preview-kicker">DISCOVERY WORKSPACE</div>
                  <h2>Company intelligence</h2>
                  <div className="preview-search"><Search size={15} /> Search the company directory</div>
                  <div className="preview-filters"><span>Industry</span><span>Location</span><span>Verification</span></div>
                  <div className="preview-record"><i /><div><b>Research record</b><span>Source-backed company profile</span></div><BadgeCheck size={17} /></div>
                  <div className="preview-record"><i /><div><b>Evidence record</b><span>Field-level review history</span></div><BookOpenCheck size={17} /></div>
                  <p>Illustrative interface preview — no sample company data.</p>
                </div>
              </div>
            </div>
            <div className="preview-caption">A clearer view of the information behind every company record</div>
          </div>
        </section>

        <section className="landing-section landing-section-muted" id="features">
          <div className="landing-section-heading">
            <p className="eyebrow">One connected research workspace</p>
            <h2>From discovery to evidence</h2>
            <p>Explore the capabilities already available in Project Atlas.</p>
          </div>
          <div className="capability-grid">
            {capabilities.map(({ icon: Icon, title, text }) => (
              <article className="capability-card" key={title}>
                <span className="capability-icon"><Icon size={20} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section workflow-section" id="workflow">
          <div className="landing-section-heading">
            <p className="eyebrow">A transparent process</p>
            <h2>Follow the evidence</h2>
            <p>Information stays connected to the research behind it.</p>
          </div>
          <ol className="workflow-list">
            {["Discover a company", "Review its profile", "Inspect source evidence", "Understand verification"].map((item, index) => (
              <li key={item}><span>{String(index + 1).padStart(2, "0")}</span><strong>{item}</strong></li>
            ))}
          </ol>
        </section>

        <section className="landing-section landing-about" id="about">
          <div>
            <p className="eyebrow">About Project Atlas</p>
            <h2>Business intelligence with context.</h2>
          </div>
          <p>Built for teams that need structured company information and a clear view of where research came from. Project Atlas keeps company identity, source material and field-level review distinct, so a profile can be explored without overstating what has been verified.</p>
        </section>

        <section className="landing-section faq-section" aria-labelledby="faq-heading">
          <div className="landing-section-heading">
            <p className="eyebrow">Frequently asked questions</p>
            <h2 id="faq-heading">A few useful details</h2>
          </div>
          <div className="faq-list">
            {questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
          </div>
        </section>
      </main>

      <footer className="landing-footer" id="contact">
        <div className="footer-main">
          <Link className="landing-brand" to="/"><span className="brand-mark"><Compass size={19} aria-hidden="true" /></span><span>Project <strong>Atlas</strong></span></Link>
          <p>Structured business research. Evidence kept in view.</p>
          <div><a href="#about">About</a><a href="#contact">Contact</a><Link to="/help">Help &amp; support</Link></div>
        </div>
        <div className="footer-legal" id="legal">
          <p>Privacy policy and terms of service have not been published. Organisational approval is required before these policies can be provided.</p>
          <span>© {new Date().getFullYear()} Project Atlas</span>
        </div>
      </footer>
    </div>
  );
}
