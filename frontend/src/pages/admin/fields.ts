import type { CompanyProfile, FilterOptions, Industry } from "../../api/types";
import type { FieldDef, FieldOption, FormErrors, FormValues } from "../../lib/forms";
import { placeLabel } from "../../lib/format";
import { CONTACT_LABELS, LOCATION_LABELS, OFFERING_LABELS, IDENTITY_LABELS, QUALITY_LABELS, SOURCE_TYPE_LABELS, STATUS_LABELS, toOptions } from "../../lib/vocabulary";

/** Field definitions for the admin forms. Limits and rules match the API's request validation. */

export const companyFields: FieldDef[] = [
  { name: "display_name", label: "Company name", type: "text", required: true, maxLength: 200, help: "The public name. Two companies cannot share a name within one registration country." },
  { name: "legal_name", label: "Legal name", type: "text", maxLength: 300, help: "Only as confirmed by a registry or filing." },
  { name: "website", label: "Website", type: "url", maxLength: 2048, placeholder: "https://" },
  { name: "registration_number", label: "Registration number", type: "text", maxLength: 100 },
  { name: "registration_country_code", label: "Registration country code", type: "country", placeholder: "GB" },
  { name: "description", label: "Description", type: "textarea", maxLength: 5000 },
];

const basisRule = (value: string) =>
  /^(Official disclosure|Registry|Third-party)( *[:;(].*)?$/s.test(value) ? null : "Start with “Official disclosure”, “Registry” or “Third-party”, optionally followed by a colon and details";
const basisHelp = "Where the fact comes from: “Official disclosure”, “Registry” or “Third-party”, for example “Official disclosure: About page”.";

export const profileFields = (options: FilterOptions): FieldDef[] => [
  { name: "founded_year", label: "Founded year", type: "number", min: 1000, max: new Date().getUTCFullYear() },
  { name: "founded_year_basis", label: "Basis for founded year", type: "text", maxLength: 500, help: basisHelp, validate: basisRule },
  { name: "employee_range", label: "Company size", type: "select", options: options.employee_ranges.map(({ value }) => ({ value, label: `${value} employees` })) },
  { name: "employee_range_basis", label: "Basis for company size", type: "text", maxLength: 500, help: basisHelp, validate: basisRule },
  { name: "employee_count_as_stated", label: "Headcount as stated by the source", type: "text", maxLength: 500, wide: true },
  { name: "official_linkedin_url", label: "LinkedIn page", type: "url", placeholder: "https://www.linkedin.com/company/name", validate: (value) => (/^https:\/\/www\.linkedin\.com\/(company|school)\/[^/?#\s]+$/.test(value) ? null : "Use the form https://www.linkedin.com/company/name") },
  { name: "public_contact_url", label: "Contact page", type: "url", maxLength: 2048, placeholder: "https://" },
  { name: "official_logo_url", label: "Logo image address", type: "url", maxLength: 2048, placeholder: "https://" },
  { name: "official_logo_source_url", label: "Page the logo was found on", type: "url", maxLength: 2048, placeholder: "https://" },
  { name: "limitations", label: "Research limitations", type: "textarea", maxLength: 5000, help: "What could not be established. Shown on the public profile." },
];

const filled = (value: unknown) => typeof value === "string" && value.trim() !== "";

export function validateProfile(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  if (filled(values.founded_year) && !filled(values.founded_year_basis)) errors.founded_year_basis = "State the basis for the founded year";
  if (filled(values.employee_range)) {
    if (!filled(values.employee_range_basis)) errors.employee_range_basis = "State the basis for the company size";
    if (!filled(values.employee_count_as_stated)) errors.employee_count_as_stated = "Give the headcount as the source states it";
  }
  if (filled(values.official_logo_url) && !filled(values.official_logo_source_url)) errors.official_logo_source_url = "Give the page the logo was found on";
  return errors;
}

/** One choice per subcategory, so an industry can never be paired with another industry's subcategory. */
export const classificationOptions = (industries: Industry[]): FieldOption[] =>
  industries.flatMap((industry) => industry.subcategories.map((sub) => ({ value: sub.id, label: sub.name, group: industry.name })));

export const industryOf = (industries: Industry[], subcategoryId: string) =>
  industries.find((industry) => industry.subcategories.some((sub) => sub.id === subcategoryId));

/** Sources that the API accepts as evidence: linked to this company and actually accessed. */
export const sourceOptions = (company: CompanyProfile): FieldOption[] =>
  company.sources
    .filter((source) => source.evidence.some((evidence) => evidence.access_status === "accessed"))
    .map((source) => ({ value: source.id, label: source.name, group: source.platform ?? SOURCE_TYPE_LABELS[source.source_type] }));

/** Offered on new child records only; the API links evidence when the record is created. */
const evidenceField = (company: CompanyProfile): FieldDef => ({
  name: "source_id", label: "Evidence source", type: "select", options: sourceOptions(company), wide: true,
  help: "Links the new record to a source of this company as pending evidence. A record with evidence cannot be deleted later.",
});

export const locationFields = (company: CompanyProfile, creating: boolean): FieldDef[] => [
  { name: "location_type", label: "Location type", type: "select", required: true, options: toOptions(LOCATION_LABELS) },
  { name: "country_code", label: "Country code", type: "country", required: true, placeholder: "GB" },
  { name: "location_name", label: "Location name", type: "text", maxLength: 300 },
  { name: "address_line_1", label: "Address line 1", type: "text", maxLength: 300 },
  { name: "address_line_2", label: "Address line 2", type: "text", maxLength: 300 },
  { name: "locality", label: "City", type: "text", maxLength: 200 },
  { name: "region", label: "Region or state", type: "text", maxLength: 200 },
  { name: "postal_code", label: "Postal code", type: "text", maxLength: 40 },
  { name: "is_headquarters", label: "This is the primary headquarters", type: "checkbox", help: "A company has at most one primary headquarters. Record further headquarters without this mark." },
  ...(creating ? [evidenceField(company)] : []),
];

export const validateLocation = (values: FormValues): FormErrors =>
  values.is_headquarters === true && values.location_type !== "headquarters"
    ? { is_headquarters: "The primary headquarters must have the location type “Headquarters”" }
    : {};

export const offeringFields = (company: CompanyProfile, creating: boolean): FieldDef[] => [
  { name: "name", label: "Name", type: "text", required: true, maxLength: 300 },
  { name: "offering_type", label: "Type", type: "select", required: true, options: toOptions(OFFERING_LABELS) },
  { name: "description", label: "Description", type: "textarea", maxLength: 2000 },
  ...(creating ? [evidenceField(company)] : []),
];

export const contactFields = (company: CompanyProfile, creating: boolean): FieldDef[] => [
  { name: "contact_type", label: "Contact type", type: "select", required: true, options: toOptions(CONTACT_LABELS) },
  { name: "value", label: "E-mail address or phone number", type: "text", required: true, maxLength: 320, help: "Public business contacts only, not personal details." },
  { name: "label", label: "Label", type: "text", required: true, maxLength: 200, placeholder: "For example General enquiries" },
  { name: "location_id", label: "Location", type: "select", options: Object.values(company.locations).flat().map((item) => ({ value: item.id, label: [item.location_name, placeLabel(item)].filter(Boolean).join(", ") })) },
  ...(creating ? [evidenceField(company)] : []),
];

export function validateContact(values: FormValues): FormErrors {
  const value = String(values.value).trim();
  if (!value) return {};
  if (values.contact_type === "email" && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(value)) return { value: "Enter a valid e-mail address" };
  if (values.contact_type === "phone" && !/^[0-9+()./ -]{7,30}$/.test(value)) return { value: "Enter a phone number of 7 to 30 digits, spaces and + ( ) . / -" };
  return {};
}

export const sourceFields: FieldDef[] = [
  { name: "name", label: "Source name", type: "text", required: true, maxLength: 300, placeholder: "For example About page" },
  { name: "url", label: "Source address", type: "url", required: true, maxLength: 2048, placeholder: "https://" },
  { name: "source_type", label: "Source type", type: "select", required: true, options: toOptions(SOURCE_TYPE_LABELS) },
  { name: "platform", label: "Platform", type: "text", required: true, maxLength: 200, placeholder: "For example Official company website" },
  { name: "publisher", label: "Publisher", type: "text", maxLength: 300 },
  { name: "source_quality", label: "Source quality", type: "select", required: true, options: toOptions(QUALITY_LABELS) },
  { name: "accessed_at", label: "Date accessed", type: "date", required: true },
  { name: "published_at", label: "Date published", type: "date" },
  { name: "information_supported", label: "What the source supports", type: "textarea", required: true, maxLength: 5000 },
  { name: "evidence_notes", label: "Notes", type: "textarea", maxLength: 5000 },
];

export const identityFields = (company: CompanyProfile): FieldDef[] => [
  { name: "status", label: "Identity", type: "select", required: true, options: toOptions(IDENTITY_LABELS) },
  { name: "source_id", label: "Identity source", type: "select", options: sourceOptions(company), help: "Required for Verified Company." },
  { name: "basis", label: "Identity basis", type: "textarea", required: true, maxLength: 2000, help: "How the identity was established. Shown publicly.", validate: (value) => (value.length < 10 ? "Explain the conclusion in at least 10 characters" : null) },
];

export const verificationFields = (company: CompanyProfile): FieldDef[] => [
  { name: "status", label: "New status", type: "select", required: true, options: toOptions(STATUS_LABELS) },
  { name: "source_id", label: "Supporting source", type: "select", options: sourceOptions(company), help: "Required for Verified and Partially verified." },
  { name: "notes", label: "Review notes", type: "textarea", required: true, maxLength: 5000, help: "At least 10 characters. Shown in the public verification history.", validate: (value) => (value.length < 10 ? "Explain the review in at least 10 characters" : null) },
];

export const evidenceReviewFields: FieldDef[] = [
  { name: "verification_status", label: "Review status", type: "select", required: true, options: toOptions(STATUS_LABELS) },
  { name: "evidence_notes", label: "Notes", type: "textarea", maxLength: 5000 },
];

