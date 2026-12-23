import { Download } from "lucide-react";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { adminApi, discoveryApi } from "../../api/atlas";
import { ApiError, errorMessage } from "../../api/client";
import type { CompanyLocation, CompanyProfile, FieldEvidence, FilterOptions, Industry } from "../../api/types";
import { Dialog } from "../../components/Dialog";
import { RecordForm } from "../../components/RecordForm";
import { ErrorState, LoadingState } from "../../components/states";
import { useToast } from "../../components/Toast";
import { ExternalLink, Fact, IdentityBadge, Missing, Notice, ProfileDocumentation, StatusBadge } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
import { saveDownload } from "../../lib/download";
import { formatDate, placeLabel, safeUrl, streetLabel } from "../../lib/format";
import { BASIS_LABELS, CONTACT_LABELS, fieldLabel, IDENTITY_LABELS, LOCATION_LABELS, needsSource, OFFERING_LABELS, QUALITY_LABELS, STATUS_LABELS } from "../../lib/vocabulary";
import { ChildRecords, EvidenceWarning } from "./ChildRecords";
import { ClassificationEditor } from "./ClassificationEditor";
import {
  companyFields, contactFields, evidenceReviewFields, locationFields, offeringFields, profileFields, sourceFields,
  identityFields, sourceOptions, validateContact, validateLocation, validateProfile, verificationFields,
} from "./fields";

const SECTIONS = [
  ["details", "Company details"],
  ["profile", "Profile facts"],
  ["classification", "Classification"],
  ["locations", "Locations"],
  ["offerings", "Products and services"],
  ["contacts", "Contacts"],
  ["sources", "Research sources"],
  ["verification", "Verification"],
  ["evidence", "Field evidence"],
] as const;
type SectionKey = (typeof SECTIONS)[number][0];

interface SectionProps {
  company: CompanyProfile;
  onSaved: (message: string) => Promise<void>;
}

export function AdminCompanyPage() {
  const companyId = useParams().companyId!;
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  // The admin endpoint also returns archived companies, with their archive details.
  const company = useApi(`admin-company:${companyId}`, (signal) => adminApi.company(companyId, signal));
  const [lifecycle, setLifecycle] = useState<"archive" | "restore" | null>(null);
  const [downloading, setDownloading] = useState<"pdf" | "csv" | "json" | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const reference = useApi("reference", async (signal) => {
    const [industries, options] = await Promise.all([discoveryApi.industries(signal), discoveryApi.filters(signal)]);
    return { industries, options };
  });
  useDocumentTitle(company.data ? `Edit ${company.data.display_name}` : "Edit company");

  const { data, reload } = company;
  const error = company.error ?? reference.error;
  if (!data || !reference.data) {
    if (!error) return <LoadingState label="Loading company" />;
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return <ErrorState title={missing ? "Company not found" : "The company could not be loaded"} error={error} onRetry={missing ? undefined : () => { void company.reload(); void reference.reload(); }} action={<Link className="button button-primary" to="/admin/companies">All companies</Link>} />;
  }

  const onSaved = async (message: string) => {
    await reload();
    toast(message);
  };
  const downloadProfile = async (format: "pdf" | "csv" | "json") => {
    if (downloading) return;
    setDownloading(format);
    setDownloadError(null);
    try {
      const result = await adminApi.downloadCompany(companyId, format);
      saveDownload(result.blob, result.filename);
      toast(`${format.toUpperCase()} company report downloaded`);
    } catch (reason) {
      setDownloadError(errorMessage(reason));
    } finally {
      setDownloading(null);
    }
  };
  const active = SECTIONS.find(([key]) => key === params.get("section"))?.[0] ?? "details";
  const counts: Partial<Record<SectionKey, number>> = {
    classification: data.classifications.length,
    locations: Object.values(data.locations).flat().length,
    offerings: data.products_services.length,
    contacts: data.contacts.length,
    sources: data.sources.length,
    evidence: data.field_evidence.length,
  };
  const shared = { company: data, onSaved };

  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to="/admin/companies">Manage companies</Link><span aria-hidden="true">/</span><span aria-current="page">{data.display_name}</span></nav>
      <div className="page-heading">
        <div><h1>{data.display_name}</h1><p className="company-meta"><IdentityBadge status={data.identity.status} /><ProfileDocumentation status={data.documentation.status} /><span>Last updated {formatDate(data.updated_at)}</span></p></div>
        <div className="button-row">
          {data.archive
            ? <button type="button" className="button button-primary" onClick={() => setLifecycle("restore")}>Restore company</button>
            : <><Link className="button button-secondary" to={`/companies/${data.id}`}>View public profile</Link><button type="button" className="button button-danger" onClick={() => setLifecycle("archive")}>Archive company</button></>}
          <button type="button" className="button button-secondary" disabled={Boolean(downloading)} onClick={() => void downloadProfile("pdf")}><Download size={15} aria-hidden="true" />{downloading === "pdf" ? "Preparing PDF…" : "Download PDF"}</button>
          <button type="button" className="button button-secondary" disabled={Boolean(downloading)} onClick={() => void downloadProfile("csv")}>{downloading === "csv" ? "Preparing CSV…" : "Download CSV"}</button>
          <button type="button" className="button button-secondary" disabled={Boolean(downloading)} onClick={() => void downloadProfile("json")}>{downloading === "json" ? "Preparing JSON…" : "Download JSON"}</button>
        </div>
      </div>
      {downloadError && <Notice tone="error">{downloadError}</Notice>}
      {lifecycle && <LifecycleDialog company={data} action={lifecycle} onClose={() => setLifecycle(null)} onDone={async (message) => { setLifecycle(null); await onSaved(message); }} />}
      {data.archive && (
        <Notice tone="warning">
          Archived {formatDate(data.archive.archived_at)}{data.archive.archived_by ? ` by ${data.archive.archived_by.display_name}` : ""}: {data.archive.reason}.
          The company is hidden from the public directory and its exports, and is read-only until it is restored. All records, sources and history are kept.
        </Notice>
      )}
      {company.error && <Notice tone="error">The latest data could not be loaded, so this page may be out of date. <button type="button" className="text-button" onClick={() => void reload()}>Try again</button></Notice>}
      {data.archive
        ? <ArchivedCompanyInspection company={data} />
        : <div className="editor">
        <nav className="section-nav" aria-label="Record sections">
          {SECTIONS.map(([key, label]) => (
            <button key={key} type="button" aria-current={key === active ? "true" : undefined} onClick={() => setParams(key === "details" ? {} : { section: key }, { replace: true })}>
              {label}{counts[key] !== undefined && <span>{counts[key]}</span>}
            </button>
          ))}
        </nav>
        {/* Every section stays mounted, so an unfinished form survives a look at another section. */}
        <div className="editor-content">
          {SECTIONS.map(([key, label]) => (
            <section key={key} className="card" hidden={key !== active} aria-label={label}>
              <h2>{label}</h2>
              <SectionBody section={key} {...shared} industries={reference.data!.industries} options={reference.data!.options} />
            </section>
          ))}
        </div>
      </div>}
    </>
  );
}

function ArchivedCompanyInspection({ company }: { company: CompanyProfile }) {
  const sourceName = (sourceId: string | null) => company.sources.find((source) => source.id === sourceId)?.name ?? "Source not listed";
  const locations: CompanyLocation[] = Object.values(company.locations).flat();
  return (
    <div className="editor-content">
      <section className="card" aria-labelledby="archive-details-heading">
        <h2 id="archive-details-heading">Company information</h2>
        <dl className="facts">
          <Fact label="Legal name">{company.legal_name}</Fact>
          <Fact label="Alternative names">{company.alternative_names.join(", ")}</Fact>
          <Fact label="Website">{company.website && safeUrl(company.website) ? <ExternalLink href={company.website}>{company.website}</ExternalLink> : company.website}</Fact>
          <Fact label="Description">{company.description}</Fact>
          <Fact label="Detailed description">{company.detailed_description}</Fact>
          <Fact label="Mission or vision">{company.mission_vision}</Fact>
          <Fact label="Main business activities">{company.main_business_activities.join(", ")}</Fact>
          <Fact label="Target customers">{company.target_customers.join(", ")}</Fact>
          <Fact label="Specializations">{company.specializations.join(", ")}</Fact>
          <Fact label="Ownership type">{company.ownership_type}</Fact>
          <Fact label="Parent company">{company.parent_company?.display_name}</Fact>
          <Fact label="Registration number">{company.registration_number}</Fact>
          <Fact label="Registration country">{company.registration_country_code}</Fact>
          <Fact label="Founded year">{company.founded_year}{company.founded_year_basis && ` — ${company.founded_year_basis}`}</Fact>
          <Fact label="Employee range">{company.employee_range}{company.employee_range_basis && ` — ${company.employee_range_basis}`}</Fact>
          <Fact label="Headcount as stated">{company.employee_count_as_stated}</Fact>
          <Fact label="Identity">{company.identity.status}{company.identity.basis && ` — ${company.identity.basis}`}</Fact>
          <Fact label="Research status">{company.verification_status}</Fact>
          <Fact label="Profile documentation">{company.documentation.status} ({company.documentation.documented_fields}/{company.documentation.total_fields})</Fact>
          <Fact label="Missing profile fields">{company.documentation.missing_fields.join(", ")}</Fact>
          <Fact label="Research limitations">{company.research_limitations}</Fact>
          <Fact label="Careers page">{company.careers_page_url && safeUrl(company.careers_page_url) ? <ExternalLink href={company.careers_page_url}>{company.careers_page_url}</ExternalLink> : company.careers_page_url}</Fact>
          <Fact label="Product website">{company.product_website_url && safeUrl(company.product_website_url) ? <ExternalLink href={company.product_website_url}>{company.product_website_url}</ExternalLink> : company.product_website_url}</Fact>
          <Fact label="Official LinkedIn">{company.linkedin_url && safeUrl(company.linkedin_url) ? <ExternalLink href={company.linkedin_url}>{company.linkedin_url}</ExternalLink> : company.linkedin_url}</Fact>
          <Fact label="Contact page">{company.contact_page_url && safeUrl(company.contact_page_url) ? <ExternalLink href={company.contact_page_url}>{company.contact_page_url}</ExternalLink> : company.contact_page_url}</Fact>
          <Fact label="Social profiles">{Object.entries(company.official_social_profiles).map(([name, url]) => <span key={name}>{name}: {safeUrl(url) ? <ExternalLink href={url}>{url}</ExternalLink> : url}<br /></span>)}</Fact>
          <Fact label="Logo">{company.logo?.url && safeUrl(company.logo.url) ? <ExternalLink href={company.logo.url}>{company.logo.url}</ExternalLink> : company.logo?.url}</Fact>
          <Fact label="Logo source">{company.logo?.source_url && safeUrl(company.logo.source_url) ? <ExternalLink href={company.logo.source_url}>{company.logo.source_url}</ExternalLink> : company.logo?.source_url}</Fact>
          <Fact label="Created">{formatDate(company.created_at)}</Fact>
          <Fact label="Last updated">{formatDate(company.updated_at)}</Fact>
        </dl>
      </section>

      <section className="card" aria-labelledby="archive-classification-heading">
        <h2 id="archive-classification-heading">Classification and business types</h2>
        {company.classifications.length === 0 ? <p>No classifications are recorded.</p> : (
          <ul className="record-list">{company.classifications.map((item) => (
            <li key={item.subcategory.id}><div><strong>{item.industry.name} / {item.subcategory.name}</strong> <span className="tag">{item.role}</span>{item.evidence_source_id && <p>Evidence source: {sourceName(item.evidence_source_id)}</p>}</div></li>
          ))}</ul>
        )}
        <p><strong>Business types:</strong> {company.business_types.length ? company.business_types.join(", ") : "None recorded"}</p>
      </section>

      <section className="card" aria-labelledby="archive-locations-heading">
        <h2 id="archive-locations-heading">Locations and contacts</h2>
        {locations.length === 0 ? <p>No locations are recorded.</p> : (
          <ul className="record-list">{locations.map((item) => (
            <li key={item.id}><div><strong>{placeLabel(item)}</strong> <span className="tag">{LOCATION_LABELS[item.location_type]}</span>{item.is_primary_headquarters && <span className="tag">Primary</span>}<p>{[item.location_name, streetLabel(item)].filter(Boolean).join(", ")}</p></div></li>
          ))}</ul>
        )}
        {company.contacts.length === 0 ? <p>No public contacts are recorded.</p> : (
          <ul className="record-list">{company.contacts.map((item) => <li key={item.id}><div><strong>{item.value}</strong> <span className="tag">{CONTACT_LABELS[item.contact_type]}</span><p>{item.label}</p></div></li>)}</ul>
        )}
      </section>

      <section className="card" aria-labelledby="archive-offerings-heading">
        <h2 id="archive-offerings-heading">Products and services</h2>
        {company.products_services.length === 0 ? <p>No products or services are recorded.</p> : (
          <ul className="record-list">{company.products_services.map((item) => <li key={item.id}><div><strong>{item.name}</strong> <span className="tag">{OFFERING_LABELS[item.offering_type]}</span><p>{item.description}</p></div></li>)}</ul>
        )}
      </section>

      <section className="card" aria-labelledby="archive-sources-heading">
        <h2 id="archive-sources-heading">Research sources</h2>
        {company.sources.length === 0 ? <p>No research sources are recorded.</p> : (
          <ul className="record-list">{company.sources.map((item) => (
            <li key={item.id}><div>
              {item.url && safeUrl(item.url) ? <ExternalLink href={item.url}>{item.name}</ExternalLink> : <strong>{item.name}</strong>}
              <p>{item.source_type} · {item.platform ?? "Platform not recorded"} · accessed {formatDate(item.accessed_at)}</p>
              {item.publisher && <p>Publisher: {item.publisher}</p>}
              {item.evidence.map((evidence, index) => <p key={index}>{evidence.information_supported ?? "Claim not recorded"}{evidence.source_quality && <> <span className="tag">{QUALITY_LABELS[evidence.source_quality]}</span></>}</p>)}
            </div></li>
          ))}</ul>
        )}
      </section>

      <section className="card" aria-labelledby="archive-evidence-heading">
        <h2 id="archive-evidence-heading">Field evidence</h2>
        {company.field_evidence.length === 0 ? <p>No field evidence is recorded.</p> : (
          <ul className="record-list">{company.field_evidence.map((item) => (
            <li key={item.id}><div>
              <strong>{fieldLabel(item.field_name)}</strong>: {item.field_value ?? <Missing />}
              <p>Source: {sourceName(item.source_id)} · Basis: {BASIS_LABELS[item.basis]} · <StatusBadge status={item.verification_status} /></p>
              {item.evidence_notes && <p>{item.evidence_notes}</p>}
              <p>Accessed {formatDate(item.accessed_at)}{item.verified_at && ` · verified ${formatDate(item.verified_at)}`}</p>
            </div></li>
          ))}</ul>
        )}
      </section>

      <section className="card" aria-labelledby="archive-history-heading">
        <h2 id="archive-history-heading">Verification history</h2>
        {company.verification_history.length === 0 ? <p>No verification history is recorded.</p> : (
          <ul className="record-list">{company.verification_history.map((item) => (
            <li key={item.id}><div>
              <StatusBadge status={item.status} /> {formatDate(item.created_at)}{item.reviewed_by && ` · ${item.reviewed_by.display_name}`}
              {item.source_id && <p>Source: {sourceName(item.source_id)}</p>}
              {item.notes && <p>{item.notes}</p>}
            </div></li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}

/** Archive (with an explicit confirmation) or restore; both need a reason, which goes into the history. */
function LifecycleDialog({ company, action, onClose, onDone }: { company: CompanyProfile; action: "archive" | "restore"; onClose: () => void; onDone: (message: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(action === "restore");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = reason.trim().length >= 10 && confirmed && !busy;
  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setProblem(null);
    try {
      if (action === "archive") await adminApi.archiveCompany(company.id, reason.trim());
      else await adminApi.restoreCompany(company.id, reason.trim());
      await onDone(action === "archive" ? `${company.display_name} was archived` : `${company.display_name} was restored`);
    } catch (error) {
      setProblem(errorMessage(error));
      setBusy(false);
    }
  };
  return (
    <Dialog title={action === "archive" ? `Archive ${company.display_name}?` : `Restore ${company.display_name}?`} onClose={onClose} busy={busy}>
      <div className="dialog-body">
        <p>{action === "archive"
          ? "The company will be hidden from the public directory, search, industry counts and the research exports. Nothing is deleted: its records, sources, evidence and history are kept, and it can be restored."
          : "The company will appear again in the public directory, search, counts and exports."}</p>
        <div className="field">
          <label htmlFor="lifecycle-reason">Reason (at least 10 characters, kept in the history)</label>
          <textarea id="lifecycle-reason" name="reason" value={reason} maxLength={2000} disabled={busy} onChange={(event) => setReason(event.target.value)} />
        </div>
        {action === "archive" && (
          <label className="check"><input id="confirm-archive" name="confirm_archive" type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} /> <span>I confirm that {company.display_name} should be archived</span></label>
        )}
      </div>
      {problem && <div className="notice notice-error" role="alert">{problem}</div>}
      <div className="button-row dialog-actions">
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" className={`button ${action === "archive" ? "button-danger" : "button-primary"}`} disabled={!ready} onClick={() => void submit()}>
          {busy ? "Working…" : action === "archive" ? "Archive company" : "Restore company"}
        </button>
      </div>
    </Dialog>
  );
}

function SectionBody({ section, industries, options, ...shared }: SectionProps & { section: SectionKey; industries: Industry[]; options: FilterOptions }) {
  const { company, onSaved } = shared;
  switch (section) {
    case "details":
      return (
        <RecordForm
          fields={companyFields}
          initial={Object.fromEntries(companyFields.map(({ name }) => [name, company[name as keyof CompanyProfile]]))}
          mode="edit"
          submitLabel="Save details"
          confirm={{ title: "Save these changes?", body: () => <EvidenceWarning /> }}
          onSubmit={async (payload) => {
            await adminApi.updateCompany(company.id, payload);
            await onSaved("Company details updated");
          }}
        />
      );
    case "profile":
      return (
        <RecordForm
          fields={profileFields(options)}
          initial={{
            founded_year: company.founded_year,
            founded_year_basis: company.founded_year_basis,
            employee_range: company.employee_range,
            employee_range_basis: company.employee_range_basis,
            employee_count_as_stated: company.employee_count_as_stated,
            official_linkedin_url: company.linkedin_url,
            public_contact_url: company.contact_page_url,
            official_logo_url: company.logo?.url,
            official_logo_source_url: company.logo?.source_url,
            limitations: company.research_limitations,
          }}
          mode="edit"
          submitLabel="Save profile"
          validate={validateProfile}
          confirm={{ title: "Save these changes?", body: () => <EvidenceWarning /> }}
          onSubmit={async (payload) => {
            await adminApi.updateProfile(company.id, payload);
            await onSaved("Profile facts updated");
          }}
        />
      );
    case "classification":
      return (
        <>
          <ClassificationEditor company={company} industries={industries} onSaved={onSaved} />
          <h3 className="section-break">Business types</h3>
          <RecordForm
            fields={[{ name: "business_types", label: "Business types", type: "checkboxes", options: options.business_types.map(({ value }) => ({ value, label: value })) }]}
            // In vocabulary order, like the form's own values.
            initial={{ business_types: options.business_types.map(({ value }) => value).filter((value) => company.business_types.includes(value)) }}
            mode="edit"
            submitLabel="Save business types"
            confirm={{ title: "Replace the business types?" }}
            onSubmit={async (payload) => {
              await adminApi.replaceBusinessTypes(company.id, payload.business_types as string[]);
              await onSaved("Business types updated");
            }}
          />
        </>
      );
    case "locations":
      return (
        <ChildRecords<CompanyLocation>
          companyId={company.id}
          resource="locations"
          noun="location"
          items={Object.values(company.locations).flat()}
          fields={(creating) => locationFields(company, creating)}
          toInitial={(item) => ({ ...item, is_headquarters: item.is_primary_headquarters })}
          validate={validateLocation}
          evidenceCount={(item) => company.field_evidence.filter((evidence) => evidence.location_id === item.id).length}
          nameOf={(item) => `${LOCATION_LABELS[item.location_type]}, ${placeLabel(item)}`}
          onSaved={onSaved}
        >
          {(item) => (
            <>
              <strong>{placeLabel(item)}</strong> <span className="tag">{LOCATION_LABELS[item.location_type]}</span>{item.is_primary_headquarters && <span className="tag">Primary</span>}
              <p>{[item.location_name, streetLabel(item)].filter(Boolean).join(", ")}</p>
            </>
          )}
        </ChildRecords>
      );
    case "offerings":
      return (
        <ChildRecords
          companyId={company.id}
          resource="products-services"
          noun="offering"
          items={company.products_services}
          fields={(creating) => offeringFields(company, creating)}
          evidenceCount={(item) => company.field_evidence.filter((evidence) => evidence.product_service_id === item.id).length}
          nameOf={(item) => item.name}
          onSaved={onSaved}
        >
          {(item) => <><strong>{item.name}</strong> <span className="tag">{OFFERING_LABELS[item.offering_type]}</span><p>{item.description}</p></>}
        </ChildRecords>
      );
    case "contacts":
      return (
        <ChildRecords
          companyId={company.id}
          resource="contacts"
          noun="contact"
          items={company.contacts}
          fields={(creating) => contactFields(company, creating)}
          validate={validateContact}
          evidenceCount={(item) => company.field_evidence.filter((evidence) => evidence.contact_id === item.id).length}
          nameOf={(item) => item.value}
          onSaved={onSaved}
        >
          {(item) => <><strong className="break">{item.value}</strong> <span className="tag">{CONTACT_LABELS[item.contact_type]}</span><p>{item.label}</p></>}
        </ChildRecords>
      );
    case "sources":
      return <Sources {...shared} />;
    case "verification":
      return <Verification {...shared} />;
    case "evidence":
      return <Evidence {...shared} />;
  }
}

function Sources({ company, onSaved }: SectionProps) {
  const [version, setVersion] = useState(0);
  return (
    <>
      <ul className="record-list">
        {company.sources.map((source) => (
          <li key={source.id}>
            <div>
              {safeUrl(source.url) ? <ExternalLink href={source.url!}>{source.name}</ExternalLink> : <strong>{source.name}</strong>}
              {source.evidence.map((evidence, index) => <p key={index}>{evidence.information_supported}{evidence.source_quality && <> <span className="tag">{QUALITY_LABELS[evidence.source_quality]}</span></>}</p>)}
            </div>
          </li>
        ))}
      </ul>
      {company.sources.length === 0 && <p>No research sources are recorded.</p>}
      <h3 className="section-break">Add a research source</h3>
      <RecordForm
        key={version}
        fields={sourceFields}
        mode="create"
        submitLabel="Add source"
        validate={({ accessed_at: accessed, published_at: published }) => (accessed && published && String(published) > String(accessed) ? { published_at: "The source cannot be published after it was accessed" } : {}) as Record<string, string>}
        confirm={{ title: "Add this source?", body: () => <p>Sources are a permanent part of the research record. They cannot be edited or deleted from this interface.</p> }}
        onSubmit={async (payload) => {
          await adminApi.addSource(company.id, payload);
          await onSaved("Research source added");
          setVersion((value) => value + 1);
        }}
      />
    </>
  );
}

function Verification({ company, onSaved }: SectionProps) {
  const [version, setVersion] = useState(0);
  return (
    <>
      <h3>Company identity</h3>
      <p>Is this a genuine, correctly identified company? Missing profile fields do not matter here.</p>
      <p>Current identity: <IdentityBadge status={company.identity.status} />{company.identity.basis && <small className="basis">{company.identity.basis}</small>}</p>
      <RecordForm
        key={`identity-${version}`}
        fields={identityFields(company)}
        mode="create"
        submitLabel="Record identity"
        validate={(values): Record<string, string> => (values.status === "verified" && !values.source_id ? { source_id: "Choose the source that establishes the identity" } : {})}
        confirm={{
          title: "Record this identity conclusion?",
          body: (payload) => <p>The public badge changes from <strong>{IDENTITY_LABELS[company.identity.status]}</strong> to <strong>{IDENTITY_LABELS[payload.status as keyof typeof IDENTITY_LABELS]}</strong>. The change stays in the public history under your name.</p>,
        }}
        onSubmit={async (payload) => {
          await adminApi.setIdentity(company.id, payload);
          await onSaved("Company identity recorded");
          setVersion((value) => value + 1);
        }}
      />
      <h3 className="section-break">Research status</h3>
      <p>Current research status: <StatusBadge status={company.verification_status} /></p>
      {sourceOptions(company).length === 0 && <Notice tone="warning">This company has no accessed research source, so it cannot be marked Verified or Partially verified. Add a source first.</Notice>}
      <RecordForm
        key={version}
        fields={verificationFields(company)}
        mode="create"
        submitLabel="Record review"
        validate={(values): Record<string, string> => (needsSource(String(values.status)) && !values.source_id ? { source_id: "Choose the source that supports this status" } : {})}
        confirm={{
          title: "Record this review?",
          body: (payload) => <p>The company status changes from <strong>{STATUS_LABELS[company.verification_status]}</strong> to <strong>{STATUS_LABELS[payload.status as keyof typeof STATUS_LABELS]}</strong>. The review stays in the public history under your name.</p>,
        }}
        onSubmit={async (payload) => {
          await adminApi.addVerification(company.id, payload);
          await onSaved("Verification review recorded");
          setVersion((value) => value + 1);
        }}
      />
      <h3 className="section-break">History</h3>
      {company.verification_history.length === 0 && <p>No reviews have been recorded.</p>}
      <ul className="record-list">
        {company.verification_history.map((review) => (
          <li key={review.id}><div><StatusBadge status={review.status} /> {formatDate(review.created_at)}{review.reviewed_by && `, ${review.reviewed_by.display_name}`}<p>{review.notes}</p></div></li>
        ))}
      </ul>
    </>
  );
}

function Evidence({ company, onSaved }: SectionProps) {
  const [reviewing, setReviewing] = useState<FieldEvidence | null>(null);
  const source = (id: string) => company.sources.find((item) => item.id === id);
  const reviewedSource = reviewing && source(reviewing.source_id);
  return (
    <>
      <p>Compare each recorded value with its source, then set the review status. Evidence rows are created when a record is added with an evidence source.</p>
      {company.field_evidence.length === 0 ? <p>No field evidence is recorded.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Field and value</th><th>Source</th><th>Status</th><th><span className="visually-hidden">Action</span></th></tr></thead>
            <tbody>
              {company.field_evidence.map((evidence) => {
                const from = source(evidence.source_id);
                return (
                  <tr key={evidence.id}>
                    <td className="break"><strong>{fieldLabel(evidence.field_name)}</strong><br />{evidence.field_value ?? <Missing />}</td>
                    <td>{from && safeUrl(from.url) ? <ExternalLink href={from.url!}>{from.name}</ExternalLink> : from?.name ?? "Source not listed"}<small className="basis">{BASIS_LABELS[evidence.basis]}</small></td>
                    <td><StatusBadge status={evidence.verification_status} /></td>
                    <td><button type="button" className="button button-secondary" aria-label={`Review ${fieldLabel(evidence.field_name)}: ${evidence.field_value ?? "no value"}`} onClick={() => setReviewing(evidence)}>Review</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {reviewing && (
        <Dialog title={`Review ${fieldLabel(reviewing.field_name).toLowerCase()}`} onClose={() => setReviewing(null)}>
          <div className="dialog-body">
            {reviewing.verification_status === "provenance_pending" && (
              <Notice tone="warning">
                The source export marked this evidence verified but did not include administrator review provenance. It is not currently treated as verified. Review the cited source and select a status to record a new administrator decision.
              </Notice>
            )}
            <p className="break"><strong>{reviewing.field_value ?? "No value recorded"}</strong></p>
            {reviewedSource && safeUrl(reviewedSource.url) && <p>Check it against <ExternalLink href={reviewedSource.url!}>{reviewedSource.name}</ExternalLink></p>}
          </div>
          <RecordForm
            fields={evidenceReviewFields}
            initial={{
              verification_status: reviewing.verification_status === "provenance_pending" ? "pending" : reviewing.verification_status,
              evidence_notes: reviewing.evidence_notes,
            }}
            mode="replace"
            submitLabel="Save review"
            onCancel={() => setReviewing(null)}
            onSubmit={async (payload) => {
              await adminApi.reviewFieldEvidence(company.id, reviewing.id, payload);
              await onSaved("Evidence review saved");
              setReviewing(null);
            }}
          />
        </Dialog>
      )}
    </>
  );
}
