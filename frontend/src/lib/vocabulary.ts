import type { ContactType, DocumentationStatus, EvidenceBasis, FieldEvidenceStatus, IdentityStatus, LocationType, OfferingType, SourceQuality, SourceType, VerificationStatus } from "../api/types";
import { humanize } from "./format";

/** Display labels for the controlled values of the API. */
export const STATUS_LABELS: Record<VerificationStatus, string> = {
  verified: "Verified",
  partially_verified: "Partially verified",
  pending: "Pending review",
  unverified: "Unverified",
  rejected: "Rejected",
};
export const FIELD_EVIDENCE_STATUS_LABELS: Record<FieldEvidenceStatus, string> = {
  ...STATUS_LABELS,
  provenance_pending: "Provenance pending — not verified",
};

/** Is this a genuine, correctly identified company? Says nothing about how complete the profile is. */
export const IDENTITY_LABELS: Record<IdentityStatus, string> = {
  verified: "Verified Company",
  unverified: "Identity Not Verified",
  rejected: "Identity Rejected",
};

/** How much of the profile is documented with evidence. */
export const DOCUMENTATION_LABELS: Record<DocumentationStatus, string> = {
  fully_documented: "Profile Fully Documented",
  partially_documented: "Profile Partially Documented",
  limited_information: "Limited Public Information",
};
export const DOCUMENTATION_SHORT: Record<DocumentationStatus, string> = {
  fully_documented: "Fully documented",
  partially_documented: "Partially documented",
  limited_information: "Limited public information",
};

export const LOCATION_LABELS: Record<LocationType, string> = {
  headquarters: "Headquarters",
  regional_headquarters: "Regional headquarters",
  operating_office: "Operating office",
  registered_office: "Registered office",
  other: "Other location",
};

export const OFFERING_LABELS: Record<OfferingType, string> = { product: "Product", service: "Service" };
export const CONTACT_LABELS: Record<ContactType, string> = { email: "E-mail", phone: "Phone" };

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  registry: "Registry",
  company_website: "Company website",
  filing: "Filing",
  news: "News",
  other: "Other",
};

export const QUALITY_LABELS: Record<SourceQuality, string> = { high: "High quality", medium: "Medium quality", limited: "Limited quality" };

export const BASIS_LABELS: Record<EvidenceBasis, string> = {
  official_disclosure: "Official disclosure",
  registry: "Registry",
  third_party: "Third party",
};

/** The API accepts these statuses only together with a source. */
export const needsSource = (status: string) => status === "verified" || status === "partially_verified";

export const toOptions = <T extends string>(labels: Record<T, string>) =>
  (Object.entries(labels) as [T, string][]).map(([value, label]) => ({ value, label }));

const FIELD_LABELS: Record<string, string> = {
  display_name: "Company name",
  product_service: "Product or service",
  official_linkedin_url: "LinkedIn profile",
  official_logo_url: "Logo",
  public_contact_url: "Contact page",
  employee_range: "Company size",
  products_services: "Products and services",
  public_email: "Business e-mail",
  public_phone: "Business phone",
};
export const fieldLabel = (name: string) => FIELD_LABELS[name] ?? humanize(name);
