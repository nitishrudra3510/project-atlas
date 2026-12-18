/** Controlled values mirrored from the CHECK constraints in migrations 003-005. */
export const VERIFICATION_STATUSES = ["verified", "partially_verified", "pending", "unverified", "rejected"] as const;
export const EMPLOYEE_RANGES = ["1-10", "11-50", "51-200", "201-500", "501-1,000", "1,001-5,000", "5,001-10,000", "10,001+"] as const;
export const BUSINESS_TYPES = [
  "B2B", "B2C", "B2B2C", "SaaS", "Marketplace", "Service-based", "Product-based", "Hybrid", "Consulting",
  "Manufacturer", "Platform business", "Retail", "Public service",
] as const;
export const LOCATION_TYPES = ["headquarters", "regional_headquarters", "operating_office", "registered_office", "other"] as const;
export const OFFERING_TYPES = ["product", "service"] as const;
export const CONTACT_TYPES = ["email", "phone"] as const;
export const SOURCE_TYPES = ["registry", "company_website", "filing", "news", "other"] as const;
export const SOURCE_QUALITIES = ["high", "medium", "limited"] as const;
export const EVIDENCE_BASES = ["official_disclosure", "registry", "third_party"] as const;
export const CLASSIFICATION_ROLES = ["primary", "secondary"] as const;

/** Is the company genuine and correctly identified? Independent of how complete its profile is (migration 006). */
export const IDENTITY_STATUSES = ["verified", "unverified", "rejected"] as const;
/** How many of the twelve profile fields are documented; derived by the view company_profile_documentation. */
export const DOCUMENTATION_STATUSES = ["fully_documented", "partially_documented", "limited_information"] as const;

/** Statuses that assert the company was checked against evidence; recording one requires a source. */
export const EVIDENCE_BACKED_STATUSES = new Set<string>(["verified", "partially_verified"]);
