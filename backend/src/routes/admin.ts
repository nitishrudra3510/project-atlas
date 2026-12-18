import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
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
import { getCompanyProfile } from "../services/company-profile.js";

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
  })
  .strict();
const PROFILE_COLUMNS = Object.keys(profileSchema.shape);

const classificationSchema = z
  .object({
    industry_id: uuid,
    subcategory_id: uuid,
    role: z.enum(CLASSIFICATION_ROLES),
    evidence_source_id: uuid.nullable().optional(),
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

const createCompanySchema = z
  .object({
    ...companyFields,
    classifications: classificationsSchema.optional(),
    profile: profileSchema.optional(),
    business_types: businessTypesSchema.optional(),
  })
  .strict();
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

/** Locks the company row for the transaction so concurrent admin edits serialise. */
async function lockCompany(client: PoolClient, companyId: string) {
  const result = await client.query("SELECT id FROM companies WHERE id = $1 FOR UPDATE", [companyId]);
  if (!result.rowCount) throw new AppError("Company not found", 404, "COMPANY_NOT_FOUND");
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
  const values = Object.fromEntries(Object.entries(profile).filter(([column]) => PROFILE_COLUMNS.includes(column)));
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

adminRouter.post("/companies", async (request, response) => {
  const body = createCompanySchema.parse(request.body ?? {});
  const companyId = await withTransaction(async (client) => {
    await assertNoWebsiteDuplicate(client, body.website);
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO companies (display_name, legal_name, website, description, registration_number, registration_country_code)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [body.display_name, body.legal_name ?? null, body.website ?? null, body.description ?? null, body.registration_number ?? null, body.registration_country_code ?? null],
    );
    const id = inserted.rows[0]!.id;
    await upsertProfile(client, id, body.profile ?? {});
    if (body.classifications) await replaceClassifications(client, id, body.classifications);
    if (body.business_types) await replaceBusinessTypes(client, id, body.business_types);
    return id;
  });
  response.status(201).location(`/api/companies/${companyId}`).json({ data: await getCompanyProfile(companyId) });
});

adminRouter.patch("/companies/:companyId", async (request, response) => {
  const { companyId } = params.company.parse(request.params);
  const body = updateCompanySchema.parse(request.body ?? {});
  await withTransaction(async (client) => {
    await lockCompany(client, companyId);
    if (body.website) await assertNoWebsiteDuplicate(client, body.website, companyId);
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
    await client.query(
      `INSERT INTO company_source_evidence (company_id, source_id, information_supported, evidence_notes, source_quality, access_status, accessed_at)
       VALUES ($1, $2, $3, $4, $5, 'accessed', $6::date)`,
      [companyId, row.id, body.information_supported, body.evidence_notes ?? null, body.source_quality, body.accessed_at],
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
