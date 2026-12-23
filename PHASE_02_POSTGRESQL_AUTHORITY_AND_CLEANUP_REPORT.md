# Phase 02 PostgreSQL Authority and Cleanup Report

**Verification date:** 2026-12-20  
**Primary database:** `project_atlas_1000_verify`

## Summary

PostgreSQL remains the authoritative source for application/business records. Migration 011 was reviewed and applied to the primary verification database and the designated disposable API integration database. Draft persistence and CSV conflict handling were tested against PostgreSQL without importing CSVs or changing company rows in the primary database.

Final verification passed: **120/120 backend tests**, **46/46 frontend tests**, both typechecks, both production builds, and two research CSV preservation tests. No tests were skipped in the final full-suite run.

No files were deleted. No company information or research CSV was changed by this task. No commit, push, or deployment was performed.

## Changes implemented

- Applied additive migration `database/migrations/011_admin_company_drafts.sql`. It creates `admin_company_drafts` with:
  - `admin_user_id` as primary key and foreign key to `admin_users(id)` with `ON DELETE CASCADE`.
  - `draft` as non-null JSONB constrained to an object.
  - `created_at` and `updated_at` timestamps, with the existing `atlas_set_updated_at()` trigger.
- Draft API routes remain behind `requireAdmin`; each query uses the authenticated admin ID. Draft responses are `no-store`.
- Extended the PostgreSQL integration test to cover missing drafts, create/read/update/delete, invalid input, unauthenticated access, per-admin isolation, direct PostgreSQL persistence, and a fresh Node process reading the saved draft.
- Added a frontend test proving a legacy localStorage draft is sent through the authenticated API and removed only after the API save succeeds.
- Extracted the CSV conflict-policy gate to `research-import.ts` and tested default refusal versus explicit `--allow-overwrite`.
- Made the API foundation unit test's auth configuration deterministic so it passes when database integration variables are configured.
- Updated the PostgreSQL operations documentation in the prior standardisation work; it remains the operational reference.

Ongoing company-draft saves do not use localStorage. The frontend retains a **read-only, one-time migration** of the legacy draft key so previously saved drafts are not discarded. Theme, onboarding, and navigation-collapse preferences remain in localStorage; the admin token remains in tab-scoped sessionStorage.

## Migration review and application

The migration was read in full before application. It contains only `CREATE TABLE` and `CREATE TRIGGER` statements. It does not update, delete, truncate, or otherwise rewrite company or research data. The primary key also provides the lookup index; no separate index is needed for the single-row-per-admin access pattern.

Before applying it, a read-only check confirmed migrations 001–010 were recorded on both databases, `atlas_set_updated_at()` existed, and `admin_company_drafts` did not yet exist. The migration runner applies each missing migration and its `atlas_migrations` history row in one transaction. Thus only migration 011 was pending.

| Database | Migration 011 | Companies before | Companies after |
| --- | --- | ---: | ---: |
| `project_atlas_1000_verify` | Applied; subsequent runner invocation was a no-op | 1,001 | 1,001 |
| `project_atlas_1000_api_test` (disposable integration copy) | Applied to enable draft integration tests | 1,000 | 1,000 |

Both databases currently record migration 011. The primary database has zero draft rows after verification. No rollback was attempted. Dropping this table as a rollback would discard stored drafts, so any future rollback requires an explicit backup/decision.

## Draft persistence and actual application checks

- `GET /api/health/ready`: **200**, database connected.
- `GET /api/companies?page_size=1`: **200**, API pagination reports **1,001** companies.
- `GET /api/companies/{id}` for the returned company: **200**.
- Authenticated `GET /api/admin/company-draft` against the running local API: **200**. The access token was created in memory from the configured secret and active admin ID; it and the secret were not printed. The database had no pre-existing draft, and this smoke check performed no write.
- The PostgreSQL integration test wrote and read a draft, verified it through a separate SQL pool, then launched a fresh Node process importing the API and confirmed the same draft was returned. It also checked that a second admin sees a separate draft, invalid array input returns 400 without replacing the existing draft, unauthenticated requests are rejected, and both admins can delete their own drafts.
- The frontend test unmounts and remounts the company-entry page and confirms the saved API draft is restored. The integration child-process check covers persistence after application reinitialization.
- Existing auth tests ensure password hashes are not included in auth API responses. The draft route returns only the authenticated admin's draft; request bodies/tokens were not logged or included in test output.

## CSV import and synchronization

Import parsing and plan construction occur before any database mutation. The importer verifies the expected current database and required migrations, then starts a serializable transaction. It selects existing rows by imported key and compares all imported values **before** issuing upserts. Differing values raise `ImportConflictError` by default; only the explicit `--allow-overwrite` flag bypasses that refusal. Post-import parity and integrity checks occur before commit. Any error rolls back the transaction.

The updated unit tests cover conflict discovery, default conflict rejection, and explicit overwrite permission. Synchronization and outbox/recovery tests ran as part of the backend suite. The existing journal, staging, backups, locking, and recovery behavior remains unchanged.

**No CSV import was run.** The primary verification database's existing 1,001-company data was not used for write tests.

## Test and verification results

| Command/check | Result |
| --- | --- |
| Guarded `npm run db:migrate --workspace backend` against `project_atlas_1000_verify` | Applied `011_admin_company_drafts.sql`; subsequent invocation completed with no migration applied. |
| Guarded `npm run db:migrate --workspace backend` against `project_atlas_1000_api_test` | Applied migration 011 to the designated disposable write-test database. |
| `npm test` with `ATLAS_IT_READ_DATABASE_URL` set to the verified read target and `ATLAS_IT_WRITE_DATABASE_URL` set to the disposable API-test target | Backend: **6 files, 120 passed, 0 failed, 0 skipped**. This includes 37 admin write/API cases and 50 read-only discovery cases. Frontend: **4 files, 46 passed, 0 failed, 0 skipped**. |
| Targeted draft persistence/restart integration test | **1 passed**. The other 36 admin tests were filtered out for this targeted run; all ran in the final full suite above. |
| `npm run typecheck` | Backend and frontend passed. |
| `npm run build` | Backend and frontend production builds passed. |
| `PYTHONPATH=research/scripts PYTHONDONTWRITEBYTECODE=1 python -m unittest test_company_export_preservation test_research_http_audit` | **2 passed**. |
| `git diff --check` | Passed. |
| Migration inventory and history query | Migrations 001–011 in order; 001–011 recorded on both targets. |
| Read-only PostgreSQL checks | PostgreSQL 17.12. Primary database has 1,001 companies and zero draft rows; disposable API database has 1,000 companies and zero draft rows after test cleanup. |

The first attempt at the full suite with integration variables exposed a pre-existing test-environment coupling: the API foundation test observed the integration test's auth configuration and failed once. Its unit-test config was made deterministic. A later run performed concurrently with build/typecheck work had three integration timeouts; the suite was rerun without competing verification jobs and passed all 166 tests. Final counts above are from the successful full run.

## Data preservation

- Primary company count was **1,001 before** and **1,001 after** migration and verification.
- The current company-row JSON fingerprint is `dcb301420ae40f08e270b1e2b1ca7465`, matching the previously captured company-table baseline.
- A fingerprint of all pre-existing public-table data, excluding only the newly added `admin_company_drafts` table and the new migration-011 history row, is `e97c4a55383cdc6020194ee06e57c899fb3bf943e3f393b429e3e84a720ebed0`, matching the pre-migration snapshot.
- Facilio (`2f48bd69-e493-46e8-9fe3-7780b98875cf`) remains present with verified identity and verification status; read-only counts are 0 locations, 2 source-evidence rows, 5 field-evidence rows, and 2 verification rows.
- Integration suites fingerprint their database contents before/after. The write suite ran only against `project_atlas_1000_api_test`; it passed its cleanup/fingerprint checks.
- Research CSV paths already had unrelated modified/untracked work before this task. Their status remained unchanged; test synchronization used a temporary copy. No migrations, source evidence, CSV records, or company rows were deleted.

## Safe cleanup audit

| Candidate | Finding | Action |
| --- | --- | --- |
| `research/scripts/__pycache__/*.pyc` (19 files) | Regenerable bytecode, but several tracked bytecode files were already modified in the worktree. | Retained to avoid discarding pre-existing work; `.gitignore` already excludes future bytecode. |
| `frontend/dist/`, `backend/dist/` | Ignored, reproducible build output. | Retained; production builds refreshed outputs. |
| Research CSVs, source evidence, migration files, active tests, environment templates, prior Phase 02 reports, and operational documentation | Required by imports, application behavior, tests, migration history, or project workflows. | Retained. |

**Files deleted: none.** No other candidate was proven both unused and safe to remove. The worktree contained numerous pre-existing modifications and untracked files; unrelated changes were preserved.

## Commands used

The migration and test commands below were launched by small Node guards that derived the URLs from the existing backend configuration, asserted the expected database name, and did not print either URL:

```text
npm run db:migrate --workspace backend
npm test
npm run typecheck
npm run build
PYTHONPATH=research/scripts PYTHONDONTWRITEBYTECODE=1 python -m unittest test_company_export_preservation test_research_http_audit
git diff --check
```

The final local HTTP checks were:

```text
GET http://127.0.0.1:3001/api/health/ready
GET http://127.0.0.1:3001/api/companies?page_size=1
GET http://127.0.0.1:3001/api/companies/{returned-company-id}
GET http://127.0.0.1:3001/api/admin/company-draft  # in-memory Bearer token; read-only
```

Read-only SQL checks used `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`; no CSV import, database reset, truncate, or company-data write was run against `project_atlas_1000_verify`.

## Remaining limitations

- Live-database draft CRUD was not performed on `project_atlas_1000_verify`; live verification used authenticated read-only access. Full CRUD, isolation, validation, PostgreSQL persistence, and fresh-process restoration were exercised against the disposable API integration database.
- The migration runner itself has no `--database` argument guard. It was invoked only through a wrapper that asserted the parsed database name before starting it.
- The local API was checked over HTTP; no browser interaction or end-user password login was needed for the authenticated draft read.
- No cleanup was performed on the pre-existing modified Python bytecode or other dirty worktree files.
