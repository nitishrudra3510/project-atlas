import { z } from "zod";
import { pool } from "../db/pool.js";
import { BUSINESS_TYPES, DOCUMENTATION_STATUSES, EMPLOYEE_RANGES, IDENTITY_STATUSES, VERIFICATION_STATUSES } from "../domain/vocabulary.js";

export const MAX_PAGE_SIZE = 100;
const MAX_LIST_VALUES = 20;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Accepts `?x=a,b` and `?x=a&x=b`; empty values are ignored. Lists whose values contain commas
 * (employee ranges such as "10,001+") pass `splitOnComma = false` and accept repeated parameters only.
 */
const listOf = <T extends z.ZodType>(item: T, splitOnComma = true) =>
  z.preprocess((value) => {
    if (value === undefined) return undefined;
    const items = (Array.isArray(value) ? value : [value])
      .flatMap((entry) => (splitOnComma ? String(entry).split(",") : [String(entry)]))
      .map((entry) => entry.trim())
      .filter(Boolean);
    return items.length ? items : undefined;
  }, z.array(item).max(MAX_LIST_VALUES).optional());

const identifier = z.string().refine((value) => UUID.test(value) || SLUG.test(value), "Must be a UUID or a lowercase slug");
/** Matches a controlled value ignoring case and thousands separators ("10001+" = "10,001+"). */
const caseInsensitive = <T extends readonly string[]>(values: T, label: string) => {
  const key = (value: string) => value.toLowerCase().replace(/,/g, "");
  const byKey = new Map(values.map((value) => [key(value), value]));
  return z.string().transform((value, context) => {
    const canonical = byKey.get(key(value));
    if (!canonical) {
      context.addIssue({ code: "custom", message: `Unknown ${label}. Allowed: ${values.join(", ")}` });
      return z.NEVER;
    }
    return canonical as T[number];
  });
};
const singleText = (max: number) => z.preprocess(
  (value) => (Array.isArray(value) ? value[value.length - 1] : value),
  z.string().trim().max(max).optional().transform((value) => (value ? value : undefined)),
);
const year = z.coerce.number().int().min(1000).max(2100).optional();

export const SORT_FIELDS = ["name", "founded_year", "employee_range", "verification_status", "identity_status", "documentation"] as const;

const companyListFilterShape = {
  q: singleText(200),
  industry: listOf(identifier),
  subcategory: listOf(identifier),
  country: listOf(z.string().transform((value) => value.toUpperCase()).pipe(z.string().regex(/^[A-Z]{2}$/, "Must be an ISO 3166-1 alpha-2 code"))),
  location: singleText(100),
  business_type: listOf(caseInsensitive(BUSINESS_TYPES, "business type")),
  employee_range: listOf(caseInsensitive(EMPLOYEE_RANGES, "employee range"), false),
  founded_from: year,
  founded_to: year,
  identity_status: listOf(z.enum(IDENTITY_STATUSES)),
  documentation_status: listOf(z.enum(DOCUMENTATION_STATUSES)),
  verification_status: listOf(z.enum(VERIFICATION_STATUSES)),
  sort: z.enum(SORT_FIELDS).default("name"),
  order: z.enum(["asc", "desc"]).default("asc"),
};
const pageShape = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  page_size: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
};
const foundedRangeValid = (query: { founded_from?: number; founded_to?: number }) =>
  query.founded_from === undefined || query.founded_to === undefined || query.founded_from <= query.founded_to;
const foundedRangeIssue = {
  message: "founded_from must not be later than founded_to",
  path: ["founded_from"],
};
export const companyListFilterSchema = z.object(companyListFilterShape).strict().refine(foundedRangeValid, foundedRangeIssue);
export const companyListQuerySchema = z.object({ ...companyListFilterShape, ...pageShape }).strict().refine(foundedRangeValid, foundedRangeIssue);

export type CompanyListQuery = z.infer<typeof companyListQuerySchema>;

/** Escapes LIKE wildcards so user text is matched literally. */
export const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const EMPLOYEE_ORDER = `ARRAY[${EMPLOYEE_RANGES.map((value) => `'${value}'`).join(", ")}]::text[]`;
const IDENTITY_ORDER = `ARRAY[${IDENTITY_STATUSES.map((value) => `'${value}'`).join(", ")}]::text[]`;
const STATUS_ORDER = `ARRAY[${VERIFICATION_STATUSES.map((value) => `'${value}'`).join(", ")}]::text[]`;

/** Allowlisted ORDER BY expressions; user input never reaches the SQL text. */
const SORT_EXPRESSIONS: Record<(typeof SORT_FIELDS)[number], string> = {
  name: "c.normalized_name",
  founded_year: "p.founded_year",
  employee_range: `array_position(${EMPLOYEE_ORDER}, p.employee_range)`,
  verification_status: `array_position(${STATUS_ORDER}, c.verification_status)`,
  identity_status: `array_position(${IDENTITY_ORDER}, c.identity_status)`,
  documentation: "d.documented_fields",
};

export function buildCompanyFilter(query: CompanyListQuery) {
  const params: unknown[] = [];
  const conditions: string[] = [];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (query.q) {
    const pattern = param(likePattern(query.q));
    conditions.push(`(c.display_name ILIKE ${pattern} OR c.legal_name ILIKE ${pattern} OR c.website ILIKE ${pattern}
      OR c.description ILIKE ${pattern}
      OR EXISTS (SELECT 1 FROM products_services ps WHERE ps.company_id = c.id AND ps.name ILIKE ${pattern}))`);
  }
  if (query.industry) {
    const values = param(query.industry);
    conditions.push(`EXISTS (SELECT 1 FROM company_subcategories cs JOIN industries i ON i.id = cs.industry_id
      WHERE cs.company_id = c.id AND (i.slug = ANY(${values}::text[]) OR i.id::text = ANY(${values}::text[])))`);
  }
  if (query.subcategory) {
    const values = param(query.subcategory);
    conditions.push(`EXISTS (SELECT 1 FROM company_subcategories cs JOIN subcategories s ON s.id = cs.subcategory_id
      WHERE cs.company_id = c.id AND (s.slug = ANY(${values}::text[]) OR s.id::text = ANY(${values}::text[])))`);
  }
  if (query.country) {
    const values = param(query.country);
    conditions.push(`EXISTS (SELECT 1 FROM company_locations l WHERE l.company_id = c.id AND l.country_code::text = ANY(${values}::text[]))`);
  }
  if (query.location) {
    const pattern = param(likePattern(query.location));
    const code = param(query.location.toUpperCase());
    conditions.push(`EXISTS (SELECT 1 FROM company_locations l WHERE l.company_id = c.id
      AND (l.locality ILIKE ${pattern} OR l.region ILIKE ${pattern} OR l.location_name ILIKE ${pattern} OR l.country_code::text = ${code}))`);
  }
  if (query.business_type) {
    const values = param(query.business_type);
    conditions.push(`EXISTS (SELECT 1 FROM company_business_types bt WHERE bt.company_id = c.id AND bt.business_type = ANY(${values}::text[]))`);
  }
  if (query.employee_range) conditions.push(`p.employee_range = ANY(${param(query.employee_range)}::text[])`);
  if (query.founded_from !== undefined) conditions.push(`p.founded_year >= ${param(query.founded_from)}`);
  if (query.founded_to !== undefined) conditions.push(`p.founded_year <= ${param(query.founded_to)}`);
  if (query.identity_status) conditions.push(`c.identity_status = ANY(${param(query.identity_status)}::text[])`);
  if (query.documentation_status) conditions.push(`d.documentation_status = ANY(${param(query.documentation_status)}::text[])`);
  if (query.verification_status) conditions.push(`c.verification_status = ANY(${param(query.verification_status)}::text[])`);

  return { where: conditions.length ? `WHERE ${conditions.join("\n  AND ")}` : "", params };
}

export function buildOrderBy(query: Pick<CompanyListQuery, "sort" | "order">) {
  const direction = query.order === "desc" ? "DESC" : "ASC";
  const primary = SORT_EXPRESSIONS[query.sort];
  return query.sort === "name"
    ? `ORDER BY ${primary} ${direction}, c.id`
    : `ORDER BY ${primary} ${direction} NULLS LAST, c.normalized_name ASC, c.id`;
}

export interface CompanySummary {
  id: string;
  display_name: string;
  legal_name: string | null;
  website: string | null;
  description: string | null;
  logo_url: string | null;
  identity_status: string;
  documentation_status: string;
  missing_fields: string[];
  verification_status: string;
  founded_year: number | null;
  employee_range: string | null;
  industry: { id: string; name: string; slug: string } | null;
  subcategory: { id: string; name: string; slug: string } | null;
  headquarters: { location_name: string | null; locality: string | null; region: string | null; country_code: string } | null;
  countries: string[];
  business_types: string[];
}

/** Which companies a list includes. Public lists always use "active"; archived companies are admin-only. */
export const ARCHIVE_SCOPES = ["active", "archived", "all"] as const;
export type ArchiveScope = (typeof ARCHIVE_SCOPES)[number];

/** Filters, counts and pages in PostgreSQL; only the requested page is returned to the application. */
export async function listCompanies(query: CompanyListQuery, scope: ArchiveScope = "active") {
  const filter = buildCompanyFilter(query);
  const archiveCondition = scope === "active" ? "c.archived_at IS NULL" : scope === "archived" ? "c.archived_at IS NOT NULL" : null;
  const where = archiveCondition ? (filter.where ? `${filter.where}\n  AND ${archiveCondition}` : `WHERE ${archiveCondition}`) : filter.where;
  const { params } = filter;
  const from = `FROM companies c LEFT JOIN company_profiles p ON p.company_id = c.id
    JOIN company_profile_documentation d ON d.company_id = c.id`;
  const countResult = await pool.query<{ total: number }>(`SELECT count(*)::int AS total ${from} ${where}`, params);
  const total = countResult.rows[0]?.total ?? 0;
  const offset = (query.page - 1) * query.page_size;
  const limitParam = `$${params.length + 1}`;
  const offsetParam = `$${params.length + 2}`;

  const pageResult = await pool.query<CompanySummary>(
    `WITH page AS (
       SELECT c.id, row_number() OVER (${buildOrderBy(query)}) AS position
         ${from}
         ${where}
         ${buildOrderBy(query)}
        LIMIT ${limitParam} OFFSET ${offsetParam}
     )
     SELECT c.id, c.display_name, c.legal_name, c.website, c.description, p.official_logo_url AS logo_url,
            c.identity_status, d.documentation_status, d.missing_fields,
            c.verification_status,${scope === "active" ? "" : " c.archived_at,"} p.founded_year, p.employee_range,
            cls.industry, cls.subcategory, hq.headquarters,
            coalesce(loc.countries, '{}') AS countries, coalesce(bt.business_types, '{}') AS business_types
       FROM page
       JOIN companies c ON c.id = page.id
       JOIN company_profile_documentation d ON d.company_id = c.id
       LEFT JOIN company_profiles p ON p.company_id = c.id
       LEFT JOIN LATERAL (
         SELECT json_build_object('id', i.id, 'name', i.name, 'slug', i.slug) AS industry,
                json_build_object('id', s.id, 'name', s.name, 'slug', s.slug) AS subcategory
           FROM company_subcategories cs
           JOIN industries i ON i.id = cs.industry_id
           JOIN subcategories s ON s.id = cs.subcategory_id
          WHERE cs.company_id = c.id
          ORDER BY (cs.classification_role = 'primary') DESC, s.name
          LIMIT 1
       ) cls ON true
       LEFT JOIN LATERAL (
         SELECT json_build_object('location_name', l.location_name, 'locality', l.locality, 'region', l.region,
                                  'country_code', l.country_code) AS headquarters
           FROM company_locations l
          WHERE l.company_id = c.id AND l.is_headquarters
       ) hq ON true
       LEFT JOIN LATERAL (
         SELECT array_agg(DISTINCT l.country_code::text ORDER BY l.country_code::text) AS countries
           FROM company_locations l WHERE l.company_id = c.id
       ) loc ON true
       LEFT JOIN LATERAL (
         SELECT array_agg(b.business_type ORDER BY b.business_type) AS business_types
           FROM company_business_types b WHERE b.company_id = c.id
       ) bt ON true
      ORDER BY page.position`,
    [...params, query.page_size, offset],
  );

  return {
    data: pageResult.rows,
    pagination: {
      page: query.page,
      page_size: query.page_size,
      total,
      total_pages: Math.ceil(total / query.page_size),
    },
  };
}

/** Returns the complete filtered ID set rather than a visible page, with a caller-provided cap. */
export async function findCompanyIds(query: CompanyListQuery, scope: ArchiveScope, maxRecords: number) {
  const filter = buildCompanyFilter(query);
  const archiveCondition = scope === "active" ? "c.archived_at IS NULL" : scope === "archived" ? "c.archived_at IS NOT NULL" : null;
  const where = archiveCondition ? (filter.where ? `${filter.where}\n  AND ${archiveCondition}` : `WHERE ${archiveCondition}`) : filter.where;
  const from = `FROM companies c LEFT JOIN company_profiles p ON p.company_id = c.id
    JOIN company_profile_documentation d ON d.company_id = c.id`;
  const countResult = await pool.query<{ total: number }>(`SELECT count(*)::int AS total ${from} ${where}`, filter.params);
  const total = countResult.rows[0]?.total ?? 0;
  if (total > maxRecords) return { ids: [], total, exceedsLimit: true };
  const limitParameter = `$${filter.params.length + 1}`;
  const idResult = await pool.query<{ id: string }>(
    `SELECT c.id ${from} ${where} ${buildOrderBy(query)} LIMIT ${limitParameter}`,
    [...filter.params, maxRecords],
  );
  return { ids: idResult.rows.map((row) => row.id), total, exceedsLimit: false };
}
