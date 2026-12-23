# Phase 03 Task 01 — PostgreSQL Data Inventory and CSV Dependency Audit

> **Later snapshot note (2026-12-21):** This report preserves its original read-only inventory. Its migration count, table count, and some row counts are historical. The later [PostgreSQL integration and final verification report](PHASE_03_POSTGRESQL_INTEGRATION_AND_FINAL_VERIFICATION_REPORT.md) confirms the current database has migrations 001–013, 18 public base tables (17 application tables plus `atlas_migrations`), and 1,001 companies. Its fresh importer `--verify-only` result is 36/36 checks. Do not treat the historical snapshot below as the current migration inventory.

**Audit date:** 2026-12-21  
**Repository:** `nitishrudra3510/project-atlas`, branch `main`  
**Database inspected:** `project_atlas_1000_verify` (PostgreSQL 17.12)  
**Scope:** Read-only inventory and reconciliation. This report is the only file created for this task.

## Status key

- **VERIFIED** — confirmed from repository files, source code, or a read-only database query.
- **PARTIAL** — stable identity or selected fields were checked, but the complete record payload has no one-to-one database mapping.
- **UNCERTAIN** — evidence does not establish purpose, ownership, or a safe mapping; preserve pending review.
- **NOT VERIFIED** — not tested or not comparable with the available target schema.
- **NOT APPLICABLE** — deliberately not a database entity, so database parity is not expected.

## 1. Executive summary

- **VERIFIED:** The API's persistent company, taxonomy, profile, location, offering, contact, source, evidence, verification, administrator, and draft data are stored in PostgreSQL. Frontend company discovery/profile operations use backend APIs; no frontend CSV/JSON company dataset was found.
- **VERIFIED:** All 13 production importer table mappings reconciled exactly against PostgreSQL. Their 14 input CSVs (including the classification parity file and source-platform input) have no conflicting, file-only, database-only, duplicate, or missing stable keys. Taxonomy JSON also matches all 20 industries and 178 subcategories using the stable UUIDv5 mapping in the taxonomy builder.
- **VERIFIED:** The database is `project_atlas_1000_verify` and contains 1,001 companies. Migration history is 001–011. Migration 011 is applied; migration 012 is present in the repository but is not applied to this database.
- **PARTIAL:** The research candidate JSON contains 1,000 unique candidates, all mapping by stable UUID to a database company. One database company is outside that candidate set, although it is present in `companies.csv` and matches PostgreSQL. The full nested candidate payload is not one-to-one with the normalized database schema.
- **PARTIAL:** The 3,618-row HTTP URL audit is supplemental research evidence, not an import table. 3,576 candidate-keyed company/URL pairs match source evidence in PostgreSQL; 40 candidate-keyed audit pairs do not have a matching company-linked source row, and two audit rows have a slug that cannot be mapped to the candidate set.
- **VERIFIED:** Additional current application fields exist in PostgreSQL but are not part of the CSV import/export contract. They remain database-authoritative; they must not be inferred missing because they are absent from CSV.
- **VERIFIED:** No PostgreSQL write, migration, import, export, application-source edit, research-file edit, deletion, commit, push, or deployment was performed. No credentials or `.env` values are included.
- **Conclusion:** The current API business-data model is PostgreSQL-backed. CSV remains a mixture of controlled import files, redundant projections, and research workflow records. CSV synchronization is still operationally coupled to admin company writes and startup recovery; it is not yet independent of normal CRUD.

## 2. Repository baseline and prior-report reconciliation

- Initial Git state was captured before the audit. The worktree was already substantially modified, including frontend/backend source, migrations, docs, research inputs/exports, scripts, bytecode, and prior reports. Those changes were preserved.
- The branch is `main` tracking `origin/main`. At the latest pre-report status check, existing modified and untracked paths remained present. This task did not edit application source, research datasets, migrations, or prior reports.
- The existing [PROJECT_ATLAS_POSTGRESQL_STANDARDISATION_REPORT.md](./PROJECT_ATLAS_POSTGRESQL_STANDARDISATION_REPORT.md) is historical and its database status is stale: it says migration 011 was not applied and reports 16 public tables. The current read-only database inventory confirms migration 011 is applied and there are 17 public tables. The current catalog and migration history are authoritative for this audit.
- The four requested Phase 02 reports and the standardisation report were reviewed. No prior report was overwritten.

## 3. Complete repository data-file inventory

The inventory excluded `.git` and dependency trees from source-data totals. `node_modules` is not a Project Atlas research dataset. No TSV, Excel, SQLite, database dump, archive, or backup file was found in the repository outside dependency/build trees. The sync journal/backup directory `.atlas-sync/` is absent at audit time.

### 3.1 CSV files

Sizes are actual bytes; record counts exclude headers.

| Relative path | Bytes | Records | Purpose and classification |
|---|---:|---:|---|
| `research/companies/companies.csv` | 367,608 | 1,001 | Generated company export; explicit optional importer input; PostgreSQL sync output. |
| `research/companies/company_business_types.csv` | 88,698 | 1,977 | Normalized business-type export/import input and sync output. |
| `research/companies/company_classifications.csv` | 156,441 | 1,003 | Role/evidence-bearing classification export/import input and sync output. |
| `research/companies/company_contacts.csv` | 41,396 | 268 | Normalized contact export/import input and sync output. |
| `research/companies/company_locations.csv` | 155,850 | 1,112 | Normalized location export/import input and sync output. |
| `research/companies/company_offerings.csv` | 131,297 | 1,098 | Normalized product/service export/import input and sync output. |
| `research/companies/company_research_profiles.csv` | 1,247,490 | 1,001 | Wide research projection; only its mapped normalized profile columns are importer inputs; sync output. |
| `research/companies/company_subcategories.csv` | 111,371 | 1,003 | Legacy classification-pair file; checked against `company_classifications.csv`; sync output. |
| `research/industries/industries.csv` | 5,003 | 20 | Taxonomy-builder output; optional importer input. |
| `research/industries/subcategories.csv` | 36,193 | 178 | Taxonomy-builder output; optional importer input. |
| `research/sources/company_field_evidence.csv` | 1,917,144 | 8,891 | Field-evidence export/import input and sync output. |
| `research/sources/company_source_evidence.csv` | 2,705,105 | 5,187 | Company/source evidence export/import input and sync output; also supplies source platform to the importer. |
| `research/sources/research_sources.csv` | 1,296,122 | 3,578 | Source export/import input and sync output. |
| `research/sources/source_url_http_audit.csv` | 353,505 | 3,618 | External HTTP/research audit; not an importer table or normalized database export; API sync can add missing unasserted entries. |
| `research/verification/verification_history.csv` | 1,363,832 | 3,578 | Verification-history export/import input and sync output. |
| `research/expansion/duplicate_findings.csv` | 3,356 | 29 | Generated candidate duplicate findings; research pipeline output, not an application table. |
| `research/expansion/existing_company_corrections.csv` | 9,647 | 65 | Research correction ledger with previous/new values and source rationale; no database audit-table mapping. |
| `research/expansion/leads_not_accepted.csv` | 212,529 | 1,817 | Generated lead disposition/outcome registry; research pipeline state, not an application table. |

The first 14 CSV inputs listed by the importer consist of 13 normalized table mappings plus the legacy classification parity file. `company_source_evidence.csv` participates in both the source-platform mapping and its own evidence-table mapping.

### 3.2 JSON and JSONL files

| Relative path | Bytes | Records/shape | Classification |
|---|---:|---|---|
| `research/companies/research-candidates.json` | 5,090,708 | 1,000 candidate objects; unique slugs | Canonical research/build input, not read by the application API. Some fields are transformed into normalized exports; full payload parity was not asserted. |
| `research/industries/taxonomy-source.json` | 38,067 | 20 industries containing 178 subcategories | Canonical taxonomy input; stable-ID and mapped-field parity verified against PostgreSQL. |
| `research/expansion/collected_evidence.jsonl` | 1,294,550 | 1,000 objects; unique slugs | Generated research evidence snapshots. It is not an API data source and has no raw-document table equivalent. |
| `package.json` | 817 | Package manifest | Build/runtime configuration, not business data. |
| `package-lock.json` | 180,003 | Dependency lockfile | Build/runtime configuration, not business data. |
| `backend/package.json` | 980 | Package manifest | Backend tooling/runtime configuration. |
| `backend/tsconfig.json` | 399 | TypeScript configuration | Build configuration. |
| `frontend/package.json` | 814 | Package manifest | Frontend tooling/runtime configuration. |
| `frontend/tsconfig.app.json` | 585 | TypeScript configuration | Build configuration. |
| `frontend/tsconfig.json` | 119 | TypeScript configuration | Build configuration. |
| `frontend/tsconfig.node.json` | 433 | TypeScript configuration | Build configuration. |

No separate static JSON company dataset is used by frontend or backend API startup. Configuration/manifests are not business-data stores.

### 3.3 Research text ledgers

Counts are nonblank, non-comment lines; exact duplicate-line checks found zero duplicates in each file. Semantic identity/pair uniqueness was not inferred from line text.

| Relative path | Bytes | Data lines | Purpose |
|---|---:|---:|---|
| `research/expansion/duplicate_decisions.txt` | 2,584 | 29 | Manually maintained duplicate-pair decisions. |
| `research/expansion/identity_overrides.txt` | 5,208 | 81 | Manual identity assessment overrides used by research scripts. |
| `research/expansion/leads_1.txt` | 12,359 | 62 | Research lead input batch. |
| `research/expansion/leads_2.txt` | 13,714 | 64 | Research lead input batch. |
| `research/expansion/leads_3.txt` | 16,358 | 82 | Research lead input batch. |
| `research/expansion/leads_4.txt` | 11,557 | 54 | Research lead input batch. |
| `research/expansion/leads_5.txt` | 15,552 | 74 | Research lead input batch. |
| `research/expansion/rejected_in_review.txt` | 2,447 | 20 | Research review exclusions. |
| `research/expansion/reviewed_1.txt` | 25,708 | 216 | Reviewed/accepted research lead batch. |
| `research/expansion/reviewed_2.txt` | 34,100 | 326 | Reviewed/accepted research lead batch. |
| `research/expansion/reviewed_3.txt` | 31,154 | 339 | Reviewed/accepted research lead batch. |
| `research/expansion/reviewed_4.txt` | 21,947 | 233 | Reviewed/accepted research lead batch. |

These are research process inputs/decisions rather than records managed by current REST APIs. No matching relational entities currently exist.

### 3.4 SQL migrations

All 12 migration files are retained; they are schema history, not data dumps.

| Path | Bytes | Target history |
|---|---:|---|
| `database/migrations/001_initial_schema.sql` | 6,102 | Applied |
| `database/migrations/002_company_public_name.sql` | 898 | Applied |
| `database/migrations/003_status_classification_location_types.sql` | 5,892 | Applied |
| `database/migrations/004_company_profiles_and_contacts.sql` | 5,004 | Applied |
| `database/migrations/005_source_and_field_evidence.sql` | 5,231 | Applied |
| `database/migrations/006_identity_and_profile_documentation.sql` | 3,222 | Applied |
| `database/migrations/007_manual_company_entry_fields.sql` | 1,711 | Applied |
| `database/migrations/008_manual_company_csv_sync.sql` | 850 | Applied |
| `database/migrations/009_company_csv_sync_outbox.sql` | 4,352 | Applied |
| `database/migrations/010_api_write_csv_sync_scope.sql` | 1,238 | Applied |
| `database/migrations/011_admin_company_drafts.sql` | 475 | Applied |
| `database/migrations/012_shared_login_rate_limits.sql` | 424 | Present in source; **not applied** to the inspected database |

### 3.5 Generated bytecode and build/test artifacts

The 19 Python bytecode files total 561,166 bytes; nine are tracked by Git and were already part of the dirty worktree. They are regenerable artifacts, not research records. No bytecode was removed.

| Relative path | Bytes |
|---|---:|
| `research/scripts/__pycache__/apply_existing_audit.cpython-312.pyc` | 21,671 |
| `research/scripts/__pycache__/assess_identity.cpython-312.pyc` | 12,364 |
| `research/scripts/__pycache__/assess_identity.cpython-313.pyc` | 13,010 |
| `research/scripts/__pycache__/audit_existing_companies.cpython-312.pyc` | 11,658 |
| `research/scripts/__pycache__/build_company_exports.cpython-312.pyc` | 28,111 |
| `research/scripts/__pycache__/build_company_exports.cpython-313.pyc` | 28,400 |
| `research/scripts/__pycache__/build_expansion_candidates.cpython-312.pyc` | 32,675 |
| `research/scripts/__pycache__/build_expansion_candidates.cpython-313.pyc` | 24,289 |
| `research/scripts/__pycache__/build_taxonomy.cpython-312.pyc` | 4,448 |
| `research/scripts/__pycache__/build_taxonomy.cpython-313.pyc` | 4,418 |
| `research/scripts/__pycache__/collect_company_evidence.cpython-312.pyc` | 42,389 |
| `research/scripts/__pycache__/collect_company_evidence.cpython-313.pyc` | 43,353 |
| `research/scripts/__pycache__/detect_duplicates.cpython-312.pyc` | 9,192 |
| `research/scripts/__pycache__/extract_company_facts.cpython-312.pyc` | 23,069 |
| `research/scripts/__pycache__/extract_company_facts.cpython-313.pyc` | 24,168 |
| `research/scripts/__pycache__/validate_company_research.cpython-312.pyc` | 99,390 |
| `research/scripts/__pycache__/validate_company_research.cpython-313.pyc` | 97,453 |
| `research/scripts/__pycache__/write_dataset_reports.cpython-312.pyc` | 34,306 |
| `research/scripts/__pycache__/write_expansion_evidence.cpython-312.pyc` | 6,802 |

Generated outputs currently present: `backend/dist/` (28 files, 244 KiB allocated), `frontend/dist/` (3 files, 472 KiB allocated), and one ignored Vite test cache JSON (764 bytes under `backend/node_modules/.vite/`). They are reproducible build/test artifacts, not source datasets. The `.atlas-sync/` journal/staging/backup directory is absent.

### 3.6 Documentation, reports, and other file types

There are 27 Markdown files under `docs/` and `research/`: active architecture/API/database/environment/frontend documentation, research data dictionaries/methodology, and research reports. They are retained documentation or generated analytical reports, not live API storage. They include the 10 files under `research/reports/` and the database/API/frontend docs. No documentation file was deleted or consolidated.

No `.tsv`, `.xls`, `.xlsx`, `.sqlite`, `.sqlite3`, `.db`, `.dump`, `.bak`, `.backup`, `.zip`, `.tar`, or `.gz` file was found in the repository outside dependency/build trees. **VERIFIED:** no repository backup/archive file was identified. The runtime sync service has code for per-file backups under `.atlas-sync/`, but no such runtime artifacts existed at inspection time.

## 4. CSV/JSON dependency inventory and application data flow

### 4.1 Runtime API and frontend

| Dependency | Evidence and purpose | Classification |
|---|---|---|
| `backend/src/db/pool.ts`, `backend/src/config.ts` | PostgreSQL pool and validated environment configuration. | PostgreSQL runtime dependency. |
| `backend/src/routes/companies.ts`, `backend/src/services/company-discovery.ts`, `backend/src/services/company-profile.ts`, `backend/src/routes/industries.ts`, `backend/src/routes/filters.ts` | Database-backed company/profile/search/filter/taxonomy API paths; query `company_profile_documentation` where needed. | PostgreSQL reads; no CSV/JSON data reads. |
| `backend/src/routes/admin.ts` | Admin CRUD, evidence/review management, PostgreSQL drafts, and `synchronizeMutation` after company writes. | PostgreSQL writes plus synchronous CSV projection. |
| `frontend/src/api/atlas.ts`, `frontend/src/api/client.ts` | REST API client for company, industry, and admin workflows. | API-backed, not file-backed. |
| `frontend/src/auth/session.ts` | Admin token is stored in tab-scoped `sessionStorage`. | Authentication state, not business data. |
| `frontend/src/components/AppLayout.tsx`, `frontend/src/theme/ThemeContext.tsx`, `frontend/src/auth/onboarding.ts` | Browser storage for sidebar collapse, theme, and onboarding completion preferences. | UI preferences only. |
| `frontend/src/pages/admin/AdminNewCompanyPage.tsx` | Reads/removes a legacy localStorage draft key during the one-time move to the PostgreSQL draft API; ongoing draft persistence uses the API. | Legacy migration only; no ongoing business-data storage. |

**VERIFIED:** No frontend API route/search path loads the research CSVs as a company dataset. Controlled frontend vocabularies are UI labels, not company records.

### 4.2 Import, synchronization, and startup

| File/symbol | Exact purpose and dependency |
|---|---|
| `backend/src/db/research-import.ts` — `RESEARCH_FILES`, `loadResearchExports`, `buildImportPlan`, `verifyStatement` | Reads 14 named research CSV inputs; maps stable keys and normalized fields to PostgreSQL; checks classification parity and source platform consistency. |
| `backend/src/db/import-research.ts` — CLI `main` | Explicit CLI import workflow. It is not application startup or the normal CRUD/search path. |
| `backend/src/services/research-csv-sync.ts` — `synchronizeCompanyToResearchCsv`, `recoverPendingCompanyCsvSync` | Reads company state from PostgreSQL; stages/validates and publishes 13 CSV projections; uses journal, backups, locking, and outbox generations. It also reads/merges `source_url_http_audit.csv`. |
| `backend/src/db/transaction.ts` and database triggers from migrations 008–010 | Company writes enqueue durable sync state in PostgreSQL. The inspected outbox has one row, status `synced`, generation 1 and no generation mismatch. |
| `backend/src/server.ts` | Starts asynchronous pending-sync recovery after listening; there is no separate scheduled/background worker in this startup path. |
| `backend/src/routes/admin.ts` — `synchronizeMutation` | Admin company mutations commit PostgreSQL first and then invoke CSV synchronization. If sync fails, the API reports `CSV_SYNC_FAILED`; the PostgreSQL record remains committed and is retried through the sync endpoint/UI. |

**VERIFIED limitation:** CSV is not authoritative, but synchronization is still on the admin mutation success path and startup recovery depends on the research filesystem when there is pending work. Search/profile reads do not depend on CSV. This is a coupling to remove only after all filesystem consumers and recovery guarantees are reviewed.

### 4.3 Python research workflows

The scripts are explicit offline workflows; none was run during this audit. Relevant paths and responsibilities:

- `research/scripts/build_taxonomy.py`: reads `research/industries/taxonomy-source.json`; writes taxonomy CSVs and `industry_classification.md`.
- `research/scripts/build_company_exports.py`: reads `research/companies/research-candidates.json` and taxonomy CSVs; writes normalized company, source, evidence, classification, and verification CSVs.
- `research/scripts/collect_company_evidence.py`: consumes lead/review inputs and external research cache data; retrieves and writes research evidence/cache JSON.
- `research/scripts/write_expansion_evidence.py`: writes `collected_evidence.jsonl` and `source_url_http_audit.csv` from research results while retaining existing audit rows.
- `research/scripts/build_expansion_candidates.py`: reads taxonomy and lead/review/rejection inputs; writes candidate JSON and `leads_not_accepted.csv`.
- `research/scripts/assess_identity.py`: reads identity overrides and external research cache snapshots to assess candidate identity.
- `research/scripts/detect_duplicates.py`: reads candidate JSON, collected evidence, and duplicate decisions; writes `duplicate_findings.csv`.
- `research/scripts/apply_existing_audit.py` and `audit_existing_companies.py`: review/update research candidates using external cache/audit data; `apply_existing_audit.py` writes the correction ledger.
- `research/scripts/validate_company_research.py`: validates candidate/export data and writes a research quality report and audit data.
- `research/scripts/write_dataset_reports.py`: reads candidate/CSV/ledger data and writes research reports.
- `research/scripts/extract_company_facts.py`: processes collected research evidence/cache for candidate fields.
- `research/scripts/spreadsheet_safe_export.py`: optional spreadsheet-safe external export utility; no Excel file exists in the repository.
- `research/scripts/test_*.py`: test-only scripts using temporary fixtures; no standalone business-data fixture file was identified.

User-supplied external `--work` research caches are outside the repository inventory and were not inspected. No network collection, research builder, Python data writer, CSV importer, or CSV synchronizer was run.

## 5. PostgreSQL schema inventory

### 5.1 Identity, migrations, and catalog summary

- Database: `project_atlas_1000_verify`; server: PostgreSQL 17.12.
- Application schema: `public`; system schemas (`information_schema`, `pg_catalog`, `pg_toast`) are standard PostgreSQL schemas.
- Public relations: 17 tables and one view.
- Constraints: 108 total — 17 primary key, 7 unique, 24 foreign key, 60 check constraints. All 24 foreign keys are validated.
- Indexes: 58.
- Non-internal triggers: 25.
- Public functions: 4.
- Migration history table `atlas_migrations` has 11 rows, migrations 001–011. Migration 012 is in source but absent from applied history.

### 5.2 Public tables and row counts

| Table | Rows | Purpose |
|---|---:|---|
| `admin_company_drafts` | 0 | Per-admin JSONB company-entry draft. |
| `admin_users` | 1 | Existing admin-only account. No account data was printed. |
| `atlas_migrations` | 11 | Applied migration history. |
| `companies` | 1,001 | Company identity, status, names, website, parent/alternative-name fields. |
| `company_business_types` | 1,977 | Company business-type tags. |
| `company_contacts` | 268 | Company public contacts and labels. |
| `company_field_evidence` | 8,891 | Sourced claims and field review state. |
| `company_locations` | 1,112 | Company locations. |
| `company_profiles` | 1,001 | Extended profile fields. |
| `company_source_evidence` | 5,187 | Company/source claims and evidence. |
| `company_subcategories` | 1,003 | Company classification, role, and optional source. |
| `company_verifications` | 3,578 | Verification history. |
| `industries` | 20 | Taxonomy industries. |
| `manual_company_csv_sync` | 1 | Durable CSV-sync outbox/generation state. |
| `products_services` | 1,098 | Company products and services. |
| `research_sources` | 3,578 | Source registry and platform metadata. |
| `subcategories` | 178 | Taxonomy subcategories. |

### 5.3 Columns and types

The following is the catalog-derived public table column inventory. `timestamptz` means PostgreSQL `timestamp with time zone`; `ARRAY` and `jsonb` retain their native types.

```text
admin_company_drafts: admin_user_id uuid, draft jsonb, created_at timestamptz, updated_at timestamptz
admin_users: id uuid, email text, password_hash text, display_name text, is_active boolean, created_at timestamptz, updated_at timestamptz
atlas_migrations: name text, applied_at timestamptz
companies: id uuid, legal_name text, display_name text, registration_number text, registration_country_code character, website text, description text, verification_status text, created_at timestamptz, updated_at timestamptz, normalized_name text, identity_status text, identity_basis text, identity_checked_at date, alternative_names ARRAY, parent_company_id uuid
company_business_types: company_id uuid, business_type text, created_at timestamptz
company_contacts: id uuid, company_id uuid, location_id uuid, contact_type text, value text, label text, created_at timestamptz, updated_at timestamptz
company_field_evidence: id uuid, company_id uuid, field_name text, field_value text, source_id uuid, location_id uuid, product_service_id uuid, contact_id uuid, basis text, evidence_notes text, verification_status text, accessed_at date, verified_at timestamptz, reviewed_by uuid, created_at timestamptz, updated_at timestamptz
company_locations: id uuid, company_id uuid, location_name text, address_line_1 text, address_line_2 text, locality text, region text, postal_code text, country_code character, is_headquarters boolean, created_at timestamptz, updated_at timestamptz, location_type text
company_profiles: company_id uuid, founded_year smallint, founded_year_basis text, employee_range text, employee_range_basis text, employee_count_as_stated text, official_linkedin_url text, official_logo_url text, official_logo_source_url text, public_contact_url text, limitations text, created_at timestamptz, updated_at timestamptz, detailed_description text, mission_vision text, main_business_activities ARRAY, target_customers ARRAY, specializations ARRAY, ownership_type text, careers_page_url text, product_website_url text, official_social_profiles jsonb
company_source_evidence: id uuid, company_id uuid, source_id uuid, information_supported text, evidence_notes text, source_quality text, access_status text, accessed_at date, created_at timestamptz, updated_at timestamptz
company_subcategories: company_id uuid, industry_id uuid, subcategory_id uuid, created_at timestamptz, classification_role text, evidence_source_id uuid
company_verifications: id uuid, company_id uuid, source_id uuid, reviewed_by uuid, status text, notes text, verified_at timestamptz, created_at timestamptz, updated_at timestamptz
industries: id uuid, name text, slug text, description text, created_at timestamptz, updated_at timestamptz
manual_company_csv_sync: company_id uuid, status text, attempts integer, last_error text, synced_at timestamptz, created_at timestamptz, updated_at timestamptz, requested_at timestamptz, processing_started_at timestamptz, sync_generation bigint, synced_generation bigint
products_services: id uuid, company_id uuid, name text, description text, offering_type text, created_at timestamptz, updated_at timestamptz
research_sources: id uuid, name text, source_type text, url text, publisher text, published_at timestamptz, accessed_at timestamptz, notes text, created_at timestamptz, updated_at timestamptz, platform text
subcategories: id uuid, industry_id uuid, name text, slug text, description text, created_at timestamptz, updated_at timestamptz
```

### 5.4 Keys, relationships, indexes, views, triggers, and functions

- Primary keys: one on each of the 17 tables. Important composite keys include `company_business_types(company_id,business_type)` and `company_subcategories(company_id,subcategory_id)`.
- Unique constraints: `admin_users.email`, `industries.slug`, `subcategories(industry_id,slug)`, plus company-scoped composite uniqueness needed by evidence/location/contact relationships.
- Company duplicate/identity/search indexes include `companies_duplicate_prevention_idx`, registration-number uniqueness, legal-name, identity-status, parent-company, and verification-status indexes. Partial uniqueness includes one primary company classification and one primary headquarters per company.
- The 24 foreign keys cover: drafts→admins; company parent→company; business types, contacts, field/source evidence, locations, profiles, classifications, verifications, products/services, and sync state→companies; contact/evidence composite references to same-company locations/contacts/offerings; evidence/classification/verification references→research sources; classification→subcategory within its industry; subcategory→industry; and reviewer references→admins. Delete rules include cascade for company-owned records, restrict for source/taxonomy references, and set-null for optional references.
- The 58 catalogued indexes are:
  - `admin_company_drafts_pkey`; `admin_users_email_unique`, `admin_users_pkey`; `atlas_migrations_pkey`.
  - `companies_duplicate_prevention_idx`, `companies_identity_status_idx`, `companies_legal_name_idx`, `companies_parent_company_idx`, `companies_pkey`, `companies_registration_number_unique_idx`, `companies_verification_status_idx`.
  - `company_business_types_pkey`, `company_business_types_type_idx`.
  - `company_contacts_company_id_id_unique`, `company_contacts_pkey`, `company_contacts_unique_value_idx`.
  - `company_field_evidence_company_field_idx`, `company_field_evidence_location_idx`, `company_field_evidence_offering_idx`, `company_field_evidence_pkey`, `company_field_evidence_source_idx`, `company_field_evidence_status_idx`, `company_field_evidence_unique_idx`.
  - `company_locations_company_id_id_unique`, `company_locations_company_idx`, `company_locations_country_idx`, `company_locations_one_headquarters_idx`, `company_locations_pkey`, `company_locations_type_idx`.
  - `company_profiles_employee_range_idx`, `company_profiles_founded_year_idx`, `company_profiles_pkey`.
  - `company_source_evidence_pkey`, `company_source_evidence_source_idx`, `company_source_evidence_unique_claim_idx`.
  - `company_subcategories_industry_idx`, `company_subcategories_one_primary_idx`, `company_subcategories_pkey`, `company_subcategories_subcategory_idx`.
  - `company_verifications_company_created_idx`, `company_verifications_pkey`, `company_verifications_status_idx`.
  - `industries_pkey`, `industries_slug_key`.
  - `manual_company_csv_sync_pending_idx`, `manual_company_csv_sync_pkey`.
  - `products_services_company_id_id_unique`, `products_services_company_idx`, `products_services_company_name_unique_idx`, `products_services_pkey`, `products_services_type_idx`.
  - `research_sources_pkey`, `research_sources_platform_idx`, `research_sources_type_idx`, `research_sources_url_unique_idx`.
  - `subcategories_industry_id_id_unique`, `subcategories_pkey`, `subcategories_slug_per_industry`.
- View: `company_profile_documentation`, used by company profile/discovery/filter/import-verification queries. It derives missing/documented profile fields; it is not an independent store.
- The 25 non-internal triggers comprise updated-at triggers plus CSV outbox triggers on companies and related company/source records. Trigger names: `admin_company_drafts_set_updated_at`, `admin_users_set_updated_at`, `companies_enqueue_csv_sync`, `companies_set_updated_at`, `company_business_types_enqueue_csv_sync`, `company_contacts_enqueue_csv_sync`, `company_contacts_set_updated_at`, `company_field_evidence_enqueue_csv_sync`, `company_field_evidence_set_updated_at`, `company_locations_enqueue_csv_sync`, `company_locations_set_updated_at`, `company_profiles_enqueue_csv_sync`, `company_profiles_set_updated_at`, `company_source_evidence_enqueue_csv_sync`, `company_source_evidence_set_updated_at`, `company_subcategories_enqueue_csv_sync`, `company_verifications_enqueue_csv_sync`, `company_verifications_set_updated_at`, `industries_set_updated_at`, `manual_company_csv_sync_set_updated_at`, `products_services_enqueue_csv_sync`, `products_services_set_updated_at`, `research_sources_enqueue_csv_sync`, `research_sources_set_updated_at`, `subcategories_set_updated_at`.
- Public functions: `atlas_enqueue_company_csv_sync(uuid)`, `atlas_set_updated_at()`, `atlas_track_company_csv_sync()`, `atlas_track_source_csv_sync()`.
- All 60 check constraints were catalogued; they validate nonblank names, statuses/types, country codes, relationships/values, JSON-object drafts, and related domain constraints. All 108 constraints are validated.

## 6. File-to-database reconciliation

### 6.1 Importer-mapped CSVs

Comparison reused the production `loadResearchExports`, `buildImportPlan`, `verifyStatement`, `rowKey`, and UUIDv5 mapping. It ran under a repeatable-read, read-only transaction. Exact comparison is over the importer's mapped columns, with its documented timestamp/date rendering and null-to-empty conversion; it is not a claim that unmapped columns in wide CSVs are stored in the same table.

| CSV dataset / PostgreSQL table | File records | DB records | Exact matches | Conflicts | File-only | DB-only | Duplicate file keys | Duplicate DB keys | Missing stable keys |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `industries/industries.csv` → `industries` | 20 | 20 | 20 | 0 | 0 | 0 | 0 | 0 | 0 |
| `industries/subcategories.csv` → `subcategories` | 178 | 178 | 178 | 0 | 0 | 0 | 0 | 0 | 0 |
| `sources/research_sources.csv` + source-platform values → `research_sources` | 3,578 | 3,578 | 3,578 | 0 | 0 | 0 | 0 | 0 | 0 |
| `companies/companies.csv` → `companies` | 1,001 | 1,001 | 1,001 | 0 | 0 | 0 | 0 | 0 | 0 |
| `companies/company_classifications.csv` → `company_subcategories` | 1,003 | 1,003 | 1,003 | 0 | 0 | 0 | 0 | 0 | 0 |
| `companies/company_research_profiles.csv` → `company_profiles` mapped columns | 1,001 | 1,001 | 1,001 | 0 | 0 | 0 | 0 | 0 | 0 |
| `companies/company_business_types.csv` → `company_business_types` | 1,977 | 1,977 | 1,977 | 0 | 0 | 0 | 0 | 0 | 0 |
| `companies/company_locations.csv` → `company_locations` | 1,112 | 1,112 | 1,112 | 0 | 0 | 0 | 0 | 0 | 0 |
| `companies/company_offerings.csv` → `products_services` | 1,098 | 1,098 | 1,098 | 0 | 0 | 0 | 0 | 0 | 0 |
| `companies/company_contacts.csv` → `company_contacts` | 268 | 268 | 268 | 0 | 0 | 0 | 0 | 0 | 0 |
| `sources/company_source_evidence.csv` → `company_source_evidence` | 5,187 | 5,187 | 5,187 | 0 | 0 | 0 | 0 | 0 | 0 |
| `sources/company_field_evidence.csv` → `company_field_evidence` mapped columns | 8,891 | 8,891 | 8,891 | 0 | 0 | 0 | 0 | 0 | 0 |
| `verification/verification_history.csv` → `company_verifications` | 3,578 | 3,578 | 3,578 | 0 | 0 | 0 | 0 | 0 | 0 |

`company_subcategories.csv` has 1,003 rows and exact pair parity with `company_classifications.csv`; it is a parity/legacy file, not a second database table. **VERIFIED:** the importer-mapped research exports match current PostgreSQL state on the importer contract.

### 6.2 Other research files

| Dataset | File count | Database comparison | Result |
|---|---:|---|---|
| `research/industries/taxonomy-source.json` | 20 industries, 178 subcategories | Derived stable IDs: UUIDv5 of `project-atlas:industry:<slug>` and `project-atlas:subcategory:<slug>`; compare IDs, names, slugs, descriptions, and parent industry. | **VERIFIED:** all 198 exact; zero conflicts, missing/duplicate IDs, file-only, or database-only rows. |
| `research/companies/research-candidates.json` | 1,000 unique slugs | Derived stable company UUIDs from builder key `project-atlas:company:<slug>`. | **PARTIAL:** all 1,000 candidate IDs exist in PostgreSQL; one database company is not represented in this JSON. It is present in the 1,001-row CSV and maps exactly to PostgreSQL. Full nested candidate values are not all represented as database columns. |
| `research/expansion/collected_evidence.jsonl` | 1,000 unique slugs | Slug-set comparison to candidate JSON; no raw collected-page table exists. | **PARTIAL:** all 1,000 slugs are unique and present in the candidate set. Raw `pages`, `gleif`, and `wikidata` payloads were not compared field-by-field with normalized evidence. |
| `research/sources/source_url_http_audit.csv` | 3,618 unique `(company_slug,source_url)` pairs | Candidate slug → stable company UUID → company-linked source URL comparison. | **PARTIAL:** 3,616 rows have a candidate slug; 3,576 match a database company/source URL pair; 40 candidate-keyed pairs have no exact linked source row; two rows have unresolved slugs. HTTP status/final URL/check metadata has no PostgreSQL table. |
| `research/expansion/leads_not_accepted.csv` | 1,817; zero duplicate `slug` keys | No application table or stable database counterpart. | **NOT APPLICABLE** for application-data parity; retained as research disposition state. |
| `research/expansion/duplicate_findings.csv` | 29; zero duplicate unordered company-pair keys | No duplicate-review table. | **NOT APPLICABLE** for application-data parity; decision text ledger is separate. |
| `research/expansion/existing_company_corrections.csv` | 65; zero duplicate `(slug,field)` keys | No field-change audit table; identifiers are research slugs and the file stores prior/new values. | **PARTIAL:** current company data is database-backed, but correction history is not represented as a normalized audit entity. |
| Research `.txt` decision/lead files | 29 duplicate decisions, 81 identity overrides, 336 lead-input lines, 20 rejected-review lines, 1,114 reviewed lines | No corresponding application tables; line/slug decisions are research workflow state. | **NOT VERIFIED** as database records; exact duplicate-line counts are zero, but no semantic key-by-key DB comparison is possible. |

### 6.3 Wider export columns and data intentionally not in the importer contract

- `company_research_profiles.csv` has 27 columns. Eleven map to `company_profiles`; many others are projections of `companies`, `company_subcategories`, products/services, locations, contacts, and evidence. The 235 nonblank `public_contact_notes` values reconstruct exactly from `company_contacts.label`. The synchronizer currently writes that projection column blank, while retaining the contact labels in the normalized contacts CSV; this is a projection round-trip difference, not loss from PostgreSQL.
- `company_source_evidence.csv` repeats source title/URL/domain/type in addition to normalized evidence. Those are derived source fields; `research_sources.platform` is supplied from its `platform` column to the importer.
- PostgreSQL stores active application fields that are outside these legacy CSV mappings:
  - One company has nonempty `alternative_names`; no company currently has a `parent_company_id`.
  - One profile has each of the following nonempty fields: `detailed_description`, `mission_vision`, `main_business_activities`, `target_customers`, `specializations`, `ownership_type`, `careers_page_url`, and `product_website_url`. These are used by the profile API/UI but are not in the CSV import/sync field list.
  - `official_social_profiles` is non-null on all 1,001 profiles but is `{}` on all of them (zero substantive objects).
  - Five field-evidence rows have `verified_at`; five have `reviewed_by`. Those review columns are not in the field-evidence CSV schema.
- These values are not missing from PostgreSQL and must not be “repaired” by importing CSV. If exchange/export requires them, update the controlled export contract and tests explicitly.

## 7. Data classification

| Category | Classification and finding |
|---|---|
| Company, profile, taxonomy, classification, location, offering, contact, source, evidence, verification, admin, and draft application entities | **1 — PostgreSQL-authoritative.** API reads/writes use PostgreSQL. |
| Import-mapped research CSVs | **2 — PostgreSQL plus redundant exchange/projection copy.** Current mapped values match exactly, but CSV remains an explicit import source and sync target. |
| Wide profile CSV and source-evidence repeated columns | **2 — Derived/redundant CSV copy.** Some columns are projections, not independent database fields. |
| Candidate JSON and collected-evidence JSONL | **5/8 — External research inputs and generated research evidence.** Not live API storage; complete payload equivalence to PostgreSQL is not established. |
| Taxonomy-source JSON | **2/5 — Canonical taxonomy editing input plus a normalized PostgreSQL copy.** Current stable-ID/data parity is exact. |
| URL HTTP audit and research decision/correction/lead ledgers | **5/8 — Persistent research audit/workflow data outside PostgreSQL.** No current REST entity; some may merit normalized audit tables if in scope. |
| Package manifests, lockfile, TypeScript configs, SQL migrations | **7 — Operational configuration/schema history**, not business-data alternatives. |
| Python bytecode, `dist/`, Vite cache | **7 — Generated artifacts.** Retained unchanged; reproducible. |
| Documentation and research reports | **7 — Documentation/analytical reports**, not API storage. |
| Database backups or file archives in repository | **NOT FOUND.** `.atlas-sync` runtime backup/journal path was also absent during inspection. |

## 8. PostgreSQL-only permanent application data and missing structures

**VERIFIED:** No current API company entity was found to be permanently stored only in CSV/JSON. The following persistent data does remain outside PostgreSQL as research-process or audit state:

1. Candidate source records and raw collected evidence (`research-candidates.json`, `collected_evidence.jsonl`), including process metadata and raw page/registry snapshots not compared field-by-field to normalized claims.
2. HTTP audit results (`source_url_http_audit.csv`): status, final URL/error, and check method are not stored in a database table.
3. Research identity overrides, duplicate decisions/findings, correction history, review batches, and rejected/not-accepted lead dispositions. Current company identity and verification states exist in PostgreSQL, but the research decision/correction history is not fully modelled there.
4. Taxonomy source JSON, which currently matches the relational taxonomy but remains the upstream authoring file.

This distinction matters: these are durable research workflow assets, not current API stores. Whether every one belongs in PostgreSQL is a product/data-governance decision. If the requirement expands to make research workflow history authoritative in PostgreSQL, likely additive structures include a source-URL check history linked to `research_sources`/company evidence, duplicate-decision records keyed by canonical company pairs, identity-review history, company-field change history, and lead disposition records. Do not migrate without stable-key design and a decision on retention and reviewer attribution.

Other verified schema/application gaps:

- Migration 012 defines `admin_login_rate_limits`; `backend/src/routes/auth.ts` calls `runWithSharedLoginRateLimit`, which queries that table. The inspected primary database does not have it. **VERIFIED schema/code mismatch; NOT VERIFIED runtime response.** Admin login may fail against this database until migration 012 is reviewed and applied. No migration was run.
- `alternative_names` is a PostgreSQL array rather than a normalized child relation. One record uses it. Consider a child table only if separate-name provenance/search/uniqueness is required.
- CSV import/export does not cover all newer manual-entry fields and field-evidence review metadata. PostgreSQL remains the authority for those values; broadening CSV should be an explicit compatibility choice.
- `manual_company_csv_sync` is an operational table, not a business entity. Its existing trigger/outbox behavior remains necessary while API writes synchronously publish CSVs.

## 9. Recommended PostgreSQL target architecture

1. Keep PostgreSQL as the only authority for application CRUD, company discovery, profiles, taxonomy, evidence, verification, admin accounts, and drafts.
2. Keep CSV import/export as explicit exchange tools. Imports should remain opt-in, stable-keyed, conflict-rejecting by default, transactional, and independent from normal API reads/writes.
3. Treat generated CSVs as materialized exports, not runtime storage. Prefer a separately invoked export job or user-requested export after all consumers are inventoried.
4. Decide whether research pipeline ledgers/raw snapshots are in scope for “permanent application data.” If not, document them as external research assets. If yes, add normalized tables and provenance/retention semantics before loading them.
5. Keep research source material intact until exact row, evidence, conflict, and rollback validation has been approved. Do not delete files as part of this inventory.

## 10. Proposed migration sequence (not executed)

1. Review and approve the classification of candidate JSON/JSONL, URL audit, identity/duplicate decisions, correction history, and lead dispositions.
2. Take and verify a restorable PostgreSQL backup; record database name, migration history, table counts, and stable-key fingerprints.
3. Design additive migrations only for approved research entities, with UUID/stable-key strategy, foreign keys, uniqueness, timestamps, reviewer/source provenance, and explicit status constraints.
4. Load each approved dataset into disposable staging tables in a disposable database. Do not import directly into the primary database.
5. Validate required columns, encoding, null semantics, UUIDv5 keys, duplicate/ambiguous identities, domains/URLs, date formats, foreign-key targets, and per-field source evidence. Names alone must never establish identity.
6. Resolve file-only/database-only/conflicting rows through an approved decision ledger. Default to abort on conflict; never update newer PostgreSQL values implicitly.
7. Test a single serializable/transactional import with staged inputs in the disposable database. Use idempotent keys and ensure a failure rolls back the complete batch.
8. Compare resulting counts, mapped values, evidence links, and review-history counts against the approved baselines. Capture a database fingerprint before/after.
9. Move research tooling to explicit PostgreSQL/API reads and controlled export, keeping original files read-only until sign-off.
10. Only after every normal CRUD/search path and external research consumer is independent of CSV should the outbox/synchronizer be considered for retirement in a separate reviewed migration.

## 11. Rollback and validation strategy

- Use additive schema changes and transactional batch loads; do not drop or rewrite source files.
- Preserve a verified pre-migration backup and original research inputs. Store migration-run metadata and row-level conflict summaries without logging credentials or sensitive auth values.
- On validation failure, roll back the transaction and leave existing database/file state untouched. For a committed schema change, prefer a forward corrective migration; do not use destructive rollback against the primary.
- Validate in a disposable DB first; exercise API/import/export/recovery paths there, including FK/unique/check constraints and failed-batch rollback.
- Before and after any later approved migration, compare company count, all affected table counts, stable IDs, import/export parity, evidence relationships, and a deterministic content fingerprint.
- Do not use the 1,001-company verification database for destructive integration tests.

## 12. Data quality and preservation verification

### Opening snapshot

Captured in a `REPEATABLE READ READ ONLY` transaction before report creation:

- Database identity: `project_atlas_1000_verify`, PostgreSQL `17.12`.
- Companies: **1,001**.
- Company-row JSON fingerprint: `ea4df96d11cf4a09905d8fabd01f19af` (`md5(jsonb_agg(to_jsonb(companies) ORDER BY id)::text)`).
- Applied migrations: **11**, 001–011.
- All 17 public table counts are recorded in §5.2.
- Company verification states: 967 `partially_verified`, 34 `verified`; identity states: 1,000 `verified`, 1 `unverified`.
- Outbox: one `synced` row, generation 1 equals synced generation.

### Read-only integrity checks

- Companies missing a profile: 0.
- Companies missing all classifications: 0.
- Companies missing a primary classification: 0.
- Verified-identity companies missing identity basis/date: 0.
- `verified` company rows without a verified history row: 0.
- Unvalidated constraints: 0; all foreign keys validated.
- Admin drafts: 0; admin users: 1.

### Ending snapshot

**VERIFIED:** After this report was written, a second `REPEATABLE READ READ ONLY` snapshot confirmed the same database identity and PostgreSQL version, 1,001 companies, the same company-row fingerprint (`ea4df96d11cf4a09905d8fabd01f19af`), the same 11 applied migrations (001–011), 17 public tables, and exactly the same row count for every public table listed in §5.2. No discrepancy was observed.

No data corrections were attempted. The audit queried no company names, passwords, tokens, database URLs, or `.env` values for reporting. One initial metadata probe expected an `atlas_migrations.version` column; the read-only query failed because the actual key is `name`, then was corrected. A first taxonomy comparison assumed source JSON rows carried IDs; inspecting `build_taxonomy.py` established UUIDv5 IDs derived from slugs, and the corrected comparison passed. Neither failed probe changed data or files.

## 13. Risks, uncertainties, and uncompleted checks

- **VERIFIED:** Import-mapped CSVs and taxonomy match database values exactly on their defined stable-key contracts.
- **PARTIAL:** Full nested JSON candidate/evidence payloads are not compared field-by-field with PostgreSQL; raw research artifacts have no one-to-one schema.
- **PARTIAL:** The 40 candidate-keyed URL audit entries and two unresolved-slug entries need research review if they are to be migrated. Their non-match is not evidence that a company record is missing.
- **VERIFIED:** Application profile fields and five field-evidence review values are stored in PostgreSQL but omitted from CSV export mappings. This is an export-scope gap, not missing application data.
- **VERIFIED:** Migration 012 is unapplied in the primary database while current auth code references its table. Runtime login behavior was not exercised; no migration was applied.
- **VERIFIED:** CSV synchronization remains coupled to admin mutations and startup recovery. Publication is staged and recoverable but not atomic across multiple files.
- External research `--work` caches were not inventoried because their paths are user-supplied and outside the repository. No network or research scripts were run.
- No HTTP server health check, API integration test, frontend test, build, migration test, or CSV import/export/synchronization operation was run during this read-only inventory. These checks are not claimed as passed.
- No file was deleted. Bytecode, reports, migrations, research exports, candidate sources, corrections, evidence, and all existing user changes were retained.

## 14. Exact read-only methods and commands

Commands/checks used (database connection values were read in-process but never printed):

```text
git --no-pager status --short --branch
find . -type f [relevant data extensions] -not under .git/node_modules, followed by stat byte sizes
python3 [read-only inventory of CSV row counts, headers, duplicate keys, JSON/JSONL shapes, and text line counts]
git ls-files 'research/scripts/__pycache__/*.pyc'
rg [read-only searches of backend, frontend, docs, and research scripts for file references and table usage]
node --import tsx --input-type=module [import existing research-import mapping; compare SELECT results in READ ONLY transaction]
node --input-type=module [PostgreSQL catalog, table-count, constraint, index, view, trigger, function, migration, and fingerprint SELECTs]
```

Every database inspection used `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`, catalog/`SELECT` statements only, and `COMMIT` (or `ROLLBACK` after a failed read-only probe). No `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `DROP`, `ALTER`, migration, import, or export command was executed.

## 15. Recommended Phase 03 Task 02

After review, make a scope decision on whether the external research ledgers and raw research snapshots are in-scope PostgreSQL entities. Then, in a disposable database only, design and validate additive schemas/imports for the approved subset. Separately plan decoupling CSV publication from API CRUD while retaining an explicit retryable export workflow. Do not apply a migration or alter the primary database until the report and migration plan are explicitly approved.
