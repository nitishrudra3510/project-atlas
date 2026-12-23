# Company and research data dictionary

The PostgreSQL contract is defined by the ordered migrations in [`database/migrations/`](../../database/migrations/); see [Database design](../../docs/database/database-design.md). PostgreSQL is the operational source of truth. The following research CSVs are explicit import/export transport; generated columns and timestamp defaults are omitted. `npm run db:import` loads reviewed imports through a guarded workflow; see [Research import](../../docs/database/research-import.md). Normal application reads and writes never use these files.

## Database-compatible exports

| CSV | PostgreSQL table | Columns |
| --- | --- | --- |
| `companies.csv` | `companies` | `id, legal_name, display_name, registration_number, registration_country_code, website, description, verification_status, identity_status, identity_basis, identity_checked_at` |
| `company_classifications.csv` | `company_subcategories` | `company_id, industry_id, subcategory_id, classification_role, evidence_source_id` |
| `company_research_profiles.csv` | `company_profiles` | `company_id, founded_year, founded_year_basis, employee_range, employee_range_basis, employee_count_as_stated, official_linkedin_url, official_logo_url, official_logo_source_url, public_contact_url, limitations` |
| `company_business_types.csv` | `company_business_types` | `company_id, business_type` |
| `company_locations.csv` | `company_locations` | `id, company_id, location_name, address_line_1, address_line_2, locality, region, postal_code, country_code, is_headquarters, location_type` |
| `company_offerings.csv` | `products_services` | `id, company_id, name, description, offering_type` |
| `company_contacts.csv` | `company_contacts` | `id, company_id, location_id, contact_type, value, label` |
| `research_sources.csv` | `research_sources` | `id, name, source_type, url, publisher, published_at, accessed_at, notes` |
| `company_source_evidence.csv` (`platform`) | `research_sources.platform` | Copied. The platform is constant per source; the importer checks this. |
| `company_source_evidence.csv` | `company_source_evidence` | `company_id, source_id, information_supported, evidence_notes, source_quality, access_status, accessed_at` |
| `company_field_evidence.csv` | `company_field_evidence` | `id, company_id, field_name, field_value, source_id, location_id, product_service_id, contact_id, basis, evidence_notes, verification_status, accessed_at` |
| `verification_history.csv` | `company_verifications` | `id, company_id, source_id, reviewed_by, status, notes, verified_at` |

Other runtime exchange files and non-table artifacts:

| CSV / data | PostgreSQL representation or handling |
| --- | --- |
| `research/archive/archived_companies.csv` | Historical archive report; current archive state is stored in `companies.archived_at`, `companies.archived_by`, and `companies.archive_reason`. It is not an application read/write store. |
| `sources/source_url_http_audit.csv` | Research-only URL-check audit; it is not imported or used by the API. |
| Admin Import Center uploads and reports | Uploaded CSV/XLSX/JSON bytes are parsed in memory; run and row outcomes are stored in `admin_company_imports` and `admin_company_import_rows`. Error/summary CSVs are generated downloads. |
| Export Center CSV/XLSX/JSON/ZIP | Generated from PostgreSQL on request; outputs are not persisted by the application. |

Research candidate/evidence JSON, taxonomy source JSON, correction ledgers, generated research reports, and checked-in CSV snapshots remain research workflow artifacts. They are not loaded at application startup or read by the API. The legacy `manual_company_csv_sync` table is retained only as historical database state after migration 015; it is not a runtime dataset.

Notes on the mapping:

- **Classifications.** `company_subcategories.csv` holds the same pairs as `company_classifications.csv` without the role. The importer checks that the two files list the same pairs, then loads the role-bearing file.
- **Source evidence.** The export has no `id` column. The importer derives a deterministic UUIDv5 from company, source and a hash of `information_supported`.
- **Duplicated source columns.** `source_title`, `source_url`, `source_domain` and `source_type` repeat `research_sources` and are not stored again.
- **Dates.** Date-only `accessed_at`, `published_at` and `verified_at` values are stored as midnight UTC on `timestamptz` columns, or as `date` on the evidence tables.

Profile columns that duplicate other tables are not stored again:

| Profile column | Where the value already lives |
| --- | --- |
| `official_name` | `companies.display_name` |
| `official_website_url` | `companies.website` |
| `company_description` | `companies.description` |
| `primary_industry_id`, `primary_subcategory_id` | `company_subcategories` |
| `products_offered`, `services_offered` | `products_services` |
| `headquarters_location`, `other_operating_locations` | `company_locations` |
| `profile_evidence_source_ids` | `company_source_evidence` |

#### Location type mapping

The builder writes `location_type` into `company_locations.csv`, so the importer copies it. When a candidate location has an explicit `location_type`, that value is used. Otherwise the rule below applies, and it never infers a headquarters:

1. `is_headquarters = true` → `headquarters`, with `is_headquarters = true`. A row named "Registered office and headquarters" is a primary HQ by this rule; its registered-office role stays in `location_name`.
2. A name containing "registered office" → `registered_office`.
3. A name ending in a parenthetical HQ label, such as "Sydney (APJ HQ)" or "Milton Keynes office (UK HQ)" → `regional_headquarters`.
4. Any other name that mentions a headquarters fails the build until a `location_type` is set explicitly.
5. Any other evidenced location → `operating_office`.

Additional official headquarters carry `location_type = headquarters` and `is_headquarters = false`. They are added only from explicit research records:

| Company | Location | Notes |
| --- | --- | --- |
| Amazon | HQ2, Arlington, Virginia | HQ1 remains the primary row. |
| Stripe | San Francisco, city level | No primary headquarters is selected, because Stripe names two equal global headquarters. |
| Stripe | Dublin, One Wilton Park | |

#### Field-level evidence mapping

The builder writes `company_field_evidence.csv` with deterministic IDs. Each row has a source and, where relevant, a referenced record:

| `field_name` | Source | Referenced record |
| --- | --- | --- |
| Profile fields: `legal_name`, `founded_year`, `employee_range`, `business_type`, `official_linkedin_url`, `official_logo_url`, `public_contact_url` | The `field_source_ids` entry. | None. |
| `public_email`, `public_phone` | The `field_source_ids` entry. | `contact_id` |
| `location` | Each source that produced the location row. Where a later source replaced a row, only that source applies. | `location_id` |
| `product_service` | The official page for the primary offering; each profile-added offering cites its own `source_url`. | `product_service_id` |

Values and statuses:

- `basis` comes from the `*_basis` text where one exists. Otherwise:
  - a registry source → `registry`
  - an official company website or filing → `official_disclosure`
  - anything else → `third_party`
- `verification_status` is `pending` for every row. Each claim is sourced but not individually reviewed, and the status is never copied from the company status.

#### Identity and documentation

| Column or field | Meaning |
| --- | --- |
| `companies.identity_status` | `verified`, `unverified` or `rejected`: whether the company itself is established |
| `companies.identity_basis` | The evidence behind the conclusion, in words |
| `companies.identity_checked_at` | Date of the conclusion |
| `companies.verification_status` | Original research status, kept for audit |
| `company_profile_documentation` (view, not exported) | `documentation_status`, `documented_fields`, `total_fields` (12), `missing_fields` |

Rules are in the [verification methodology](../reports/verification_methodology.md).

#### Verification status mapping

The mapping is explicit in the builder and checked again by the importer:

| Research status | Database status |
| --- | --- |
| VERIFIED | `verified` |
| PARTIALLY_VERIFIED | `partially_verified` |
| UNVERIFIED | `unverified` |
| REJECTED | `rejected` |

- **Companies.** The mapping applies to `companies.verification_status`.
- **Review history.** The official-source row records the research conclusion and its notes begin with the research label. It uses the same mapping. Location-only and profile-only rows keep `pending`, which means "evidence recorded; company status unchanged".

`companies.display_name` is the required official/public company name. `companies.legal_name` is nullable and should contain only a registry-confirmed legal entity name; an unknown value is `NULL`. Migration 002 backfills `display_name` from existing `legal_name` values, changes duplicate detection to use the public name, and preserves existing company IDs and relationships. `companies.normalized_name` is generated from `display_name` by PostgreSQL and must not be supplied. UUIDs in exports are deterministic UUIDv5 values derived from stable record keys. Empty CSV cells represent nulls. Source access dates use ISO 8601 date-only values because exact fetch times were not retained.

`research_sources` has no `company_id`, and `company_locations` has no `source_id`. A source is linked to a company through `company_source_evidence`, the table added in migration 005, and through `company_verifications`. A location is linked to its sources through `company_field_evidence` rows with `field_name = 'location'`. location rows are retained only when the candidate research record lists a supporting source and the deterministic location ID. Company and source IDs must match exactly across files.

## Company-name mapping

Each candidate's source-supported official/public name is exported to `companies.display_name` and `company_research_profiles.official_name`. `legal_name` is populated only from an exact parent-entity GLEIF LEI record that is already cited as a registry source (`legal_name_source_key` in the candidate JSON); it is empty otherwise. `registration_number` and `registration_country_code` remain empty. No legal suffixes or registration details are inferred.

## Research-only enrichment

The assignment requests fields that the existing schema cannot store. Keep them in `company_research_profiles.csv`, keyed by `company_id`; this file is **not directly importable** into the existing schema.

| Field | Meaning |
| --- | --- |
| `company_id` | Corresponding `companies.id` |
| `official_name` | Name presented by the official source; not a legal-name assertion |
| `official_logo_url` | Officially sourced logo URL, otherwise empty |
| `official_website_url` | Company website URL |
| `company_description` | Source-supported company description |
| `primary_industry_id`, `primary_subcategory_id` | Primary taxonomy IDs; the existing join table has no role flag |
| `products_offered`, `services_offered` | Primary and additional offering names (`;`-separated), matching the relational offerings export |
| `headquarters_location`, `other_operating_locations` | Public location text only when evidenced |
| `founded_year` | Supported founding year, otherwise empty |
| `founded_year_basis` | `Official disclosure` or `Third-party: <platform>` |
| `employee_range` | Structured category: 1-10, 11-50, 51-200, 201-500, 501-1,000, 1,001-5,000, 5,001-10,000 or 10,001+; empty when the figure does not support one category |
| `employee_range_basis` | `Official disclosure` or `Third-party: <platform>` |
| `employee_count_as_stated` | The source's exact employee wording, kept even when no category is assigned |
| `business_type` | Controlled model tags separated by `;` |
| `official_logo_source_url` | Official page on which the logo URL was found |
| `official_linkedin_url` | LinkedIn URL linked from the company's own website; LinkedIn itself is not accessed |
| `public_contact_url` | Official public contact page, if available |
| `public_email` | General business email only when officially published |
| `public_phone` | General business number only when officially published |
| `public_contact_notes` | Which contact the email/phone is (for example headquarters switchboard, press, investor relations) |
| `research_verification_status` | `VERIFIED`, `PARTIALLY_VERIFIED`, `UNVERIFIED`, or `REJECTED` per assignment definitions |
| `profile_evidence_source_ids` | Source UUIDs supporting profile facts |
| `field_source_ids` | Per-field source mapping, `field=source UUID` separated by `; ` |
| `limitations` | Short explicit note on unsupported or conflicting fields |

Keep unsupported fields empty; do not use estimates, placeholders, or personal contact data.

### Source provenance fields

`research_sources.source_type` uses the database enum: `company_website` for official company pages, `filing` for official regulatory filings hosted by the company, `registry` for the GLEIF LEI register, and `other` for third-party platforms (Wikidata, Wellfound, Y Combinator directory). `company_source_evidence.csv` adds a `platform` column naming the platform each source came from (for example `Official company website`, `GLEIF LEI register`, `Wellfound`). In the candidate JSON, location sources may carry optional `source_type`, `platform`, `publisher` and `accessed_at` values; when absent, the official-website defaults apply, which reproduces the earlier exports exactly. Profile research adds `profile_sources` (one entry per cited page with `fields`, `notes`, `accessed_at`, and either a new `key` with `source_type`/`platform`/`source_quality` or a `reuse_source_key` pointing at an existing source), `profile_field_sources`, `profile_field_notes`, `additional_offerings` (`added_in_run`), and the basis, label, and conflict fields described above. A reused source gains an extra `company_source_evidence.csv` row (so evidence rows may exceed source rows) instead of having its existing notes rewritten. Candidates may also carry `location_research_attempts[].platform` for failed or empty platform fetches, `platform_checks` for registry look-ups that found no usable match, and `headquarters_region`. Location records carry `added_in_run` or `corrected_in_run` with a `correction_note`, so each run's additions and corrections are traceable.

`company_classifications.csv` supplements `company_subcategories.csv` with `classification_role` and an evidence source; it is not part of the current schema. `company_source_evidence.csv` preserves the company-to-source relationship and evidence notes. `source_url_http_audit.csv` records the automated URL check and final redirect/error for each URL; automated HTTP failures may reflect bot or regional restrictions and require manual review.

## Schema gaps and their resolution

1. **Resolved by migration 002:** public name and legal name.
   - `display_name` is now required and holds the official/public name.
   - `legal_name` is nullable and reserved for registry-confirmed names.
   - The migration backfills null or blank display names from the existing legal name and switches duplicate detection to the public name.
   - An existing name collision makes the migration fail transactionally, for review.
2. **Resolved by migration 004:** profile fields are stored in `company_profiles`, `company_business_types` and `company_contacts`, not in `companies`.
   - The profile fields are logo, founding year, size, business model, LinkedIn and contacts.
   - Alternate names are still not modelled.
3. **Resolved by migration 003:** `company_subcategories.classification_role` is `primary` or `secondary`, with a default of `secondary`.
   - A partial unique index allows one primary per company.
   - An optional `evidence_source_id` was added.
4. **Resolved by migration 003:** company and review statuses accept `partially_verified` and `unverified`. `pending` is kept for existing rows.
5. **Resolved by migration 005:** source evidence no longer depends on verification history.
   - `company_source_evidence` links any number of sources and claims to a company.
   - `company_field_evidence` records field-level claims.
6. **Resolved by migrations 003 and 004:** location types and public contacts.
   - Locations have a `location_type`.
   - Public email and phone contacts are stored in `company_contacts`.
7. **Resolved by migration 003:** multiple official headquarters.
   - Additional headquarters are stored with `location_type = 'headquarters'` and `is_headquarters = false`.
   - `is_headquarters` stays unique and marks the primary HQ.
   - Amazon HQ2 and Stripe's San Francisco and Dublin headquarters are exported as additional headquarters rows. This was done in run `part4-run1`.
8. **Resolved by migration 003:** `location_type` is one of `headquarters`, `regional_headquarters`, `operating_office`, `registered_office` or `other`.
9. **Resolved by migration 003:** `research_sources.platform` records platform provenance. The source type remains `other` for third-party directories.
10. **Resolved by migration 005:** field-level profile evidence is stored in `company_field_evidence`. Each row has its own verification status, independent of the company's status.
11. **Resolved by migration 004:** a `company_profiles` table keyed by `company_id` holds the profile fields. The `companies` table is unchanged.

Research statuses map one-to-one to database statuses; see [Verification status mapping](#verification-status-mapping). Migrations 001–006 and the 1,000-company import have been verified in the isolated database `project_atlas_1000_verify`.
