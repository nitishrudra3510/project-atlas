# Project Atlas PostgreSQL Standardisation Report

## Executive summary

The application uses PostgreSQL as the authoritative source for company, profile, classification, location, product/service, contact, source/evidence, verification, administrator, and now administrator-draft data. Company discovery and profile reads use database-backed APIs. CSV files remain controlled research/import inputs and synchronization outputs; they are not used by the API as a live company store.

Two gaps were addressed:

1. Company-entry drafts were moved from browser persistence to an authenticated, per-administrator PostgreSQL endpoint. A one-time migration path reads an existing legacy browser draft and saves it to PostgreSQL; subsequent draft saves use the API.
2. CSV import now compares matching PostgreSQL rows with the import values inside a serializable transaction and refuses differing values by default. `--allow-overwrite` is an explicit opt-in. Verification and integrity checks occur before commit; a failure rolls the transaction back.

No existing files were deleted. No migration was applied, no database write test was run, no research CSV was changed by this task, and no dependency was installed. The existing worktree was already substantially modified, including research data, Python scripts/bytecode, previous Phase 02 reports, and migrations 007–010; that work was preserved.

## Initial architecture findings

- The backend is an Express/TypeScript API using PostgreSQL through `pg`; migrations are ordered SQL files recorded by the migration runner.
- The frontend communicates with backend REST APIs for company discovery, profiles, admin operations, and authentication. Theme, onboarding, and navigation settings are presentation preferences. The administrator token is tab-scoped in `sessionStorage`.
- The existing company and research model is normalized across relational tables. API company writes are transactional and the CSV synchronization outbox is recorded with those writes.
- CSV synchronization is a controlled projection of PostgreSQL data. It stages and validates all affected files, journals publication, keeps per-file backups, and uses PostgreSQL advisory locking. Individual file renames are sequential; this is recoverable publication, not a cross-file atomic transaction.
- The importer previously used primary-key upserts without a default preflight that refused overwriting differing PostgreSQL values. It now rejects such differences unless explicitly authorized.
- Company drafts were the identified application-data persistence exception in the browser. The new draft API and additive migration move ongoing draft persistence to PostgreSQL.
- No company deletion endpoint was found. Existing research scripts are explicit offline workflows, not API startup behavior.

## Files changed for this task

- **Database:** `database/migrations/011_admin_company_drafts.sql`; `database/schema/README.md`.
- **Backend:** `backend/src/db/import-research.ts`, `backend/src/db/research-import.ts`, `backend/src/db/research-import.test.ts`, `backend/src/routes/admin.ts`, `backend/src/test/integration/admin.integration.test.ts`, `backend/src/test/integration/helpers.ts`.
- **Frontend:** `frontend/src/api/atlas.ts`, `frontend/src/pages/admin/AdminNewCompanyPage.tsx`, `frontend/src/test/admin.test.tsx`.
- **Configuration and documentation:** `.env.example`, `.gitignore`, `README.md`, `docs/environment.md`, `docs/architecture/system-architecture.md`, `docs/database/database-design.md`, `docs/database/research-import.md`, `docs/database/operations.md`, `docs/api/api-reference.md`, `research/companies/README.md`, `research/data-dictionary/company_data_dictionary.md`, `research/data-dictionary/csv_import_guide.md`.
- **Requested deliverable:** `PROJECT_ATLAS_POSTGRESQL_STANDARDISATION_REPORT.md`.

## PostgreSQL and CSV data flow

### Application data flow

```text
React UI
  -> REST API (Express)
  -> PostgreSQL transactions and constraints
  -> durable CSV sync generation/outbox
  -> advisory-locked staged publication to the configured research filesystem
```

Company discovery, filters, profiles, admin writes, authentication, and verification read/write through PostgreSQL. The frontend does not read research CSVs as application records. Administrator drafts now use authenticated `GET`, `PUT`, and `DELETE /api/admin/company-draft` operations, scoped to the current admin. Successful company creation deletes that admin's draft within the same company transaction.

CSV import is a separate, explicit PostgreSQL write workflow. It loads the listed research exports, checks target database name and required migrations, performs a serializable conflict preflight, upserts in dependency order, and checks export parity and relational integrity before commit. It never deletes rows. By default, matching keys with differing values abort the transaction. `--allow-overwrite` permits those updates only when deliberately supplied. Whole-table verification also rejects extra database rows or unmatched export contents.

### CSV responsibilities

| Files or path | Role | Data authority / handling |
| --- | --- | --- |
| `research/industries/industries.csv`, `subcategories.csv` | Import inputs; also generated by the offline taxonomy workflow from `taxonomy-source.json` | Explicitly imported to PostgreSQL. They are not updated by company synchronization. |
| `research/companies/companies.csv` and `company_*.csv` | Import inputs and PostgreSQL-to-CSV synchronization outputs | Synchronization replaces only the affected company's owned rows, retaining other companies' rows and the existing header/column order. |
| `research/sources/research_sources.csv`, `company_source_evidence.csv`, `company_field_evidence.csv` | Import inputs and synchronization outputs | Source rows are refreshed from PostgreSQL while unrelated source rows are retained; evidence synchronization is scoped to the affected company. |
| `research/verification/verification_history.csv` | Import input and synchronization output | Verification history is sourced from PostgreSQL during synchronization and scoped by company. |
| `research/sources/source_url_http_audit.csv` | Research/HTTP-audit supplement; not an import table or database export | Validation and expansion workflows create audit records. API synchronization only adds missing source-URL rows for the affected company with a manual/unasserted status; existing checks and unrelated rows remain intact. |
| `research/companies/research-candidates.json`, `research/industries/taxonomy-source.json`, `research/expansion/*` | Explicit research workflow inputs, decisions, or evidence | Not read by the application API as live business data. Research scripts may generate or update CSVs and must be run only as reviewed workflows. |
| `research/reports/*`, data dictionaries, and methodology documents | Documentation and audit records | Retained; not application data stores. |
| `.atlas-sync/` beneath the configured research root | Runtime journal, staged output, and per-file backups | Operational synchronization state, not a checked-in historical backup. Recovery uses the journal and staged/target/backup presence. |

`research/scripts/build_taxonomy.py` generates the two taxonomy CSVs from `taxonomy-source.json`. `build_company_exports.py` generates company/source/evidence/verification CSVs from `research-candidates.json` and taxonomy exports. Validation and expansion workflows produce reports and supplemental audit/evidence data. None runs at application startup. Database import refuses value conflicts unless `--allow-overwrite` is explicitly supplied, which protects newer database values from accidental CSV replacement.

### Synchronization guarantees and limitations

- PostgreSQL remains authoritative; synchronization reads company and related records from a repeatable-read, read-only snapshot.
- All affected CSVs are staged and parsed/validated before publication begins. Existing headers and column ordering are retained, and unrelated research records are preserved.
- A journal and per-file backups permit the next process to resume an interrupted multi-file publication. The database is not marked synced until the complete publication succeeds.
- Per-company/job coordination uses PostgreSQL locking; multiple backend processes sharing the database must also use the same mounted/shared research filesystem and configured root. PostgreSQL locks do not make separate local filesystems converge.
- Research scripts do not acquire the API advisory lock. Do not run CSV-rewriting research workflows concurrently with API synchronization against the same root.
- Multi-file replacement is recoverable but not atomic across files. A reader may observe a partially published set until recovery completes.

## Database changes

Migration `database/migrations/011_admin_company_drafts.sql` adds `admin_company_drafts`, keyed by `admin_user_id` with an `ON DELETE CASCADE` foreign key, JSONB object check, created/updated timestamps, and the existing updated-at trigger. It is additive and follows migration 010. Migrations 001–010 were not edited.

Migration 011 was **not applied**. Apply it only through the normal reviewed migration process after backup and against the intended database. The application draft endpoints require the table to exist.

## Repository cleanup audit

The inventory included backend/frontend sources, package manifests and lockfile, all migrations/schema files, docs, research inputs/exports/scripts/reports, test files, and current Git status. Repository paths were checked for references and operational use before deciding whether cleanup was safe.

| File/path | Purpose and usage evidence | Recommendation |
| --- | --- | --- |
| `backend/src/db/`, `backend/src/routes/`, `backend/src/services/` | Active PostgreSQL pool, migration/import logic, REST routes, and synchronization service used by the application/scripts | Retain. |
| `database/migrations/001–011` | Ordered schema history consumed by the migration runner; 011 adds draft persistence | Retain all. Do not edit applied migrations; 011 remains unapplied. |
| `research/companies/*.csv`, `research/industries/*.csv`, `research/sources/*.csv`, `research/verification/*.csv` | Explicit import inputs, sync outputs, taxonomy exports, or research audit files as detailed above | Retain all; no research CSV was edited by this task. |
| `research/scripts/*.py` | Referenced by research docs/workflows; generate, validate, or audit research artifacts | Retain. Do not run as routine app startup. |
| `research/expansion/*`, `research/reports/*`, `research/data-dictionary/*`, `research/industry-classification/*` | Research decisions, evidence, methodology, reports, and data definitions | Retain; these are not duplicate application stores. |
| `backend/src/**/*.test.ts`, `frontend/src/test/`, `research/scripts/test_*.py` | Active unit, integration, and data-preservation tests discovered by current test configuration | Retain. |
| `research/scripts/__pycache__/*.pyc` (19 files found) | Regenerable Python bytecode; no application or research workflow imports these artifacts directly | Candidate cleanup only. Existing tracked bytecode was modified in the worktree, so it was not deleted; `.gitignore` now excludes future Python bytecode. |
| `frontend/dist/`, `backend/dist/` | Build outputs, ignored by Git and reproducible from source | Retain; builds refreshed outputs during verification. |
| Phase 02 audit/acceptance/synchronization reports and migrations 007–010 | Existing worktree deliverables and operational migration history | Retain unchanged. |

No duplicate or abandoned source implementation was established with enough certainty to delete. The only clear generated-file candidate is Python bytecode, but it was deliberately left intact because it was already modified in the pre-existing worktree. No package manifest or lockfile change was required.

## Environment and configuration

- The backend configuration loads root environment configuration, validates required values, uses a single `DATABASE_URL`, and supports `DATABASE_SSL`. Production requires an authentication secret; the frontend receives no database credentials.
- `.env` is ignored and `.env.example` is explicitly allowed. The example contains placeholders, not actual credentials. No `.env` contents were read or included in this report.
- A read-only connection using the configured backend database settings succeeded against the expected verification database. The built frontend bundle contained no `DATABASE_URL`, `AUTH_TOKEN_SECRET`, or `USER:PASSWORD` markers.
- `DATABASE_SSL` configuration behavior was inspected; a separate TLS-provider test was not performed.
- Node/npm/Python dependencies were already present. No package installation was performed.

## Verification results

| Command/check | Result |
| --- | --- |
| `npm test` | Pass. Backend: 4 test files passed, 2 integration files skipped; 32 passed and 87 skipped of 119. Frontend: 4 files and 45 tests passed. |
| `npm test --workspace frontend` after the final draft restoration edit | Pass: 45/45. |
| `npm run typecheck` | Pass for backend and frontend. Frontend typecheck was rerun after the final draft restoration edit and passed. |
| `npm run build` | Pass for backend and frontend. Frontend production build was rerun after the final draft restoration edit and passed. |
| `PYTHONPATH=research/scripts PYTHONDONTWRITEBYTECODE=1 python -m unittest test_company_export_preservation test_research_http_audit` | Pass: 2 tests. An initial invocation without `PYTHONPATH` failed module discovery; the corrected invocation passed. Bytecode generation was disabled. |
| `git diff --check` | Pass. |
| Migration inventory | Static order verified from 001 through 011; no migration command was run. |
| Frontend bundle marker scan | No credential/config markers found. |
| Read-only PostgreSQL check | Connected to `project_atlas_1000_verify`, PostgreSQL `17.12`; 1,001 companies in 16 public tables. Whole-public-table fingerprint: `e97c4a55383cdc6020194ee06e57c899fb3bf943e3f393b429e3e84a720ebed0`. The same fingerprint was observed before and after the final checks. |

### Skipped integration tests

All 87 backend integration cases were skipped because the explicit safe-target environment variables were not configured:

- `backend/src/test/integration/admin.integration.test.ts`: 37 cases require `ATLAS_IT_WRITE_DATABASE_URL` and the positively identified disposable database `project_atlas_1000_api_test`. The suite writes isolated test records and verifies a before/after fingerprint.
- `backend/src/test/integration/discovery.integration.test.ts`: 50 cases require `ATLAS_IT_READ_DATABASE_URL` and the named read-only verification database `project_atlas_1000_verify`; the suite checks that the database fingerprint is unchanged.

The direct verification-database query in this task was read-only. It does not substitute for either API integration suite. No write integration test was run against the existing application or verification database.

### Data preservation

- No migration, import, admin write, or other database mutation was run.
- A read-only query confirmed 1,001 company rows in `project_atlas_1000_verify`; the 16-public-table fingerprint matched between the two snapshots taken during this task.
- Facilio (`2f48bd69-e493-46e8-9fe3-7780b98875cf`) was present with verified identity and verification status; the read-only check found 0 locations, 2 source-evidence rows, 5 field-evidence rows, and 2 verification rows. No changes to that record were made.
- Research files were already modified/untracked in the worktree before this task. The current Git diff still contains those pre-existing CSV and research changes; this task did not edit or regenerate them. No unrelated worktree changes were reverted.
- No files were deleted, and nothing was committed, pushed, or deployed.

## Remaining risks and integration readiness

1. Migration 011 must be reviewed and applied before using PostgreSQL-backed drafts in an environment that does not already have the table.
2. The 87 API/database integration cases remain unexecuted until explicit read-only and disposable-write test targets are configured. This leaves importer transaction behavior, draft CRUD, API DB behavior, and current production-style sync integration unverified end-to-end in this run.
3. Synchronization requires a shared filesystem root across backend instances; PostgreSQL coordination alone cannot coordinate separate local filesystems. Offline research writers also do not participate in the API lock.
4. Sequential multi-file publication is recoverable, not atomic. Consumers should tolerate a brief partial set while recovery is pending.
5. Python bytecode is regenerable but was not removed because the pre-existing worktree contained modified bytecode.
6. TLS-specific PostgreSQL connection behavior was not separately exercised.

**Assessment:** The code and documentation now establish PostgreSQL as the intended single authority for persistent application data and preserve CSVs as controlled exchange/research artifacts. Unit tests, typechecks, builds, static migration ordering, secret-marker scan, and read-only database preservation checks passed. This is not a claim of full production readiness: migration 011 is pending, database integration suites were skipped, and shared-filesystem/recovery constraints remain operational requirements.
