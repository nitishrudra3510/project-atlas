import { ArrowRight, BadgeCheck, Building2, Compass, Download, Globe2, Layers3, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { adminApi, discoveryApi } from "../api/atlas";
import { errorMessage } from "../api/client";
import { ErrorState, LoadingState } from "../components/states";
import { Notice, PageHeading } from "../components/ui";
import { useApi } from "../hooks/useApi";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useToast } from "../components/Toast";

export function AdminDashboardPage() {
  useDocumentTitle("Workspace dashboard");
  const filters = useApi("dashboard-filters", (signal) => discoveryApi.filters(signal));
  const industries = useApi("dashboard-industries", (signal) => discoveryApi.industries(signal));
  const savedDraft = useApi("dashboard-company-draft", (signal) => adminApi.getCompanyDraft(signal));
  const [discardError, setDiscardError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const toast = useToast();

  if (filters.error || industries.error) {
    return <ErrorState title="Workspace overview could not be loaded" error={filters.error ?? industries.error} onRetry={() => { void filters.reload(); void industries.reload(); }} />;
  }
  if (!filters.data || !industries.data) return <LoadingState label="Loading your workspace" />;

  const totalCompanies = filters.data.identity_statuses.reduce((sum, item) => sum + item.company_count, 0);
  const verified = filters.data.verification_statuses.find((item) => item.value === "verified")?.company_count ?? 0;
  const pending = filters.data.verification_statuses.find((item) => item.value === "pending")?.company_count ?? 0;
  const countries = filters.data.countries.length;

  return (
    <>
      <PageHeading title="Workspace overview">A live view of the Project Atlas research directory.</PageHeading>
      <section className="metric-grid" aria-label="Directory overview">
        <Metric icon={<Building2 />} label="Companies in directory" value={totalCompanies.toLocaleString()} />
        <Metric icon={<BadgeCheck />} label="Verified research status" value={verified.toLocaleString()} />
        <Metric icon={<Compass />} label="Industries" value={industries.data.length.toLocaleString()} />
        <Metric icon={<Globe2 />} label="Countries represented" value={countries.toLocaleString()} />
      </section>
      <section className="dashboard-columns">
        <article className="card dashboard-card">
          <div className="dashboard-card-heading"><div><p className="eyebrow">Research review</p><h2>Verification status</h2></div><BadgeCheck size={19} /></div>
          <p className="dashboard-large-number">{pending.toLocaleString()}</p>
          <p className="muted">Companies currently marked pending in the source research status.</p>
          <Link className="dashboard-link" to="/companies?verification_status=pending">Review pending records <ArrowRight size={15} /></Link>
        </article>
        <article className="card dashboard-card">
          <div className="dashboard-card-heading"><div><p className="eyebrow">Browse the taxonomy</p><h2>Industry explorer</h2></div><Layers3 size={19} /></div>
          <p className="dashboard-large-number">{industries.data.reduce((sum, item) => sum + item.subcategories.length, 0).toLocaleString()}</p>
          <p className="muted">Subcategories across the current industry classification.</p>
          <Link className="dashboard-link" to="/industries">Explore industries <ArrowRight size={15} /></Link>
        </article>
      </section>
      <section className="card draft-management" aria-labelledby="draft-management-heading">
        <div className="dashboard-card-heading">
          <div><p className="eyebrow">Saved work</p><h2 id="draft-management-heading">Draft management</h2></div>
          <Layers3 size={19} aria-hidden="true" />
        </div>
        {discardError && <Notice tone="error">{discardError}</Notice>}
        {savedDraft.error
          ? <Notice tone="error">Saved draft status could not be loaded. <button type="button" className="text-button" onClick={() => void savedDraft.reload()}>Try again</button></Notice>
          : savedDraft.loading && !savedDraft.data
            ? <p role="status" aria-busy="true">Checking for a saved draft…</p>
            : savedDraft.data
              ? <>
                  <p><strong>{typeof savedDraft.data.draft.display_name === "string" && savedDraft.data.draft.display_name.trim()
                    ? savedDraft.data.draft.display_name
                    : "Company entry in progress"}</strong></p>
                  <p className="muted">Saved {new Date(savedDraft.data.updated_at).toLocaleString()} · Draft is private to your administrator account.</p>
                  <div className="button-row">
                    <Link className="button button-primary" to="/admin/companies/new?draft=resume">Resume draft</Link>
                    <button
                      type="button"
                      className="button button-danger"
                      disabled={discarding}
                      onClick={() => {
                        if (!window.confirm("Permanently discard this saved company draft? This cannot be undone.")) return;
                        setDiscarding(true);
                        setDiscardError(null);
                        void adminApi.deleteCompanyDraft(savedDraft.data!.version)
                          .then(async () => { await savedDraft.reload(); toast("Saved company draft discarded"); })
                          .catch((error: unknown) => setDiscardError(errorMessage(error)))
                          .finally(() => setDiscarding(false));
                      }}
                    >
                      <Trash2 size={15} aria-hidden="true" />{discarding ? "Discarding…" : "Discard draft"}
                    </button>
                  </div>
                </>
              : <p className="muted">No saved company draft. Drafts are restored from your administrator account when you return.</p>}
      </section>
      <section className="card dashboard-actions">
        <div><p className="eyebrow">Continue your work</p><h2>Workspace actions</h2></div>
        <div className="dashboard-action-grid">
          <Link to="/companies"><Building2 size={18} /><span><strong>Find a company</strong><small>Search the research directory</small></span><ArrowRight size={15} /></Link>
          <Link to="/admin/companies"><Compass size={18} /><span><strong>Manage companies</strong><small>Open the administrator list</small></span><ArrowRight size={15} /></Link>
          <Link to="/admin/companies/new"><Layers3 size={18} /><span><strong>Add a research record</strong><small>Enter source-backed company data</small></span><ArrowRight size={15} /></Link>
          <Link to="/admin/imports"><Upload size={18} /><span><strong>Import companies</strong><small>Validate and add a company dataset</small></span><ArrowRight size={15} /></Link>
          <Link to="/admin/exports"><Download size={18} /><span><strong>Export &amp; Download Center</strong><small>Download authorized company data</small></span><ArrowRight size={15} /></Link>
        </div>
      </section>
      <Notice tone="info">Assigned tasks, team activity and notifications are not available in the current API, so this dashboard does not display placeholder activity.</Notice>
    </>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <article className="metric-card"><span className="metric-icon">{icon}</span><span className="metric-value">{value}</span><span className="metric-label">{label}</span></article>;
}
