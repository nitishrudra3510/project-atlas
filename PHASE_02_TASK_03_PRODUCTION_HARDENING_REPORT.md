# Phase 02 Task 03 — Production Hardening Report

## Executive summary

The requested backend and CSV-viewing safeguards are implemented and the relevant unit, integration, build, type-check, and database-preservation checks passed. Migration 012 was applied to the disposable `project_atlas_1000_api_test` database only. The primary `project_atlas_1000_verify` database was inspected read-only and remains at 1,001 companies and migrations 001–011.

This is not a production-readiness certification. Exact responsive browser viewports and an authenticated browser login were unavailable; the current local configuration and deployment topology have not been independently certified.

## Implementation

- **PostgreSQL timeouts:** The pool now uses validated configurable connection and statement timeouts (defaults: 5 seconds and 60 seconds). Timeout and connectivity failures receive generic API responses. Transactions roll back on failure, and a connection is discarded if rollback fails.
- **Shared login limiting:** Login failure windows are stored in PostgreSQL and shared across application processes. Per-email and per-IP identifiers are HMAC-hashed, sorted advisory locks prevent concurrent check/update races, and expired entries are cleaned in bounded batches. Database failure denies login rather than falling back to process-local state.
- **Migration serialization:** The migration runner holds one session advisory lock over discovery and application of the full migration set. Each migration and its history row remain transactional. Lock release is checked; a connection is discarded if release fails.
- **Spreadsheet viewing copies:** `research/scripts/spreadsheet_safe_export.py` creates a separate sanitized CSV tree. It prefixes dangerous spreadsheet formula/control characters in the copy only, refuses unsafe directory nesting, and requires explicit overwrite permission. Canonical and PostgreSQL-synchronized CSV files are not changed by this operation.
- **HTTP and proxy hardening:** Security headers include a restrictive API CSP, frame denial, and `nosniff`. HSTS is sent only for secure production requests. Proxy trust requires explicit validated CIDRs; catch-all `/0` ranges are rejected. CORS remains restricted to the configured origin.
- **Configuration and operations documentation:** Root `.env` loading, timeout settings, rate-limit settings, proxy configuration, backup/restore, CSV responsibilities, and testing procedures are documented. `.env` is Git-ignored; `.env.example` contains placeholders.

Migration 012 (`database/migrations/012_shared_login_rate_limits.sql`) adds only the login-limit table, checks, and expiry index. It does not alter company or research tables. The migration runner applies it transactionally. No rollback migration was added; recovery should use the existing backup and forward-migration process.

## Verification results

| Check | Command or method | Result |
| --- | --- | --- |
| Backend and frontend tests | `npm test`, run with guarded integration URLs | **PASS** — backend 131/131 across 8 files; frontend 46/46 across 4 files. |
| Skipped tests | Same full test run | **0 skipped**; all four database-gated integration suites ran with the expected read-only/disposable database names. |
| Type checks | `npm run typecheck` | **PASS** — backend and frontend; rerun after the final integration-helper change. |
| Production builds | `npm run build` | **PASS** — backend TypeScript build and frontend Vite production build; rerun after the final integration-helper change. |
| Python tests | `PYTHONPATH=research/scripts PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v test_spreadsheet_safe_export test_company_export_preservation test_research_http_audit` | **PASS** — 6 tests. |
| Dependency audit | `npm audit && npm audit --omit=dev` | **PASS** — zero reported vulnerabilities in either audit. |
| Patch validation | `git diff --check` | **PASS**. |
| Frontend bundle secret scan | `rg -l 'AUTH_TOKEN_SECRET|DATABASE_URL|password_hash|postgresql://' frontend/dist` | **PASS** — no server-only identifiers found. |
| Environment-file exclusion | `git check-ignore -q .env` | **PASS** — `.env` is ignored. |
| Local API/database readiness | `curl --fail --silent --show-error --max-time 5 http://127.0.0.1:3001/api/health/ready` | **PASS** — `{"status":"ready","database":"connected"}`. |

The test command was launched by an inline Node guard that parsed the root environment without printing it, verified the primary database name, supplied the integration suites with `project_atlas_1000_verify` for reads and `project_atlas_1000_api_test` for writes, and then spawned `npm test`. No test was pointed at a differently named database.

The passing backend coverage includes database timeout/connection reuse, authentication and rate-limit behavior across separate Node processes, admin API/draft behavior, discovery reads, and import conflict handling. Import conflict tests verify default rejection and explicit overwrite authorization. **No CSV import was executed against either database.**

## Migration concurrency and backup/restore

- Migration 012 was applied to `project_atlas_1000_api_test`; it now records 12 migrations and contains 1,000 companies. The primary database was not migrated.
- A prior concurrency rehearsal used a temporary restore at migration 011 and launched two migration-runner processes concurrently. Both exited successfully; migration 012 was applied once, and the company data fingerprint remained unchanged.
- A current-schema custom-format backup/restore rehearsal used only `project_atlas_1000_api_test`. `pg_dump --no-password --format=custom --no-owner --no-acl` was followed by `pg_restore --no-password --exit-on-error --no-owner --no-acl`. The temporary restored database was removed after verification.
- The restore matched all **18 public table counts and content hashes**, contained **1,000 companies** and **12 migrations**, and passed **24 foreign-key orphan checks** with **0 orphan references**.
- Backup archive SHA-256: `5a8eff6d604cb5441a93c7dc82fb4d069b35ef718fa651eab9d3f337e36dc35c`.
- Temporary archive and restore database were cleaned up. No backup artifact or credentials were placed in the repository.

## Database preservation

| Database | Before / after evidence | Final read-only result |
| --- | --- | --- |
| `project_atlas_1000_verify` (primary) | Initial read-only check and the discovery integration suite's before/after fingerprint | **1,001 companies**; **11 migrations (001–011)**; fingerprint preservation assertions passed. |
| `project_atlas_1000_api_test` (disposable write target) | Admin integration suite fingerprints before and after cleanup | **1,000 companies**; **12 migrations (001–012)**; tracked-table fingerprint matched after test cleanup. |

The final primary read-only inspection also found 20 industries, 178 subcategories, 3,578 sources, 5,187 source-evidence rows, 8,891 field-evidence rows, 3,578 verification rows, one administrator, and no administrator drafts. No migration, import, truncate, reset, or company write was run against the primary database.

The final read-only cleanup check found zero rate-limit rows in the disposable database and zero remaining temporary restore databases.

## Browser and accessibility evidence

The integrated browser was exercised at its available default viewport: the public landing page, protected-route redirect and login-form validation, company discovery and a Stripe company profile, the industry explorer (20 industries and 178 subcategories), global search, theme switching, and a keyboard focus transition were checked. Backend integration tests exercise authenticated admin APIs, but no administrator credentials were supplied for a real browser login or authenticated dashboard session.

The browser tools did not expose viewport resizing, and the Computer Use service was unavailable in the sandbox. Therefore 1440×900, 768×1024, and 390×844, measured horizontal overflow, and mobile navigation at those exact sizes are **not verified**. No responsive pass is claimed.

The existing [frontend acceptance report](./PHASE_02_FRONTEND_ACCEPTANCE_REPORT.md) records the earlier accessibility fixes and evidence: labelled controls, native keyboard-operable controls, visible search focus, one page-level heading, reduced-motion handling, and sampled corrected contrast ratios. That report also notes that no full screen-reader or automated WCAG audit was performed. No frontend source changes were needed for this hardening task.

## Files changed for this task

- Backend: `config.ts`, `db/pool.ts`, `db/transaction.ts`, `db/migrate.ts`, `middleware/error-handler.ts`, `app.ts`, `routes/auth.ts`, and focused configuration/auth/API/integration tests and helpers.
- Added `backend/src/services/shared-login-rate-limiter.ts`, `backend/src/test/integration/database-timeout.integration.test.ts`, `backend/src/test/integration/shared-login-rate-limiter.integration.test.ts`, and `backend/src/test/shared-login-rate-limit-worker.ts`.
- Added `database/migrations/012_shared_login_rate_limits.sql`.
- Added `research/scripts/spreadsheet_safe_export.py` and its unittest.
- Updated `.env.example` and the directly related environment, API, database design, schema, and operations documentation.
- Removed the obsolete process-local `backend/src/middleware/rate-limit.ts`, replaced by shared PostgreSQL-backed limiting.
- Updated `backend/src/test/integration/helpers.ts` so read-only migration-011 targets can be fingerprinted without requiring migration-012's table.
- Added this report.

No dependency manifests or lockfiles changed. No dependencies were installed. No frontend application source was changed for Task 03.

## Worktree preservation and remaining risks

The repository was already on branch `main` with extensive unrelated changes, including modified research CSVs and untracked reports, research files, and frontend work. Those pre-existing changes remain present. The hardening checks used temporary directories for CSV tests and sync integration; no research CSV import or rewrite was run. Existing research CSVs remain dirty in Git, so their pre-existing changes must not be mistaken for changes from this task.

Remaining operational risks and limits:

1. All application instances sharing a database and research root must use the same mounted/shared filesystem for synchronization. PostgreSQL locks do not make a local filesystem shared.
2. Login limiting intentionally fails closed while PostgreSQL is unavailable.
3. Production proxy CIDRs, TLS termination, `DATABASE_SSL`, secret provisioning/rotation, and network ingress still require deployment-specific verification.
4. The documented API error contract includes database constraint identifiers for some conflicts; it does not return SQL statements, database error details, or credentials.
5. Exact responsive viewport checks, authenticated browser flows, a full WCAG audit, and production deployment behavior remain unverified. These results do not establish production readiness.

No commit, push, deployment, primary-database migration, or research-data import was performed.
