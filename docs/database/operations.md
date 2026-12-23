# PostgreSQL and data operations

This is the operational entry point for Project Atlas persistence. PostgreSQL 17 is the only authoritative store for operational companies, classifications, profiles, locations, offerings, contacts, source/evidence records, verification history, administrator accounts, drafts, and Import Center runs/rows. The browser reads and changes those records only through the REST API.

Theme, onboarding-completion and navigation-collapse settings are presentation preferences. The administrator access token is kept in tab-scoped `sessionStorage`; none of those browser values is a company or research record. A legacy company-entry draft in browser storage is migrated to PostgreSQL on the next authenticated form load and removed after successful migration.

## Environment and startup

1. Copy the root `.env.example` to `.env`; configure one `DATABASE_URL` for the backend. Root `.env` loading is handled by `backend/src/config.ts` from both source and compiled runtime. Process environment values take precedence.
2. Set `DATABASE_SSL=true` only when the PostgreSQL provider requires TLS and its certificate chain is trusted.
3. Install dependencies with `npm install`.
4. Review the ordered SQL in `database/migrations/`, verify `SELECT current_database()` against the intended target, and back up any shared database before applying approved migrations with `npm run db:migrate --workspace backend -- --database <expected-database-name>`. The runner independently checks the current database before its first write and applies pending migrations transactionally; never infer the target from an environment name.
5. To start the administrator UI, configure a production-strength `AUTH_TOKEN_SECRET` and create the administrator explicitly with `npm run admin:create -- --database <expected-name> --email <email> --display-name "<name>"`.
6. Start the frontend and API with `npm run dev`. The API reads/writes PostgreSQL using `pg`; `/api/health/ready` checks the connection and that every shipped migration is recorded (503 otherwise).

Never copy a real `.env` into a report or commit it. The root `.gitignore` excludes `.env` and other `.env.*` files while allowing `.env.example`. `VITE_` frontend variables are public build-time values and must not contain credentials.

### Verified local database snapshot — 2026-12-21

The configured local instance was read-only verified as PostgreSQL 17.12 at `localhost:5432`, database `project_atlas_1000_verify`, schema `public`. It has 13 applied migrations (001–013), 1,001 companies, 18 base tables (17 application tables plus `atlas_migrations`), and the `company_profile_documentation` view. The complete current table counts, integrity checks, and exact verification evidence are in the [Phase 03 PostgreSQL integration report](../../PHASE_03_POSTGRESQL_INTEGRATION_AND_FINAL_VERIFICATION_REPORT.md). This is a point-in-time operational snapshot, not data seeded by migrations.

### Synthetic-only integration target — 2026-12-21

The controlled write suites ran against the separate local database `project_atlas_synthetic_20261221_f7653b14`, not the primary database or a production-derived legacy copy. This historical snapshot predates migration 014 and subsequent synthetic QA fixtures. Use a fresh read-only inventory before any future write; never infer its current state from this dated note. The database is intentionally retained; do not drop it or retarget the application `.env` to it without explicit approval.

The CSV-to-PostgreSQL retirement verification applied migration 015 only to that verified synthetic database after confirming migrations 001–014. Post-migration integration tests preserved the baseline: 2 admins, 2 industries, 4 subcategories, 1 synthetic company, 0 drafts, 1 legacy sync row, and 3 import runs/3 import rows. Table fingerprints matched before and after the integration run; no source/evidence or verification rows existed in the baseline.

## Schema and migrations

`database/migrations/001_...sql` through `015_...sql` are the append-only, versioned schema history. The runner holds a PostgreSQL session advisory lock while it checks and applies pending migrations. Each numbered migration and its history row run in their own transaction. Do not edit an applied migration; add a new numbered migration instead. Migration 015 retires the legacy automatic PostgreSQL-to-CSV synchronization triggers and preserves the legacy table and its historical rows.

The normalized schema is documented in [Database design](database-design.md) and [database/schema](../../database/schema/README.md). It uses foreign keys, unique constraints, indexes, created/updated timestamps and a derived profile-documentation view. `admin_company_drafts` is keyed by administrator, isolated from company tables, and cleared in the same transaction that creates the company.

## Backup and restore

Create a custom-format backup before approved imports or schema changes. Use a protected libpq service file and passfile (or the organization's approved secret provider); do not put a password in a command argument or shell history:

```sh
pg_dump --format=custom --no-owner --no-acl \
  --file="$BACKUP_FILE" --dbname="service=atlas-source"
pg_restore --list "$BACKUP_FILE" >/dev/null
```

The `atlas-source` service must name the intended source database. Verify restore only into a separately named disposable database; never restore over a live/shared database or the primary verification database:

```sh
createdb --maintenance-db="service=atlas-maintenance" "$RESTORE_DATABASE"
pg_restore --exit-on-error --no-owner --no-acl \
  --dbname="service=atlas-restore-target" "$BACKUP_FILE"
psql --no-psqlrc --tuples-only --dbname="service=atlas-restore-target" \
  --command="SELECT current_database(), count(*) FROM companies"
```

The `atlas-restore-target` service must explicitly point to the newly created database. Before considering a backup verified, compare company/source/evidence/draft counts, migration history, and orphan/reference checks against the source. Store backups in the organization's approved protected location, not this repository. Record the backup checksum and restore results without exposing connection strings or credentials. A backup is not considered verified until the restore and integrity checks succeed.

The earlier `~/.project-atlas/project_atlas_1000_verify_before_013_2026-12-21.dump` is pre-013. On 2026-12-21, a fresh custom-format backup of the current primary schema was created in the local macOS temporary directory, checksum-verified, and restored into the separate retained database `project_atlas_restore_verify_20261221_f7653b14`. The restore was compared against the pre-backup snapshot: all 18 public table fingerprints, company-ID digest, migration list, constraints, indexes, and view definitions matched. The restore target contains a copy of the primary company data and is not the application database; do not drop it or repoint the application to it. The fresh backup is in `$TMPDIR`, not a durable backup location. See the [current PostgreSQL verification report](../../PHASE_03_POSTGRESQL_INTEGRATION_AND_FINAL_VERIFICATION_REPORT.md) for exact evidence.

## CSV import, exports and research files

PostgreSQL is the live application database. CSV files are controlled, explicit research import/export artifacts, not runtime persistence.

Import Center parses uploaded CSV/XLSX/JSON in memory and stores validated staged rows and outcomes in `admin_company_imports` and `admin_company_import_rows`; file bytes are not retained. Export Center builds CSV/XLSX/JSON/ZIP downloads from PostgreSQL queries. These generated downloads are not stored as application data. Research pipeline CSV/JSON files and historical snapshots remain outside normal API reads and writes.

### Import inputs

`npm run db:import -- --database <expected-name>` validates and imports these research CSVs in dependency order:

| CSV path | PostgreSQL data |
| --- | --- |
| `research/industries/industries.csv` | Industries |
| `research/industries/subcategories.csv` | Subcategories |
| `research/companies/companies.csv` | Company core identity |
| `research/companies/company_classifications.csv` and `company_subcategories.csv` | Company classifications (the two files must agree) |
| `research/companies/company_research_profiles.csv` | Imported company profile columns |
| `research/companies/company_business_types.csv` | Business types |
| `research/companies/company_locations.csv` | Locations |
| `research/companies/company_offerings.csv` | Products and services |
| `research/companies/company_contacts.csv` | Public business contacts |
| `research/sources/research_sources.csv` | Sources |
| `research/sources/company_source_evidence.csv` | Source evidence and source platform values |
| `research/sources/company_field_evidence.csv` | Field evidence |
| `research/verification/verification_history.csv` | Verification history |

`source_url_http_audit.csv` is a research audit, not an import table. Research candidate JSON, taxonomy source JSON, correction ledgers, lead/evidence files and reports are research workflow inputs or audit material; they are not read by the application API as live company records.

The offline research generators are separate from the application API: `research/scripts/build_taxonomy.py` generates the two industry CSVs from `taxonomy-source.json`; `build_company_exports.py` generates company/source/evidence/verification CSVs from `research-candidates.json` and the taxonomy exports; validation and expansion scripts produce audit reports and supplemental evidence. These workflows are not startup tasks. Review their inputs and outputs before running them, and use the importer's conflict refusal before applying any CSV values to PostgreSQL.

The importer requires the expected current database name and recorded migrations 001–006. It compares existing PostgreSQL values to matching CSV keys in a serializable transaction and aborts on differences by default. After review and backup, `--allow-overwrite` explicitly authorizes replacing those values. It never deletes rows. Whole-table verification also refuses to commit if extra database rows or integrity problems remain. Use `--verify-only` for read-only comparison. Full procedure and failure behavior are in [Research import](research-import.md).

### Runtime data and research files

The API does not synchronize PostgreSQL records to a local filesystem. Migration 015 removes the legacy synchronization triggers/functions and leaves `manual_company_csv_sync` plus its historical rows intact. These historical objects are not read or written by current application code. There is no runtime research-root mount, file watcher, startup recovery, filesystem journal, or synchronization retry API.

The explicit research importer loads the listed CSV transport files into normalized PostgreSQL tables after a target-name check and conflict review. Import Center CSV/XLSX/JSON uploads are parsed in memory and persisted as PostgreSQL import runs and rows; Export Center CSV/XLSX/JSON/ZIP downloads are generated from PostgreSQL on demand. Downloaded/imported file bytes are not retained as operational data.

Research scripts that build or validate CSVs can write files under `research/`. They are operational research tools and must be run only as an explicitly reviewed workflow. Inspect their code and target paths before execution; do not run them as part of routine application startup.

### Archived companies

Migration 013 adds `companies.archived_at`, `archived_by` and `archive_reason`, and a trigger that refuses `DELETE FROM companies`.

- **Archiving** (through the admin API) keeps every record and sets `companies.archived_at`, `archived_by`, and `archive_reason`. Public queries exclude archived rows; no application CSV is rewritten.
- **The importer** skips archived companies when it compares the database with the active exports, and refuses exports that contain their rows.
- **Backups:** back up PostgreSQL. Archived-company state is stored in the company row and is not dependent on `research/archive/`.
- **Deleting a company** is possible only in a reviewed transaction that sets `SET LOCAL project_atlas.allow_company_delete = 'on'`. Take a backup first, because every related record is deleted with it.

### Spreadsheet-safe viewing copy

`research/scripts/spreadsheet_safe_export.py` creates a separate copy of the current machine-exchange CSV tree for spreadsheet viewing. Run it only after the desired PostgreSQL-to-CSV sync is complete, and choose an output directory that is not nested inside or above `research/`. It prefixes dangerous leading formula/control characters in the copy only; canonical machine CSVs remain byte-for-byte unchanged. Do not import the sanitized copy. Existing output files require an explicit `--overwrite`.

### Login limiting and proxy/security settings

Migration 012 adds the shared PostgreSQL login-failure bucket table. The API serializes checks and failed-login updates per HMAC-hashed client-IP/e-mail key with transaction-scoped advisory locks. Expired buckets are cleaned opportunistically. Database failure blocks login; there is no local fallback. `LOGIN_RATE_LIMIT_MAX_FAILURES` defaults to 5 and `LOGIN_RATE_LIMIT_WINDOW_MINUTES` to 15.

Set `TRUSTED_PROXY_CIDRS` to explicit proxy IPs/CIDRs only after network ingress is restricted to that proxy. Do not use blanket proxy trust. The API adds `nosniff`, frame denial, restrictive API CSP, and referrer-policy headers. HSTS is emitted only in production on secure requests; TLS termination must set `X-Forwarded-Proto` and come from a trusted CIDR. Configure a separate, application-appropriate CSP for the frontend origin.

## Tests and verification

```sh
npm test
npm run typecheck
npm run build
```

Backend unit tests use mocks or temporary directories. The read-only discovery integration suite has its own explicit configured target and before/after fingerprint. Database-writing integration suites require `ATLAS_IT_WRITE_DATABASE_URL`, `ATLAS_IT_WRITE_DATABASE_NAME`, and an explicit allowlist of every pre-existing admin account; the name must match `project_atlas_synthetic_*` and the URL must use local PostgreSQL. Test records are cleaned and a before/after fingerprint is compared. Never point write suites or their migration runner at the protected primary or a production-derived legacy database. The test target setup is described in [Environment configuration](../environment.md#integration-tests).

`npm run db:migrate --workspace backend -- --database <expected-database-name>`, `npm run db:import -- --database <expected-database-name>`, and `npm run admin:create -- --database <expected-database-name>` are database-writing operations. The migration runner and the import/admin commands compare the expected name with `current_database()`. Review their target and use an isolated synthetic database for write integration checks. Do not infer PostgreSQL connectivity from a successful frontend/backend build.

### Phase 03 Task 02 verified rehearsal

On PostgreSQL 17.12, migrations 001–015 were applied sequentially to a newly created database `project_atlas_phase3_fresh_20261223_f7653b14`. A second migration-runner execution applied no migrations again. The database contained 20 public tables, 67 indexes, 134 constraints, both migration 014 import tables, and no migration 015 CSV-sync triggers/functions.

A synthetic baseline was seeded in the fresh database. A custom-format `pg_dump` was listed and SHA-256 checked, then restored with `pg_restore --exit-on-error --no-owner --no-acl` into `project_atlas_phase3_restore_20261223_f7653b14`. The source and restore had identical important counts, all 15 migration names, table names, table fingerprints, index definitions, and constraint definitions.

For a production image or migration-only environment that does not install TypeScript development dependencies, build the backend and run the compiled migration runner:

```sh
npm run build --workspace backend
npm run db:migrate:dist --workspace backend -- --database <expected-database-name>
```

## Repository map and operationally necessary files

| Path | Operational purpose |
| --- | --- |
| `backend/src/config.ts`, `backend/src/db/pool.ts` | Root environment loading, validation and PostgreSQL pool |
| `backend/src/db/migrate.ts` | Ordered migration runner |
| `backend/src/db/import-research.ts`, `backend/src/db/research-import.ts` | Validated CSV-to-PostgreSQL import |
| `database/migrations/` | Append-only schema and trigger history; retain all applied files |
| `research/companies/`, `research/industries/`, `research/sources/`, `research/verification/` | Research CSV exchange files and supporting research material |
| `research/scripts/` | Explicit research-generation, validation and audit workflows |
| `backend/src/**/*.test.ts`, `frontend/src/test/` | Active unit and integration test sources |
| `package.json`, workspace manifests, `package-lock.json`, `.env.example` | Workspace scripts, pinned dependency graph and safe setup template |

Test-generated files should be written to temporary directories. Import and export file handling is in memory or streamed to the response; no application runtime file store is required. Historical and research CSV artifacts remain in the repository as non-runtime material.

The project is organized as follows:

```text
frontend/                 React, TypeScript, Vite UI and browser tests
backend/                  Express API, PostgreSQL access and backend tests
database/migrations/      Ordered SQL migrations (001–015)
database/schema/          Schema overview
research/companies/       Company CSV exchange files and data dictionary
research/data-dictionary/ CSV field definitions and import guidance
research/industries/      Industry and subcategory CSV exchange files
research/industry-classification/ Classification conventions and guidance
research/sources/         Source and evidence CSV exchange files
research/verification/    Verification-history CSV exchange file
research/scripts/         Explicit research-generation, validation and audit tools
research/reports/         Research and data-quality reports
research/expansion/       Research leads, decisions, corrections and evidence
docs/architecture/        System architecture
docs/database/            Database design, import and operating procedures
docs/api/                 REST API reference
```