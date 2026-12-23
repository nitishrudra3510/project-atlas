import type { Pool, PoolClient, QueryResultRow } from "pg";
import { pool } from "../db/pool.js";

type Queryable = Pool | PoolClient;
type ProfileSection = "classifications" | "offerings" | "business_types" | "contacts" | "locations" | "sources" | "field_evidence" | "verification_history";
type ProfileSections = Partial<Record<ProfileSection, boolean>>;

interface BaseCompanyRow {
  id: string;
  display_name: string;
  legal_name: string | null;
  alternative_names: string[] | null;
  website: string | null;
  description: string | null;
  registration_number: string | null;
  registration_country_code: string | null;
  parent_company_id: string | null;
  parent_company_name: string | null;
  identity_status: string;
  identity_basis: string | null;
  identity_checked_at: string | null;
  documentation_status: string;
  documented_fields: number;
  total_fields: number;
  missing_fields: string[];
  verification_status: string;
  official_logo_url: string | null;
  official_logo_source_url: string | null;
  founded_year: number | null;
  founded_year_basis: string | null;
  employee_range: string | null;
  employee_range_basis: string | null;
  employee_count_as_stated: string | null;
  official_linkedin_url: string | null;
  public_contact_url: string | null;
  limitations: string | null;
  detailed_description: string | null;
  mission_vision: string | null;
  main_business_activities: string[] | null;
  target_customers: string[] | null;
  specializations: string[] | null;
  ownership_type: string | null;
  careers_page_url: string | null;
  product_website_url: string | null;
  official_social_profiles: Record<string, string> | null;
  archived_at: Date | null;
  archived_by: string | null;
  archived_by_name: string | null;
  archive_reason: string | null;
  created_at: Date;
  updated_at: Date;
}

interface TaxonomyRef {
  id: string;
  name: string;
  slug: string;
}

interface CompanyLocationRow {
  id: string;
  location_type: string;
  is_primary_headquarters: boolean;
  location_name: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  locality: string | null;
  region: string | null;
  postal_code: string | null;
  country_code: string;
}

interface SourceEvidence {
  information_supported: string | null;
  source_quality: string | null;
  access_status: string;
  accessed_at: Date | null;
}

interface CompanySource {
  id: string;
  name: string;
  source_type: string;
  platform: string | null;
  url: string | null;
  publisher: string | null;
  published_at: Date | null;
  accessed_at: Date | null;
  evidence: SourceEvidence[];
}

interface FieldEvidenceRow {
  id: string;
  field_name: string;
  field_value: string | null;
  source_id: string;
  location_id: string | null;
  product_service_id: string | null;
  contact_id: string | null;
  basis: string;
  evidence_notes: string | null;
  verification_status: string;
  accessed_at: string | null;
  verified_at: Date | null;
}

interface VerificationRow {
  id: string;
  status: string;
  source_id: string | null;
  notes: string | null;
  verified_at: Date | null;
  created_at: Date;
  reviewed_by: { id: string; display_name: string } | null;
}

function groupByCompany<T extends { company_id: string }>(rows: T[]) {
  const result = new Map<string, Omit<T, "company_id">[]>();
  for (const { company_id: companyId, ...row } of rows) {
    const values = result.get(companyId) ?? [];
    values.push(row);
    result.set(companyId, values);
  }
  return result;
}

/**
 * Loads complete profiles with one query per related table, avoiding per-company N+1 queries
 * for bounded administrator exports.
 */
export async function getCompanyProfiles(
  companyIds: string[],
  db: Queryable = pool,
  options: { includeArchived?: boolean; archiveScope?: "active" | "archived" | "all"; sections?: ProfileSections } = {},
) {
  const ids = [...new Set(companyIds)];
  if (ids.length === 0) return [];
  const includeArchived = options.includeArchived ?? false;
  const sections = options.sections ?? {};
  const archiveCondition = options.archiveScope === "all" ? "" :
    options.archiveScope === "archived" ? " AND c.archived_at IS NOT NULL" :
      options.archiveScope === "active" ? " AND c.archived_at IS NULL" :
        includeArchived ? "" : " AND c.archived_at IS NULL";
  const base = await db.query<BaseCompanyRow>(
    `SELECT c.id, c.display_name, c.legal_name, c.alternative_names, c.website, c.description,
            c.registration_number, c.registration_country_code::text AS registration_country_code,
            c.parent_company_id, parent.display_name AS parent_company_name,
            c.identity_status, c.identity_basis, c.identity_checked_at::text AS identity_checked_at,
            d.documentation_status, d.documented_fields, d.total_fields, d.missing_fields,
            c.verification_status,
            p.official_logo_url, p.official_logo_source_url, p.founded_year, p.founded_year_basis,
            p.employee_range, p.employee_range_basis, p.employee_count_as_stated,
            p.official_linkedin_url, p.public_contact_url, p.limitations,
            p.detailed_description, p.mission_vision, p.main_business_activities,
            p.target_customers, p.specializations, p.ownership_type, p.careers_page_url,
            p.product_website_url, p.official_social_profiles,
            c.archived_at, c.archived_by, archiver.display_name AS archived_by_name, c.archive_reason,
            c.created_at, c.updated_at
       FROM companies c
       LEFT JOIN admin_users archiver ON archiver.id = c.archived_by
       JOIN company_profile_documentation d ON d.company_id = c.id
       LEFT JOIN company_profiles p ON p.company_id = c.id
       LEFT JOIN companies parent ON parent.id = c.parent_company_id
      WHERE c.id = ANY($1::uuid[])${archiveCondition}
      ORDER BY c.normalized_name, c.id`,
    [ids],
  );
  const foundIds = base.rows.map((row) => row.id);
  if (foundIds.length === 0) return [];

  const queryRows = async <T extends QueryResultRow>(enabled: boolean, sql: string) =>
    enabled ? (await db.query<T>(sql, [foundIds])).rows : [];
  const [classifications, offerings, businessTypes, contacts, locations, sources, fieldEvidence, verifications] = await Promise.all([
    queryRows<{ company_id: string; role: string; industry: TaxonomyRef; subcategory: TaxonomyRef; evidence_source_id: string | null }>(
      sections.classifications !== false,
      `SELECT cs.company_id, cs.classification_role AS role,
              json_build_object('id', i.id, 'name', i.name, 'slug', i.slug) AS industry,
              json_build_object('id', s.id, 'name', s.name, 'slug', s.slug) AS subcategory,
              cs.evidence_source_id
         FROM company_subcategories cs
         JOIN industries i ON i.id = cs.industry_id
         JOIN subcategories s ON s.id = cs.subcategory_id
        WHERE cs.company_id = ANY($1::uuid[])
        ORDER BY cs.company_id, (cs.classification_role = 'primary') DESC, i.name, s.name`,
    ),
    queryRows<{ company_id: string; id: string; name: string; description: string | null; offering_type: string }>(
      sections.offerings !== false,
      `SELECT company_id, id, name, description, offering_type
         FROM products_services WHERE company_id = ANY($1::uuid[])
        ORDER BY company_id, offering_type, name`,
    ),
    queryRows<{ company_id: string; business_type: string }>(
      sections.business_types !== false,
      `SELECT company_id, business_type FROM company_business_types
        WHERE company_id = ANY($1::uuid[]) ORDER BY company_id, business_type`,
    ),
    queryRows<{ company_id: string; id: string; contact_type: string; value: string; label: string; location_id: string | null }>(
      sections.contacts !== false,
      `SELECT company_id, id, contact_type, value, label, location_id FROM company_contacts
        WHERE company_id = ANY($1::uuid[]) ORDER BY company_id, contact_type, label`,
    ),
    queryRows<{ company_id: string } & CompanyLocationRow>(
      sections.locations !== false,
      `SELECT company_id, id, location_type, is_headquarters AS is_primary_headquarters, location_name, address_line_1, address_line_2,
              locality, region, postal_code, country_code::text AS country_code
         FROM company_locations WHERE company_id = ANY($1::uuid[])
        ORDER BY company_id, is_headquarters DESC, country_code, locality NULLS LAST, location_name`,
    ),
    queryRows<{ company_id: string; sources: CompanySource[] }>(
      sections.sources !== false,
      `SELECT company_id,
              json_agg(json_build_object(
                'id', id, 'name', name, 'source_type', source_type, 'platform', platform, 'url', url,
                'publisher', publisher, 'published_at', published_at, 'accessed_at', accessed_at, 'evidence', evidence
              ) ORDER BY platform, name) AS sources
         FROM (
           SELECT e.company_id, s.id, s.name, s.source_type, s.platform, s.url, s.publisher, s.published_at, s.accessed_at,
                  json_agg(json_build_object(
                    'information_supported', e.information_supported, 'source_quality', e.source_quality,
                    'access_status', e.access_status, 'accessed_at', e.accessed_at
                  ) ORDER BY e.created_at, e.id) AS evidence
             FROM company_source_evidence e
             JOIN research_sources s ON s.id = e.source_id
            WHERE e.company_id = ANY($1::uuid[])
            GROUP BY e.company_id, s.id, s.name, s.source_type, s.platform, s.url, s.publisher, s.published_at, s.accessed_at
         ) source_rows
        GROUP BY company_id`,
    ),
    queryRows<{ company_id: string } & FieldEvidenceRow>(
      sections.field_evidence !== false,
      `SELECT company_id, id, field_name, field_value, source_id, location_id, product_service_id, contact_id, basis,
              evidence_notes, verification_status, accessed_at::text AS accessed_at, verified_at
         FROM company_field_evidence WHERE company_id = ANY($1::uuid[])
        ORDER BY company_id, field_name, field_value NULLS LAST, id`,
    ),
    queryRows<{ company_id: string } & VerificationRow>(
      sections.verification_history !== false,
      `SELECT v.company_id, v.id, v.status, v.source_id, v.notes, v.verified_at, v.created_at,
              CASE WHEN a.id IS NULL THEN NULL ELSE json_build_object('id', a.id, 'display_name', a.display_name) END AS reviewed_by
         FROM company_verifications v LEFT JOIN admin_users a ON a.id = v.reviewed_by
        WHERE v.company_id = ANY($1::uuid[])
        ORDER BY v.company_id, v.created_at DESC, v.id`,
    ),
  ]);
  const classificationByCompany = groupByCompany(classifications);
  const offeringsByCompany = groupByCompany(offerings);
  const contactsByCompany = groupByCompany(contacts);
  const locationsByCompany = groupByCompany(locations);
  const sourcesByCompany = new Map(sources.map((row) => [row.company_id, row.sources]));
  const evidenceByCompany = groupByCompany(fieldEvidence);
  const verificationsByCompany = groupByCompany(verifications);
  const businessTypesByCompany = new Map<string, string[]>();
  for (const row of businessTypes) {
    const values = businessTypesByCompany.get(row.company_id) ?? [];
    values.push(row.business_type);
    businessTypesByCompany.set(row.company_id, values);
  }

  return base.rows.map((row) => {
    const companyLocations = locationsByCompany.get(row.id) ?? [];
    const byType = (type: string) => companyLocations.filter((location) => location.location_type === type);
    return {
      id: row.id,
      display_name: row.display_name,
      legal_name: row.legal_name,
      alternative_names: row.alternative_names ?? [],
      website: row.website,
      description: row.description,
      detailed_description: row.detailed_description,
      mission_vision: row.mission_vision,
      main_business_activities: row.main_business_activities ?? [],
      target_customers: row.target_customers ?? [],
      specializations: row.specializations ?? [],
      ownership_type: row.ownership_type,
      careers_page_url: row.careers_page_url,
      product_website_url: row.product_website_url,
      official_social_profiles: row.official_social_profiles ?? {},
      parent_company: row.parent_company_id ? { id: row.parent_company_id, display_name: row.parent_company_name } : null,
      registration_number: row.registration_number,
      registration_country_code: row.registration_country_code,
      logo: row.official_logo_url ? { url: row.official_logo_url, source_url: row.official_logo_source_url } : null,
      linkedin_url: row.official_linkedin_url,
      contact_page_url: row.public_contact_url,
      founded_year: row.founded_year,
      founded_year_basis: row.founded_year_basis,
      employee_range: row.employee_range,
      employee_range_basis: row.employee_range_basis,
      employee_count_as_stated: row.employee_count_as_stated,
      identity: { status: row.identity_status, basis: row.identity_basis, checked_at: row.identity_checked_at },
      documentation: {
        status: row.documentation_status,
        documented_fields: row.documented_fields,
        total_fields: row.total_fields,
        missing_fields: row.missing_fields,
      },
      verification_status: row.verification_status,
      ...(includeArchived
        ? { archive: row.archived_at
            ? {
                archived_at: row.archived_at,
                archived_by: row.archived_by ? { id: row.archived_by, display_name: row.archived_by_name } : null,
                reason: row.archive_reason,
              }
            : null }
        : {}),
      research_limitations: row.limitations,
      classifications: classificationByCompany.get(row.id) ?? [],
      products_services: offeringsByCompany.get(row.id) ?? [],
      business_types: businessTypesByCompany.get(row.id) ?? [],
      contacts: contactsByCompany.get(row.id) ?? [],
      locations: {
        headquarters: byType("headquarters"),
        regional_headquarters: byType("regional_headquarters"),
        operating_offices: byType("operating_office"),
        registered_offices: byType("registered_office"),
        other: byType("other"),
      },
      sources: sourcesByCompany.get(row.id) ?? [],
      field_evidence: evidenceByCompany.get(row.id) ?? [],
      verification_history: verificationsByCompany.get(row.id) ?? [],
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  });
}

export async function getCompanyProfile(
  companyId: string,
  db: Queryable = pool,
  options: { includeArchived?: boolean } = {},
) {
  return (await getCompanyProfiles([companyId], db, options))[0] ?? null;
}
