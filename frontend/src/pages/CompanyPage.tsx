import { Globe2, Mail, Pencil, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import { discoveryApi } from "../api/atlas";
import { ApiError } from "../api/client";
import type { CompanyLocation, CompanyProfile, Contact, ResearchSource } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { ErrorState, LoadingState } from "../components/states";
import { CompanyLogo, ExternalLink, Fact, IdentityBadge, Missing, ProfileDocumentation, StatusBadge } from "../components/ui";
import { useApi } from "../hooks/useApi";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { countryName, formatDate, hostName, placeLabel, plural, safeUrl, streetLabel } from "../lib/format";
import { BASIS_LABELS, DOCUMENTATION_LABELS, fieldLabel, OFFERING_LABELS, QUALITY_LABELS, SOURCE_TYPE_LABELS } from "../lib/vocabulary";

export function CompanyPage() {
  const companyId = useParams().companyId!;
  const { data: company, error, reload } = useApi(`company:${companyId}`, (signal) => discoveryApi.company(companyId, signal));
  useDocumentTitle(company?.display_name ?? "Company");
  if (error) {
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return <ErrorState title={missing ? "Company not found" : "The company could not be loaded"} error={error} onRetry={missing ? undefined : () => void reload()} action={<Link className="button button-primary" to="/companies">All companies</Link>} />;
  }
  if (!company) return <LoadingState label="Loading company profile" />;
  return <Profile company={company} />;
}

function Profile({ company }: { company: CompanyProfile }) {
  const { session } = useAuth();
  const [primary, ...secondary] = company.classifications;
  return (
    <article>
      <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to="/companies">Company discovery</Link><span aria-hidden="true">/</span><span aria-current="page">{company.display_name}</span></nav>
      <header className="profile-header">
        <CompanyLogo name={company.display_name} url={company.logo?.url} large />
        <div className="profile-title">
          <h1>{company.display_name}</h1>
          <p className="company-meta">
            <IdentityBadge status={company.identity.status} />
            <ProfileDocumentation status={company.documentation.status} />
            {primary && <span><Link to={`/industries/${primary.industry.slug}`}>{primary.industry.name}</Link> / <Link to={`/companies?subcategory=${primary.subcategory.slug}`}>{primary.subcategory.name}</Link></span>}
          </p>
        </div>
        <div className="button-row">
          {safeUrl(company.website) && <ExternalLink className="button button-primary" href={company.website!}>Visit website</ExternalLink>}
          {session && <Link className="button button-secondary" to={`/admin/companies/${company.id}`}><Pencil size={15} aria-hidden="true" /> Edit</Link>}
        </div>
      </header>

      <nav className="profile-section-nav" aria-label="Company profile sections">
        <a href="#overview">Overview</a>
        <a href="#business-information">Business information</a>
        <a href="#products-services">Products &amp; services</a>
        <a href="#sources">Sources</a>
        <a href="#evidence">Evidence</a>
        <a href="#verification">Verification history</a>
      </nav>

      <div className="profile-grid">
        <div className="profile-main">
          <Section id="overview" title="Overview">
            <p className="lead">{company.detailed_description ?? company.description ?? <Missing />}</p>
            {company.description && company.detailed_description && company.detailed_description !== company.description && <p>{company.description}</p>}
            {company.alternative_names.length > 0 && <p><strong>Also known as:</strong> {company.alternative_names.join(", ")}</p>}
            {company.mission_vision && <><h3>Mission or vision</h3><p>{company.mission_vision}</p></>}
            {company.main_business_activities.length > 0 && <><h3>Main business activities</h3><ul className="plain-list">{company.main_business_activities.map((item) => <li key={item}>{item}</li>)}</ul></>}
            {company.target_customers.length > 0 && <><h3>Target customers</h3><ul className="plain-list">{company.target_customers.map((item) => <li key={item}>{item}</li>)}</ul></>}
            {company.specializations.length > 0 && <><h3>Specializations</h3><ul className="plain-list">{company.specializations.map((item) => <li key={item}>{item}</li>)}</ul></>}
          </Section>

          <div id="profile-completeness">
            <MissingInformation documentation={company.documentation} />
          </div>

          <Section id="products-services" title="Products and services">
            {company.products_services.length === 0 ? <Missing /> : (
              <ul className="plain-list">
                {company.products_services.map((item) => (
                  <li key={item.id}><h3>{item.name} <span className="tag">{OFFERING_LABELS[item.offering_type]}</span></h3>{item.description && <p>{item.description}</p>}</li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Locations">
            <LocationGroup title="Headquarters" items={company.locations.headquarters} />
            <LocationGroup title="Regional headquarters" items={company.locations.regional_headquarters} />
            <LocationGroup title="Operating offices" items={company.locations.operating_offices} />
            <LocationGroup title="Registered offices" items={company.locations.registered_offices} note="The legal address on record; the company may not operate there." />
            {company.locations.other.length > 0 && <LocationGroup title="Other locations" items={company.locations.other} />}
          </Section>
        </div>

        <aside className="profile-side" aria-label="Key facts and contact">
          <Section id="business-information" title="Business information">
            <dl className="facts">
              <Fact label="Legal name">{company.legal_name}</Fact>
              {company.registration_number && <Fact label="Registration">{company.registration_number}{company.registration_country_code && ` (${countryName(company.registration_country_code)})`}</Fact>}
              <Fact label="Founded">{company.founded_year && <>{company.founded_year}<Basis text={company.founded_year_basis} /></>}</Fact>
              <Fact label="Company size">{company.employee_range && <>{company.employee_range} employees<Basis text={company.employee_range_basis} /></>}</Fact>
              {company.employee_count_as_stated && <Fact label="Headcount as stated by the source">{company.employee_count_as_stated}</Fact>}
              {company.ownership_type && <Fact label="Ownership or organization type">{company.ownership_type}</Fact>}
              {company.parent_company && <Fact label="Parent company"><Link to={`/companies/${company.parent_company.id}`}>{company.parent_company.display_name}</Link></Fact>}
              <Fact label="Business type">{company.business_types.join(", ")}</Fact>
              {secondary.length > 0 && (
                <Fact label="Also classified under">
                  <ul className="plain-list compact">{secondary.map((item) => <li key={item.subcategory.id}><Link to={`/companies?subcategory=${item.subcategory.slug}`}>{item.industry.name} / {item.subcategory.name}</Link></li>)}</ul>
                </Fact>
              )}
            </dl>
          </Section>

          <Section title="Contact and online">
            <dl className="facts">
              <Fact label="Website">{company.website && <ExternalLink href={company.website}>{hostName(company.website)}</ExternalLink>}</Fact>
              <Fact label="LinkedIn">{company.linkedin_url && <ExternalLink href={company.linkedin_url}>Official LinkedIn page</ExternalLink>}</Fact>
              <Fact label="Contact page">{company.contact_page_url && <ExternalLink href={company.contact_page_url}>Official contact page</ExternalLink>}</Fact>
              <Fact label="Careers">{company.careers_page_url && <ExternalLink href={company.careers_page_url}>Official careers page</ExternalLink>}</Fact>
              <Fact label="Product website">{company.product_website_url && <ExternalLink href={company.product_website_url}>Official product website</ExternalLink>}</Fact>
              {Object.entries(company.official_social_profiles).map(([name, url]) => (
                <Fact key={name} label={name}>{safeUrl(url) && <ExternalLink href={url}>Official profile</ExternalLink>}</Fact>
              ))}
              <ContactFact label="Business e-mail" type="email" company={company} />
              <ContactFact label="Business phone" type="phone" company={company} />
            </dl>
          </Section>
        </aside>
      </div>

      <Research company={company} />
    </article>
  );
}

/** Never hides a gap: every undocumented profile field is named. */
function MissingInformation({ documentation }: { documentation: CompanyProfile["documentation"] }) {
  const { status, documented_fields: documented, total_fields: total, missing_fields: missing } = documentation;
  return (
    <Section title="Profile information">
      <p><strong>{DOCUMENTATION_LABELS[status]}</strong>: {documented} of {total} profile fields are documented. This does not affect the company's identity status.</p>
      {missing.length > 0 && (
        <ul className="missing-list" aria-label="Missing information">
          {missing.map((field) => <li key={field}>{fieldLabel(field)}: <span className="missing">Not publicly confirmed</span></li>)}
        </ul>
      )}
    </Section>
  );
}

const Section = ({ title, children, id }: { title: string; children: ReactNode; id?: string }) => <section id={id} className="card"><h2>{title}</h2>{children}</section>;
const Basis = ({ text }: { text: string | null }) => (text ? <small className="basis">{text}</small> : null);

function LocationGroup({ title, items, note }: { title: string; items: CompanyLocation[]; note?: string }) {
  return (
    <div className="location-group">
      <h3>{title}</h3>
      {items.length === 0 ? <span className="missing">None recorded</span> : (
        <ul className="location-list">
          {items.map((item) => {
            // The name is shown only when it says more than the group heading.
            const name = item.location_name && item.location_name.toLowerCase() !== title.toLowerCase().replace(/s$/, "") && item.location_name.toLowerCase() !== title.toLowerCase() ? item.location_name : null;
            return (
              <li key={item.id}>
                <strong>{placeLabel(item)}</strong>
                {item.is_primary_headquarters && items.length > 1 && <span className="tag">Primary</span>}
                {name && <span>{name}</span>}
                {streetLabel(item) && <span>{streetLabel(item)}</span>}
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 0 && note && <small>{note}</small>}
    </div>
  );
}

function ContactFact({ label, type, company }: { label: string; type: Contact["contact_type"]; company: CompanyProfile }) {
  const contacts = company.contacts.filter((contact) => contact.contact_type === type);
  const locations = Object.values(company.locations).flat() as CompanyLocation[];
  const Icon = type === "email" ? Mail : Phone;
  return (
    <Fact label={label}>
      {contacts.length > 0 && (
        <ul className="plain-list compact">
          {contacts.map((contact) => {
            const place = locations.find((item) => item.id === contact.location_id);
            return (
              <li key={contact.id}>
                <a className="link" href={type === "email" ? `mailto:${encodeURI(contact.value)}` : `tel:${contact.value.replace(/[^\d+]/g, "")}`}><Icon size={14} aria-hidden="true" />{contact.value}</a>
                <small className="basis">{contact.label}{place && `, ${placeLabel(place)}`}</small>
              </li>
            );
          })}
        </ul>
      )}
    </Fact>
  );
}

/** The evidence row holds the plain calendar date; the source row holds a timestamp. */
const accessed = (source: ResearchSource) => source.evidence[0]?.accessed_at ?? source.accessed_at;

function Research({ company }: { company: CompanyProfile }) {
  const sourceName = new Map(company.sources.map((source) => [source.id, source.name]));
  return (
    <section className="card" aria-labelledby="research-heading">
      <h2 id="research-heading">Research and verification</h2>
      <p><strong>Company identity:</strong> {company.identity.basis ?? "No identity review has been recorded for this company."}{company.identity.checked_at && ` Checked ${formatDate(company.identity.checked_at)}.`}</p>
      <p className="company-meta">Original research status, kept for audit: <StatusBadge status={company.verification_status} /></p>
      {company.research_limitations && (
        <div className="notice notice-info"><strong>What the research could not establish</strong><p>{company.research_limitations}</p></div>
      )}

      <div id="sources" className="profile-research-section">
        <h3>{plural(company.sources.length, "research source")}</h3>
        {company.sources.length === 0 ? <Missing /> : (
          <ul className="plain-list source-list">
            {company.sources.map((source) => (
              <li key={source.id}>
                <h4>{safeUrl(source.url) ? <ExternalLink href={source.url!}>{source.name}</ExternalLink> : source.name}</h4>
                <p className="company-meta">
                  {[source.platform ?? SOURCE_TYPE_LABELS[source.source_type], source.publisher, source.published_at && `published ${formatDate(source.published_at)}`, accessed(source) && `accessed ${formatDate(accessed(source))}`].filter(Boolean).join(" · ")}
                </p>
                {source.evidence.map((evidence, index) => (
                  <p key={index}>{evidence.information_supported}{evidence.source_quality && <> <span className="tag">{QUALITY_LABELS[evidence.source_quality]}</span></>}</p>
                ))}
              </li>
            ))}
          </ul>
        )}
      </div>

      <details id="evidence">
        <summary>Field-level evidence ({company.field_evidence.length})</summary>
        {company.field_evidence.length === 0 ? <p><Missing /></p> : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Field-level evidence">
            <table>
              <thead><tr><th>Field</th><th>Recorded value</th><th>Basis</th><th>Source</th><th>Review status</th></tr></thead>
              <tbody>
                {company.field_evidence.map((evidence) => (
                  <tr key={evidence.id}>
                    <td>{fieldLabel(evidence.field_name)}</td>
                    <td className="break">{evidence.field_value ?? <Missing />}{evidence.evidence_notes && <small className="basis">{evidence.evidence_notes}</small>}</td>
                    <td>{BASIS_LABELS[evidence.basis]}</td>
                    <td>{sourceName.get(evidence.source_id) ?? "Source not listed"}</td>
                    <td><StatusBadge status={evidence.verification_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>

      <details id="verification">
        <summary>Verification history ({company.verification_history.length})</summary>
        {company.verification_history.length === 0 ? <p>No reviews have been recorded.</p> : (
          <ul className="plain-list">
            {company.verification_history.map((review) => (
              <li key={review.id}>
                <p className="company-meta"><StatusBadge status={review.status} /><span>{formatDate(review.created_at)}{review.reviewed_by && `, reviewed by ${review.reviewed_by.display_name}`}</span></p>
                {review.notes && <p>{review.notes}</p>}
                {review.source_id && sourceName.has(review.source_id) && <p className="company-meta">Source: {sourceName.get(review.source_id)}</p>}
              </li>
            ))}
          </ul>
        )}
      </details>
      <p className="company-meta"><Globe2 size={14} aria-hidden="true" /> Record last updated {formatDate(company.updated_at)}</p>
    </section>
  );
}
