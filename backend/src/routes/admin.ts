import { Router } from "express";
import type { Response } from "express";
import { pipeline } from "node:stream/promises";
import type { PoolClient } from "pg";
import { z } from "zod";
import multer from "multer";
import { pool } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";
import {
  BUSINESS_TYPES,
  CLASSIFICATION_ROLES,
  CONTACT_TYPES,
  EMPLOYEE_RANGES,
  EVIDENCE_BACKED_STATUSES,
  LOCATION_TYPES,
  OFFERING_TYPES,
  SOURCE_QUALITIES,
  SOURCE_TYPES,
  IDENTITY_STATUSES,
  VERIFICATION_STATUSES,
} from "../domain/vocabulary.js";
import { AppError } from "../errors/app-error.js";
import { requireAdmin } from "../middleware/authenticate.js";
import { logger } from "../logger.js";
import { getCompanyProfile, getCompanyProfiles } from "../services/company-profile.js";
import { ARCHIVE_SCOPES, companyListFilterSchema, companyListQuerySchema, findCompanyIds, listCompanies } from "../services/company-discovery.js";
import { createHash } from "node:crypto";
import { uuidV5 } from "../db/research-import.js";
import {
  createCompaniesCsv,
  createCompaniesJson,
  createCompaniesXlsx,
  createCompanyPdf,
  createCompleteDatasetZip,
  DEFAULT_EXPORT_SECTIONS,
  exportFileName,
  csvCell,
  type ExportSections,
} from "../services/company-export.js";
import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  detectImportMapping,
  parseImportFile,
  sanitizeImportFilename,
  type ParsedImportFile,
} from "../services/company-import-file.js";

// ---------------------------------------------------------------------------------------------
// Validation building blocks
// ---------------------------------------------------------------------------------------------

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
  } catch {
    return false;
  }
};
/** Optional nullable text: blank strings become null. */
const optionalText = (max: number) =>
  z.string().trim().max(max).transform((value) => (value === "" ? null : value)).nullable().optional();
const requiredText = (max: number) => z.string().trim().min(1).max(max);
const httpUrl = z.string().trim().max(2048).refine(isHttpUrl, "Must be an absolute http(s) URL");
const optionalUrl = httpUrl.nullable().optional();
const countryCode = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Must be an ISO 3166-1 alpha-2 code");
const uuid = z.uuid();
const basisText = z
  .string()
  .trim()
  .max(500)
  .regex(/^(Official disclosure|Registry|Third-party)( *[:;(].*)?$/s, "Must start with 'Official disclosure', 'Registry' or 'Third-party'")
  .nullable()
  .optional();
const currentYear = () => new Date().getUTCFullYear();

const companyFields = {
  display_name: requiredText(200),
  legal_name: optionalText(300),
  website: optionalUrl,
  description: optionalText(5000),
  registration_number: optionalText(100),
  registration_country_code: countryCode.nullable().optional(),
  alternative_names: z.array(z.string().trim().min(1).max(300)).max(50).optional(),
  parent_company_id: uuid.nullable().optional(),
};

const profileSchema = z
  .object({
    founded_year: z.number().int().min(1000).refine((year) => year <= currentYear(), "Cannot be in the future").nullable().optional(),
    founded_year_basis: basisText,
    employee_range: z.enum(EMPLOYEE_RANGES).nullable().optional(),
    employee_range_basis: basisText,
    employee_count_as_stated: optionalText(500),
    official_linkedin_url: z
      .string()
      .trim()
      .regex(/^https:\/\/www\.linkedin\.com\/(company|school)\/[^/?#\s]+$/, "Must be https://www.linkedin.com/company/<name> or /school/<name>")
      .nullable()
      .optional(),
    official_logo_url: optionalUrl,
    official_logo_source_url: optionalUrl,
    public_contact_url: optionalUrl,
    limitations: optionalText(5000),
    detailed_description: optionalText(10000),
    mission_vision: optionalText(5000),
    main_business_activities: z.array(z.string().trim().min(1).max(500)).max(100).optional(),
    target_customers: z.array(z.string().trim().min(1).max(500)).max(100).optional(),
    specializations: z.array(z.string().trim().min(1).max(500)).max(100).optional(),
    ownership_type: optionalText(300),
    careers_page_url: optionalUrl,
    product_website_url: optionalUrl,
    official_social_profiles: z
      .record(
        z.string().trim().min(1).max(100),
        z.string().trim().max(2048).refine((value) => isHttpUrl(value), "Must be an absolute http(s) URL"),
      )
      .optional(),
  })
  .strict();
const PROFILE_COLUMNS = Object.keys(profileSchema.shape);

const classificationSchema = z
  .object({
    industry_id: uuid,
    subcategory_id: uuid,
    role: z.enum(CLASSIFICATION_ROLES),
    evidence_source_id: uuid.nullable().optional(),
    evidence_source_key: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
const classificationsSchema = z
  .array(classificationSchema)
  .min(1)
  .max(20)
  .refine((items) => items.filter((item) => item.role === "primary").length === 1, "Exactly one classification must be primary")
  .refine((items) => new Set(items.map((item) => item.subcategory_id)).size === items.length, "Each subcategory may appear only once");
const businessTypesSchema = z
  .array(z.enum(BUSINESS_TYPES))
  .max(BUSINESS_TYPES.length)
  .refine((items) => new Set(items).size === items.length, "Business types must be unique");

const updateCompanySchema = z
  .object(companyFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field to update");

const locationFields = {
  location_name: optionalText(300),
  address_line_1: optionalText(300),
  address_line_2: optionalText(300),
  locality: optionalText(200),
  region: optionalText(200),
  postal_code: optionalText(40),
  country_code: countryCode,
  location_type: z.enum(LOCATION_TYPES),
  is_headquarters: z.boolean().optional(),
};
const primaryHeadquartersRule = (body: { is_headquarters?: boolean; location_type?: string }) =>
  !body.is_headquarters || body.location_type === undefined || body.location_type === "headquarters";
const createLocationSchema = z
  .object({ ...locationFields, source_id: uuid.optional() })
  .strict()
  .refine(primaryHeadquartersRule, { message: "A primary headquarters must have location_type 'headquarters'", path: ["is_headquarters"] });
const updateLocationSchema = z
  .object(locationFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field to update")
  .refine(primaryHeadquartersRule, { message: "A primary headquarters must have location_type 'headquarters'", path: ["is_headquarters"] });

const offeringFields = { name: requiredText(300), description: optionalText(2000), offering_type: z.enum(OFFERING_TYPES) };
const createOfferingSchema = z.object({ ...offeringFields, source_id: uuid.optional() }).strict();
const updateOfferingSchema = z.object(offeringFields).partial().strict().refine((body) => Object.keys(body).length > 0, "Provide at least one field to update");

const contactFields = {
  contact_type: z.enum(CONTACT_TYPES),
  value: requiredText(320),
  label: requiredText(200),
  location_id: uuid.nullable().optional(),
};
const contactValueRule = (body: { contact_type?: string; value?: string }) =>
  !body.contact_type || !body.value ||
  (body.contact_type === "email" ? /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(body.value) : /^[0-9+()./ -]{7,30}$/.test(body.value));
const createContactSchema = z
  .object({ ...contactFields, source_id: uuid.optional() })
  .strict()
  .refine(contactValueRule, { message: "Must be a valid e-mail address or phone number for the contact type", path: ["value"] });
const updateContactSchema = z
  .object(contactFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field to update");

const dateOnly = z.iso.date();
const createSourceSchema = z
  .object({
    name: requiredText(300),
    source_type: z.enum(SOURCE_TYPES),
    url: httpUrl,
    publisher: optionalText(300),
    platform: requiredText(200),
    published_at: dateOnly.nullable().optional(),
    accessed_at: dateOnly,
    information_supported: requiredText(5000),
    evidence_notes: optionalText(5000),
    source_quality: z.enum(SOURCE_QUALITIES),
  })
  .strict();

const verificationSchema = z
  .object({
    status: z.enum(VERIFICATION_STATUSES),
    source_id: uuid.nullable().optional(),
    notes: z.string().trim().min(10, "Explain the review in at least 10 characters").max(5000),
  })
  .strict();
const identitySchema = z
  .object({
    status: z.enum(IDENTITY_STATUSES),
    source_id: uuid.nullable().optional(),
    basis: z.string().trim().min(10, "Explain the conclusion in at least 10 characters").max(2000),
  })
  .strict();
const fieldEvidenceReviewSchema = z
  .object({
    verification_status: z.enum(VERIFICATION_STATUSES),
    evidence_notes: optionalText(5000),
  })
  .strict();

const duplicateCheckSchema = z
  .object({
    display_name: z.string().trim().max(200).optional(),
    legal_name: z.string().trim().max(300).optional(),
    website: optionalUrl,
    registration_number: z.string().trim().max(100).optional(),
    registration_country_code: countryCode.optional(),
  })
  .strict();
const companyDraftSchema = z.record(z.string(), z.unknown()).refine(
  (draft) => Object.keys(draft).length <= 64,
  "A company draft may contain at most 64 top-level fields",
);
const draftVersionSchema = z.string().regex(/^[a-f0-9]{32}$/);
const companyDraftVersionSql = "md5(draft::text || '|' || updated_at::text)";
const saveCompanyDraftSchema = z.object({
  draft: companyDraftSchema,
  expected_version: draftVersionSchema.optional(),
}).strict();
const deleteCompanyDraftSchema = z.object({ version: draftVersionSchema }).strict();
const exportFilterSchema = companyListFilterSchema;
const exportSectionsSchema = z.object({
  classifications: z.boolean().default(true),
  business_types: z.boolean().default(true),
  locations: z.boolean().default(true),
  offerings: z.boolean().default(true),
  contacts: z.boolean().default(true),
  sources: z.boolean().default(true),
  evidence: z.boolean().default(true),
  verification_history: z.boolean().default(true),
}).strict().default({
  classifications: true,
  business_types: true,
  locations: true,
  offerings: true,
  contacts: true,
  sources: true,
  evidence: true,
  verification_history: true,
});
const exportSelectionShape = {
  scope: z.enum(ARCHIVE_SCOPES).default("active"),
  company_ids: z.array(uuid).min(1).max(1500).refine((ids) => new Set(ids).size === ids.length, "Company IDs must be unique").optional(),
  filters: exportFilterSchema.optional(),
};
const exportSelectionSchema = z.object(exportSelectionShape).strict().refine(
  (selection) => !(selection.company_ids && selection.filters),
  "Choose selected companies or filters, not both",
);
type ExportSelection = z.infer<typeof exportSelectionSchema>;
const companyExportSchema = z.object({
  ...exportSelectionShape,
  format: z.enum(["csv", "xlsx", "json", "zip"]),
  sections: exportSectionsSchema,
  include_company_pdfs: z.boolean().default(false),
}).strict().refine((selection) => !(selection.company_ids && selection.filters), "Choose selected companies or filters, not both")
  .refine((selection) => !selection.include_company_pdfs || selection.format === "zip", "Company PDF reports are available inside a ZIP export")
  .refine((selection) => !selection.include_company_pdfs || (selection.company_ids?.length ?? 0) <= 100, "Select no more than 100 companies when including PDF reports");

const bulkLocationSchema = z
  .object({
    key: z.string().trim().min(1).max(80).optional(),
    ...locationFields,
    source_key: z.string().trim().min(1).max(80).optional(),
  })
  .strict()
  .refine(primaryHeadquartersRule, { message: "A primary headquarters must have location_type 'headquarters'", path: ["is_headquarters"] });
const bulkOfferingSchema = z
  .object({ ...offeringFields, source_key: z.string().trim().min(1).max(80).optional() })
  .strict();
const bulkContactSchema = z
  .object({
    ...contactFields,
    location_key: z.string().trim().min(1).max(80).optional(),
    source_key: z.string().trim().min(1).max(80).optional(),
  })
  .strict()
  .refine(contactValueRule, { message: "Must be a valid e-mail address or phone number for the contact type", path: ["value"] });
const bulkSourceSchema = z
  .object({
    key: z.string().trim().min(1).max(80),
    name: requiredText(300),
    source_type: z.enum(SOURCE_TYPES),
    url: httpUrl,
    publisher: optionalText(300),
    platform: requiredText(200),
    published_at: dateOnly.nullable().optional(),
    accessed_at: dateOnly,
    information_supported: requiredText(5000),
    evidence_notes: optionalText(5000),
    source_quality: z.enum(SOURCE_QUALITIES),
  })
  .strict();
const bulkIdentitySchema = z
  .object({
    status: z.enum(IDENTITY_STATUSES),
    source_key: z.string().trim().min(1).max(80).optional(),
    basis: z.string().trim().min(10).max(2000),
  })
  .strict();
const bulkVerificationSchema = z
  .object({
    status: z.enum(VERIFICATION_STATUSES),
    source_key: z.string().trim().min(1).max(80).optional(),
    notes: z.string().trim().min(10).max(5000),
  })
  .strict();

const createCompanySchema = z
  .object({
    ...companyFields,
    classifications: classificationsSchema.optional(),
    profile: profileSchema.optional(),
    business_types: businessTypesSchema.optional(),
    locations: z.array(bulkLocationSchema).max(100).optional(),
    offerings: z.array(bulkOfferingSchema).max(100).optional(),
    contacts: z.array(bulkContactSchema).max(100).optional(),
    sources: z.array(bulkSourceSchema).max(100).optional(),
    identity: bulkIdentitySchema.optional(),
    verification: bulkVerificationSchema.optional(),
    publish_draft_version: draftVersionSchema.optional(),
  })
  .strict()
  .refine(
    (body) => (body.locations ?? []).filter((location) => location.is_headquarters).length <= 1,
    { message: "Only one location can be marked as the primary headquarters", path: ["locations"] },
  )
  .refine(
    (body) => new Set((body.locations ?? []).map((location) => location.key).filter(Boolean)).size
      === (body.locations ?? []).filter((location) => location.key).length,
    { message: "Location keys must be unique", path: ["locations"] },
  )
  .refine(
    (body) => new Set((body.sources ?? []).map((source) => source.key)).size === (body.sources ?? []).length,
    { message: "Source keys must be unique", path: ["sources"] },
  );

const archiveSchema = z
  .object({
    reason: z.string().trim().min(10, "Explain why in at least 10 characters").max(2000),
    confirm: z.literal(true, { error: "Confirm the archive with confirm: true" }),
  })
  .strict();
const restoreSchema = z.object({ reason: z.string().trim().min(10, "Explain why in at least 10 characters").max(2000) }).strict();
const archiveScopeSchema = z.object({ archived: z.enum(ARCHIVE_SCOPES).default("active") });

const params = {
  company: z.object({ companyId: uuid }),
  location: z.object({ companyId: uuid, locationId: uuid }),
  offering: z.object({ companyId: uuid, offeringId: uuid }),
  contact: z.object({ companyId: uuid, contactId: uuid }),
  evidence: z.object({ companyId: uuid, evidenceId: uuid }),
};

// ---------------------------------------------------------------------------------------------
// Data helpers (column names always come from the schemas above, never from request keys)
// ---------------------------------------------------------------------------------------------

/**
 * Locks the company row for the transaction so concurrent admin edits serialise. Archived companies
 * are read-only: only restore (and CSV retry) may lock them.
 */
async function lockCompany(client: PoolClient, companyId: string, options: { allowArchived?: boolean } = {}) {
  const result = await client.query<{ archived: boolean }>("SELECT archived_at IS NOT NULL AS archived FROM companies WHERE id = $1 FOR UPDATE", [companyId]);
  if (!result.rowCount) throw new AppError("Company not found", 404, "COMPANY_NOT_FOUND");
  if (result.rows[0]!.archived && !options.allowArchived) {
    throw new AppError("This company is archived; restore it before making changes", 409, "COMPANY_ARCHIVED");
  }
  return result.rows[0]!;
}

function assignments(values: Record<string, unknown>, firstParameter: number) {
  const columns = Object.keys(values);
  return {
    sql: columns.map((column, index) => `${column} = $${firstParameter + index}`).join(", "),
    values: columns.map((column) => values[column]),
  };
}

async function assertNoWebsiteDuplicate(client: PoolClient, website: string | null | undefined, exceptId?: string) {
  if (!website) return;
  const host = new URL(website).hostname.toLowerCase().replace(/^www\./, "");
  const result = await client.query<{ id: string; display_name: string }>(
    `SELECT id, display_name FROM companies
      WHERE website IS NOT NULL
        AND lower(regexp_replace(substring(website FROM '^[a-zA-Z]+://([^/:?#]+)'), '^www\\.', '')) = $1
        AND ($2::uuid IS NULL OR id <> $2)
      LIMIT 1`,
    [host, exceptId ?? null],
  );
  const existing = result.rows[0];
  if (existing) {
    throw new AppError(`Another company already uses this website host (${existing.display_name})`, 409, "DUPLICATE_COMPANY_WEBSITE");
  }
}

async function assertNoDuplicateCompany(
  client: PoolClient,
  body: { display_name: string; legal_name?: string | null; website?: string | null; registration_number?: string | null; registration_country_code?: string | null },
) {
  if (body.legal_name) {
    const legal = await client.query<{ id: string; display_name: string }>(
      `SELECT id, display_name FROM companies
       WHERE legal_name IS NOT NULL
         AND lower(trim(legal_name)) = lower(trim($1))
         AND coalesce(registration_country_code, '') = coalesce($2, '')
       LIMIT 1`,
      [body.legal_name, body.registration_country_code ?? null],
    );
    if (legal.rows[0]) {
      throw new AppError(`Another company already uses this legal name (${legal.rows[0].display_name})`, 409, "DUPLICATE_COMPANY");
    }
  }
  if (body.registration_number && body.registration_country_code) {
    const registration = await client.query<{ id: string; display_name: string }>(
      `SELECT id, display_name FROM companies
       WHERE registration_number IS NOT NULL
         AND trim(registration_number) = trim($1)
         AND registration_country_code = $2
       LIMIT 1`,
      [body.registration_number, body.registration_country_code],
    );
    if (registration.rows[0]) {
      throw new AppError(`Another company already uses this registration number (${registration.rows[0].display_name})`, 409, "DUPLICATE_COMPANY");
    }
  }
  await assertNoWebsiteDuplicate(client, body.website);
}

function normalizeDomain(website: string | null | undefined) {
  if (!website) return null;
  return new URL(website).hostname.toLowerCase().replace(/^www\./, "");
}

/** A source can back a record only if it is already evidenced for the same company. */
async function linkedSource(client: PoolClient, companyId: string, sourceId: string) {
  const result = await client.query<{ source_type: string; platform: string | null; accessed_at: string | null }>(
    `SELECT s.source_type, s.platform, max(e.accessed_at)::text AS accessed_at
       FROM company_source_evidence e JOIN research_sources s ON s.id = e.source_id
      WHERE e.company_id = $1 AND e.source_id = $2 AND e.access_status = 'accessed'
      GROUP BY s.id`,
    [companyId, sourceId],
  );
  const source = result.rows[0];
  if (!source) {
    throw new AppError("The source is not an accessed research source of this company", 422, "SOURCE_NOT_LINKED");
  }
  return source;
}

async function recordFieldEvidence(
  client: PoolClient,
  companyId: string,
  sourceId: string,
  field: "location" | "product_service" | "public_email" | "public_phone",
  value: string,
  reference: { location_id?: string; product_service_id?: string; contact_id?: string },
) {
  const source = await linkedSource(client, companyId, sourceId);
  const basis =
    source.source_type === "registry"
      ? "registry"
      : source.source_type === "company_website" || source.source_type === "filing"
        ? "official_disclosure"
        : "third_party";
  await client.query(
    `INSERT INTO company_field_evidence (company_id, field_name, field_value, source_id, location_id, product_service_id, contact_id, basis, verification_status, accessed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)`,
    [companyId, field, value, sourceId, reference.location_id ?? null, reference.product_service_id ?? null, reference.contact_id ?? null, basis, source.accessed_at],
  );
}

async function assertNoEvidence(client: PoolClient, column: "location_id" | "product_service_id" | "contact_id", id: string) {
  const result = await client.query(`SELECT count(*)::int AS n FROM company_field_evidence WHERE ${column} = $1`, [id]);
  const count = result.rows[0]?.n ?? 0;
  if (count > 0) {
    throw new AppError(`The record is cited by ${count} field-evidence row(s) and is kept to preserve research evidence`, 409, "RECORD_HAS_EVIDENCE");
  }
}

async function replaceClassifications(client: PoolClient, companyId: string, items: z.infer<typeof classificationsSchema>) {
  for (const item of items) {
    if (item.evidence_source_id) await linkedSource(client, companyId, item.evidence_source_id);
  }
  await client.query(
    "DELETE FROM company_subcategories WHERE company_id = $1 AND NOT (subcategory_id = ANY($2::uuid[]))",
    [companyId, items.map((item) => item.subcategory_id)],
  );
  // Demote first so the one-primary index is never violated while roles move between rows.
  await client.query("UPDATE company_subcategories SET classification_role = 'secondary' WHERE company_id = $1", [companyId]);
  const ordered = [...items].sort((a, b) => (a.role === "primary" ? 1 : 0) - (b.role === "primary" ? 1 : 0));
  for (const item of ordered) {
    await client.query(
      `INSERT INTO company_subcategories (company_id, industry_id, subcategory_id, classification_role, evidence_source_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (company_id, subcategory_id) DO UPDATE
         SET industry_id = EXCLUDED.industry_id,
             classification_role = EXCLUDED.classification_role,
             evidence_source_id = coalesce(EXCLUDED.evidence_source_id, company_subcategories.evidence_source_id)`,
      [companyId, item.industry_id, item.subcategory_id, item.role, item.evidence_source_id ?? null],
    );
  }
}

async function replaceBusinessTypes(client: PoolClient, companyId: string, types: string[]) {
  await client.query("DELETE FROM company_business_types WHERE company_id = $1 AND NOT (business_type = ANY($2::text[]))", [companyId, types]);
  for (const type of types) {
    await client.query(
      "INSERT INTO company_business_types (company_id, business_type) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [companyId, type],
    );
  }
}

async function upsertProfile(client: PoolClient, companyId: string, profile: z.infer<typeof profileSchema>) {
  const values = Object.fromEntries(
    Object.entries(profile)
      .filter(([column]) => PROFILE_COLUMNS.includes(column))
      .map(([column, value]) => [
        column,
        column === "official_social_profiles" && value ? JSON.stringify(value) : value,
      ]),
  );
  const columns = Object.keys(values);
  if (!columns.length) {
    await client.query("INSERT INTO company_profiles (company_id) VALUES ($1) ON CONFLICT DO NOTHING", [companyId]);
    return;
  }
  // UPDATE first: an INSERT ... ON CONFLICT would check the partial proposed row against the
  // profile CHECK constraints (for example "founded_year requires a basis") before merging.
  const set = assignments(values, 2);
  const updated = await client.query(`UPDATE company_profiles SET ${set.sql} WHERE company_id = $1`, [companyId, ...set.values]);
  if (updated.rowCount) return;
  await client.query(
    `INSERT INTO company_profiles (company_id, ${columns.join(", ")})
     VALUES ($1, ${columns.map((_, index) => `$${index + 2}`).join(", ")})`,
    [companyId, ...columns.map((column) => values[column])],
  );
}

const LOCATION_RETURNING = `RETURNING id, company_id, location_type, is_headquarters AS is_primary_headquarters, location_name,
  address_line_1, address_line_2, locality, region, postal_code, country_code::text AS country_code, created_at, updated_at`;

// ---------------------------------------------------------------------------------------------
// Routes (all require an authenticated, active admin)
// ---------------------------------------------------------------------------------------------

export const adminRouter = Router();
adminRouter.use(requireAdmin);
adminRouter.use((_request, response, next) => {
  response.set("Cache-Control", "no-store");
  next();
});

const MAX_EXPORT_RECORDS = 5_000;

async function resolveExportSelection(selection: ExportSelection) {
  if (selection.company_ids) {
    const archiveCondition = selection.scope === "active"
      ? " AND archived_at IS NULL"
      : selection.scope === "archived"
        ? " AND archived_at IS NOT NULL"
        : "";
    const result = await pool.query<{ id: string }>(
      `SELECT id FROM companies WHERE id = ANY($1::uuid[])${archiveCondition}`,
      [selection.company_ids],
    );
    if (result.rows.length !== selection.company_ids.length) {
      throw new AppError("One or more selected companies are not available in the requested scope.", 404, "COMPANY_NOT_FOUND");
    }
    return { ids: selection.company_ids, total: selection.company_ids.length, exceedsLimit: false };
  }
  const query = companyListQuerySchema.parse({ ...selection.filters, page: 1, page_size: 1 });
  return findCompanyIds(query, selection.scope, MAX_EXPORT_RECORDS);
}

function exportProfileSections(sections: ExportSections) {
  return {
    classifications: sections.classifications,
    business_types: sections.business_types,
    locations: sections.locations,
    offerings: sections.offerings,
    contacts: sections.contacts,
    sources: sections.sources,
    field_evidence: sections.evidence,
    verification_history: sections.verification_history,
  };
}

async function loadExportProfiles(ids: string[], selection: ExportSelection, sections: ExportSections) {
  const profiles = await getCompanyProfiles(ids, pool, {
    includeArchived: true,
    archiveScope: selection.scope,
    sections: exportProfileSections(sections),
  });
  if (profiles.length !== ids.length) {
    throw new AppError("The company set changed while the export was being prepared. Refresh the selection and try again.", 409, "EXPORT_SELECTION_CHANGED");
  }
  return profiles;
}

function setDownloadHeaders(response: Response, filename: string, contentType: string) {
  response.set({
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${filename}"`,
    "X-Content-Type-Options": "nosniff",
  });
}

adminRouter.get("/company-draft", async (request, response) => {
  const result = await pool.query<{ draft: Record<string, unknown>; updated_at: string; version: string }>(
    `SELECT draft, updated_at::text AS updated_at, ${companyDraftVersionSql} AS version
       FROM admin_company_drafts WHERE admin_user_id = $1`,
    [request.admin!.id],
  );
  response.json({ data: result.rows[0] ?? null });
});

adminRouter.put("/company-draft", async (request, response) => {
  const { draft, expected_version: expectedVersion } = saveCompanyDraftSchema.parse(request.body ?? {});
  const result = expectedVersion
    ? await pool.query<{ updated_at: string; version: string }>(
        `UPDATE admin_company_drafts SET draft = $2::jsonb
          WHERE admin_user_id = $1 AND ${companyDraftVersionSql} = $3
          RETURNING updated_at::text AS updated_at, ${companyDraftVersionSql} AS version`,
        [request.admin!.id, JSON.stringify(draft), expectedVersion],
      )
    : await pool.query<{ updated_at: string; version: string }>(
        `INSERT INTO admin_company_drafts (admin_user_id, draft)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (admin_user_id) DO NOTHING
         RETURNING updated_at::text AS updated_at, ${companyDraftVersionSql} AS version`,
        [request.admin!.id, JSON.stringify(draft)],
      );
  if (!result.rowCount) {
    throw new AppError(
      expectedVersion ? "The saved draft changed in another session. Reload it before saving." : "A saved draft already exists. Resume or discard it before saving a new one.",
      409,
      expectedVersion ? "DRAFT_CHANGED" : "DRAFT_EXISTS",
    );
  }
  response.json({ data: { saved: true, ...result.rows[0] } });
});

adminRouter.delete("/company-draft", async (request, response) => {
  const { version } = deleteCompanyDraftSchema.parse(request.body ?? {});
  const result = await pool.query(
    `DELETE FROM admin_company_drafts
      WHERE admin_user_id = $1 AND ${companyDraftVersionSql} = $2`,
    [request.admin!.id, version],
  );
  if (!result.rowCount) {
    throw new AppError("The saved draft changed in another session. Reload it before discarding.", 409, "DRAFT_CHANGED");
  }
  response.status(204).end();
});

adminRouter.post("/exports/preview", async (request, response) => {
  const selection = exportSelectionSchema.parse(request.body ?? {});
  const result = await resolveExportSelection(selection);
  response.json({
    data: {
      count: result.total,
      export_limit: MAX_EXPORT_RECORDS,
      can_export: !result.exceedsLimit,
      selected: Boolean(selection.company_ids),
    },
  });
});

adminRouter.post("/exports", async (request, response) => {
  const exportRequest = companyExportSchema.parse(request.body ?? {});
  const selection: ExportSelection = {
    scope: exportRequest.scope,
    company_ids: exportRequest.company_ids,
    filters: exportRequest.filters,
  };
  const selected = await resolveExportSelection(selection);
  if (selected.exceedsLimit) {
    throw new AppError(`This export matches ${selected.total.toLocaleString()} companies; the current limit is ${MAX_EXPORT_RECORDS.toLocaleString()}. Narrow the filters and try again.`, 413, "EXPORT_LIMIT_EXCEEDED");
  }
  if (exportRequest.include_company_pdfs && selected.total > 100) {
    throw new AppError("Individual PDF reports can be included for at most 100 companies per ZIP export.", 413, "EXPORT_PDF_LIMIT_EXCEEDED");
  }
  const sections = exportRequest.sections;
  const profiles = await loadExportProfiles(selected.ids, selection, sections);
  const timestamp = new Date();
  if (exportRequest.format === "csv") {
    setDownloadHeaders(response, exportFileName("atlas-companies", "csv", timestamp), "text/csv; charset=utf-8");
    await pipeline(createCompaniesCsv(profiles, sections), response);
    return;
  }
  if (exportRequest.format === "xlsx") {
    setDownloadHeaders(response, exportFileName("atlas-companies", "xlsx", timestamp), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    await pipeline(createCompaniesXlsx(profiles, sections), response);
    return;
  }
  if (exportRequest.format === "json") {
    setDownloadHeaders(response, exportFileName("atlas-companies", "json", timestamp), "application/json; charset=utf-8");
    await pipeline(createCompaniesJson(profiles, sections), response);
    return;
  }
  setDownloadHeaders(response, exportFileName("atlas-complete-dataset", "zip", timestamp), "application/zip");
  await pipeline(createCompleteDatasetZip(profiles, sections, exportRequest.include_company_pdfs), response);
});

adminRouter.post("/companies/duplicate-check", async (request, response) => {
  const body = duplicateCheckSchema.parse(request.body ?? {});
  const domain = normalizeDomain(body.website);
  const matchesById = new Map<string, { id: string; display_name: string; legal_name: string | null; website: string | null; registration_number: string | null; registration_country_code: string | null; archived: boolean }>();
  const result = await withTransaction(async (client) => {
    const queries: Array<{ sql: string; parameters: unknown[] }> = [];
    if (body.display_name) queries.push({
      sql: `SELECT id, display_name, legal_name, website, registration_number, registration_country_code::text AS registration_country_code, archived_at IS NOT NULL AS archived
            FROM companies WHERE lower(trim(display_name)) = lower(trim($1)) ORDER BY display_name LIMIT 20`,
      parameters: [body.display_name],
    });
    if (body.legal_name) queries.push({
      sql: `SELECT id, display_name, legal_name, website, registration_number, registration_country_code::text AS registration_country_code, archived_at IS NOT NULL AS archived
            FROM companies WHERE legal_name IS NOT NULL AND lower(trim(legal_name)) = lower(trim($1)) ORDER BY display_name LIMIT 20`,
      parameters: [body.legal_name],
    });
    if (domain) queries.push({
      sql: `SELECT id, display_name, legal_name, website, registration_number, registration_country_code::text AS registration_country_code, archived_at IS NOT NULL AS archived
            FROM companies WHERE website IS NOT NULL
              AND lower(regexp_replace(substring(website FROM '^[a-zA-Z]+://([^/:?#]+)'), '^www\\\\.', '')) = $1
            ORDER BY display_name LIMIT 20`,
      parameters: [domain],
    });
    if (body.registration_number && body.registration_country_code) queries.push({
      sql: `SELECT id, display_name, legal_name, website, registration_number, registration_country_code::text AS registration_country_code, archived_at IS NOT NULL AS archived
            FROM companies WHERE registration_number IS NOT NULL
              AND trim(registration_number) = trim($1)
              AND registration_country_code = $2
            ORDER BY display_name LIMIT 20`,
      parameters: [body.registration_number, body.registration_country_code],
    });
    for (const query of queries) {
      const found = await client.query(query.sql, query.parameters);
      for (const company of found.rows) matchesById.set(company.id, company);
    }
    return matchesById;
  });
  const matches = [...result.values()].map((company) => {
    const matchedFields: string[] = [];
    if (body.display_name && company.display_name.trim().toLowerCase() === body.display_name.trim().toLowerCase()) matchedFields.push("public name");
    if (body.legal_name && company.legal_name && company.legal_name.trim().toLowerCase() === body.legal_name.trim().toLowerCase()) matchedFields.push("legal name");
    if (domain && company.website) {
      const existingDomain = normalizeDomain(company.website);
      if (existingDomain === domain) matchedFields.push("website domain");
    }
    if (body.registration_number && company.registration_number?.trim() === body.registration_number.trim()) matchedFields.push("registration number");
    return { ...company, matched_fields: matchedFields };
  });
  response.json({ data: { matches } });
});

/** Admin company list: the public filters plus `archived` = active (default), archived or all. */
adminRouter.get("/companies", async (request, response) => {
  const { archived, ...rest } = request.query as Record<string, unknown>;
  const { archived: scope } = archiveScopeSchema.parse({ archived });
  response.json(await listCompanies(companyListQuerySchema.parse(rest), scope));
});

/** Admin profile: includes archived companies and their archive details. */
adminRouter.get("/companies/:companyId", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const profile = await getCompanyProfile(companyId, pool, { includeArchived: true });
  if (!profile) throw new AppError("Company not found", 404, "COMPANY_NOT_FOUND");
  response.json({ data: profile });
});

adminRouter.get("/companies/:companyId/download", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const format = z.enum(["pdf", "csv", "json"]).parse(request.query.format ?? "pdf");
  const profile = await getCompanyProfile(companyId, pool, { includeArchived: true });
  if (!profile) throw new AppError("Company not found", 404, "COMPANY_NOT_FOUND");
  const filename = exportFileName(profile.display_name, format);
  if (format === "json") {
    setDownloadHeaders(response, filename, "application/json; charset=utf-8");
    response.json({ data: profile });
    return;
  }
  if (format === "csv") {
    setDownloadHeaders(response, filename, "text/csv; charset=utf-8");
    await pipeline(createCompaniesCsv([profile], DEFAULT_EXPORT_SECTIONS), response);
    return;
  }
  setDownloadHeaders(response, filename, "application/pdf");
  await pipeline(createCompanyPdf(profile), response);
});

/** Archives (soft-deletes) a company. Every record is kept; the change is added to the verification history. */
adminRouter.post("/companies/:companyId/archive", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const body = archiveSchema.parse(request.body ?? {});
  await withTransaction(async (client) => {
    const { archived } = await lockCompany(client, companyId, { allowArchived: true });
    if (archived) throw new AppError("This company is already archived", 409, "COMPANY_ALREADY_ARCHIVED");
    await client.query("UPDATE companies SET archived_at = now(), archived_by = $2, archive_reason = $3 WHERE id = $1", [companyId, request.admin!.id, body.reason]);
    await client.query(
      "INSERT INTO company_verifications (company_id, source_id, reviewed_by, status, notes) VALUES ($1, NULL, $2, 'pending', $3)",
      [companyId, request.admin!.id, `Archived by an administrator; research status unchanged. Reason: ${body.reason}`],
    );
  });
  response.json({ data: await getCompanyProfile(companyId, pool, { includeArchived: true }) });
});

/** Restores an archived company to the public directory, with the reason added to the verification history. */
adminRouter.post("/companies/:companyId/restore", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const body = restoreSchema.parse(request.body ?? {});
  await withTransaction(async (client) => {
    const { archived } = await lockCompany(client, companyId, { allowArchived: true });
    if (!archived) throw new AppError("This company is not archived", 409, "COMPANY_NOT_ARCHIVED");
    await client.query("UPDATE companies SET archived_at = NULL, archived_by = NULL, archive_reason = NULL WHERE id = $1", [companyId]);
    await client.query(
      "INSERT INTO company_verifications (company_id, source_id, reviewed_by, status, notes) VALUES ($1, NULL, $2, 'pending', $3)",
      [companyId, request.admin!.id, `Restored by an administrator; research status unchanged. Reason: ${body.reason}`],
    );
  });
  response.json({ data: await getCompanyProfile(companyId, pool, { includeArchived: true }) });
});

type CompanyCreateInput = Omit<z.infer<typeof createCompanySchema>, "publish_draft_version">;

async function createCompanyRecord(
  client: PoolClient,
  adminId: string,
  body: CompanyCreateInput,
  publishDraftVersion?: string,
) {
  if (publishDraftVersion) {
    const selectedDraft = await client.query<{ version: string }>(
      `SELECT ${companyDraftVersionSql} AS version
         FROM admin_company_drafts WHERE admin_user_id = $1 FOR UPDATE`,
      [adminId],
    );
    if (selectedDraft.rows[0]?.version !== publishDraftVersion) {
      throw new AppError("The selected saved draft changed in another session. Reload it before publishing.", 409, "DRAFT_CHANGED");
    }
  }
  await lockCompanyIdentity(client, body);
  await assertNoDuplicateCompany(client, body);
  if (body.parent_company_id) {
    const parent = await client.query("SELECT 1 FROM companies WHERE id = $1", [body.parent_company_id]);
    if (!parent.rowCount) throw new AppError("The parent company does not exist", 422, "INVALID_REFERENCE");
  }
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO companies (display_name, legal_name, website, description, registration_number, registration_country_code,
                            alternative_names, parent_company_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7::text[], $8) RETURNING id`,
    [body.display_name, body.legal_name ?? null, body.website ?? null, body.description ?? null,
     body.registration_number ?? null, body.registration_country_code ?? null,
     body.alternative_names ?? [], body.parent_company_id ?? null],
  );
  const id = inserted.rows[0]!.id;
  await upsertProfile(client, id, body.profile ?? {});

  const sourceIds = new Map<string, string>();
  for (const source of body.sources ?? []) {
    const existing = await client.query<{ id: string }>(
      "SELECT id FROM research_sources WHERE url = $1 LIMIT 1",
      [source.url],
    );
    let sourceId = existing.rows[0]?.id;
    if (!sourceId) {
      const insertedSource = await client.query<{ id: string }>(
        `INSERT INTO research_sources (name, source_type, url, publisher, platform, published_at, accessed_at, notes)
         VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8)
         RETURNING id`,
        [source.name, source.source_type, source.url, source.publisher ?? null, source.platform,
         source.published_at ?? null, source.accessed_at, source.evidence_notes ?? null],
      );
      sourceId = insertedSource.rows[0]!.id;
    }
    sourceIds.set(source.key, sourceId);
    const evidenceId = uuidV5(
      `project-atlas:source-evidence:${id}:${sourceId}:${createHash("sha1").update(source.information_supported, "utf8").digest("hex")}`,
    );
    await client.query(
      `INSERT INTO company_source_evidence (id, company_id, source_id, information_supported, evidence_notes, source_quality, access_status, accessed_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'accessed', $7::date)
       ON CONFLICT (company_id, source_id, md5(information_supported)) DO NOTHING`,
      [evidenceId, id, sourceId, source.information_supported, source.evidence_notes ?? null, source.source_quality, source.accessed_at],
    );
  }

  if (body.classifications) {
    const classifications = body.classifications.map((item) => ({
      ...item,
      evidence_source_id: item.evidence_source_key ? sourceIds.get(item.evidence_source_key) ?? null : item.evidence_source_id ?? null,
      evidence_source_key: undefined,
    }));
    await replaceClassifications(client, id, classifications);
  }
  if (body.business_types) await replaceBusinessTypes(client, id, body.business_types);

  const locationIds = new Map<string, string>();
  for (const location of body.locations ?? []) {
    const sourceId = location.source_key ? sourceIds.get(location.source_key) : undefined;
    if (location.source_key && !sourceId) {
      throw new AppError("A location source_key must identify one of the submitted sources", 422, "INVALID_REFERENCE");
    }
    const result = await client.query(
      `INSERT INTO company_locations (company_id, location_name, address_line_1, address_line_2, locality, region, postal_code,
                                      country_code, location_type, is_headquarters)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [id, location.location_name ?? null, location.address_line_1 ?? null, location.address_line_2 ?? null,
       location.locality ?? null, location.region ?? null, location.postal_code ?? null, location.country_code,
       location.location_type, location.is_headquarters ?? false],
    );
    const locationId = result.rows[0]!.id;
    if (location.key) locationIds.set(location.key, locationId);
    if (sourceId) {
      const value = [location.location_name, location.address_line_1, location.locality, location.region, location.country_code].filter(Boolean).join(", ");
      await recordFieldEvidence(client, id, sourceId, "location", value, { location_id: locationId });
    }
  }

  for (const offering of body.offerings ?? []) {
    const sourceId = offering.source_key ? sourceIds.get(offering.source_key) : undefined;
    if (offering.source_key && !sourceId) {
      throw new AppError("An offering source_key must identify one of the submitted sources", 422, "INVALID_REFERENCE");
    }
    const result = await client.query(
      `INSERT INTO products_services (company_id, name, description, offering_type)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [id, offering.name, offering.description ?? null, offering.offering_type],
    );
    if (sourceId) {
      await recordFieldEvidence(client, id, sourceId, "product_service", offering.name, { product_service_id: result.rows[0]!.id });
    }
  }

  for (const contact of body.contacts ?? []) {
    const sourceId = contact.source_key ? sourceIds.get(contact.source_key) : undefined;
    if (contact.source_key && !sourceId) {
      throw new AppError("A contact source_key must identify one of the submitted sources", 422, "INVALID_REFERENCE");
    }
    if (contact.location_key && !locationIds.has(contact.location_key)) {
      throw new AppError("A contact location_key must identify one of the submitted locations", 422, "INVALID_REFERENCE");
    }
    const locationId = contact.location_key ? locationIds.get(contact.location_key) : undefined;
    const result = await client.query(
      `INSERT INTO company_contacts (company_id, contact_type, value, label, location_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [id, contact.contact_type, contact.value, contact.label, locationId ?? null],
    );
    if (sourceId) {
      await recordFieldEvidence(
        client,
        id,
        sourceId,
        contact.contact_type === "email" ? "public_email" : "public_phone",
        contact.value,
        { contact_id: result.rows[0]!.id },
      );
    }
  }

  if (body.identity) {
    const sourceId = body.identity.source_key ? sourceIds.get(body.identity.source_key) : undefined;
    if (body.identity.source_key && !sourceId) {
      throw new AppError("An identity source_key must identify one of the submitted sources", 422, "INVALID_REFERENCE");
    }
    if (body.identity.status === "verified" && !sourceId) {
      throw new AppError("Verified identity requires a source_key of a submitted source", 422, "VERIFICATION_EVIDENCE_REQUIRED");
    }
    await client.query(
      `UPDATE companies SET identity_status = $2, identity_basis = $3, identity_checked_at = (now() AT TIME ZONE 'UTC')::date
       WHERE id = $1`,
      [id, body.identity.status, body.identity.basis],
    );
    await client.query(
      `INSERT INTO company_verifications (company_id, source_id, reviewed_by, status, notes)
       VALUES ($1, $2, $3, 'pending', $4)`,
      [id, sourceId ?? null, adminId, `Identity review: ${body.identity.status}. ${body.identity.basis}`],
    );
  }

  if (body.verification) {
    const sourceId = body.verification.source_key ? sourceIds.get(body.verification.source_key) : undefined;
    if (body.verification.source_key && !sourceId) {
      throw new AppError("A verification source_key must identify one of the submitted sources", 422, "INVALID_REFERENCE");
    }
    if (EVIDENCE_BACKED_STATUSES.has(body.verification.status) && !sourceId) {
      throw new AppError(`Status '${body.verification.status}' requires a source_key`, 422, "VERIFICATION_EVIDENCE_REQUIRED");
    }
    await client.query(
      `INSERT INTO company_verifications (company_id, source_id, reviewed_by, status, notes, verified_at)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $4 = 'verified' THEN now() END)`,
      [id, sourceId ?? null, adminId, body.verification.status, body.verification.notes],
    );
    await client.query("UPDATE companies SET verification_status = $2 WHERE id = $1", [id, body.verification.status]);
  }
  if (publishDraftVersion) {
    const removedDraft = await client.query(
      `DELETE FROM admin_company_drafts
        WHERE admin_user_id = $1 AND ${companyDraftVersionSql} = $2`,
      [adminId, publishDraftVersion],
    );
    if (removedDraft.rowCount !== 1) {
      throw new AppError("The selected saved draft changed in another session. The company was not created.", 409, "DRAFT_CHANGED");
    }
  }
  return id;
}

const IMPORT_FIELD_TARGETS = [
  "display_name",
  "legal_name",
  "website",
  "description",
  "registration_number",
  "registration_country_code",
  "alternative_names",
  "parent_company_id",
  "industry",
  "subcategory",
  "country_code",
  "profile",
  "business_types",
  "locations",
  "offerings",
  "contacts",
  "sources",
  "classifications",
  "identity",
  "verification",
] as const;
const importMappingSchema = z.record(z.string().trim().min(1).max(200), z.enum(IMPORT_FIELD_TARGETS).or(z.literal("")));
const importIdSchema = z.object({ importId: uuid });
const importPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25),
});
const importConfirmationSchema = z.object({
  confirm: z.literal(true),
  acknowledge_unmapped: z.boolean().default(false),
  include_possible_duplicate_rows: z.array(z.number().int().positive()).max(MAX_IMPORT_ROWS).default([]),
}).strict();
const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMPORT_FILE_BYTES, files: 1, fields: 0, parts: 1 },
}).single("file");

type ImportMapping = z.infer<typeof importMappingSchema>;
type ImportIssue = { path: string; message: string };
type ImportTaxonomyRow = {
  industry_id: string;
  industry_name: string;
  industry_slug: string;
  subcategory_id: string;
  subcategory_name: string;
  subcategory_slug: string;
};

function importIssue(path: string, message: string): ImportIssue {
  return { path, message };
}

function isBlankImportValue(value: unknown) {
  return value === null || value === undefined || (typeof value === "string" && !value.trim());
}

function parseStructuredImportValue(value: unknown, path: string) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new Error(`${path} must contain valid JSON.`);
  }
}

function parseImportStringList(value: unknown, path: string, delimiter: RegExp) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return value;
  if (value.trim().startsWith("[")) return parseStructuredImportValue(value, path);
  return value.split(delimiter).map((part) => part.trim()).filter(Boolean);
}

function findTaxonomyIndustry(value: unknown, taxonomy: ImportTaxonomyRow[]) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const search = value.trim().toLocaleLowerCase();
  return taxonomy.find((row) =>
    row.industry_id.toLowerCase() === search
    || row.industry_name.toLocaleLowerCase() === search
    || row.industry_slug.toLocaleLowerCase() === search,
  );
}

function findTaxonomySubcategory(value: unknown, taxonomy: ImportTaxonomyRow[], industryId?: string) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const search = value.trim().toLocaleLowerCase();
  const candidates = taxonomy.filter((row) =>
    (!industryId || row.industry_id === industryId)
    && (row.subcategory_id.toLowerCase() === search
      || row.subcategory_name.toLocaleLowerCase() === search
      || row.subcategory_slug.toLocaleLowerCase() === search),
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}

function resolveClassification(item: Record<string, unknown>, taxonomy: ImportTaxonomyRow[], rowNumber: number, index: number) {
  const industryId = typeof item.industry_id === "string"
    ? findTaxonomyIndustry(item.industry_id, taxonomy)?.industry_id
    : findTaxonomyIndustry(item.industry, taxonomy)?.industry_id;
  const subcategory = findTaxonomySubcategory(item.subcategory_id ?? item.subcategory, taxonomy, industryId);
  if (!industryId || !subcategory) {
    throw new Error(`Row ${rowNumber}: classifications.${index} must identify an existing industry and its subcategory.`);
  }
  if (subcategory.industry_id !== industryId) {
    throw new Error(`Row ${rowNumber}: classifications.${index} subcategory does not belong to its industry.`);
  }
  return {
    industry_id: industryId,
    subcategory_id: subcategory.subcategory_id,
    role: item.role ?? (index === 0 ? "primary" : "secondary"),
    ...(typeof item.evidence_source_id === "string" ? { evidence_source_id: item.evidence_source_id } : {}),
    ...(typeof item.evidence_source_key === "string" ? { evidence_source_key: item.evidence_source_key } : {}),
  };
}

function buildMappedImportPayload(
  source: Record<string, unknown>,
  mapping: ImportMapping,
  taxonomy: ImportTaxonomyRow[],
  rowNumber: number,
) {
  const payload: Record<string, unknown> = {};
  let industryValue: unknown;
  let subcategoryValue: unknown;
  let countryValue: unknown;
  try {
    for (const [header, target] of Object.entries(mapping)) {
      if (!target || isBlankImportValue(source[header])) continue;
      const value = source[header];
      switch (target) {
        case "industry":
          industryValue = value;
          break;
        case "subcategory":
          subcategoryValue = value;
          break;
        case "country_code":
          countryValue = value;
          break;
        case "alternative_names":
          payload[target] = parseImportStringList(value, header, /[|\r\n]+/);
          break;
        case "business_types":
          payload[target] = parseImportStringList(value, header, /[,|\r\n]+/);
          break;
        case "profile":
        case "locations":
        case "offerings":
        case "contacts":
        case "sources":
        case "classifications":
        case "identity":
        case "verification":
          payload[target] = parseStructuredImportValue(value, header);
          break;
        default:
          payload[target] = value;
      }
    }

    if (industryValue !== undefined || subcategoryValue !== undefined) {
      const industry = findTaxonomyIndustry(industryValue, taxonomy);
      if (!industry || subcategoryValue === undefined) {
        throw new Error("Both an existing industry and a subcategory in that industry are required.");
      }
      const subcategory = findTaxonomySubcategory(subcategoryValue, taxonomy, industry.industry_id);
      if (!subcategory) throw new Error("The subcategory does not exist in the selected industry.");
      payload.classifications ??= [{
        industry_id: industry.industry_id,
        subcategory_id: subcategory.subcategory_id,
        role: "primary",
      }];
    }

    if (Array.isArray(payload.classifications)) {
      payload.classifications = payload.classifications.map((item, index) => {
        if (typeof item !== "object" || item === null || Array.isArray(item)) {
          throw new Error(`classifications.${index} must be an object.`);
        }
        return resolveClassification(item as Record<string, unknown>, taxonomy, rowNumber, index);
      });
    }

    if (!isBlankImportValue(countryValue)) {
      if (typeof countryValue !== "string") throw new Error("country_code must be a two-letter ISO country code.");
      const country = countryValue.trim().toUpperCase();
      const locations = Array.isArray(payload.locations) ? [...payload.locations] : [];
      if (!locations.some((item) => typeof item === "object" && item !== null && (item as Record<string, unknown>).is_headquarters === true)) {
        locations.push({ location_type: "headquarters", is_headquarters: true, country_code: country });
      }
      payload.locations = locations;
    }
    return { payload, issues: [] as ImportIssue[] };
  } catch (error) {
    return {
      payload: null,
      issues: [importIssue("mapping", error instanceof Error ? error.message : "The mapped value is invalid.")],
    };
  }
}

async function validateCompanyReferences(client: PoolClient, payload: CompanyCreateInput): Promise<ImportIssue[]> {
  const issues: ImportIssue[] = [];
  if (payload.parent_company_id) {
    const parent = await client.query("SELECT 1 FROM companies WHERE id = $1", [payload.parent_company_id]);
    if (!parent.rowCount) issues.push(importIssue("parent_company_id", "The parent company does not exist."));
  }
  for (const [index, item] of (payload.classifications ?? []).entries()) {
    const result = await client.query(
      "SELECT 1 FROM subcategories WHERE id = $1 AND industry_id = $2",
      [item.subcategory_id, item.industry_id],
    );
    if (!result.rowCount) issues.push(importIssue(`classifications.${index}`, "The subcategory does not belong to the selected industry."));
  }
  const sourceKeys = new Set((payload.sources ?? []).map((source) => source.key));
  const submittedSourceIds = payload.sources?.length
    ? new Set((await client.query<{ id: string }>(
      "SELECT id FROM research_sources WHERE url = ANY($1::text[])",
      [payload.sources.map((source) => source.url)],
    )).rows.map((row) => row.id))
    : new Set<string>();
  for (const [index, item] of (payload.classifications ?? []).entries()) {
    if (item.evidence_source_key && !sourceKeys.has(item.evidence_source_key)) {
      issues.push(importIssue(`classifications.${index}.evidence_source_key`, "The source key must identify a source in this company row."));
    }
    if (item.evidence_source_id && !submittedSourceIds.has(item.evidence_source_id)) {
      issues.push(importIssue(`classifications.${index}.evidence_source_id`, "Evidence source IDs must resolve to a source submitted in this row."));
    }
  }
  for (const [index, item] of (payload.locations ?? []).entries()) {
    if (item.source_key && !sourceKeys.has(item.source_key)) {
      issues.push(importIssue(`locations.${index}.source_key`, "The source key must identify a source in this company row."));
    }
  }
  for (const [index, item] of (payload.offerings ?? []).entries()) {
    if (item.source_key && !sourceKeys.has(item.source_key)) {
      issues.push(importIssue(`offerings.${index}.source_key`, "The source key must identify a source in this company row."));
    }
  }
  const locationKeys = new Set((payload.locations ?? []).flatMap((location) => location.key ? [location.key] : []));
  for (const [index, item] of (payload.contacts ?? []).entries()) {
    if (item.source_key && !sourceKeys.has(item.source_key)) {
      issues.push(importIssue(`contacts.${index}.source_key`, "The source key must identify a source in this company row."));
    }
    if (item.location_key && !locationKeys.has(item.location_key)) {
      issues.push(importIssue(`contacts.${index}.location_key`, "The location key must identify a location in this company row."));
    }
  }
  if (payload.identity?.source_key && !sourceKeys.has(payload.identity.source_key)) {
    issues.push(importIssue("identity.source_key", "The source key must identify a source in this company row."));
  }
  if (payload.verification?.source_key && !sourceKeys.has(payload.verification.source_key)) {
    issues.push(importIssue("verification.source_key", "The source key must identify a source in this company row."));
  }
  if (payload.verification?.status === "verified" && !payload.verification.source_key) {
    issues.push(importIssue("verification", "Verified status requires a source-backed verification entry."));
  }
  if (payload.identity?.status === "verified" && !payload.identity.source_key) {
    issues.push(importIssue("identity", "Verified identity requires a source-backed identity entry."));
  }
  return issues;
}

function importWebsiteHost(website: string | null | undefined) {
  if (!website) return null;
  try {
    return new URL(website).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

async function findExistingCompanyMatch(client: PoolClient, body: CompanyCreateInput) {
  const domain = importWebsiteHost(body.website);
  const result = await client.query<{ id: string; display_name: string; match_type: string }>(
    `SELECT id, coalesce(display_name, legal_name) AS display_name,
            CASE
              WHEN $1::text IS NOT NULL
                AND lower(regexp_replace(substring(website FROM '^[a-zA-Z]+://([^/:?#]+)'), '^www\\.', '')) = $1
                THEN 'website'
              WHEN $2::text IS NOT NULL AND $3::text IS NOT NULL
                AND trim(registration_number) = trim($2) AND registration_country_code = $3
                THEN 'registration_number'
              WHEN $4::text IS NOT NULL
                AND lower(trim(legal_name)) = lower(trim($4))
                AND coalesce(registration_country_code, '') = coalesce($3, '')
                THEN 'legal_name'
              ELSE 'display_name'
            END AS match_type
       FROM companies
      WHERE ($1::text IS NOT NULL
             AND lower(regexp_replace(substring(website FROM '^[a-zA-Z]+://([^/:?#]+)'), '^www\\.', '')) = $1)
         OR ($2::text IS NOT NULL AND $3::text IS NOT NULL
             AND trim(registration_number) = trim($2) AND registration_country_code = $3)
         OR ($4::text IS NOT NULL AND lower(trim(legal_name)) = lower(trim($4))
             AND coalesce(registration_country_code, '') = coalesce($3, ''))
         OR lower(trim(coalesce(display_name, legal_name))) = lower(trim($5))
      ORDER BY CASE
        WHEN $1::text IS NOT NULL
          AND lower(regexp_replace(substring(website FROM '^[a-zA-Z]+://([^/:?#]+)'), '^www\\.', '')) = $1 THEN 1
        WHEN $2::text IS NOT NULL AND $3::text IS NOT NULL
          AND trim(registration_number) = trim($2) AND registration_country_code = $3 THEN 2
        WHEN $4::text IS NOT NULL
          AND lower(trim(legal_name)) = lower(trim($4))
          AND coalesce(registration_country_code, '') = coalesce($3, '') THEN 3
        ELSE 4 END
      LIMIT 1`,
    [domain, body.registration_number ?? null, body.registration_country_code ?? null, body.legal_name ?? null, body.display_name],
  );
  return result.rows[0] ?? null;
}

function duplicateKeys(body: CompanyCreateInput) {
  return [
    body.website ? `website:${importWebsiteHost(body.website)}` : null,
    body.registration_number && body.registration_country_code
      ? `registration:${body.registration_country_code}:${body.registration_number.trim().toLocaleLowerCase()}`
      : null,
    body.legal_name
      ? `legal:${(body.registration_country_code ?? "").toUpperCase()}:${body.legal_name.trim().toLocaleLowerCase()}`
      : null,
  ].filter((value): value is string => value !== null);
}

async function lockCompanyIdentity(client: PoolClient, body: CompanyCreateInput) {
  const keys = [
    body.website ? `website:${normalizeDomain(body.website)}` : null,
    body.legal_name ? `legal:${(body.registration_country_code ?? "").toUpperCase()}:${body.legal_name.trim().toLocaleLowerCase()}` : null,
    body.registration_number && body.registration_country_code
      ? `registration:${body.registration_country_code}:${body.registration_number.trim().toLocaleLowerCase()}`
      : null,
  ].filter((value): value is string => value !== null).sort();
  for (const key of keys) {
    await client.query("SELECT pg_advisory_xact_lock(1666889540, hashtext($1))", [key]);
  }
}

function csvReportValue(value: unknown) {
  return value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : value;
}

function sendImportCsv(response: Response, filename: string, headers: string[], rows: unknown[][]) {
  const data = [
    headers.map(csvCell).join(","),
    ...rows.map((row) => row.map(csvReportValue).map(csvCell).join(",")),
  ].join("\r\n");
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  response.send(`\uFEFF${data}\r\n`);
}

function receiveImportUpload(request: Parameters<typeof importUpload>[0], response: Parameters<typeof importUpload>[1], next: Parameters<typeof importUpload>[2]) {
  importUpload(request, response, (error) => {
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        next(new AppError(`The file exceeds the ${MAX_IMPORT_FILE_BYTES / (1024 * 1024)} MB upload limit.`, 413, "IMPORT_FILE_LIMIT"));
      } else {
        next(new AppError("Upload exactly one file and do not include extra form fields.", 400, "IMPORT_INVALID_UPLOAD"));
      }
      return;
    }
    next(error);
  });
}

async function getOwnedImport(importId: string, adminId: string) {
  const result = await pool.query(
    `SELECT id, original_filename, file_format, status, headers, mapping, total_rows, valid_rows, invalid_rows,
            duplicate_rows, possible_duplicate_rows, created_count, skipped_count, failed_count, unmapped_columns,
            processing_started_at, duration_ms, created_at, updated_at, completed_at, expires_at
       FROM admin_company_imports
      WHERE id = $1 AND admin_user_id = $2 AND expires_at > now()`,
    [importId, adminId],
  );
  if (!result.rowCount) throw new AppError("Import run not found.", 404, "IMPORT_NOT_FOUND");
  return result.rows[0]!;
}

async function getImportCounts(importId: string) {
  const result = await pool.query<{
    total: number;
    uploaded: number;
    valid: number;
    invalid: number;
    confirmed_duplicates: number;
    possible_duplicates: number;
    created: number;
    skipped: number;
    failed: number;
  }>(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE status = 'uploaded')::int AS uploaded,
            count(*) FILTER (WHERE status = 'valid')::int AS valid,
            count(*) FILTER (WHERE status = 'invalid')::int AS invalid,
            count(*) FILTER (WHERE status = 'confirmed_duplicate')::int AS confirmed_duplicates,
            count(*) FILTER (WHERE status = 'possible_duplicate')::int AS possible_duplicates,
            count(*) FILTER (WHERE status = 'created')::int AS created,
            count(*) FILTER (WHERE status = 'skipped_duplicate')::int AS skipped,
            count(*) FILTER (WHERE status = 'failed')::int AS failed
       FROM admin_company_import_rows WHERE import_id = $1`,
    [importId],
  );
  return result.rows[0]!;
}

async function getImportDetails(importId: string, adminId: string) {
  const [run, counts] = await Promise.all([getOwnedImport(importId, adminId), getImportCounts(importId)]);
  return { ...run, progress: counts };
}

async function validateImportRow(
  client: PoolClient,
  source: Record<string, unknown>,
  mapping: ImportMapping,
  taxonomy: ImportTaxonomyRow[],
  rowNumber: number,
) {
  const mapped = buildMappedImportPayload(source, mapping, taxonomy, rowNumber);
  if (mapped.issues.length) return { status: "invalid" as const, payload: null, match: null, issues: mapped.issues };
  const parsed = createCompanySchema.safeParse(mapped.payload);
  if (!parsed.success) {
    return {
      status: "invalid" as const,
      payload: null,
      match: null,
      issues: parsed.error.issues.map((issue) => importIssue(issue.path.join(".") || "row", issue.message)),
    };
  }
  const payload = parsed.data;
  const references = await validateCompanyReferences(client, payload);
  if (references.length) return { status: "invalid" as const, payload: null, match: null, issues: references };
  const match = await findExistingCompanyMatch(client, payload);
  if (match) {
    const confirmed = match.match_type !== "display_name";
    return {
      status: confirmed ? "confirmed_duplicate" as const : "possible_duplicate" as const,
      payload,
      match,
      issues: [importIssue(
        "duplicate",
        confirmed
          ? `Matches existing company “${match.display_name}” by ${match.match_type.replaceAll("_", " ")}. It will be skipped.`
          : `The name matches existing company “${match.display_name}”. Review before importing as a separate company.`,
      )],
    };
  }
  return { status: "valid" as const, payload, match: null, issues: [] as ImportIssue[] };
}

adminRouter.get("/imports/templates/basic.csv", (_request, response) => {
  response.setHeader("Content-Type", "text/csv; charset=utf-8");
  response.setHeader("Content-Disposition", 'attachment; filename="project-atlas-basic-import-template.csv"');
  response.send(
    "\uFEFFdisplay_name,legal_name,website,description,industry,subcategory,country_code\r\n"
    + '"[EXAMPLE ONLY] Replace or delete this row",Example Holdings Ltd,https://example.invalid,Example description,Industry name,Subcategory name,GB\r\n',
  );
});

adminRouter.get("/imports/templates/complete.json", (_request, response) => {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Content-Disposition", 'attachment; filename="project-atlas-complete-import-template.json"');
  response.json({
    companies: [{
      display_name: "[EXAMPLE ONLY] Replace or delete this object",
      legal_name: "Example Holdings Ltd",
      website: "https://example.invalid",
      description: "Replace with sourced company information.",
      profile: {
        founded_year: 2001,
        founded_year_basis: "Official disclosure: replace with source",
        employee_range: "11-50",
        employee_range_basis: "Official disclosure: replace with source",
      },
      classifications: [],
      business_types: [],
      locations: [],
      offerings: [],
      contacts: [],
      sources: [],
    }],
  });
});

adminRouter.post("/imports", receiveImportUpload, async (request, response) => {
  if (!request.file) throw new AppError("Choose a CSV, XLSX, or JSON file to upload.", 400, "IMPORT_FILE_REQUIRED");
  const filename = sanitizeImportFilename(request.file.originalname);
  const parsed = parseImportFile(request.file.buffer, filename);
  if (!parsed.rows.length) throw new AppError("The file contains column headings but no company rows.", 400, "IMPORT_NO_ROWS");
  const fileHash = createHash("sha256").update(request.file.buffer).digest("hex");
  const active = await pool.query<{ id: string }>(
    `SELECT id FROM admin_company_imports
      WHERE admin_user_id = $1 AND file_sha256 = $2
        AND status IN ('uploaded', 'validated', 'processing')
      LIMIT 1`,
    [request.admin!.id, fileHash],
  );
  if (active.rows[0]) {
    throw new AppError("This file already has an active import. Resume that import from Import History.", 409, "IMPORT_ALREADY_ACTIVE", [
      { path: "import_id", message: active.rows[0].id },
    ]);
  }
  const mapping = detectImportMapping(parsed.headers);
  const importId = await withTransaction(async (client) => {
    await client.query("DELETE FROM admin_company_imports WHERE expires_at < now() AND status <> 'processing'");
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO admin_company_imports (admin_user_id, original_filename, file_sha256, file_format, headers, mapping, total_rows)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
       RETURNING id`,
      [request.admin!.id, filename, fileHash, parsed.format, JSON.stringify(parsed.headers), JSON.stringify(mapping), parsed.rows.length],
    );
    const id = inserted.rows[0]!.id;
    for (const [index, row] of parsed.rows.entries()) {
      await client.query(
        `INSERT INTO admin_company_import_rows (import_id, row_number, source_data)
         VALUES ($1, $2, $3::jsonb)`,
        [id, index + 1, JSON.stringify(row)],
      );
    }
    return id;
  });
  const run = await getImportDetails(importId, request.admin!.id);
  response.status(201).json({
    data: {
      ...run,
      preview_rows: parsed.rows.slice(0, 20).map((source_data, index) => ({ row_number: index + 1, source_data })),
    },
  });
});

adminRouter.get("/imports", async (request, response) => {
  const { page: pageNumber, page_size: pageSize } = importPaginationSchema.parse(request.query);
  await pool.query("DELETE FROM admin_company_imports WHERE expires_at < now() AND status <> 'processing'");
  const offset = (pageNumber - 1) * pageSize;
  const [result, count] = await Promise.all([
    pool.query(
    `SELECT i.id, i.original_filename, i.file_format, i.status, i.total_rows, i.valid_rows, i.invalid_rows,
            i.duplicate_rows, i.possible_duplicate_rows, i.created_count, i.skipped_count, i.failed_count,
            i.created_at, i.updated_at, i.completed_at, i.duration_ms,
            coalesce(a.display_name, 'Former administrator') AS administrator_name,
            i.expires_at
       FROM admin_company_imports i
       LEFT JOIN admin_users a ON a.id = i.admin_user_id
      WHERE i.admin_user_id = $1
      ORDER BY i.created_at DESC
      LIMIT $2 OFFSET $3`,
    [request.admin!.id, pageSize, offset],
    ),
    pool.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM admin_company_imports WHERE admin_user_id = $1",
      [request.admin!.id],
    ),
  ]);
  response.json({
    data: result.rows,
    pagination: { page: pageNumber, page_size: pageSize, total: count.rows[0]!.total },
  });
});

adminRouter.get("/imports/:importId", async (request, response) => {
  const { importId } = importIdSchema.parse(request.params);
  response.json({ data: await getImportDetails(importId, request.admin!.id) });
});

adminRouter.delete("/imports/:importId", async (request, response) => {
  const { importId } = importIdSchema.parse(request.params);
  const result = await pool.query(
    `DELETE FROM admin_company_imports
      WHERE id = $1 AND admin_user_id = $2 AND status IN ('uploaded', 'validated')`,
    [importId, request.admin!.id],
  );
  if (!result.rowCount) {
    const owned = await pool.query(
      "SELECT status FROM admin_company_imports WHERE id = $1 AND admin_user_id = $2",
      [importId, request.admin!.id],
    );
    if (!owned.rowCount) throw new AppError("Import run not found.", 404, "IMPORT_NOT_FOUND");
    throw new AppError("An import can only be replaced before execution starts.", 409, "IMPORT_STATE_CONFLICT");
  }
  response.status(204).end();
});

adminRouter.get("/imports/:importId/rows", async (request, response) => {
  const { importId } = importIdSchema.parse(request.params);
  const { page: pageNumber, page_size: pageSize } = importPaginationSchema.parse(request.query);
  await getOwnedImport(importId, request.admin!.id);
  const offset = (pageNumber - 1) * pageSize;
  const result = await pool.query(
    `SELECT r.row_number, r.source_data, r.normalized_payload, r.status, r.match_type, r.matched_company_id,
            r.created_company_id, c.display_name AS created_company_name, r.issues, r.outcome_message,
            count(*) OVER ()::int AS total_rows
       FROM admin_company_import_rows r
       LEFT JOIN companies c ON c.id = r.created_company_id
      WHERE r.import_id = $1
      ORDER BY r.row_number
      LIMIT $2 OFFSET $3`,
    [importId, pageSize, offset],
  );
  response.json({
    data: result.rows.map(({ total_rows: _total, ...row }) => row),
    pagination: { page: pageNumber, page_size: pageSize, total: result.rows[0]?.total_rows ?? 0 },
  });
});

adminRouter.post("/imports/:importId/validate", async (request, response) => {
  const { importId } = importIdSchema.parse(request.params);
  const mappingInput = importMappingSchema.parse(request.body?.mapping ?? {});
  const result = await withTransaction(async (client) => {
    const runResult = await client.query<{
      status: string;
      headers: string[];
    }>(
      `SELECT status, headers FROM admin_company_imports
        WHERE id = $1 AND admin_user_id = $2 FOR UPDATE`,
      [importId, request.admin!.id],
    );
    const run = runResult.rows[0];
    if (!run) throw new AppError("Import run not found.", 404, "IMPORT_NOT_FOUND");
    if (!["uploaded", "validated"].includes(run.status)) {
      throw new AppError("This import can no longer be changed.", 409, "IMPORT_STATE_CONFLICT");
    }
    const headers = run.headers;
    const unknownHeaders = Object.keys(mappingInput).filter((header) => !headers.includes(header));
    if (unknownHeaders.length) throw new AppError("The mapping contains columns that are not in this file.", 400, "IMPORT_INVALID_MAPPING");
    const mapping = Object.fromEntries(headers.map((header) => [header, mappingInput[header] ?? ""])) as ImportMapping;
    const mappedTargets = Object.values(mapping).filter(Boolean);
    if (new Set(mappedTargets).size !== mappedTargets.length) {
      throw new AppError("Each destination field may be mapped from only one source column.", 400, "IMPORT_DUPLICATE_MAPPING");
    }
    if (!Object.values(mapping).includes("display_name")) {
      throw new AppError("Map a source column to Company name before validating.", 400, "IMPORT_DISPLAY_NAME_MAPPING_REQUIRED");
    }

    const sourceRows = await client.query<{ row_number: number; source_data: Record<string, unknown> }>(
      "SELECT row_number, source_data FROM admin_company_import_rows WHERE import_id = $1 ORDER BY row_number",
      [importId],
    );
    const taxonomyResult = await client.query<ImportTaxonomyRow>(
      `SELECT i.id AS industry_id, i.name AS industry_name, i.slug AS industry_slug,
              s.id AS subcategory_id, s.name AS subcategory_name, s.slug AS subcategory_slug
         FROM industries i
         LEFT JOIN subcategories s ON s.industry_id = i.id
        ORDER BY i.name, s.name`,
    );
    const taxonomy = taxonomyResult.rows.filter((row) => row.subcategory_id);
    const seenStrongKeys = new Map<string, { row_number: number; match_type: string }>();
    const seenNames = new Map<string, number>();
    const unmapped = headers.filter((header) => !mapping[header]
      && sourceRows.rows.some((row) => !isBlankImportValue(row.source_data[header])));

    for (const row of sourceRows.rows) {
      const validation = await validateImportRow(client, row.source_data, mapping, taxonomy, row.row_number);
      let status = validation.status;
      let matchType = validation.match?.match_type ?? null;
      let matchedCompanyId = validation.match?.id ?? null;
      let issues = validation.issues;
      const displayName = validation.payload?.display_name.trim().toLocaleLowerCase();

      if (status === "valid" && validation.payload) {
        const duplicate = duplicateKeys(validation.payload)
          .map((key) => ({ key, previous: seenStrongKeys.get(key) }))
          .find((candidate) => candidate.previous);
        if (duplicate?.previous) {
          status = "confirmed_duplicate";
          matchType = duplicate.key.split(":")[0]!;
          issues = [importIssue(
            "duplicate",
            `Duplicates data row ${duplicate.previous.row_number} by ${matchType.replaceAll("_", " ")} and will be skipped.`,
          )];
        } else if (displayName && seenNames.has(displayName)) {
          status = "possible_duplicate";
          matchType = "display_name";
          issues = [importIssue(
            "duplicate",
            `The company name repeats data row ${seenNames.get(displayName)}. Review before importing as a separate company.`,
          )];
        }
      }

      if (displayName && !seenNames.has(displayName)) seenNames.set(displayName, row.row_number);
      if (status === "valid" && validation.payload) {
        for (const key of duplicateKeys(validation.payload)) seenStrongKeys.set(key, { row_number: row.row_number, match_type: key.split(":")[0]! });
      }
      await client.query(
        `UPDATE admin_company_import_rows
            SET normalized_payload = $3::jsonb, status = $4, match_type = $5, matched_company_id = $6,
                issues = $7::jsonb, outcome_message = NULL, updated_at = now()
          WHERE import_id = $1 AND row_number = $2`,
        [
          importId,
          row.row_number,
          validation.payload ? JSON.stringify(validation.payload) : null,
          status,
          matchType,
          matchedCompanyId,
          JSON.stringify(issues),
        ],
      );
    }
    const counts = await client.query<{
      valid: number;
      invalid: number;
      duplicates: number;
      possible: number;
    }>(
      `SELECT count(*) FILTER (WHERE status = 'valid')::int AS valid,
              count(*) FILTER (WHERE status = 'invalid')::int AS invalid,
              count(*) FILTER (WHERE status = 'confirmed_duplicate')::int AS duplicates,
              count(*) FILTER (WHERE status = 'possible_duplicate')::int AS possible
         FROM admin_company_import_rows WHERE import_id = $1`,
      [importId],
    );
    await client.query(
      `UPDATE admin_company_imports
          SET status = 'validated', mapping = $3::jsonb, valid_rows = $4, invalid_rows = $5,
              duplicate_rows = $6, possible_duplicate_rows = $7, unmapped_columns = $8::jsonb,
              updated_at = now()
        WHERE id = $1 AND admin_user_id = $2`,
      [
        importId,
        request.admin!.id,
        JSON.stringify(mapping),
        counts.rows[0]!.valid,
        counts.rows[0]!.invalid,
        counts.rows[0]!.duplicates,
        counts.rows[0]!.possible,
        JSON.stringify(unmapped),
      ],
    );
    return { mapping, unmapped_columns: unmapped, ...counts.rows[0]! };
  });
  response.json({ data: { ...(await getImportDetails(importId, request.admin!.id)), validation: result } });
});

adminRouter.post("/imports/:importId/execute", async (request, response) => {
  const { importId } = importIdSchema.parse(request.params);
  const confirmation = importConfirmationSchema.parse(request.body ?? {});
  const possibleRows = [...new Set(confirmation.include_possible_duplicate_rows)];
  const startedAt = Date.now();
  const start = await withTransaction(async (client) => {
    const result = await client.query<{
      status: string;
      unmapped_columns: string[];
      processing_started_at: string | null;
    }>(
      `SELECT status, unmapped_columns, processing_started_at
         FROM admin_company_imports WHERE id = $1 AND admin_user_id = $2 FOR UPDATE`,
      [importId, request.admin!.id],
    );
    const run = result.rows[0];
    if (!run) throw new AppError("Import run not found.", 404, "IMPORT_NOT_FOUND");
    if (run.status === "completed" || run.status === "completed_with_errors") return { finished: true };
    if (!["validated", "processing"].includes(run.status)) {
      throw new AppError("Validate this import before confirming it.", 409, "IMPORT_STATE_CONFLICT");
    }
    if (run.unmapped_columns.length && !confirmation.acknowledge_unmapped) {
      throw new AppError("Confirm that unmapped columns will be ignored before starting this import.", 422, "IMPORT_UNMAPPED_ACK_REQUIRED");
    }
    if (run.status === "validated") {
      if (possibleRows.length) {
        const selected = await client.query<{ row_number: number }>(
          `SELECT row_number FROM admin_company_import_rows
            WHERE import_id = $1 AND row_number = ANY($2::int[]) AND status = 'possible_duplicate'`,
          [importId, possibleRows],
        );
        if (selected.rowCount !== possibleRows.length) {
          throw new AppError("One or more selected possible-duplicate rows are no longer available.", 409, "IMPORT_ROW_STATE_CONFLICT");
        }
        await client.query(
          `UPDATE admin_company_import_rows SET status = 'valid', updated_at = now()
            WHERE import_id = $1 AND row_number = ANY($2::int[]) AND status = 'possible_duplicate'`,
          [importId, possibleRows],
        );
      }
      await client.query(
        `UPDATE admin_company_import_rows
            SET status = 'skipped_duplicate',
                outcome_message = coalesce(outcome_message, 'Skipped as a confirmed or unselected possible duplicate.'),
                updated_at = now()
          WHERE import_id = $1 AND (status = 'confirmed_duplicate' OR (status = 'possible_duplicate' AND NOT (row_number = ANY($2::int[]))))`,
        [importId, possibleRows],
      );
    }
    await client.query(
      `UPDATE admin_company_imports
          SET status = 'processing', processing_started_at = coalesce(processing_started_at, now()), updated_at = now()
        WHERE id = $1 AND admin_user_id = $2`,
      [importId, request.admin!.id],
    );
    return { finished: false };
  });
  if (start.finished) {
    response.json({ data: await getImportDetails(importId, request.admin!.id) });
    return;
  }

  const pendingRows = await pool.query<{ row_number: number }>(
    `SELECT row_number FROM admin_company_import_rows
      WHERE import_id = $1 AND status = 'valid' ORDER BY row_number`,
    [importId],
  );
  for (const { row_number: rowNumber } of pendingRows.rows) {
    let companyId: string | undefined;
    let rowOutcome = "";
    try {
      const outcome = await withTransaction(async (client) => {
        const selected = await client.query<{
          status: string;
          normalized_payload: unknown;
          matched_company_id: string | null;
        }>(
          `SELECT status, normalized_payload, matched_company_id
             FROM admin_company_import_rows
            WHERE import_id = $1 AND row_number = $2 FOR UPDATE`,
          [importId, rowNumber],
        );
        const row = selected.rows[0];
        if (!row || row.status !== "valid") return { kind: "already_handled" as const };
        const parsed = createCompanySchema.safeParse(row.normalized_payload);
        if (!parsed.success) {
          const issues = parsed.error.issues.map((issue) => importIssue(issue.path.join(".") || "row", issue.message));
          await client.query(
            `UPDATE admin_company_import_rows SET status = 'failed', issues = $3::jsonb,
                    outcome_message = 'The staged values failed backend validation; validate the file again.',
                    updated_at = now()
              WHERE import_id = $1 AND row_number = $2`,
            [importId, rowNumber, JSON.stringify(issues)],
          );
          return { kind: "failed" as const };
        }
        await lockCompanyIdentity(client, parsed.data);
        const existing = await findExistingCompanyMatch(client, parsed.data);
        if (existing) {
          const wasApprovedPossibleMatch = existing.match_type === "display_name"
            && row.matched_company_id === existing.id
            && possibleRows.includes(rowNumber);
          if (!wasApprovedPossibleMatch) {
            const confirmed = existing.match_type !== "display_name";
            const message = confirmed
              ? `A company appeared since validation and now matches by ${existing.match_type.replaceAll("_", " ")}; this row was skipped.`
              : `A company with this name appeared since validation; review is required.`;
            await client.query(
              `UPDATE admin_company_import_rows
                  SET status = $3, match_type = $4, matched_company_id = $5, outcome_message = $6,
                      issues = $7::jsonb, updated_at = now()
                WHERE import_id = $1 AND row_number = $2`,
              [
                importId,
                rowNumber,
                confirmed ? "skipped_duplicate" : "possible_duplicate",
                existing.match_type,
                existing.id,
                message,
                JSON.stringify([importIssue("duplicate", message)]),
              ],
            );
            return { kind: "skipped" as const };
          }
        }
        const id = await createCompanyRecord(client, request.admin!.id, parsed.data);
        await client.query(
          `UPDATE admin_company_import_rows SET status = 'created', created_company_id = $3,
                  outcome_message = NULL, updated_at = now()
            WHERE import_id = $1 AND row_number = $2`,
          [importId, rowNumber, id],
        );
        return { kind: "created" as const, companyId: id };
      });
      if (outcome.kind === "created") {
        companyId = outcome.companyId;
      } else if (outcome.kind === "failed") {
        rowOutcome = "The staged values failed backend validation.";
      }
    } catch (error) {
      rowOutcome = error instanceof AppError
        ? error.message
        : "The company could not be created because the database rejected this row.";
      logger.error({ err: error, importId, rowNumber }, "Company import row failed");
      await pool.query(
        `UPDATE admin_company_import_rows
            SET status = 'failed', outcome_message = $3,
                issues = $4::jsonb, updated_at = now()
          WHERE import_id = $1 AND row_number = $2 AND status = 'valid'`,
        [importId, rowNumber, rowOutcome, JSON.stringify([importIssue("row", rowOutcome)])],
      );
    }
    if (rowOutcome && companyId) {
      await pool.query(
        `UPDATE admin_company_import_rows SET outcome_message = $3, updated_at = now()
          WHERE import_id = $1 AND row_number = $2 AND status = 'created'`,
        [importId, rowNumber, rowOutcome],
      );
    }
  }

  const result = await withTransaction(async (client) => {
    const counts = await client.query<{
      created: number;
      skipped: number;
      invalid: number;
      failed: number;
      pending: number;
    }>(
      `SELECT count(*) FILTER (WHERE status = 'created')::int AS created,
              count(*) FILTER (WHERE status = 'skipped_duplicate')::int AS skipped,
              count(*) FILTER (WHERE status = 'invalid')::int AS invalid,
              count(*) FILTER (WHERE status = 'failed')::int AS failed,
              count(*) FILTER (WHERE status = 'valid')::int AS pending
         FROM admin_company_import_rows WHERE import_id = $1`,
      [importId],
    );
    const countsRow = counts.rows[0]!;
    const allDone = countsRow.pending === 0;
    const status = allDone
      ? countsRow.invalid + countsRow.failed > 0 ? "completed_with_errors" : "completed"
      : "processing";
    if (allDone) {
      await client.query(
        `UPDATE admin_company_import_rows
            SET source_data = '{}'::jsonb, normalized_payload = NULL, updated_at = now()
          WHERE import_id = $1 AND status = 'created'`,
        [importId],
      );
    }
    await client.query(
      `UPDATE admin_company_imports
          SET status = $2, created_count = $3, skipped_count = $4, failed_count = $5,
              duration_ms = CASE WHEN $6 THEN (extract(epoch FROM now() - processing_started_at) * 1000)::int ELSE duration_ms END,
              completed_at = CASE WHEN $6 THEN now() ELSE NULL END,
              updated_at = now()
        WHERE id = $1 AND admin_user_id = $7`,
      [
        importId,
        status,
        countsRow.created,
        countsRow.skipped,
        countsRow.failed,
        allDone,
        request.admin!.id,
      ],
    );
    return { ...countsRow, status };
  });
  response.json({
    data: {
      ...(await getImportDetails(importId, request.admin!.id)),
      result: { ...result, duration_ms: Date.now() - startedAt },
    },
  });
});

adminRouter.get("/imports/:importId/errors.csv", async (request, response) => {
  const { importId } = importIdSchema.parse(request.params);
  const run = await getOwnedImport(importId, request.admin!.id);
  const headers = run.headers as string[];
  const result = await pool.query<{
    row_number: number;
    source_data: Record<string, unknown>;
    status: string;
    issues: ImportIssue[];
    outcome_message: string | null;
  }>(
    `SELECT row_number, source_data, status, issues, outcome_message
       FROM admin_company_import_rows
      WHERE import_id = $1 AND status IN ('invalid', 'confirmed_duplicate', 'possible_duplicate', 'skipped_duplicate', 'failed')
      ORDER BY row_number`,
    [importId],
  );
  sendImportCsv(
    response,
    `project-atlas-import-errors-${importId.slice(0, 8)}.csv`,
    ["data_row", ...headers, "status", "issues", "outcome"],
    result.rows.map((row) => [
      row.row_number,
      ...headers.map((header) => row.source_data[header] ?? ""),
      row.status,
      row.issues.map((issue) => `${issue.path}: ${issue.message}`).join(" | "),
      row.outcome_message ?? "",
    ]),
  );
});

adminRouter.get("/imports/:importId/summary.csv", async (request, response) => {
  const { importId } = importIdSchema.parse(request.params);
  const run = await getImportDetails(importId, request.admin!.id);
  sendImportCsv(response, `project-atlas-import-summary-${importId.slice(0, 8)}.csv`, ["metric", "value"], [
    ["filename", run.original_filename],
    ["status", run.status],
    ["total_rows", run.total_rows],
    ["valid_rows", run.valid_rows],
    ["invalid_rows", run.invalid_rows],
    ["confirmed_duplicate_rows", run.duplicate_rows],
    ["possible_duplicate_rows", run.possible_duplicate_rows],
    ["created_companies", run.progress.created],
    ["skipped_duplicates", run.progress.skipped],
    ["database_failures", run.progress.failed],
    ["processing_duration_ms", run.duration_ms ?? ""],
    ["created_at", run.created_at],
    ["completed_at", run.completed_at ?? ""],
  ]);
});

adminRouter.post("/companies", async (request, response) => {
  const { publish_draft_version: publishDraftVersion, ...body } = createCompanySchema.parse(request.body ?? {});
  const companyId = await withTransaction((client) =>
    createCompanyRecord(client, request.admin!.id, body, publishDraftVersion),
  );
  response.status(201).location(`/api/companies/${companyId}`).json({ data: await getCompanyProfile(companyId) });
});

adminRouter.patch("/companies/:companyId", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const body = updateCompanySchema.parse(request.body ?? {});
  await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    if (body.website) await assertNoWebsiteDuplicate(client, body.website, companyId);
    if (body.parent_company_id) {
      if (body.parent_company_id === companyId) {
        throw new AppError("A company cannot be its own parent", 422, "INVALID_REFERENCE");
      }
      const parent = await client.query("SELECT 1 FROM companies WHERE id = $1", [body.parent_company_id]);
      if (!parent.rowCount) throw new AppError("The parent company does not exist", 422, "INVALID_REFERENCE");
    }
    const set = assignments(body, 2);
    await client.query(`UPDATE companies SET ${set.sql} WHERE id = $1`, [companyId, ...set.values]);
  });
  response.json({ data: await getCompanyProfile(companyId) });
});

adminRouter.patch("/companies/:companyId/profile", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const body = profileSchema.refine((value) => Object.keys(value).length > 0, "Provide at least one field to update").parse(request.body ?? {});
  await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    await upsertProfile(client, companyId, body);
  });
  response.json({ data: await getCompanyProfile(companyId) });
});

adminRouter.put("/companies/:companyId/classifications", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const { classifications } = z.object({ classifications: classificationsSchema }).strict().parse(request.body ?? {});
  await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    await replaceClassifications(client, companyId, classifications);
  });
  response.json({ data: await getCompanyProfile(companyId) });
});

adminRouter.put("/companies/:companyId/business-types", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const { business_types: types } = z.object({ business_types: businessTypesSchema }).strict().parse(request.body ?? {});
  await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    await replaceBusinessTypes(client, companyId, types);
  });
  response.json({ data: await getCompanyProfile(companyId) });
});

// Locations --------------------------------------------------------------------------------------

adminRouter.post("/companies/:companyId/locations", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const { source_id: sourceId, ...location } = createLocationSchema.parse(request.body ?? {});
  const created = await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const result = await client.query(
      `INSERT INTO company_locations (company_id, location_name, address_line_1, address_line_2, locality, region, postal_code, country_code, location_type, is_headquarters)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ${LOCATION_RETURNING}`,
      [companyId, location.location_name ?? null, location.address_line_1 ?? null, location.address_line_2 ?? null, location.locality ?? null,
        location.region ?? null, location.postal_code ?? null, location.country_code, location.location_type, location.is_headquarters ?? false],
    );
    const row = result.rows[0];
    if (sourceId) {
      const value = [location.location_name, location.address_line_1, location.locality, location.region, location.country_code].filter(Boolean).join(", ");
      await recordFieldEvidence(client, companyId, sourceId, "location", value, { location_id: row.id });
    }
    return row;
  });
  response.status(201).json({ data: created });
});

adminRouter.patch("/companies/:companyId/locations/:locationId", async (request, response) => {
  const { companyId, locationId } = params.location.parse(request.params);
  const body = updateLocationSchema.parse(request.body ?? {});
  const updated = await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const set = assignments(body, 3);
    const result = await client.query(
      `UPDATE company_locations SET ${set.sql} WHERE id = $1 AND company_id = $2 ${LOCATION_RETURNING}`,
      [locationId, companyId, ...set.values],
    );
    if (!result.rowCount) throw new AppError("Location not found for this company", 404, "LOCATION_NOT_FOUND");
    return result.rows[0];
  });
  response.json({ data: updated });
});

adminRouter.delete("/companies/:companyId/locations/:locationId", async (request, response) => {
  const { companyId, locationId } = params.location.parse(request.params);
  await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const exists = await client.query("SELECT 1 FROM company_locations WHERE id = $1 AND company_id = $2", [locationId, companyId]);
    if (!exists.rowCount) throw new AppError("Location not found for this company", 404, "LOCATION_NOT_FOUND");
    await assertNoEvidence(client, "location_id", locationId);
    await client.query("DELETE FROM company_locations WHERE id = $1 AND company_id = $2", [locationId, companyId]);
  });
  response.status(204).end();
});

// Products and services ------------------------------------------------------------------------

adminRouter.post("/companies/:companyId/products-services", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const { source_id: sourceId, ...offering } = createOfferingSchema.parse(request.body ?? {});
  const created = await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const result = await client.query(
      `INSERT INTO products_services (company_id, name, description, offering_type) VALUES ($1, $2, $3, $4)
       RETURNING id, company_id, name, description, offering_type, created_at, updated_at`,
      [companyId, offering.name, offering.description ?? null, offering.offering_type],
    );
    const row = result.rows[0];
    if (sourceId) await recordFieldEvidence(client, companyId, sourceId, "product_service", offering.name, { product_service_id: row.id });
    return row;
  });
  response.status(201).json({ data: created });
});

adminRouter.patch("/companies/:companyId/products-services/:offeringId", async (request, response) => {
  const { companyId, offeringId } = params.offering.parse(request.params);
  const body = updateOfferingSchema.parse(request.body ?? {});
  const updated = await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const set = assignments(body, 3);
    const result = await client.query(
      `UPDATE products_services SET ${set.sql} WHERE id = $1 AND company_id = $2
       RETURNING id, company_id, name, description, offering_type, created_at, updated_at`,
      [offeringId, companyId, ...set.values],
    );
    if (!result.rowCount) throw new AppError("Offering not found for this company", 404, "OFFERING_NOT_FOUND");
    return result.rows[0];
  });
  response.json({ data: updated });
});

adminRouter.delete("/companies/:companyId/products-services/:offeringId", async (request, response) => {
  const { companyId, offeringId } = params.offering.parse(request.params);
  await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const exists = await client.query("SELECT 1 FROM products_services WHERE id = $1 AND company_id = $2", [offeringId, companyId]);
    if (!exists.rowCount) throw new AppError("Offering not found for this company", 404, "OFFERING_NOT_FOUND");
    await assertNoEvidence(client, "product_service_id", offeringId);
    await client.query("DELETE FROM products_services WHERE id = $1 AND company_id = $2", [offeringId, companyId]);
  });
  response.status(204).end();
});

// Public business contacts ---------------------------------------------------------------------

const CONTACT_RETURNING = "RETURNING id, company_id, contact_type, value, label, location_id, created_at, updated_at";

adminRouter.post("/companies/:companyId/contacts", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const { source_id: sourceId, ...contact } = createContactSchema.parse(request.body ?? {});
  const created = await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const result = await client.query(
      `INSERT INTO company_contacts (company_id, contact_type, value, label, location_id) VALUES ($1, $2, $3, $4, $5) ${CONTACT_RETURNING}`,
      [companyId, contact.contact_type, contact.value, contact.label, contact.location_id ?? null],
    );
    const row = result.rows[0];
    if (sourceId) {
      await recordFieldEvidence(client, companyId, sourceId, contact.contact_type === "email" ? "public_email" : "public_phone", contact.value, { contact_id: row.id });
    }
    return row;
  });
  response.status(201).json({ data: created });
});

adminRouter.patch("/companies/:companyId/contacts/:contactId", async (request, response) => {
  const { companyId, contactId } = params.contact.parse(request.params);
  const body = updateContactSchema.parse(request.body ?? {});
  const updated = await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const set = assignments(body, 3);
    const result = await client.query(
      `UPDATE company_contacts SET ${set.sql} WHERE id = $1 AND company_id = $2 ${CONTACT_RETURNING}`,
      [contactId, companyId, ...set.values],
    );
    if (!result.rowCount) throw new AppError("Contact not found for this company", 404, "CONTACT_NOT_FOUND");
    return result.rows[0];
  });
  response.json({ data: updated });
});

adminRouter.delete("/companies/:companyId/contacts/:contactId", async (request, response) => {
  const { companyId, contactId } = params.contact.parse(request.params);
  await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const exists = await client.query("SELECT 1 FROM company_contacts WHERE id = $1 AND company_id = $2", [contactId, companyId]);
    if (!exists.rowCount) throw new AppError("Contact not found for this company", 404, "CONTACT_NOT_FOUND");
    await assertNoEvidence(client, "contact_id", contactId);
    await client.query("DELETE FROM company_contacts WHERE id = $1 AND company_id = $2", [contactId, companyId]);
  });
  response.status(204).end();
});

// Research sources and verification --------------------------------------------------------------

adminRouter.post("/companies/:companyId/sources", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const body = createSourceSchema.parse(request.body ?? {});
  const created = await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const source = await client.query(
      `INSERT INTO research_sources (name, source_type, url, publisher, platform, published_at, accessed_at, notes)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8)
       RETURNING id, name, source_type, url, publisher, platform, published_at, accessed_at`,
      [body.name, body.source_type, body.url, body.publisher ?? null, body.platform, body.published_at ?? null, body.accessed_at, body.evidence_notes ?? null],
    );
    const row = source.rows[0];
    const evidenceId = uuidV5(
      `project-atlas:source-evidence:${companyId}:${row.id}:${createHash("sha1").update(body.information_supported, "utf8").digest("hex")}`,
    );
    await client.query(
      `INSERT INTO company_source_evidence (id, company_id, source_id, information_supported, evidence_notes, source_quality, access_status, accessed_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'accessed', $7::date)`,
      [evidenceId, companyId, row.id, body.information_supported, body.evidence_notes ?? null, body.source_quality, body.accessed_at],
    );
    return { ...row, evidence: [{ information_supported: body.information_supported, source_quality: body.source_quality, access_status: "accessed", accessed_at: body.accessed_at }] };
  });
  response.status(201).json({ data: created });
});

adminRouter.post("/companies/:companyId/verifications", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const body = verificationSchema.parse(request.body ?? {});
  const admin = request.admin!;
  const review = await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    if (EVIDENCE_BACKED_STATUSES.has(body.status)) {
      if (!body.source_id) {
        throw new AppError(`Status '${body.status}' requires source_id of an accessed research source of this company`, 422, "VERIFICATION_EVIDENCE_REQUIRED");
      }
      await linkedSource(client, companyId, body.source_id);
    } else if (body.source_id) {
      await linkedSource(client, companyId, body.source_id);
    }
    const inserted = await client.query(
      `INSERT INTO company_verifications (company_id, source_id, reviewed_by, status, notes, verified_at)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $4 = 'verified' THEN now() END)
       RETURNING id, company_id, source_id, status, notes, verified_at, created_at`,
      [companyId, body.source_id ?? null, admin.id, body.status, body.notes],
    );
    await client.query("UPDATE companies SET verification_status = $2 WHERE id = $1", [companyId, body.status]);
    return { ...inserted.rows[0], reviewed_by: { id: admin.id, display_name: admin.display_name } };
  });
  response.status(201).json({ data: review });
});

/** Records an identity conclusion. The research status is left alone; the change is kept in the history. */
adminRouter.put("/companies/:companyId/identity", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const body = identitySchema.parse(request.body ?? {});
  await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    if (body.status === "verified" && !body.source_id) {
      throw new AppError("Identity 'verified' requires source_id of an accessed research source of this company", 422, "VERIFICATION_EVIDENCE_REQUIRED");
    }
    if (body.source_id) await linkedSource(client, companyId, body.source_id);
    const before = await client.query<{ identity_status: string }>("SELECT identity_status FROM companies WHERE id = $1", [companyId]);
    await client.query(
      "UPDATE companies SET identity_status = $2, identity_basis = $3, identity_checked_at = (now() AT TIME ZONE 'UTC')::date WHERE id = $1",
      [companyId, body.status, body.basis],
    );
    await client.query(
      "INSERT INTO company_verifications (company_id, source_id, reviewed_by, status, notes) VALUES ($1, $2, $3, 'pending', $4)",
      [companyId, body.source_id ?? null, request.admin!.id,
        `Identity review only; research status unchanged. Identity ${before.rows[0]!.identity_status} -> ${body.status}: ${body.basis}`],
    );
  });
  response.json({ data: await getCompanyProfile(companyId) });
});

adminRouter.patch("/companies/:companyId/field-evidence/:evidenceId", async (request, response) => {
  const { companyId, evidenceId } = params.evidence.parse(request.params);
  const body = fieldEvidenceReviewSchema.parse(request.body ?? {});
  const updated = await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    const result = await client.query(
      `UPDATE company_field_evidence
          SET verification_status = $3,
              evidence_notes = CASE WHEN $5::boolean THEN $4 ELSE evidence_notes END,
              reviewed_by = $6,
              verified_at = CASE WHEN $3 = 'verified' THEN now() END
        WHERE id = $1 AND company_id = $2
        RETURNING id, field_name, field_value, source_id, location_id, product_service_id, contact_id, basis,
                  evidence_notes, verification_status, accessed_at::text AS accessed_at, verified_at`,
      [evidenceId, companyId, body.verification_status, body.evidence_notes ?? null, body.evidence_notes !== undefined, request.admin!.id],
    );
    if (!result.rowCount) throw new AppError("Field evidence not found for this company", 404, "FIELD_EVIDENCE_NOT_FOUND");
    return result.rows[0];
  });
  response.json({ data: updated });
});
