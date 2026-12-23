import { ExternalLink as ExternalIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { DocumentationStatus, FieldEvidenceStatus, IdentityStatus, VerificationStatus } from "../api/types";
import { NOT_AVAILABLE, safeUrl } from "../lib/format";
import { DOCUMENTATION_SHORT, FIELD_EVIDENCE_STATUS_LABELS, IDENTITY_LABELS, STATUS_LABELS } from "../lib/vocabulary";

/** Main badge of a company: its identity only. */
export function IdentityBadge({ status }: { status: IdentityStatus }) {
  return <span className={`badge badge-${status}`}><span className="badge-dot" aria-hidden="true" />{IDENTITY_LABELS[status] ?? status}</span>;
}

/** Secondary line next to the badge: how much of the profile is documented. */
export const ProfileDocumentation = ({ status }: { status: DocumentationStatus }) => <span>Profile information: {DOCUMENTATION_SHORT[status] ?? status}</span>;

/** Status of one review or evidence row. */
export function StatusBadge({ status }: { status: VerificationStatus | FieldEvidenceStatus }) {
  const label = status === "provenance_pending" ? FIELD_EVIDENCE_STATUS_LABELS[status] : STATUS_LABELS[status];
  return <span className={`badge badge-${status}`}><span className="badge-dot" aria-hidden="true" />{label}</span>;
}

/** Official logo, or the company's initials when there is no logo or it cannot be loaded. */
export function CompanyLogo({ name, url, large }: { name: string; url: string | null | undefined; large?: boolean }) {
  const source = safeUrl(url);
  const [failed, setFailed] = useState<string | null>(null);
  const initials = name.split(/\s+/).map((word) => word.replace(/[^\p{L}\p{N}]/gu, "").charAt(0)).join("").slice(0, 2).toUpperCase();
  return (
    <span className={`logo ${large ? "logo-large" : ""}`} aria-hidden="true">
      {source && failed !== source
        ? <img src={source} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(source)} />
        : <span>{initials}</span>}
    </span>
  );
}

/** Opens in a new tab without giving the target access to this page. Unsafe URLs are shown as text. */
export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  const url = safeUrl(href);
  if (!url) return <span>{children}</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={className ?? "link"}>
      {children}
      <ExternalIcon size={13} aria-hidden="true" />
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

export const Missing = () => <span className="missing">{NOT_AVAILABLE}</span>;

/** Label and value pair inside a <dl>; a missing value is always stated. */
export function Fact({ label, children }: { label: string; children?: ReactNode }) {
  const empty = children === null || children === undefined || children === false || children === "" || (Array.isArray(children) && children.length === 0);
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>{empty ? <Missing /> : children}</dd>
    </div>
  );
}

export function PageHeading({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="button-row">{actions}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "error" | "success"; children: ReactNode }) {
  return <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : undefined}>{children}</div>;
}
