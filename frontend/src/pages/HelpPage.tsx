import { Link } from "react-router";
import { PageHeading } from "../components/ui";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const helpItems = [
  ["Finding companies", "Use Company Discovery to search names, products and descriptions. Filters, sorting and pagination are reflected in the page URL and can be bookmarked."],
  ["Reading a company profile", "Company identity, the original research verification status and field-level evidence have separate meanings. Missing fields are shown as not publicly confirmed."],
  ["Research sources", "Open the research section of a company profile to inspect source records, evidence statements and verification history."],
  ["Administrator access", "Admin accounts are created by the system operator. Self-registration, password recovery, account editing and email verification are not implemented."],
];

export function HelpPage() {
  useDocumentTitle("Help and documentation");
  return (
    <>
      <PageHeading title="Help and documentation">Guidance for the features currently available in Project Atlas.</PageHeading>
      <div className="help-list">
        {helpItems.map(([title, description]) => <article className="card" key={title}><h2>{title}</h2><p>{description}</p></article>)}
      </div>
      <p className="help-contact">For account provisioning or access support, contact your Project Atlas system operator.</p>
      <Link className="button button-secondary" to="/companies">Browse company discovery</Link>
    </>
  );
}
