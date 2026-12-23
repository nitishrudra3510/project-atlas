/** Types for the REST API documented in docs/api/api-reference.md. */

export type VerificationStatus = "verified" | "partially_verified" | "pending" | "unverified" | "rejected";
export type FieldEvidenceStatus = VerificationStatus | "provenance_pending";
export type IdentityStatus = "verified" | "unverified" | "rejected";
export type DocumentationStatus = "fully_documented" | "partially_documented" | "limited_information";
export type LocationType = "headquarters" | "regional_headquarters" | "operating_office" | "registered_office" | "other";
export type OfferingType = "product" | "service";
export type ContactType = "email" | "phone";
export type SourceType = "registry" | "company_website" | "filing" | "news" | "other";
export type SourceQuality = "high" | "medium" | "limited";
export type EvidenceBasis = "official_disclosure" | "registry" | "third_party";
export type ClassificationRole = "primary" | "secondary";

export interface TaxonomyRef {
  id: string;
  name: string;
  slug: string;
}

export interface CompanySummary {
  id: string;
  display_name: string;
  legal_name: string | null;
  website: string | null;
  description: string | null;
  logo_url: string | null;
  identity_status: IdentityStatus;
  documentation_status: DocumentationStatus;
  missing_fields: string[];
  verification_status: VerificationStatus;
  /** Set only for archived companies, which only the admin list returns. */
  archived_at?: string | null;
  founded_year: number | null;
  employee_range: string | null;
  industry: TaxonomyRef | null;
  subcategory: TaxonomyRef | null;
  headquarters: { location_name: string | null; locality: string | null; region: string | null; country_code: string } | null;
  countries: string[];
  business_types: string[];
}

export interface Pagination {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface CompanyPage {
  data: CompanySummary[];
  pagination: Pagination;
}

export interface Classification {
  role: ClassificationRole;
  industry: TaxonomyRef;
  subcategory: TaxonomyRef;
  evidence_source_id: string | null;
}

export interface Offering {
  id: string;
  name: string;
  description: string | null;
  offering_type: OfferingType;
}

export interface Contact {
  id: string;
  contact_type: ContactType;
  value: string;
  label: string;
  location_id: string | null;
}

export interface CompanyLocation {
  id: string;
  location_type: LocationType;
  is_primary_headquarters: boolean;
  location_name: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  locality: string | null;
  region: string | null;
  postal_code: string | null;
  country_code: string;
}

export interface CompanyLocations {
  headquarters: CompanyLocation[];
  regional_headquarters: CompanyLocation[];
  operating_offices: CompanyLocation[];
  registered_offices: CompanyLocation[];
  other: CompanyLocation[];
}

export interface ResearchSource {
  id: string;
  name: string;
  source_type: SourceType;
  platform: string | null;
  url: string | null;
  publisher: string | null;
  published_at: string | null;
  accessed_at: string | null;
  evidence: {
    information_supported: string | null;
    source_quality: SourceQuality | null;
    access_status: string;
    accessed_at: string | null;
  }[];
}

export interface FieldEvidence {
  id: string;
  field_name: string;
  field_value: string | null;
  source_id: string;
  location_id: string | null;
  product_service_id: string | null;
  contact_id: string | null;
  basis: EvidenceBasis;
  evidence_notes: string | null;
  verification_status: FieldEvidenceStatus;
  accessed_at: string | null;
  verified_at: string | null;
}

export interface VerificationReview {
  id: string;
  status: VerificationStatus;
  source_id: string | null;
  notes: string | null;
  verified_at: string | null;
  created_at: string;
  reviewed_by: { id: string; display_name: string } | null;
}

export interface CompanyProfile {
  id: string;
  display_name: string;
  legal_name: string | null;
  alternative_names: string[];
  website: string | null;
  description: string | null;
  detailed_description: string | null;
  mission_vision: string | null;
  main_business_activities: string[];
  target_customers: string[];
  specializations: string[];
  ownership_type: string | null;
  careers_page_url: string | null;
  product_website_url: string | null;
  official_social_profiles: Record<string, string>;
  parent_company: { id: string; display_name: string } | null;
  registration_number: string | null;
  registration_country_code: string | null;
  logo: { url: string; source_url: string | null } | null;
  linkedin_url: string | null;
  contact_page_url: string | null;
  founded_year: number | null;
  founded_year_basis: string | null;
  employee_range: string | null;
  employee_range_basis: string | null;
  employee_count_as_stated: string | null;
  identity: { status: IdentityStatus; basis: string | null; checked_at: string | null };
  documentation: { status: DocumentationStatus; documented_fields: number; total_fields: number; missing_fields: string[] };
  /** Original research conclusion, kept for audit. */
  verification_status: VerificationStatus;
  /** Archive details; null for active companies. Archived companies are returned by the admin API only. */
  archive?: { archived_at: string; archived_by: { id: string; display_name: string } | null; reason: string } | null;
  research_limitations: string | null;
  classifications: Classification[];
  products_services: Offering[];
  business_types: string[];
  contacts: Contact[];
  locations: CompanyLocations;
  sources: ResearchSource[];
  field_evidence: FieldEvidence[];
  verification_history: VerificationReview[];
  created_at: string;
  updated_at: string;
}

export interface Subcategory extends TaxonomyRef {
  description: string | null;
  company_count: number;
}

export interface Industry extends TaxonomyRef {
  description: string | null;
  company_count: number;
  subcategories: Subcategory[];
}

export interface FilterOption<T extends string = string> {
  value: T;
  company_count: number;
}

export interface FilterOptions {
  countries: FilterOption[];
  business_types: FilterOption[];
  employee_ranges: FilterOption[];
  identity_statuses: FilterOption<IdentityStatus>[];
  documentation_statuses: FilterOption<DocumentationStatus>[];
  verification_statuses: FilterOption<VerificationStatus>[];
  founded_year: { min: number | null; max: number | null };
}

export interface AdminUser {
  id: string;
  email: string;
  display_name: string;
}

export interface LoginResult {
  token_type: "Bearer";
  access_token: string;
  expires_at: string;
  admin: AdminUser;
}

/** JSON body of an admin write. Shapes are validated by the API; forms build them from field definitions. */
export type WriteBody = Record<string, unknown>;
