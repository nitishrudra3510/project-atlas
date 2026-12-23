# Project Atlas — Phase 02 Baseline Audit

Audit date: 2026-12-19

Scope: read-only baseline audit of the existing implementation. No application code, database state, migration, research CSV, test fixture, or deployment configuration was changed for this audit.

## 1. Executive summary

Project Atlas has a substantial, modular implementation: a React 19/Vite frontend, an Express 5/TypeScript REST API, PostgreSQL migrations, a 1,001-company operational dataset in the live inspected database, research/CSV tooling, manual company administration, authentication, and automated unit tests.

The implementation is strongest in schema constraints, API validation, authentication hardening, evidence separation, and data discovery. The main integration-readiness risks are:

1. **Database and CSV synchronization is not one atomic operation.** PostgreSQL mutations commit before CSV export, and a multi-file CSV synchronization is not a directory-level transaction. Failed synchronization is tracked and retryable, but a failed run can leave PostgreSQL and CSV data temporarily inconsistent.
2. **No application-level startup recovery or cross-process CSV synchronization lock is present.** A durable failed state is recorded, but retry is manual or via an API call; the in-memory queue does not coordinate multiple backend processes.
3. **The Field evidence and verification model is partially implemented.** Supporting sources and reviewed-by timestamps exist, but the API still allows direct status changes and does not implement a complete transition-state machine or evidence-quality threshold policy.
4. **Database integration and end-to-end manual-entry suites were not executed in this audit.** Their environment variables were absent. Unit tests, type checks, builds, and a read-only live database inspection passed.
5. **Backup, restore, production deployment, monitoring, and formal migration rollback automation are not evidenced.** Documentation describes a manual backup and restore approach, but does not provide or verify a runnable backup/restore procedure.
6. **Facilio remains a pending-evidence record:** identity and company verification are marked verified, but the live database has no location and five field-evidence rows remain pending.

Overall status: **PARTIAL / NOT PRODUCTION-READY BY THIS AUDIT ALONE**.

## 2. Actual technology stack

| Area | Evidence |
|---|---|
| Runtime | Node.js/npm workspaces; root engine `>=20.19.0` |
| Frontend | React 19.1.1, React Router 7.18.8, TypeScript 5.9.2, Vite 6.3.5 |
| Backend | Node.js, Express 5.1.0, TypeScript, Zod 4.1.5 |
| Database | PostgreSQL, `pg` 8.16.3 |
| Authentication | HMAC-SHA256 signed Bearer tokens, Node `scrypt` password hashing |
| Logging | Pino/Pino HTTP |
| Tests | Vitest, Testing Library, jsdom, Supertest |
| Research/data | PostgreSQL-compatible CSV exports, Python research/export/validation scripts |
| Styling | Custom enterprise CSS, no evidence of a UI framework |

Evidence: [package.json](package.json), [frontend/package.json](frontend/package.json), [backend/package.json](backend/package.json).

## 3. Current architecture and project structure

The repository is organized into:

- [frontend](frontend): route-level pages, API client, authentication state, reusable layout/form components, Vitest tests.
- [backend](backend): Express application, route modules, middleware, services, database utilities, authentication, unit/integration tests.
- [database](database): ordered additive SQL migrations and schema documentation.
- [research](research): 1,001-company CSV datasets, research candidates, evidence, verification history, Python import/export/validation scripts.
- [docs](docs): architecture, database, API, environment, frontend and verification documentation.

Important runtime flow:

1. Vite serves or proxies `/api` to the backend.
2. Express mounts public discovery routes and protected admin routes.
3. Admin writes use PostgreSQL transactions.
4. Mutations call `synchronizeCompanyToResearchCsv`.
5. The synchronizer reloads the company from PostgreSQL and replaces company-owned rows in existing research CSV files.
6. Sync status is recorded in `manual_company_csv_sync`.
7. Discovery APIs read PostgreSQL directly.

Frontend API base: [frontend/src/api/client.ts](frontend/src/api/client.ts). Backend composition: [backend/src/app.ts](backend/src/app.ts). PostgreSQL profile assembly: [backend/src/services/company-profile.ts](backend/src/services/company-profile.ts).

## 4. Findings for all six assignment areas

### A. Codebase standardisation

| Finding | Status | Evidence | Why it matters | Recommended correction | Verification |
|---|---|---|---|---|---|
| Modular route/service separation is established | PASS | [backend/src/app.ts](backend/src/app.ts), [backend/src/routes/admin.ts](backend/src/routes/admin.ts), [backend/src/services/company-profile.ts](backend/src/services/company-profile.ts) | Makes discovery, administration and database assembly maintainable | Preserve and document service ownership boundaries | Architecture review and dependency tests |
| Reusable frontend components exist | PASS | [frontend/src/components](frontend/src/components), [frontend/src/pages/admin/fields.ts](frontend/src/pages/admin/fields.ts) | Reduces repeated form/layout code | Keep primitive components and typed API helpers as shared abstractions | Frontend tests and component inventory |
| Naming is mostly consistent | PARTIAL | Admin route names, child-resource names and CSV headers mostly agree; `products-services`/`products_services`/`offerings` and identity/status terms differ by layer | Mapping differences increase import/export defects | Maintain a vocabulary mapping and generated types where practical | Cross-layer terminology test and code review |
| Admin route file is oversized | MEDIUM/HIGH | [backend/src/routes/admin.ts](backend/src/routes/admin.ts) contains validation schemas, duplicate checks, transactions, mutation routes and sync orchestration | Large route modules raise regression and authorization risk | Split schemas, duplicate services, verification, evidence and child-resource handlers | Route-focused test suites and coverage report |
| README and report code artifacts include stale generated/dirty files | MEDIUM | Repository has extensive modified/untracked research and cache files; `.gitignore` status should be reviewed | Untracked caches and generated reports complicate baseline reproducibility | Standardize generated-artifact rules and review `.gitignore` | Clean status for permitted artifacts plus diff check |
| No lint configuration or lint script | MEDIUM | [package.json](package.json), [backend/package.json](backend/package.json), [frontend/package.json](frontend/package.json) | Type checks do not enforce formatting or common defects | Add a scoped lint configuration and lint script | Lint pass in CI and local scripts |

### B. Database standardisation

| Finding | Status | Evidence | Why it matters | Recommended correction | Verification |
|---|---|---|---|---|---|
| Migration ordering is explicit and additive | PASS | [database/migrations](database/migrations), [backend/src/db/migrate.ts](backend/src/db/migrate.ts) | Makes initial setup and incremental schema changes deterministic | Keep filename ordering and add migration checks | Migration history equals migration files |
| Migration runner is transactional | PASS | [backend/src/db/migrate.ts](backend/src/db/migrate.ts) | A failed migration rolls back before the migration is recorded | Preserve this pattern and add checksum mismatch detection | Test failing migration against disposable database |
| Foreign keys, indexes and checks cover core relationships | PASS | [001_initial_schema.sql](database/migrations/001_initial_schema.sql), [003_status_classification_location_types.sql](database/migrations/003_status_classification_location_types.sql), [005_source_and_field_evidence.sql](database/migrations/005_source_and_field_evidence.sql) | Prevents orphan and invalid domain records | Add periodic integrity reporting | Foreign-key and duplicate validation suite |
| Live migration history is complete | PASS | Read-only inspection of `project_atlas_1000_verify`: 8 migration rows, migrations 001–008 | Demonstrates this database has applied all known migrations | Document migration deployment procedure | Migration report in deployment logs |
| Live dataset baseline is intact | PASS | Read-only count: 1,001 companies; Facilio UUID present | Supports preservation of the 1,001-company dataset | Preserve live database in integration tests | Before/after fingerprint |
| Duplicate location rows have no full-row uniqueness | PARTIAL | [001_initial_schema.sql](database/migrations/001_initial_schema.sql) prevents one primary headquarters but not identical ordinary locations | Duplicate office records can enter through manual entry or imports | Define and enforce a documented location identity rule | Duplicate location check |
| Offering duplicates are prevented at database level | PASS | `products_services_company_name_unique_idx` in [003_status_classification_location_types.sql](database/migrations/003_status_classification_location_types.sql) | Prevents same-company, same-name/type duplicates | Keep and map to a stable 409 response | Duplicate offering integration test |
| No runnable backup/restore procedure is provided | FAIL | [docs/database/database-design.md](docs/database/database-design.md) describes manual backup/restore; [docs/database/research-import.md](docs/database/research-import.md) says take a backup | Manual guidance is not operational backup or restoration assurance | Add versioned backup, restore, encryption and retention procedures | Restore drill in an isolated database |
| No down-migration or checksum mechanism | PARTIAL | Migration runner and documentation use forward-only migrations; no checksum table beyond filenames | A changed migration file can be silently reused | Store migration checksums and prohibit modified applied migrations | Migration checksum verification |

### C. Backend & API standardisation

| Finding | Status | Evidence | Why it matters | Recommended correction | Verification |
|---|---|---|---|---|---|
| Strict Zod validation is used | PASS | [backend/src/routes/admin.ts](backend/src/routes/admin.ts), [backend/src/routes/companies.ts](backend/src/routes/companies.ts) | Rejects unknown fields and malformed values | Expand schema tests for every write route | Validation coverage matrix |
| Central PostgreSQL and Zod error handling exists | PASS | [backend/src/middleware/error-handler.ts](backend/src/middleware/error-handler.ts) | Stable API errors and constraint codes | Ensure unexpected errors do not expose internals | Negative endpoint tests |
| Authentication is required for every admin route | PASS | [backend/src/middleware/authenticate.ts](backend/src/middleware/authenticate.ts), [backend/src/routes/admin.ts](backend/src/routes/admin.ts) | Prevents unauthenticated writes | Preserve active-admin and revocation checks | Authz integration suite |
| Password and token handling is hardened | PASS | [backend/src/auth/password.ts](backend/src/auth/password.ts), [backend/src/auth/token.ts](backend/src/auth/token.ts), [backend/src/routes/auth.ts](backend/src/routes/auth.ts) | Mitigates brute force and token forgery | Add token revocation/session rotation policy if deployment requires it | Security tests |
| Token scheme is HMAC, not asymmetric signing | PARTIAL | [backend/src/auth/token.ts](backend/src/auth/token.ts) | Adequate for a small service; shared-secret rotation and multi-instance behavior require process configuration | Define rotation and secret-storage procedure | Secret rotation test |
| Login rate limiting was process-local at baseline | MEDIUM | [backend/src/routes/auth.ts](backend/src/routes/auth.ts); the former `backend/src/middleware/rate-limit.ts` was removed when the shared database-backed limiter was introduced ([current implementation](backend/src/services/shared-login-rate-limiter.ts)) | Multiple instances could bypass the original limiter | Replace with shared Redis-compatible or database-backed throttling if horizontally scaled | Multi-process rate-limit test |
| CORS and security headers are configured | PASS | [backend/src/app.ts](backend/src/app.ts) | Reduces browser cross-origin and framing risk | Set one explicit production origin and TLS proxy policy | Deployment header test |
| API documentation is comprehensive | PASS | [docs/api/api-reference.md](docs/api/api-reference.md) | Supports integration and frontend compatibility | Add OpenAPI generation or a machine-readable specification | Schema/runtime contract test |
| Database SSL mode rejects only with certificate verification enabled | PARTIAL | [backend/src/db/pool.ts](backend/src/db/pool.ts), [backend/src/config.ts](backend/src/config.ts) | Production provider compatibility depends on deployment TLS settings | Document CA trust and verify live provider TLS | TLS readiness check |

### D. Frontend standardisation

| Finding | Status | Evidence | Why it matters | Recommended correction | Verification |
|---|---|---|---|---|---|
| Route-level modular architecture exists | PASS | [frontend/src/App.tsx](frontend/src/App.tsx) | Clear public/admin separation | Preserve route ownership and route guards | Router tests |
| Admin/session state is centralized | PASS | [frontend/src/auth/AuthContext.tsx](frontend/src/auth/AuthContext.tsx), [frontend/src/auth/session.ts](frontend/src/auth/session.ts) | Enables consistent logout and revocation behavior | Keep tokens out of logs and persistent local storage | Security and reload tests |
| Loading, error and empty states exist | PARTIAL | [frontend/src/components/states.tsx](frontend/src/components/states.tsx), public/admin pages | Many flows communicate failures, but coverage should be verified end-to-end | Standardize alert and retry behavior | UI state matrix |
| Manual company entry is a comprehensive multi-step form | PASS | [frontend/src/pages/admin/AdminNewCompanyPage.tsx](frontend/src/pages/admin/AdminNewCompanyPage.tsx) | Supports source-backed manual entry and local draft recovery | Preserve draft and retry behavior while reducing its size | Frontend and integration tests |
| CSV sync failure is surfaced in the UI | PASS | `CSV_SYNC_FAILED` handling and retry button in [frontend/src/pages/admin/AdminNewCompanyPage.tsx](frontend/src/pages/admin/AdminNewCompanyPage.tsx) | Prevents silent success after a database/CSV mismatch | Keep company ID in UI and display retry status | Failure/retry test |
| Local draft is saved on this device | PARTIAL | `project-atlas.manual-company-draft` in [frontend/src/pages/admin/AdminNewCompanyPage.tsx](frontend/src/pages/admin/AdminNewCompanyPage.tsx) | Supports recovery but may retain sensitive data locally | Document retention and provide clear discard/expiry behavior | Browser storage test |
| API integration handles unauthorized session expiration | PASS | [frontend/src/api/client.ts](frontend/src/api/client.ts), [frontend/src/auth/AuthContext.tsx](frontend/src/auth/AuthContext.tsx) | Prevents stale authenticated UI sessions | Add coverage for 401s during mutations | Unauthorized mutation test |
| No lint script and limited state snapshot tests | PARTIAL | No lint script in package manifests; 35 frontend tests | Accessibility and responsive behavior are not comprehensively covered | Add lint, interaction and responsive smoke tests | CI quality gate |

### E. Data management

| Finding | Status | Evidence | Why it matters | Recommended correction | Verification |
|---|---|---|---|---|---|
| PostgreSQL remains the operational source of truth | PASS | [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts) reads all company entities from PostgreSQL | Prevents CSVs from silently becoming the authority | Preserve PostgreSQL transaction boundaries | DB/CSV consistency verification |
| Existing CSV schemas are preserved | PASS | Synchronizer uses existing CSV headers and replacement keys; importer has required-header checks in [backend/src/db/research-import.ts](backend/src/db/research-import.ts) | Prevents incompatible dataset formats | Keep versioned schema tests | CSV header and relationship validation |
| Sync replaces only company-owned rows | PASS | [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts) | Prevents unrelated manual/research records being overwritten | Keep preservation tests for every file | Temporary-copy export test |
| CSV writes are atomic per file | PARTIAL | `writeCsvAtomically` in [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts) writes a temp file and renames it | One file cannot expose a partial write, but the group is not transactional | Implement staged all-file generation and manifest-based completion | Inject failure at every file stage |
| Sync status is tracked inside the service | PASS | `manual_company_csv_sync` in [008_manual_company_csv_sync.sql](database/migrations/008_manual_company_csv_sync.sql), [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts) | Direct sync calls now create or update retry state | Preserve tracking and add startup reconciliation | Pending/failed/synced integration tests |
| Manual edits call sync after mutations | PASS | `synchronizeMutation` and route calls in [backend/src/routes/admin.ts](backend/src/routes/admin.ts) | Most company/profile/child/evidence mutations are synchronized | Enumerate route coverage and test every applicable file | Mutation-to-CSV integration matrix |
| PostgreSQL commit precedes CSV sync | MEDIUM | [backend/src/routes/admin.ts](backend/src/routes/admin.ts) and [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts) | Cross-system consistency cannot be guaranteed in-process by transaction alone | Add durable outbox/work queue or return explicit sync status | Crash and partial-failure tests |
| In-process sync queue does not coordinate app instances | MEDIUM/HIGH | `syncQueue` in [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts) | Concurrent backend instances can race across files | Use filesystem advisory locking or an external worker/queue | Multi-process concurrency test |
| No startup sweeper exists | MEDIUM | Sync failure state is persisted, but no startup recovery call was found | Failed rows may remain failed after restart without manual retry | Add startup reconciliation or an authenticated retry queue | Restart then startup recovery test |
| Duplicate company checks exist at API and database levels | PASS | [backend/src/routes/admin.ts](backend/src/routes/admin.ts), [001_initial_schema.sql](database/migrations/001_initial_schema.sql), [003_status_classification_location_types.sql](database/migrations/003_status_classification_location_types.sql) | Reduces duplicate names, registration numbers and website domains | Preserve and expand cross-import matching | Duplicate import and API tests |
| Source/evidence field relationships are enforced | PARTIAL/PASS | [005_source_and_field_evidence.sql](database/migrations/005_source_and_field_evidence.sql) | Prevents orphaned field evidence; field-name-specific foreign keys are supported | Add source access-status and evidence freshness policy | Cross-table orphan test |
| Identity and field verification are separated in schema | PASS | [006_identity_and_profile_documentation.sql](database/migrations/006_identity_and_profile_documentation.sql), [005_source_and_field_evidence.sql](database/migrations/005_source_and_field_evidence.sql) | Company identity does not imply field approval | Keep status semantics independent | Status separation tests |
| No complete verification transition state machine | FAIL | Verification routes accept any documented status; [backend/src/routes/admin.ts](backend/src/routes/admin.ts) | Unsupported transitions and evidence regressions remain possible | Define allowed transitions and evidence rules per status | Transition unit/integration tests |
| Facilio has a sync tracking row in the live database | PASS | Read-only live inspection: `synced`, 10 attempts, no `last_error`, and `synced_at` 2026-12-18 | Contradicts prior missing tracking observations for the currently inspected database | Preserve and investigate historical environment discrepancy | Sync row plus CSV fingerprint |
| Facilio has no location row | PARTIAL/PASS | Read-only live DB: 0 location rows | Avoids fabricated location data | Require approved human evidence before adding a location | Location evidence review |
| Facilio field evidence remains pending | PASS | Live counts: 5 field-evidence rows | Prevents disputed values from being implicitly approved | Keep pending until reviewer and source approval | Field evidence review test |

### F. Testing & Quality Assurance

| Finding | Status | Evidence | Why it matters | Recommended correction | Verification |
|---|---|---|---|---|---|
| Unit test suites pass | PASS | Backend 21 passed / 83 skipped; frontend 35 passed | Baseline unit behavior is healthy | Keep tests in CI | Repeat in CI |
| Database integration suites are present | PARTIAL | [backend/src/test/integration/admin.integration.test.ts](backend/src/test/integration/admin.integration.test.ts), [backend/src/test/integration/discovery.integration.test.ts](backend/src/test/integration/discovery.integration.test.ts) | Strong tests exist but were not run in this audit | Run only against positively identified isolated databases | Environment-safeguard test |
| Integration database target is strict | PASS | [backend/src/test/integration/helpers.ts](backend/src/test/integration/helpers.ts) refuses other database names | Prevents accidental mutation of production | Preserve strict target checks | Test against wrong database should fail |
| Integration environment variables were absent | NOT RUN | Neither `ATLAS_IT_READ_DATABASE_URL` nor `ATLAS_IT_WRITE_DATABASE_URL` was set | No isolated integration result can be claimed | Configure test URLs separately and securely | 33 admin / 50 discovery suite counts |
| Production builds pass | PASS | Backend and frontend builds completed | TypeScript compilation and Vite bundling are viable | Add repeatable build artifact check | CI build |
| Type checks pass | PASS | Backend and frontend `tsc --noEmit` | Static type consistency is good | Make CI-blocking | CI typecheck |
| No lint check available | NOT RUN | No lint dependency/script is present | Lint findings are unknown | Add ESLint or equivalent | Lint pass |
| Frontend test suite passes | PASS | 35 tests in 3 files | Core frontend rendering and helpers are covered | Expand failure/loading/admin workflows | Coverage report |
| CSV preservation tests exist | PARTIAL | [research/scripts/test_company_export_preservation.py](research/scripts/test_company_export_preservation.py), [research/scripts/test_research_http_audit.py](research/scripts/test_research_http_audit.py) | Regressions may be caught if run | Run in read-only/audit-safe harness and include in CI | Python test pass |
| Security dependency audit not run | NOT RUN | No existing dependency script or lock audit was executed; audit may access external data | Vulnerability status is unknown | Use existing approved CI/SCA tooling | Dependency and image audit |

## 5. Database schema and migration assessment

### Live/runtime database

Read-only inspection identified:

- Configured root `.env`: variable names present include `DATABASE_URL`, but values were not read or printed.
- The active database resolved by the application pool was `project_atlas_1000_verify`.
- 16 public tables.
- 8 applied migration names, 001 through 008.
- 1,001 company records.
- Facilio UUID `2f48bd69-e493-46e8-9fe3-7780b98875cf` exists with `verified` identity and company verification status.
- Facilio has 1 profile, 1 profile-documentation record, 3 classifications, 3 business types, 3 offerings, 0 locations, 1 contact, 2 source-evidence records, 5 field-evidence records and 2 verification records.
- Facilio sync tracking: 1 row, status `synced`, 10 attempts, no last error.

No migration or database write was executed by this audit.

### Migration and constraint observations

- Core tables include `industries`, `subcategories`, `companies`, `company_subcategories`, `company_locations`, `products_services`, `research_sources`, `admin_users`, and `company_verifications`.
- Migration 004 adds profiles, business types and contacts.
- Migration 005 adds source and field evidence and separates field verification from company verification.
- Migration 006 separates identity status from documentation completeness and defines `company_profile_documentation`.
- Migration 007 adds manual-entry fields.
- Migration 008 adds CSV sync tracking.

Potential integrity gaps:

- `company_locations` requires a country code but allows no location name/address/locality, which is appropriate for unknown details but does not prevent weak data from being created. API validation can require country and valid location type.
- Product/service names are unique per company/type at database level.
- Contacts are unique by company/type/value.
- Classification has exactly one primary via a partial unique index.
- There is no explicit duplicate prevention for identical ordinary locations.
- Source URLs are unique when present.

## 6. API and authentication assessment

### Public API

- Public company search, detail, industry, subcategory and filter routes are read-only.
- Discovery list queries are parameterized and reject unknown query fields.
- Full company profiles are built with separate aggregate queries.

### Admin API

- All `/api/admin` routes require an active administrator.
- Token claims include subject, issuer, audience, issued-at and expiry.
- The server re-reads the admin on every request to revoke inactive/deactivated users.
- Passwords use Node `scrypt` and timing-dummy verification for unknown/inactive users.
- Login is rate-limited per IP and e-mail.
- Write payloads use strict Zod schemas and PostgreSQL constraints.

### Authentication gaps

- The role model is binary: active admin or public user; no role-based authorization matrix exists.
- A secretless environment deliberately disables admin authentication rather than falling back to default credentials.
- Login limits are process-local, not shared across replicas.
- No refresh-token/rotation mechanism exists. This is not necessarily a defect for short-lived Bearer tokens, but it is undocumented as an operational decision.

## 7. Frontend assessment

The frontend has:

- Public company discovery and detail pages.
- Industry explorer and industry detail pages.
- Admin login and guarded admin pages.
- Manual company entry with duplicate preview and source/evidence fields.
- A retry UI for CSV synchronization failures.
- Existing company editing for details, profile, classification, business type, locations, offerings, contacts, sources, identity and field evidence.

Responsive CSS is present, but no viewport/device matrix or visual regression suite was executed. API failures are converted to `ApiError`, and retry actions exist on many list/load surfaces.

## 8. Data management and CSV synchronisation assessment

### Existing CSV structure

The synchronizer retains existing CSV headers and replaces company-owned rows for:

- [research/companies/companies.csv](research/companies/companies.csv)
- [research/companies/company_research_profiles.csv](research/companies/company_research_profiles.csv)
- [research/companies/company_classifications.csv](research/companies/company_classifications.csv)
- [research/companies/company_subcategories.csv](research/companies/company_subcategories.csv)
- [research/companies/company_business_types.csv](research/companies/company_business_types.csv)
- [research/companies/company_locations.csv](research/companies/company_locations.csv)
- [research/companies/company_offerings.csv](research/companies/company_offerings.csv)
- [research/companies/company_contacts.csv](research/companies/company_contacts.csv)
- [research/sources/research_sources.csv](research/sources/research_sources.csv)
- [research/sources/company_source_evidence.csv](research/sources/company_source_evidence.csv)
- [research/sources/company_field_evidence.csv](research/sources/company_field_evidence.csv)
- [research/verification/verification_history.csv](research/verification/verification_history.csv)
- [research/sources/source_url_http_audit.csv](research/sources/source_url_http_audit.csv), for audit-row preservation

### Reliability assessment

- Sync status is accurate only when the PostgreSQL tracking operation succeeds.
- The sync queue serializes calls only within one Node process.
- Every file is written through temp-file + rename, but file replacement is sequential.
- Failed writes mark the company sync status failed and expose the retry endpoint.
- PostgreSQL mutations are not rolled back when CSV sync fails.
- No startup sweep is present.
- No outbox or cross-system consistency version is present.

Historical Facilio inconsistency: earlier code may have synchronized CSVs from route-level logic without tracking; the current implementation centralizes tracking in [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts). This audit confirms the live database now has a tracking row, but cannot prove the historical root cause beyond the prior code evidence.

## 9. Testing and QA results

| Check | Exact result | Status |
|---|---|---|
| `npm run typecheck` | Backend passed; frontend passed | PASS |
| `npm test` backend | 4 test files passed, 2 test files skipped; 21 tests passed, 83 skipped | PASS / integration not run |
| `npm test` frontend | 3 test files passed; 35 tests passed | PASS |
| `npm run build` | Backend and frontend production builds passed | PASS |
| `git diff --check` | No whitespace errors | PASS |
| Live database read-only inspection | `project_atlas_1000_verify`, 1,001 companies, 8 migrations, Facilio and sync state confirmed | PASS, read-only |
| Integration suites | `ATLAS_IT_READ_DATABASE_URL` and `ATLAS_IT_WRITE_DATABASE_URL` absent; no isolated suite run | NOT RUN |
| Database migrations | No migration run | NOT RUN |
| Database import/verify | No live import or verify run | NOT RUN |
| Export builder | Not run because it rewrites generated CSV/report files | NOT RUN |
| Research validator | Not run because it can rewrite audit/report files | NOT RUN |
| Python syntax checks | Not run because `py_compile` can update cached bytecode | NOT RUN |
| CSV relationship validation | Not run; live data was only inspected read-only | NOT RUN |
| Lint | No lint script/configuration found | NOT RUN |
| Dependency security audit | No existing script run | NOT RUN |
| Responsive/visual testing | No browser visual suite observed | NOT RUN |

## 10. Security and performance observations

### Security

- PASS: no default administrator credentials are shipped.
- PASS: authorization middleware revalidates admin state.
- PASS: request bodies and query strings are bounded/validated.
- PASS: HTTP JSON limit is 100 kB.
- PASS: Pino redacts credentials/tokens/password hashes.
- PASS: API disables `x-powered-by` and adds CSP-adjacent headers (`nosniff`, `DENY`, `no-referrer`) and CORS restrictions.
- PASS: public history does not expose admin e-mail addresses.
- PARTIAL: login throttling is local memory.
- PARTIAL: no role/permission model exists beyond all-active-admins.
- PARTIAL: frontend draft uses device-local storage and can retain source/evidence text.
- NOT VERIFIED: external TLS, secret storage, backup encryption, production reverse proxy settings and SCA findings.

### Performance

- Company discovery uses SQL `LIMIT/OFFSET`, parameterized filters and paged counts.
- Company detail loads separate aggregate queries rather than Cartesian joins.
- Relevant indexes exist for names, status, classifications, locations, offerings, contacts and evidence.
- CSV synchronization reads/writes the whole relevant files and serializes mutations in-process. It is suitable for a single instance and offline export, but may become a bottleneck or inconsistency risk under concurrent admin workload.
- No cache, read replica or queue is present.
- No load/performance test was found or run.

## 11. Documentation assessment

Strong:

- [README.md](README.md)
- [docs/environment.md](docs/environment.md)
- [docs/api/api-reference.md](docs/api/api-reference.md)
- [docs/database/database-design.md](docs/database/database-design.md)
- [docs/architecture/system-architecture.md](docs/architecture/system-architecture.md)
- [docs/frontend/frontend-guide.md](docs/frontend/frontend-guide.md)
- [research/README.md](research/README.md)

Gaps:

- No OpenAPI/Swagger machine-readable API contract.
- No operational runbook for backup/restore, migration rollback, secret rotation or sync replay.
- No CI workflow definition was found.
- No production deployment configuration was found.
- Integration test setup is documented, but no secrets or test database URLs should be committed.
- Research report data can be stale; it must be regenerated and compared to code/schema baseline in a release process.

## 12. Existing functionality that should be preserved

- Public discovery search, filter, sort and pagination.
- Industry/subcategory browsing.
- Full company profile and evidence presentation.
- Strict Zod validation and centralized API errors.
- Active-admin authentication and per-request account revocation.
- Identity, company verification and field evidence separated in the schema.
- 1,001-company CSV/PostgreSQL dataset preservation.
- Existing location IDs and source/evidence relationships.
- Manual company creation and edit workflows.
- Duplicate preview and database-level duplicate constraints.
- CSV preservation of unrelated company/source rows.
- Sync failed-state tracking and retry endpoint.
- Read-only and write integration database safeguards.

## 13. Prioritized issue register

### Critical

- **CR-01: Cross-system consistency is not atomic.** PostgreSQL data commits before CSV export and one success is not an atomic database/CSV transaction. Status: FAIL; [backend/src/routes/admin.ts](backend/src/routes/admin.ts), [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts). Correction: durable outbox/worker or staged export plus reconciliation. Verification: crash injection and rollback/repair test.

### High

- **H-01: No startup recovery or multi-process sync coordination.** Status: PARTIAL/FAIL; [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts). Correction: startup sweeper and shared locking/queue. Verification: restart and concurrent-instance test.
- **H-02: Verification transitions lack a state machine.** Status: FAIL; [backend/src/routes/admin.ts](backend/src/routes/admin.ts), [database/migrations/003_status_classification_location_types.sql](database/migrations/003_status_classification_location_types.sql). Correction: allowed transition matrix and reviewer/evidence rules. Verification: transition test matrix.
- **H-03: Database integration suites not run.** Status: NOT VERIFIED. Correction: set isolated test URLs and run in CI. Verification: 33 admin and 50 discovery tests if the database fixtures are available.
- **H-04: No validated backup/restore procedure.** Status: FAIL. Correction: runnable, encrypted backup/restore runbook and restore drill. Verification: restored database fingerprint and application readiness.

### Medium

- **M-01: Route module size.** Split [backend/src/routes/admin.ts](backend/src/routes/admin.ts).
- **M-02: No lint or CI configuration.** Add quality gate.
- **M-03: Full-row location duplicates.** Add uniqueness rule based on approved semantics.
- **M-04: Process-local login throttling and sync queue.** Shared infrastructure is needed for horizontal scaling.
- **M-05: Facilio disputed profile values remain unresolved.** [frontend/src/pages/admin/AdminNewCompanyPage.tsx](frontend/src/pages/admin/AdminNewCompanyPage.tsx) and live field evidence do not permit automatic resolution. Human evidence is required.
- **M-06: Migration rollback/checksum automation absent.** Add migration checksum and forward-rollback tooling.
- **M-07: No machine-readable API contract.** Generate OpenAPI and test contract drift.
- **M-08: Frontend draft storage and no draft expiry policy.** Add explicit policy and storage cleanup.

### Low

- **L-01: Terminology differs across CSV/database/API (`offering` vs `product_service`, location aliases, etc.).** Add terminology documentation.
- **L-02: No visual regression suite.** Add responsive snapshots where approved.
- **L-03: No caching/CDN/load/performance evidence.** Add only after workload targets are defined.

## 14. Missing deliverables

- Runnable CI pipeline for lint, typecheck, unit tests, isolated integration tests, builds and CSV validation.
- OpenAPI/API contract.
- Security threat model and dependency/SAST/DAST report.
- Production-ready backup/restore and migration rollback runbook.
- Horizontal scaling plan for rate limiting and CSV synchronization.
- Formal verification transition policy.
- Visual/responsive test baseline.
- Load/performance test baseline.
- Migration checksum/lock strategy.
- Reconciler for PostgreSQL/CSV drift.

## 15. Phase 02 implementation roadmap

1. Add a PostgreSQL/CSV reconciliation and retry design; define a durable outbox or explicit replay queue.
2. Add shared locking/startup recovery and multi-process synchronization tests.
3. Implement verification transition rules and evidence requirements.
4. Add full CSV/DB integration tests against disposable databases.
5. Add lint, CI, migration, import and duplicate checks.
6. Add backup/restore and migration checksum/rollback documentation and drills.
7. Split oversized route and service modules and standardize terminology.
8. Generate an OpenAPI contract and frontend typed API checks.
9. Complete frontend loading/error/empty/accessibility/responsive tests.
10. Run security/dependency/secret scanning and performance baselines.

## 16. Risks, dependencies and unresolved questions

- No deployment or production database was inspected; runtime readiness is not established.
- Root `.env` uses a database URL but the value was not printed. Live target was resolved as `project_atlas_1000_verify`.
- Integration test URLs are absent, so end-to-end database mutation was not executed in this audit.
- The live Facilio record has disputed employee, logo, careers and evidence fields. Human-source decisions are needed.
- The live sync status is `synced`; no conclusion can be made that historical CSVs and database state were always consistent.
- Backup/restore behavior may exist in PostgreSQL infrastructure outside the repository and was not verified.
- No production load or replica topology was available for concurrency assessment.

## 17. Requirement traceability matrix

| Requirement | Existing implementation | Evidence | Status | Gap | Recommended action | Final verification |
|---|---|---|---|---|---|---|
| Codebase standardisation | Workspace modules, routes, components and services | [package.json](package.json), [backend/src](backend/src), [frontend/src](frontend/src) | PARTIAL | Large route modules; no lint/CI | Split modules and add lint | Clean lint/typecheck/build and code-review checklist |
| Database standardisation | 8 ordered migrations, constraints, indexes, one live migration history | [database/migrations](database/migrations), live read-only inspection | PARTIAL | No restore drill/checksum/full location duplicate policy | Document backup/restore and enforce location semantics | Restore drill and migration checksum report |
| Backend/API standardisation | Express, Zod, Pino, CORS, auth, error handling | [backend/src/app.ts](backend/src/app.ts), [backend/src/middleware](backend/src/middleware) | PARTIAL | Process-local throttling; no OpenAPI | Shared rate limiting and API contract | Integration/authz/API contract tests |
| Frontend standardisation | React/Vite routes, reusable components, API client | [frontend/src/App.tsx](frontend/src/App.tsx), [frontend/src/components](frontend/src/components) | PARTIAL | Limited lint/responsive/security/storage testing | Add UI quality gate | Frontend test and visual matrix |
| Data management | CSV import/export/sync, evidence, duplicate constraints | [backend/src/services/research-csv-sync.ts](backend/src/services/research-csv-sync.ts), [research](research) | PARTIAL | Cross-system atomicity and recovery gaps | Add reconciliation/outbox/startup recovery | DB/CSV fingerprints, crash tests |
| Manual company entry | Full admin form, duplicate preview, PostgreSQL save and retry | [frontend/src/pages/admin/AdminNewCompanyPage.tsx](frontend/src/pages/admin/AdminNewCompanyPage.tsx), [backend/src/routes/admin.ts](backend/src/routes/admin.ts) | PARTIAL | Integration suite not run in this audit | Run disposable DB workflow | 33 admin suite tests plus real CSV preservation |
| Source evidence and verification | Source, field evidence and verification history tables | [005_source_and_field_evidence.sql](database/migrations/005_source_and_field_evidence.sql) | PARTIAL | No complete transition policy | Implement state machine and evidence threshold | Positive/negative transition tests |
| Product/service handling | Existing `products_services` relationship | [001_initial_schema.sql](database/migrations/001_initial_schema.sql), [backend/src/routes/admin.ts](backend/src/routes/admin.ts) | PASS | Bulk-edit semantics need integration coverage | Preserve structure and test CRUD | CRUD and duplicate tests |
| Location validation | Country/primary-headquarters/type constraints | [003_status_classification_location_types.sql](database/migrations/003_status_classification_location_types.sql) | PASS/PARTIAL | Ordinary-location duplicate and evidence policy | Add approved location identity rule | Country, HQ cardinality and evidence tests |
| Testing and QA | Unit/build/typecheck and integration suites | [backend/vitest.config.ts](backend/vitest.config.ts), [frontend/vitest.config.ts](frontend/vitest.config.ts) | PARTIAL | Integration not run; no lint/CI/performance/security suites | Establish isolated CI matrix | Pass/fail counts from CI |
| Runtime configuration | Environment Zod validation and explicit `.env.example` | [backend/src/config.ts](backend/src/config.ts), [.env.example](.env.example) | PARTIAL | No production environment/provider validation | Add deployment validation and secret rotation | Production config readiness test |
| Facilio/manual sync audit | Live row and sync tracking; no location; pending evidence | Live read-only DB inspection, [008_manual_company_csv_sync.sql](database/migrations/008_manual_company_csv_sync.sql) | PARTIAL | Disputed fields and historical environment evidence need human review | No automatic approval or invented data | Evidence approval and live/CSV fingerprint |

## 18. Ten expected deliverables

| Deliverable | Result |
|---|---|
| 1. Complete codebase audit | Delivered in this report |
| 2. Six-area findings | Sections 4A–4F |
| 3. Database/migration assessment | Section 5 |
| 4. API/authentication assessment | Section 6 |
| 5. Frontend assessment | Section 7 |
| 6. Data/CSV/Facilio assessment | Section 8 |
| 7. Testing and QA results | Section 9 |
| 8. Security/performance observations | Section 10 |
| 9. Documentation assessment and roadmap | Sections 11, 15 |
| 10. Prioritized findings and requirement matrix | Sections 13, 17 |

## 19. Audit preservation statement

No commit, push, deployment, migration, database mutation, CSV rewrite, or application code change was performed for this audit.

The worktree was already dirty. Existing modifications and untracked files were preserved. The audit report itself is the only file created as an audit deliverable.
