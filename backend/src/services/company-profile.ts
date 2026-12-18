import type { Pool, PoolClient } from "pg";
import { pool } from "../db/pool.js";

type Queryable = Pool | PoolClient;

interface LocationRow {
  id: string;
  location_type: string;
  is_primary_headquarters: boolean;
  [column: string]: unknown;
}

/**
 * Full company profile. Each one-to-many relation is read with its own query, so joins never
 * multiply rows; missing values are null and missing collections are empty arrays.
 */
export async function getCompanyProfile(companyId: string, db: Queryable = pool) {
  const company = await db.query(
    `SELECT c.id, c.display_name, c.legal_name, c.website, c.description,
            c.registration_number, c.registration_country_code::text AS registration_country_code,
            c.identity_status, c.identity_basis, c.identity_checked_at::text AS identity_checked_at,
            d.documentation_status, d.documented_fields, d.total_fields, d.missing_fields,
            c.verification_status,
            p.official_logo_url, p.official_logo_source_url, p.founded_year, p.founded_year_basis,
            p.employee_range, p.employee_range_basis, p.employee_count_as_stated,
            p.official_linkedin_url, p.public_contact_url, p.limitations,
            c.created_at, c.updated_at
       FROM companies c
       JOIN company_profile_documentation d ON d.company_id = c.id
       LEFT JOIN company_profiles p ON p.company_id = c.id
      WHERE c.id = $1`,
    [companyId],
  );
  const row = company.rows[0];
  if (!row) return null;

  const [classifications, offerings, businessTypes, contacts, locations, sources, fieldEvidence, verifications] = await Promise.all([
    db.query(
      `SELECT cs.classification_role AS role,
              json_build_object('id', i.id, 'name', i.name, 'slug', i.slug) AS industry,
              json_build_object('id', s.id, 'name', s.name, 'slug', s.slug) AS subcategory,
              cs.evidence_source_id
         FROM company_subcategories cs
         JOIN industries i ON i.id = cs.industry_id
         JOIN subcategories s ON s.id = cs.subcategory_id
        WHERE cs.company_id = $1
        ORDER BY (cs.classification_role = 'primary') DESC, i.name, s.name`,
      [companyId],
    ),
    db.query(
      `SELECT id, name, description, offering_type FROM products_services WHERE company_id = $1 ORDER BY offering_type, name`,
      [companyId],
    ),
    db.query(`SELECT business_type FROM company_business_types WHERE company_id = $1 ORDER BY business_type`, [companyId]),
    db.query(
      `SELECT id, contact_type, value, label, location_id FROM company_contacts WHERE company_id = $1 ORDER BY contact_type, label`,
      [companyId],
    ),
    db.query<LocationRow>(
      `SELECT id, location_type, is_headquarters AS is_primary_headquarters, location_name, address_line_1, address_line_2,
              locality, region, postal_code, country_code::text AS country_code
         FROM company_locations WHERE company_id = $1
        ORDER BY is_headquarters DESC, country_code, locality NULLS LAST, location_name`,
      [companyId],
    ),
    db.query(
      `SELECT s.id, s.name, s.source_type, s.platform, s.url, s.publisher, s.published_at, s.accessed_at,
              json_agg(json_build_object(
                'information_supported', e.information_supported, 'source_quality', e.source_quality,
                'access_status', e.access_status, 'accessed_at', e.accessed_at
              ) ORDER BY e.created_at, e.id) AS evidence
         FROM company_source_evidence e
         JOIN research_sources s ON s.id = e.source_id
        WHERE e.company_id = $1
        GROUP BY s.id
        ORDER BY s.platform, s.name`,
      [companyId],
    ),
    db.query(
      `SELECT id, field_name, field_value, source_id, location_id, product_service_id, contact_id, basis,
              evidence_notes, verification_status, accessed_at::text AS accessed_at, verified_at
         FROM company_field_evidence WHERE company_id = $1
        ORDER BY field_name, field_value NULLS LAST, id`,
      [companyId],
    ),
    db.query(
      `SELECT v.id, v.status, v.source_id, v.notes, v.verified_at, v.created_at,
              CASE WHEN a.id IS NULL THEN NULL ELSE json_build_object('id', a.id, 'display_name', a.display_name) END AS reviewed_by
         FROM company_verifications v LEFT JOIN admin_users a ON a.id = v.reviewed_by
        WHERE v.company_id = $1
        ORDER BY v.created_at DESC, v.id`,
      [companyId],
    ),
  ]);

  const byType = (type: string) => locations.rows.filter((location) => location.location_type === type);
  return {
    id: row.id,
    display_name: row.display_name,
    legal_name: row.legal_name,
    website: row.website,
    description: row.description,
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
    research_limitations: row.limitations,
    classifications: classifications.rows,
    products_services: offerings.rows,
    business_types: businessTypes.rows.map((entry: { business_type: string }) => entry.business_type),
    contacts: contacts.rows,
    locations: {
      headquarters: byType("headquarters"),
      regional_headquarters: byType("regional_headquarters"),
      operating_offices: byType("operating_office"),
      registered_offices: byType("registered_office"),
      other: byType("other"),
    },
    sources: sources.rows,
    field_evidence: fieldEvidence.rows,
    verification_history: verifications.rows,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
