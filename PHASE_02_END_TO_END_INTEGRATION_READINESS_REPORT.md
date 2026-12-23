# Phase 02 End-to-End Integration Readiness Report

**Audit date:** 2026-12-20  
**Branch:** `main`  
**Primary verification database:** `project_atlas_1000_verify`  
**Assessment:** **PARTIAL — integration verified; production release is not cleared**

## Executive summary

The existing React/Vite frontend, Express/TypeScript API, and PostgreSQL data flows were reviewed and exercised. The final complete test run passed with **121/121 backend tests** and **46/46 frontend tests**, with **zero skips**. Backend/frontend typechecks, production builds, two Python research-preservation tests, `git diff --check`, and the complete npm dependency audit passed.

The primary verification database was accessed read-only. It still has **1,001 companies**, migrations 001–011 recorded, and the same company-row fingerprint documented in the previous PostgreSQL report. Write integration tests ran only against `project_atlas_1000_api_test`; the suite's before/after fingerprint checks passed. No migration, CSV import, primary company-data write, commit, push, or deployment was performed during this audit.

One CSV recovery edge case was fixed: if a staged file disappeared after the original target had moved to backup, a later recovery could mistake the restored old backup for the newly published export. Recovery now records the entry as incomplete and remains fail-closed until the staged file is available. A regression test covers repeated recovery.

Earlier parallel backend test-file runs produced intermittent failures in admin cases sharing database/CSV synchronization resources. The complete admin suite passed by itself, and the final full suite passed after backend file-level parallelism was disabled.

**Production release is not recommended yet.** Remaining work includes request-query timeouts, shared rate limiting for multiple API instances, spreadsheet formula injection handling for CSV consumers, migration rollout serialization, backup/restore rehearsal, production TLS/reverse-proxy validation, and exact responsive viewport/accessibility checks.

## 1. Repository baseline and audit coverage

Initial `git status --short` was captured before audit changes. The worktree already contained extensive modified and untracked application, documentation, migration, and research files, including research CSVs and Python bytecode. These were treated as pre-existing user work and preserved.

| Checklist | Result |
| --- | --- |
| Prior Phase 02 PostgreSQL, frontend, and CSV synchronization reports reviewed | PASS |
| Branch and dirty-worktree baseline captured | PASS (`main`; pre-existing changes retained) |
| Root/workspace scripts and frontend/backend source trees inventoried | PASS |
| Migrations 001–011 and migration runner reviewed | PASS |
| PostgreSQL pool/configuration, transactions, error handling, authentication, and API routes reviewed | PASS |
| Frontend routes, API client, session storage, company discovery/profile, global search, dashboard, and admin draft flow reviewed | PASS |
| CSV importer conflict policy and publication journal, locking, outbox, and recovery reviewed | PASS |
| Guarded integration tests, database preservation checks, and live local browser checks executed | PASS, with limitations below |

Principal reviewed files included root and workspace manifests, README and environment templates; backend `config.ts`, `pool.ts`, `migrate.ts`, `transaction.ts`, import services, app/server, authentication middleware, error handler, health/company/industry/admin routes, discovery/profile and CSV-sync services; frontend app/API/auth/protected-route/search/dashboard/company/login/admin-draft components; migrations 001–011; relevant unit/integration tests; and prior Phase 02 and setup/operations documentation.

## 2. Application architecture and PostgreSQL authority

| Finding | Status | Evidence |
| --- | --- | --- |
| PostgreSQL is the source of truth for company, classification, profile, location, offering, contact, source/evidence, verification, administrator, and draft records. | PASS | Backend reads/writes through `pg`; frontend persistent workflows use REST APIs. |
| Search, filtering, sorting, counts, and pagination are database-backed. | PASS | Discovery queries use PostgreSQL predicates and bound parameters; sort expressions are allowlisted. |
| Browser persistence is limited to display/onboarding/navigation preferences, tab-scoped auth state, and one-time legacy draft migration. | PASS | Auth token is in `sessionStorage`; company drafts use admin APIs. Theme/onboarding/navigation preferences use `localStorage`. |
| CSV is controlled import/export and synchronization, not the live query source. | PASS | Import writes through PostgreSQL; synchronization reads PostgreSQL and publishes CSVs. |
| Company deletion is not exposed as an admin API operation. | NOT APPLICABLE | No delete-company route was found. |
| Public registration, password reset/email, and additional user roles remain absent. | PASS | Existing administrator-only account model remains in place. |

## 3. Database and migration findings

### Connection and transactions

| Finding | Status |
| --- | --- |
| Root `.env` loading, process-variable precedence, and Zod validation | PASS |
| One `DATABASE_URL`; `DATABASE_SSL=true` enables certificate-verified TLS | PASS |
| Production requires `AUTH_TOKEN_SECRET` of at least 32 characters | PASS |
| Pool uses `pg`, maximum 10 clients, 5-second connection timeout, and idle-client error logging | PASS |
| Query values are parameterized; dynamic SQL structure uses validation/allowlists | PASS |
| Admin writes and CSV outbox triggers use PostgreSQL transactions; rollback is attempted on failure | PASS |
| PostgreSQL statement/query timeout is not configured | PARTIAL — long-running or lock-waiting statements are not bounded at the database/query layer. |
| Company profile multi-query reads and list count/page reads do not share one repeatable-read snapshot | PARTIAL — concurrent writes can yield slightly different snapshots. |

### Migration inventory

| Migration(s) | Review |
| --- | --- |
| 001 | Creates normalized core tables, relationships, constraints, and indexes. |
| 002 | Backfills display names and replaces a derived normalized-name helper column/index. It is an intentional one-time data/schema migration and should not be manually rerun. |
| 003 | Adds timestamps/triggers, classification roles, verification states, location types, and uniqueness constraints/backfills. |
| 004–006 | Add profile, contact, source/field evidence, identity, and derived profile-documentation structures. |
| 007–008 | Add manual-entry fields and CSV sync tracking. |
| 009 | Adds generations, processing state, pending index, and database triggers; depends on migration 008. |
| 010 | Gates outbox triggers on a transaction-local application setting so CSV-originated writes do not enqueue exports. |
| 011 | Adds the administrator-owned JSONB draft table and updated-at trigger; does not alter company or research rows. |

Migrations are ordered and history records **001–011** on both inspected databases. The runner wraps each pending migration and history insert in a transaction, but has no migration-wide advisory lock. Apply migrations through a single controlled deployment runner. A fresh empty database migration run, rollback exercise, and backup/restore were **not** performed. Do not manually rerun or rewrite applied migrations.

## 4. Backend API, authentication, and authorization

| Finding | Status | Evidence |
| --- | --- | --- |
| Liveness/readiness distinguish process health and database connectivity. | PASS | Live `/api/health` and `/api/health/ready` returned HTTP 200; readiness reported PostgreSQL connected. |
| Admin endpoints enforce active-admin authentication server-side. | PASS | Live unauthenticated `/api/auth/me` and `/api/admin/company-draft` returned 401; integration coverage passed. |
| Login/password handling, token expiry, active-account checks, and rate-limit behavior | PASS | Authentication integration tests passed; no actual operator password was used in the browser. |
| Token state is revalidated against the admin row; changed/deactivated accounts invalidate tokens. | PASS | Middleware and integration tests. |
| Strict validation covers identifiers, URLs, country codes, evidence, and verification inputs. | PASS | Reviewed Zod schemas and integration validation cases. Verification upgrades require an accessed source. |
| Company profile returns sources, evidence, and verification history. | PASS | Live profile returned 200; database integration tests passed. |
| Unexpected errors avoid stack traces in responses and are logged centrally. | PASS | Central handler returns a generic 500 response. |
| Some conflict/missing-column responses include constraint/column identifiers. | PARTIAL | Limited schema metadata disclosure; no credentials or row values. |
| Login rate limiting is process-local. | PARTIAL | Not shared across multiple API instances; add a shared limiter or gateway controls before horizontal scaling. |
| CSP and HSTS are not emitted by the Express app. | PARTIAL | `nosniff`, frame denial, and referrer-policy headers exist; production edge/TLS controls remain to be verified. |

An in-memory HMAC token generated from the configured secret and active admin ID was used for read-only live API smoke checks. `/api/auth/me` and `/api/admin/company-draft` returned 200. No secret, password, token, or email was printed. This verifies authorization plumbing, not interactive password login.

## 5. Frontend and API integration

| Workflow | Status | Evidence |
| --- | --- | --- |
| Public landing page | PASS | Opened in live browser. |
| Protected workspace redirect | PASS | Unauthenticated `/dashboard` redirected to `/admin/login`. |
| Login form validation | PASS | Empty submission showed validation and focused the e-mail field. |
| Actual operator-password login and real browser logout | NOT TESTED | No operator credential supplied. Backend auth integration and frontend login/logout tests passed. |
| Company discovery/search | PASS | Live search for Stripe returned a result; directory reported 1,001 companies. |
| Company profile/evidence navigation | PASS | Live profile loaded with 11 sources, 9 field-evidence rows, and 11 verification-history rows. |
| Industry explorer/navigation | PASS | Live explorer displayed 20 industries and 178 subcategories; Finance/Fintech navigation loaded. |
| Global search | PASS | Live suggestions linked to profile; component tests cover loading, empty, error, and success states. |
| Dashboard metrics | PARTIAL | Component tests verify existing API-driven values and retry/error behavior; live authenticated dashboard was not opened without operator login. |
| Admin draft CRUD/auth/ownership/persistence | PASS in disposable DB | CRUD, isolation, validation, and fresh-process retrieval integration tests passed. Primary DB was read-only. |
| Account/help capability claims | PASS | No unsupported registration, password, email, role, or account-editing features are promised. |

The API client attaches bearer credentials only to authenticated requests, uses abort signals where supported, and clears auth on 401. Tokens are not stored in `localStorage` or embedded in the frontend bundle. No database/auth identifiers or private-key markers were found in `frontend/dist`.

## 6. Browser, responsive, and accessibility

Browser automation was used against the live local Vite application.

| Check | Result |
| --- | --- |
| Landing, login validation, protected redirect, company discovery/profile, industry explorer/detail | PASS at available default viewport |
| Global live search, theme toggle, and navigation open/close control | PASS at available default viewport |
| Exact 1440×900, 768×1024, and 390×844 emulation | NOT TESTED; available controls could not resize viewport |
| Horizontal overflow at those exact sizes | NOT TESTED |
| Labels, accessible control names, headings, status/error semantics | PASS in inspected accessibility snapshots and component tests |
| Visible focus and reduced-motion CSS | PASS by source inspection |
| Full contrast matrix, screen-reader run, automated WCAG audit | NOT TESTED |

Responsive breakpoints and mobile navigation exist, but this does not establish exact tablet/mobile layout acceptance. No screenshot-based viewport claim is made.

## 7. Security review

| Area | Status | Finding |
| --- | --- | --- |
| Password/token handling | PASS | Scrypt password hashes, HMAC-signed expiring tokens, auth-header redaction, tab-scoped `sessionStorage`. |
| Admin boundary and draft ownership | PASS | Server-side `requireAdmin`; draft queries use the authenticated admin UUID. |
| SQL injection | PASS | Bound values and allowlisted SQL structure in reviewed routes/services. |
| XSS | PASS / PARTIAL | No dangerous HTML injection use found; no CSP currently supplied by the app. |
| CSRF | PASS for current mechanism | Explicit bearer authorization, not ambient cookie authentication. |
| CORS | PASS | Specific configured origin; untrusted preflight did not receive a matching allow-origin value. |
| Sensitive logs/API responses | PASS / PARTIAL | Logger redacts authorization/cookie/password/token fields; some DB constraint/column identifiers appear in errors. |
| `npm audit`, `npm audit --omit=dev` | PASS | **0 vulnerabilities** reported by each command. |
| CSV formula injection | PARTIAL | Values are CSV-quoted but not neutralized for spreadsheet formula execution. Do not alter authoritative machine-exchange CSV parity silently; consider a separate spreadsheet-safe export or consumer mitigation. |
| Production TLS/proxy/CSP/HSTS | NOT TESTED | No deployed edge configuration was exercised. |

## 8. CSV responsibilities, conflict handling, and recovery

Importer parsing and import-plan construction occur before a serializable PostgreSQL transaction. Existing rows with conflicting values are rejected by default; `--allow-overwrite` is the explicit override. Failures roll back the transaction. Tests cover refusal and explicit overwrite. **No import command was run** in this audit.

Synchronization reads PostgreSQL, stages/validates output, preserves existing headers and unrelated rows, journals per-file backups, and uses a PostgreSQL session advisory lock. Migration 010 prevents CSV-originated imports from enqueueing exports. Admin synchronization and recovery tests used a temporary research tree and the disposable database.

The fix records an `incompleteEntries` marker before restoring a backup if both stage and target are missing. Subsequent recovery fails rather than reporting the old backup as the new CSV generation. The regression test confirms the old CSV is preserved and the journal remains for intervention.

| Check | Result |
| --- | --- |
| Default import conflict rejection and explicit overwrite tests | PASS |
| Transactional admin writes and sync-outbox triggers | PASS |
| Publication failure, individual file replacement interruption, repeated recovery tests | PASS |
| Missing-stage/recovery fail-closed regression | PASS |
| Primary research CSV import or write | NOT PERFORMED |
| Atomicity across multiple CSV files | NOT PROVIDED — files replace sequentially; readers can observe mixed generations. |
| Lock scope | PASS with limitation — coordinates processes using the same PostgreSQL DB and identical resolved shared-filesystem root; standalone research scripts are not coordinated by it. |
| Startup recovery | PARTIAL — asynchronous and bounded to 100 jobs per pass; no periodic worker. |
| Power-loss durability | NOT TESTED — exception injection does not prove host/power-loss durability. |

No `.atlas-sync` journal remained in the repository research tree. Research path status after testing matched the initial dirty-worktree inventory; synchronization tests used temporary copies.

## 9. Installation and environment

| Check | Status |
| --- | --- |
| README setup requirements and Node/npm/PostgreSQL scripts | PASS — Node 20.19+/22.12+, npm, PostgreSQL 17 and workspace commands documented. |
| Root `.env` loading, `.gitignore`, safe `.env.example` placeholders | PASS |
| Frontend environment template contains only public API/proxy configuration | PASS |
| Production auth-secret requirement and database TLS option | PASS |
| README/package script consistency | PASS |
| Python research tooling setup | PARTIAL — Python 3.12.4 ran both discovered Python tests; docs do not state a supported Python range. |
| Fresh database, backup, restore rehearsal | NOT TESTED |

## 10. Exact verification results

Integration URLs were derived from the root configuration inside a guard that asserted the exact database names. URL values and credentials were never printed. Primary DB access was read-only; write integration tests targeted only `project_atlas_1000_api_test`.

| Command/check | Result |
| --- | --- |
| Guarded `npm test` (backend file parallelism disabled; integration URLs configured) | Backend **6 files, 121 passed, 0 failed, 0 skipped**; frontend **4 files, 46 passed, 0 failed, 0 skipped** |
| `npm test --workspace backend -- src/services/research-csv-sync.test.ts` | **13 passed** |
| Guarded admin integration suite | **37 passed** against disposable write DB |
| `npm run typecheck` | Backend and frontend passed |
| `npm run build` | Backend and frontend production builds passed |
| `PYTHONPATH=research/scripts PYTHONDONTWRITEBYTECODE=1 python3 -m unittest test_company_export_preservation test_research_http_audit` | **2 passed** |
| `npm audit`; `npm audit --omit=dev` | **0 vulnerabilities** each |
| `git diff --check` | Passed |
| Read-only migration inventory | 001–011 recorded in order on both named databases |
| Live HTTP smoke checks | Health/readiness 200; search/profile/industry 200; unauthenticated admin/auth routes 401; authorized read-only admin checks 200 |

Two preliminary parallel full-suite runs failed in CSV-sync-dependent admin cases. The full admin integration suite passed in isolation, and the final full suite passed after file-level serialization. **Final complete run had zero skipped tests.**

## 11. Database and data preservation evidence

Direct primary database queries used `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`.

| Database | Companies after audit | Migrations | Access |
| --- | ---: | --- | --- |
| `project_atlas_1000_verify` | **1,001** | 001–011 | Read-only |
| `project_atlas_1000_api_test` | **1,000** | 001–011 | Designated disposable write-integration target |

Primary company-row JSON fingerprint: **`dcb301420ae40f08e270b1e2b1ca7465`**, matching the prior PostgreSQL report. Primary counts: 20 industries, 178 subcategories, 1,112 locations, 3,578 sources, 5,187 source-evidence rows, 8,891 field-evidence rows, 3,578 verification rows, and zero admin drafts.

The final integration suite's before/after fingerprint checks passed, including cleanup of synthetic rows. No reset, truncate, migration, import, primary company write, research CSV write, or restore was executed.

## 12. Defects fixed

| Priority | Finding | Action |
| --- | --- | --- |
| P1 data integrity | Recovery could mistake a restored backup for a completed export if a stage file vanished during interrupted publication. | Added durable incomplete-entry journal state, fail-closed repeated recovery, and a regression test. |
| P2 test reliability | Parallel backend files intermittently failed in shared database/CSV-sync integration cases. | Set `fileParallelism: false`; final complete suite passed. |

## 13. Files changed and preserved

### Changed during this audit

- `backend/src/services/research-csv-sync.ts` — fail-closed incomplete publication journal state.
- `backend/src/services/research-csv-sync.test.ts` — repeated-recovery regression case.
- `backend/vitest.config.ts` — serialize backend test files.
- `PHASE_02_END_TO_END_INTEGRATION_READINESS_REPORT.md` — this report.

### Preserved

- All pre-existing modified and untracked files, including application code, prior reports, migration files, docs, research scripts, and bytecode.
- Existing company/research CSVs, source evidence, verification data, migrations 001–011, and root environment file.
- No cleanup deletion was judged safe or necessary.

## 14. Remaining risks and production assessment

1. Exact 1440×900, 768×1024, and 390×844 browser checks and overflow measurements were unavailable.
2. No live operator-password browser login/logout or authenticated dashboard session; backend auth integration and frontend component tests passed.
3. No fresh database migration rehearsal, backup/restore test, production deployment, or production reverse-proxy/TLS verification.
4. No PostgreSQL statement/query timeout.
5. Login rate limiting is process-local and not shared across instances.
6. Spreadsheet formula injection is possible for spreadsheet consumers; exchange CSV values were not transformed.
7. Multi-file CSV publication is not atomic; startup recovery is bounded to 100 jobs/pass and power-loss durability is untested.
8. Migration runner has no global advisory lock; production rollout must serialize migrations.
9. Some database constraint identifiers appear in API error responses.
10. No actual CSV import was run; importer behavior was reviewed and conflict-policy tests passed.

**Integration readiness: PARTIAL / substantially verified.** Core API and UI discovery, admin authorization, draft persistence on a disposable DB, migration history, CSV conflict policy, and synchronization recovery tests passed. The primary verification dataset remained unchanged.

**Production release: NOT CLEARED.** Resolve timeout, multi-instance rate-limit, migration serialization, spreadsheet-safe export, and edge-security decisions; rehearse fresh-database migration and backup/restore; complete exact viewport and credentialed user acceptance before claiming production readiness.

No commit, push, deployment, primary-database migration, or primary-database write was performed.