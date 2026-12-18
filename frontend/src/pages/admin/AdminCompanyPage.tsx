import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { adminApi, discoveryApi } from "../../api/atlas";
import { ApiError } from "../../api/client";
import type { CompanyLocation, CompanyProfile, FieldEvidence, FilterOptions, Industry } from "../../api/types";
import { Dialog } from "../../components/Dialog";
import { RecordForm } from "../../components/RecordForm";
import { ErrorState, LoadingState } from "../../components/states";
import { useToast } from "../../components/Toast";
import { ExternalLink, IdentityBadge, Missing, Notice, ProfileDocumentation, StatusBadge } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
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
  const company = useApi(`company:${companyId}`, (signal) => discoveryApi.company(companyId, signal));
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
        <Link className="button button-secondary" to={`/companies/${data.id}`}>View public profile</Link>
      </div>
      {company.error && <Notice tone="error">The latest data could not be loaded, so this page may be out of date. <button type="button" className="text-button" onClick={() => void reload()}>Try again</button></Notice>}
      <div className="editor">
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
      </div>
    </>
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
            <p className="break"><strong>{reviewing.field_value ?? "No value recorded"}</strong></p>
            {reviewedSource && safeUrl(reviewedSource.url) && <p>Check it against <ExternalLink href={reviewedSource.url!}>{reviewedSource.name}</ExternalLink></p>}
          </div>
          <RecordForm
            fields={evidenceReviewFields}
            initial={{ verification_status: reviewing.verification_status, evidence_notes: reviewing.evidence_notes }}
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
