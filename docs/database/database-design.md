# Database design

The PostgreSQL schema is defined by the ordered migrations in [`database/migrations/`](../../database/migrations/):

| Migration | Purpose |
| --- | --- |
| [`001_initial_schema.sql`](../../database/migrations/001_initial_schema.sql) | Core entities: taxonomy, companies, classifications, locations, offerings, sources, administrators, verification history. |
| [`002_company_public_name.sql`](../../database/migrations/002_company_public_name.sql) | Required public `display_name`, nullable `legal_name`, duplicate detection on the public name. |
| [`003_status_classification_location_types.sql`](../../database/migrations/003_status_classification_location_types.sql) | `partially_verified` status, primary/secondary classification, location types, source platform, duplicate-prevention indexes, `updated_at` triggers. |
| [`004_company_profiles_and_contacts.sql`](../../database/migrations/004_company_profiles_and_contacts.sql) | `company_profiles`, `company_business_types`, `company_contacts`. |
| [`005_source_and_field_evidence.sql`](../../database/migrations/005_source_and_field_evidence.sql) | `company_source_evidence` (company-to-source claims) and `company_field_evidence` (field-level evidence). |
| [`006_identity_and_profile_documentation.sql`](../../database/migrations/006_identity_and_profile_documentation.sql) | Identity status on `companies`, and the `company_profile_documentation` view. |
| [`007_manual_company_entry_fields.sql`](../../database/migrations/007_manual_company_entry_fields.sql) | Additional company and profile fields used by administrator entry. |
| [`008_manual_company_csv_sync.sql`](../../database/migrations/008_manual_company_csv_sync.sql) | Legacy per-company synchronization state; retained for historical reference. |
| [`009_company_csv_sync_outbox.sql`](../../database/migrations/009_company_csv_sync_outbox.sql) | Legacy synchronization generations and triggers; retired by migration 015. |
| [`010_api_write_csv_sync_scope.sql`](../../database/migrations/010_api_write_csv_sync_scope.sql) | Legacy write-transaction sync scope; retired by migration 015. |
| [`011_admin_company_drafts.sql`](../../database/migrations/011_admin_company_drafts.sql) | Administrator-owned PostgreSQL storage for unfinished company-entry drafts. |
| [`012_shared_login_rate_limits.sql`](../../database/migrations/012_shared_login_rate_limits.sql) | HMAC-keyed shared login failure windows; no raw e-mail or IP address is stored. |
| [`013_company_archive.sql`](../../database/migrations/013_company_archive.sql) | Company archive (soft deletion): `archived_at`, `archived_by`, `archive_reason` with a consistency check, and a trigger that refuses `DELETE FROM companies` unless explicitly overridden. |
| [`014_admin_company_imports.sql`](../../database/migrations/014_admin_company_imports.sql) | Administrator-owned import runs and per-row validation/outcome history; it stores parsed staging data, not uploaded file bytes, and retains runs for up to 30 days. |
| [`015_retire_csv_sync.sql`](../../database/migrations/015_retire_csv_sync.sql) | Drops runtime CSV enqueue triggers/functions/index and preserves the legacy sync table and its historical rows. |

Migration 015 is additive/decommissioning DDL and does not delete or rewrite company data or historical synchronization rows. It has no automatic down migration; restoring the retired trigger behavior would require a separately reviewed migration that reinstates the definitions from migrations 009–010. The application must not depend on the retained legacy table.

The migrations define structures only. They do not seed company, industry or administrator records.

## Entity relationship diagram

```mermaid
erDiagram
  INDUSTRIES ||--o{ SUBCATEGORIES : classifies
  COMPANIES ||--o{ COMPANY_SUBCATEGORIES : classified_as
  SUBCATEGORIES ||--o{ COMPANY_SUBCATEGORIES : assigned_to
  RESEARCH_SOURCES o|--o{ COMPANY_SUBCATEGORIES : evidences
  COMPANIES ||--o| COMPANY_PROFILES : described_by
  COMPANIES ||--o{ COMPANY_BUSINESS_TYPES : operates_as
  COMPANIES ||--o{ COMPANY_LOCATIONS : located_at
  COMPANIES ||--o{ COMPANY_CONTACTS : reachable_through
  COMPANY_LOCATIONS o|--o{ COMPANY_CONTACTS : located_contact
  COMPANIES ||--o{ PRODUCTS_SERVICES : offers
  COMPANIES ||--o{ COMPANY_SOURCE_EVIDENCE : supported_by
  RESEARCH_SOURCES ||--o{ COMPANY_SOURCE_EVIDENCE : supports
  COMPANIES ||--o{ COMPANY_FIELD_EVIDENCE : field_evidenced_by
  RESEARCH_SOURCES ||--o{ COMPANY_FIELD_EVIDENCE : cited_by
  COMPANY_LOCATIONS o|--o{ COMPANY_FIELD_EVIDENCE : location_evidence
  PRODUCTS_SERVICES o|--o{ COMPANY_FIELD_EVIDENCE : offering_evidence
  COMPANY_CONTACTS o|--o{ COMPANY_FIELD_EVIDENCE : contact_evidence
  ADMIN_USERS o|--o{ COMPANY_FIELD_EVIDENCE : reviews
  COMPANIES ||--o{ COMPANY_VERIFICATIONS : reviewed_through
  RESEARCH_SOURCES o|--o{ COMPANY_VERIFICATIONS : evidences
  ADMIN_USERS o|--o{ COMPANY_VERIFICATIONS : reviews
  ADMIN_USERS ||--o| ADMIN_COMPANY_DRAFTS : owns
  ADMIN_USERS o|--o{ ADMIN_COMPANY_IMPORTS : uploads
  ADMIN_COMPANY_IMPORTS ||--o{ ADMIN_COMPANY_IMPORT_ROWS : contains
  COMPANIES o|--o{ ADMIN_COMPANY_IMPORT_ROWS : matches
  COMPANIES o|--o{ ADMIN_COMPANY_IMPORT_ROWS : creates

  COMPANIES {
    uuid id PK
    text display_name "required public name"
    text legal_name "nullable, registry-confirmed"
    text normalized_name "generated"
    text website
    text description
    text verification_status
  }
  COMPANY_PROFILES {
    uuid company_id PK,FK
    smallint founded_year
    text founded_year_basis
    text employee_range
    text employee_range_basis
    text employee_count_as_stated
    text official_linkedin_url
    text official_logo_url
    text official_logo_source_url
    text public_contact_url
    text limitations
  }
  COMPANY_BUSINESS_TYPES {
    uuid company_id PK,FK
    text business_type PK
  }
  COMPANY_CONTACTS {
    uuid id PK
    uuid company_id FK
    uuid location_id FK "optional, same company"
    text contact_type "email or phone"
    text value
    text label
  }
  COMPANY_LOCATIONS {
    uuid id PK
    uuid company_id FK
    text location_type
    boolean is_headquarters "primary HQ"
    char country_code
  }
  COMPANY_SUBCATEGORIES {
    uuid company_id PK,FK
    uuid subcategory_id PK,FK
    uuid industry_id FK
    text classification_role
    uuid evidence_source_id FK
  }
  PRODUCTS_SERVICES {
    uuid id PK
    uuid company_id FK
    text name
    text offering_type
  }
  RESEARCH_SOURCES {
    uuid id PK
    text name
    text source_type
    text url "unique"
    text platform
    timestamptz accessed_at
  }
  COMPANY_SOURCE_EVIDENCE {
    uuid id PK
    uuid company_id FK
    uuid source_id FK
    text information_supported
    text source_quality
    text access_status
    date accessed_at
  }
  COMPANY_FIELD_EVIDENCE {
    uuid id PK
    uuid company_id FK
    text field_name
    text field_value
    uuid source_id FK
    uuid location_id FK
    uuid product_service_id FK
    uuid contact_id FK
    text basis
    text verification_status
    date accessed_at
    timestamptz verified_at
  }
  ADMIN_USERS {
    uuid id PK
    text email
    text password_hash
    boolean is_active
  }
  ADMIN_COMPANY_DRAFTS {
    uuid admin_user_id PK,FK
    jsonb draft
    timestamptz created_at
    timestamptz updated_at
  }
  ADMIN_COMPANY_IMPORTS {
    uuid id PK
    uuid admin_user_id FK
    text original_filename
    char file_sha256
    text file_format
    text status
    jsonb headers
    jsonb mapping
    integer total_rows
    integer created_count
    timestamptz created_at
    timestamptz expires_at
  }
  ADMIN_COMPANY_IMPORT_ROWS {
    uuid import_id PK,FK
    integer row_number PK
    jsonb source_data
    jsonb normalized_payload
    text status
    uuid matched_company_id FK
    uuid created_company_id FK
    jsonb issues
  }
```

All tables have `created_at`. Every table except `company_business_types` has `updated_at`.

## Tables and constraints

**Administrator imports**
- `admin_company_imports` is keyed by a UUID, records the authenticated uploader, sanitized filename, content hash, format, mapping, counts and lifecycle timestamps. A partial unique index prevents the same administrator from staging the same exact file twice while a run is active.
- `admin_company_import_rows` stores one bounded JSON source row per data-row number, optional normalized company payload, validation issues, duplicate links and the created company ID. Successful source and normalized payloads are cleared after completion; failed and skipped rows remain available for reports during the 30-day retention window.
- Original file bytes, credentials and bearer tokens are not stored. Expired non-processing runs are deleted when an administrator next opens history or uploads another file.

**Companies**
- `companies` stays the core record, with its IDs unchanged.
- `display_name` is the required public name. `legal_name` is nullable and holds only a registry-confirmed legal entity name.
- Duplicate prevention uses the generated lowercase, trimmed public name together with the registration country. A partial unique index prevents duplicate registration numbers per country.
- Allowed `verification_status` values:
  - `unverified`
  - `pending` (kept for existing rows)
  - `partially_verified`
  - `verified`
  - `rejected`

**Profiles, business types and contacts**
- `company_profiles` holds optional descriptive fields, one row per company, keyed by `company_id`. These fields are kept out of `companies` so the core table and its API queries stay narrow.
- Checks on `company_profiles`:
  - `founded_year` must fall between 1000 and 2100.
  - `employee_range` must be one of the eight research buckets: `1-10`, `11-50`, `51-200`, `201-500`, `501-1,000`, `1,001-5,000`, `5,001-10,000`, `10,001+`.
  - A founded year needs a basis. An employee range needs both a basis and the figure as stated.
  - Each basis must begin with `Official disclosure`, `Registry` or `Third-party`. The rest of the text keeps the platform detail, for example `Third-party: Y Combinator company directory`.
  - The LinkedIn URL must be a canonical `https://www.linkedin.com/company/…` or `/school/…` URL.
  - A logo URL requires the official page it was taken from.
- `company_business_types` holds the controlled business-model tags; a company can have several. Allowed tags: B2B, B2C, B2B2C, SaaS, Marketplace, Service-based, Product-based, Hybrid, Consulting, Manufacturer, Platform business, Retail, Public service.
- `company_contacts` holds public business email and phone contacts, each with a label describing the published route (for example "Media relations").
  - Emails and phone numbers are format-checked, and a value is unique per company and type, ignoring case.
  - A contact can optionally point to a location of the same company.
  - Personal contacts are out of scope.

**Classification**
- `company_subcategories` links companies to subcategories. A composite foreign key ensures the subcategory belongs to the recorded industry.
- `classification_role` is `primary` or `secondary`, and the default is `secondary`. A partial unique index allows only one primary per company.
- `evidence_source_id` optionally cites the supporting source.

**Locations**
- `company_locations` has a `location_type`: `headquarters`, `regional_headquarters`, `operating_office`, `registered_office` or `other`. See [Locations and multiple headquarters](#locations-and-multiple-headquarters).
- Country codes must be two upper-case letters.

**Offerings**
- `products_services` holds offerings of type `product` or `service`.
- A unique index on `(company_id, lower(trim(name)), offering_type)` prevents duplicate offerings.

**Sources and evidence**
- `research_sources` is the single store of sources.
  - `platform` records where the source sits, for example "Official company website", "GLEIF LEI register" or "Wellfound".
  - A non-null `url` must be unique.
  - Sources cited as evidence cannot be deleted (`ON DELETE RESTRICT`).
- `company_source_evidence` and `company_field_evidence` link sources to companies and fields. See [Evidence model](#evidence-model).

**Review history and administrators**
- `company_verifications` keeps the review history.
  - It now also accepts `unverified` and `partially_verified`.
  - A `verified` row must have a `verified_at`.
- `admin_users` stores unique lowercase email addresses and password hashes. It does not implement login, password handling or authorization.
- `admin_company_drafts` stores at most one unfinished company-entry draft per administrator. It is not included in company discovery or CSV exports; a successful company creation deletes the creator's draft in the same transaction. The administrator foreign key cascades draft removal when that account is removed.

**Keys, indexes and timestamps**
- All tables use UUID or composite primary keys.
- Indexes support filtering by:
  - verification status
  - industry and subcategory
  - location type and country
  - founded year
  - employee range
  - business type
  - offering type
  - source platform
  - evidence field and status
- Migration 003 adds a shared `atlas_set_updated_at()` trigger function. `updated_at` is maintained on every table that has the column.

## Evidence model

Evidence is recorded at two levels. Both reference `research_sources` and do not copy it.

1. **`company_source_evidence`: which claim a source supports for a company.** This is the database form of `company_source_evidence.csv`.
   - A source can support several claims for one company. For example, the same official page can support headquarters text at `medium` quality and profile fields at `high` quality.
   - Each row therefore has its own `information_supported`, `source_quality` (`high`, `medium` or `limited`), `access_status` and access date.
   - A unique index on `(company_id, source_id, md5(information_supported))` prevents duplicate claims.
2. **`company_field_evidence`: which source supports which field value.**
   - Each row holds:
     - `field_name`, from a controlled list: display_name, legal_name, website, description, classification, product_service, location, founded_year, employee_range, business_type, official_linkedin_url, official_logo_url, public_contact_url, public_email, public_phone
     - the value as recorded
     - the source
     - a `basis` code (`official_disclosure`, `registry` or `third_party`)
     - notes
     - the access date
     - its own `verification_status`
     - an optional reviewer and `verified_at`
   - Field evidence for a location, an offering or a contact must reference that record (`location_id`, `product_service_id` or `contact_id`). Composite foreign keys ensure the record belongs to the same company.
   - Uniqueness covers company, field, source and referenced record.
   - The platform is read through the source (`research_sources.platform`).
   - **A field's status is independent of the company's status.** A `verified` company can hold `pending` or `unverified` field evidence, and no field is treated as verified until its own row says so.
   - A `verified` evidence row requires `verified_at`.

The research profile's `field_source_ids` column maps to `company_field_evidence` as follows:

| `field_source_ids` key | Mapping |
| --- | --- |
| `legal_name`, `founded_year`, `employee_range`, `business_type`, `official_linkedin_url`, `official_logo_url`, `public_contact_url` | One row each, with the same field name. |
| `public_email`, `public_phone` | One row each, referencing the matching `company_contacts` row. |
| `products_services` | One `product_service` row per profile-added offering. |

## Identity and profile documentation

- **Identity** is stored on `companies`: `identity_status` (`verified`, `unverified`, `rejected`), `identity_basis` and `identity_checked_at`. A conclusion needs a basis and a date. Existing rows start as `unverified`.
- **Documentation** is never stored. The view `company_profile_documentation` counts twelve profile fields and returns the level and the missing fields.
- **`verification_status`** keeps the original research status and is not changed by migration 006.

The meaning of each level is in the [verification methodology](../../research/reports/verification_methodology.md).

## Locations and multiple headquarters

`location_type` records what a location is. `is_headquarters` now means *the single primary headquarters*:

- The existing unique index `company_locations_one_headquarters_idx` still allows at most one primary HQ per company.
- A check requires that a primary-HQ row has `location_type = 'headquarters'`. A registered office therefore cannot be flagged as the primary HQ.
- Further official headquarters, such as Amazon HQ1/HQ2 or Stripe San Francisco/Dublin, are stored as additional rows with `location_type = 'headquarters'` and `is_headquarters = false`. Regional headquarters use `regional_headquarters`.
- Rows are never reclassified automatically. The migration backfill sets:
  - flagged headquarters → `headquarters`
  - rows whose name contains "registered office" → `registered_office`
  - everything else → `other`, pending review
- A location's source is recorded in `company_field_evidence` with `field_name = 'location'` and its `location_id`. A location can cite several sources.

## Migration and data policy

Run `npm run db:migrate --workspace backend -- --database <expected-database-name>` after setting `DATABASE_URL`. The runner refuses to run without the expected database name and independently compares it with `SELECT current_database()` before acquiring its migration lock or writing anything. It:
- creates `public.atlas_migrations` only when no history table exists in any schema;
- applies each ordered SQL file in its own transaction;
- records each successful migration.

The runner and readiness check always use `public.atlas_migrations`, independent of `search_path`. If a history table exists only in another schema, or duplicate history tables exist across schemas, the runner refuses to create or use a second history table; resolve that state explicitly. The readiness check never creates migration history.

Add new numbered migrations rather than editing migrations already applied to shared environments.

Migrations 002–006 change no IDs and drop no data-holding table or column.
- Migration 002 backfills missing public names from legal names before making `display_name` required. A collision on public name and registration country rolls the migration back for manual review.
- Migration 003 creates new unique indexes: source URL, offering name, and one primary classification. Existing rows that would violate one make the migration fail and roll back, without changing any data.
- Classification backfill:
  - A company with exactly one existing classification gets `primary`.
  - A company with several gets `secondary` on all of them, so a primary is chosen by review rather than guessed.
- `research_sources.platform` stays `NULL` for existing sources until the research import supplies it.

### Rollback considerations

The runner has no down-migrations. A failed migration rolls back its own transaction automatically. For an applied migration, prefer a separately reviewed forward migration; restoring from a verified backup is a recovery operation, not a routine rollback. Never delete an `atlas_migrations` history row without an explicit, reviewed recovery procedure. Migration 015 preserves the old sync table/rows, but reinstating its triggers requires a new reviewed migration.

| Migration | Reverse script |
| --- | --- |
| 006 | `DROP VIEW company_profile_documentation;`, then drop the three `identity_*` columns of `companies`. This loses identity conclusions, so export them first. |
| 005 | `DROP TABLE company_field_evidence, company_source_evidence;` This loses evidence rows. |
| 004 | `DROP TABLE company_contacts, company_business_types, company_profiles;` This loses profile data, so export it first. |
| 003, step 1 | Drop the added indexes and constraints, the triggers and `atlas_set_updated_at()`. |
| 003, step 2 | Drop the columns `research_sources.platform`, `company_locations.location_type`, `company_subcategories.classification_role` and `company_subcategories.evidence_source_id`. Location types beyond the HQ flag, the classification roles and the platform values are lost. |
| 003, step 3 | Restore the 001 status checks only after every `partially_verified` and `unverified` row has been mapped back. Otherwise the restored check fails. |

## Research export mapping and import

The CSV-to-table mapping is in [`research/data-dictionary/company_data_dictionary.md`](../../research/data-dictionary/company_data_dictionary.md). The import procedure is in [Research import](research-import.md).

The current local snapshot contains 1,001 companies in `project_atlas_1000_verify`; the latest read-only connection and integrity verification are recorded in the [Phase 03 PostgreSQL integration report](../../PHASE_03_POSTGRESQL_INTEGRATION_AND_FINAL_VERIFICATION_REPORT.md). The earlier [import report](../../research/reports/postgresql_import_report.md) documents the original 1,000-company import.
