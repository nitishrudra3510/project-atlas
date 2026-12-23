# Project Atlas — Phase 03 PostgreSQL Integration and Final Verification

**Verification date:** 2026-12-21
**Scope:** Read-only PostgreSQL verification, safe automated tests, current data-flow checks, and reconciliation of Phase 03 evidence.

## 1. Executive summary

**VERIFIED:** The repository-root `.env` targets the local PostgreSQL database `project_atlas_1000_verify` on `localhost:5432`. A read-only connection confirmed PostgreSQL 17.12, schema `public`, and 13 applied migrations (001–013). The live API and Vite `/api` proxy both returned ready responses; database-backed discovery integration tests passed 50/50 tests, and current importer verification passed 36/36 checks.

**VERIFIED:** The database contains 1,001 companies, none archived. A current-task snapshot of all 18 public base tables matched after tests and checks; the ordered company-ID digest also matches the historical pre-013 digest. No database writes, migrations, restore, account creation, or company changes were performed.

**PARTIAL:** A checksum-valid custom-format backup exists, and its archive listing is readable. The identified backup predates migration 013. A prior Section E report records a successful restore of that backup into a disposable database, but no restore was repeated because this task prohibits creating another database.

**PARTIAL:** PostgreSQL-backed public discovery and API integration are verified. Admin login and write workflows were intentionally not run against the primary or the production-derived write-test database. Phase 03 deliverables 5–8 remain partially complete pending approved isolated lifecycle testing and live-account/browser QA.

## 2. Environment and safeguards

| Item | Observed |
|---|---|
| Application configuration | Backend loads the repository-root `.env`; the value was parsed without displaying credentials |
| Database target | `localhost:5432`, `project_atlas_1000_verify`, schema `public` |
| PostgreSQL | `17.12 (Homebrew)` |
| Runtime | Node `v26.15.0`, npm `11.21.3` |
| SSL setting | `DATABASE_SSL=false` for the local instance |
| Pool configuration | Maximum 10 connections; 5,000 ms connection timeout; 60,000 ms statement timeout |
| Example template | `.env.example` uses the generic `project_atlas_dev` example database; this differs from the active `.env` intentionally and is not a runtime mismatch |
| Safety | No migrations, writes, admin creation, CSV synchronization, restore, dependency changes, commit, push, or deployment |

The connection check ran `BEGIN READ ONLY`, queried the current database, server version, schema, and transaction read-only state, then rolled back the read-only transaction. No `DATABASE_URL`, password, admin identity, or company record was printed.

## 3. Database inventory and integrity

The live catalog contains **18 public base tables**: 17 application tables plus `atlas_migrations`. There is also one view, `company_profile_documentation`. This supersedes older reports that counted 16 or 17 total tables; those counts omitted later schema objects or counted only application tables.

### 3.1 Current row counts

| Table | Rows |
|---|---:|
| `admin_company_drafts` | 1 |
| `admin_login_rate_limits` | 0 |
| `admin_users` | 1 |
| `atlas_migrations` | 13 |
| `companies` | 1,001 |
| `company_business_types` | 1,977 |
| `company_contacts` | 268 |
| `company_field_evidence` | 8,894 |
| `company_locations` | 1,112 |
| `company_profiles` | 1,001 |
| `company_source_evidence` | 5,187 |
| `company_subcategories` | 1,003 |
| `company_verifications` | 3,578 |
| `industries` | 20 |
| `manual_company_csv_sync` | 2 |
| `products_services` | 1,098 |
| `research_sources` | 3,578 |
| `subcategories` | 178 |

Admin-table counts are reported only as counts; no account or draft contents were inspected or disclosed.

### 3.2 Schema and integrity results

- Applied migration history: exactly `001_initial_schema.sql` through `013_company_archive.sql`.
- Catalog inspection covered column data types, nullability, primary keys, foreign keys, unique constraints, and indexes across the current schema; no mismatch with the shipped migration-defined structure was observed.
- Every base table has a primary key; 25 foreign keys and 63 check constraints are validated.
- Catalog contains 62 indexes, including 34 unique indexes.
- Foreign-key orphan checks: **0**.
- Duplicate normalized company identities, website hosts, and registration-country/number pairs: **0**.
- Company/subcategory industry mismatches: **0**.
- Companies without a profile: **0**; companies without exactly one primary classification: **0**.
- Archived companies: **0**.
- Company count: **1,001**. The ordered company-ID digest is `b4d2a68742507888cf14222f2eee5f4e`, matching the pre-013 baseline recorded in the Section E report.

Before safe tests, counts and content fingerprints were recorded for all 18 base tables. The read-only discovery integration suite also checks its own before/after fingerprint. After the integration and verify-only checks, every table count and fingerprint matched the captured baseline. No row contents were emitted.

## 4. PostgreSQL-backed application data flow

### 4.1 Source-level evidence

- The frontend requests discovery data through the API client; its default base is `/api`.
- Vite development/preview configuration proxies `/api` to the backend target.
- Backend listing, search, filters, sorting, pagination, profiles, industries, and subcategories use PostgreSQL services/queries.
- Admin routes use PostgreSQL for drafts, company mutations, evidence, verification, archive state, and CSV-sync state. These write flows were not invoked in this verification.
- CSV/JSON research files are not the runtime company-discovery store. CSV import/export remains a controlled exchange process; the API serves company data from PostgreSQL.

### 4.2 Fresh read-only HTTP checks

The already-running local services were queried with GET requests only. No server was started or restarted.

| Request | Result |
|---|---|
| API `/api/health/ready` | HTTP 200; `ready`, database `connected`, migrations `current` |
| API company list, page size 1 | HTTP 200; total 1,001 |
| API company profile for a listed ID | HTTP 200; profile data present |
| API search (known exact-match term) | HTTP 200; one match |
| API filter options | HTTP 200; 48 country options |
| API industries | HTTP 200; 20 industries |
| Frontend `/` | HTTP 200; Project Atlas page shell served |
| Frontend `/api/health/ready` proxy | HTTP 200; `ready`, database `connected`, migrations `current` |

Responses were summarized without printing company names or profile content.

### 4.3 Database-backed API integration

`backend/src/test/integration/discovery.integration.test.ts` was run with the read-only test URL set from the repository `.env` and the write-test URL explicitly empty. Its guard confirmed `project_atlas_1000_verify`; the suite connects directly to that database, exercises discovery endpoints, and asserts a before/after fingerprint.

Coverage included listing, all-company pagination, search, sorting, input validation, filters, profile relationships, industry/subcategory reads, filter options, and anonymous admin-route handling. Result: **50 passed, 0 failed**.

This verifies the backend REST/API-to-PostgreSQL read path. It does not freshly verify authenticated write routes or real administrator login.

## 5. Research and evidence coverage

The current `db:import --verify-only` run compared the importer-mapped research exports with PostgreSQL and ran integrity checks. Result: **36/36 passed**. The implementation path was inspected: verify-only runs comparison, `SELECT` integrity checks, and summary reads; it does not enter the import transaction or issue writes.

Persisted normalized information includes company identity/details, industries/subcategories, business types, locations, contacts, products/services, research sources, company-source evidence, field-level evidence, verification history, admin-owned drafts, login-rate-limit state, and CSV synchronization state.

Current counts for supplemental research workflow files outside the normalized application schema:

| File | Current records | Database status |
|---|---:|---|
| `research/companies/research-candidates.json` | 1,000 candidates / 1,000 unique slugs | Research input; not the live API data source |
| `research/expansion/collected_evidence.jsonl` | 1,000 | Raw collection snapshots; no equivalent raw-page table |
| `research/sources/source_url_http_audit.csv` | 3,618 | Supplemental HTTP audit status/final-URL metadata; not an importer table |
| `research/expansion/leads_not_accepted.csv` | 1,817 | Research lead disposition, not an application entity |
| `research/expansion/duplicate_findings.csv` | 29 | Research duplicate findings/decisions, not a normalized review table |
| `research/expansion/existing_company_corrections.csv` | 65 | Research correction ledger; no field-change audit entity |

The earlier [Task 01 inventory](PHASE_03_TASK_01_POSTGRESQL_DATA_INVENTORY_REPORT.md) provides detailed historical mappings for these supplemental datasets, including candidate/source URL reconciliation. Those non-importer mappings were not re-audited field-by-field here. The current importer contract itself did reconcile successfully.

**Safe reconciliation plan (not executed):**

1. Keep the importer-mapped tables and exports as currently verified; do not re-import to “repair” data.
2. Decide whether raw collection snapshots, HTTP-check history, lead dispositions, duplicate review decisions, or correction history are required as durable application features.
3. If approved, design additive normalized tables with stable company/source references, provenance, timestamps, and uniqueness rules; preserve the original source files and map unresolved/orphaned keys explicitly.
4. Review the migration and mapping on an approved synthetic-only disposable database, compare record counts/keys/content, and obtain separate approval before any write to the primary database.

## 6. Backup and restore readiness

- A local custom-format dump exists at `~/.project-atlas/project_atlas_1000_verify_before_013_2026-12-21.dump`, size 2,242,995 bytes, owner-only permissions.
- Its stored SHA-256 checksum check passed during this task.
- `pg_restore --list` completed successfully during this task.
- The dump is explicitly a **pre-migration-013** backup. No post-013 dump was found in the inspected backup directory.
- The [Section E migration report](PHASE_03_SECTION_E_MIGRATION_013_EXECUTION_REPORT.md) records a previous full restore into a temporary database with exit code 0 and matching fingerprints. That is historical evidence, not a restore performed during this task.
- No restore was attempted now because doing so requires a separate database, which this task forbids creating. Therefore a fresh restore of a current post-013 backup remains unverified.

The existing operations guide documents protected custom-format backup and isolated restore commands. Preserve the current backup; do not restore it over the primary database. If a current-schema restore test is required, obtain explicit approval to create a synthetic-only disposable database and apply/review the needed schema there.

## 7. Automated tests and build results

| Command/check | Fresh result |
|---|---|
| `ATLAS_IT_READ_DATABASE_URL= ATLAS_IT_WRITE_DATABASE_URL= npm test --workspace backend` | **PASS** — 4 test files passed, 4 integration files skipped; 47 passed, 94 skipped, 0 failed |
| `npm test --workspace frontend` | **PASS** — 4 test files, 63 passed, 0 failed |
| Guarded `npm test --workspace backend -- src/test/integration/discovery.integration.test.ts` | **PASS** — 50 passed, 0 failed; read-only target guard and fingerprints passed |
| `npm run db:import --workspace backend -- --database project_atlas_1000_verify --verify-only` | **PASS** — 36/36 checks; no writes |
| `npm run typecheck` | **PASS** — backend and frontend |
| `npm run build` | **PASS** — backend TypeScript build and frontend production build |

Vite reported production assets of 0.57 kB HTML (0.34 kB gzip), 45.41 kB CSS (10.07 kB gzip), and 441.51 kB JavaScript (127.28 kB gzip).

Database-writing admin integration tests were not run. Those tests create temporary admin rows and write drafts, companies, evidence, verification, sync state, and temporary CSV data. `project_atlas_1000_api_test` is production-derived and is not an acceptable synthetic test target.

## 8. Performance evidence

No new benchmark was run as part of this verification. The existing [testing and performance report](PHASE_03_FINAL_TESTING_AND_PERFORMANCE_REPORT.md) records a prior warm local benchmark of nine endpoint series (20 sequential samples each), two read-only query plans, and the method/results. Those are historical observations, not fresh measurements from this task. No performance target was provided; cold-start, concurrency/load, production-scale database, and browser-render performance remain unverified.

## 9. Nine Phase 03 deliverables

| # | Deliverable | Status | Evidence and remaining gap |
|---:|---|---|---|
| 1 | Fully integrated PostgreSQL database | **Partially Complete** | Current read-only connection, integrity, import-parity, live API and proxy checks, and database-backed discovery tests passed. Historical Section E evidence covers isolated writes; no current primary write test or fresh post-013 restore was permitted. |
| 2 | Functional company listing interface | **Complete** | Existing F1 browser evidence, 63 current frontend tests, successful production build, and fresh live API/Vite checks. A post-fix manual browser regression remains desirable but does not block the listing/search UI evidence. |
| 3 | Working search and filtering system | **Complete** | Fresh 50-test database-backed suite covers search, filters, sorting, pagination and result consistency; live search/filter requests returned 200. No production-scale performance claim is made. |
| 4 | Individual company profile pages | **Complete** | Fresh live profile request returned 200; database-backed integration suite checks profile and related records; existing F1 browser evidence covers navigation. |
| 5 | Complete backend API integration | **Partially Complete** | Public database-backed read routes were freshly exercised. Authenticated write routes and all 37 documented method/path combinations were not freshly invoked in this task. |
| 6 | Functional authentication and permissions | **Partially Complete** | Prior Section D/unit evidence and current anonymous-route test coverage exist. No real admin login or fresh database-writing auth/rate-limit integration was performed. |
| 7 | Data validation and management functionality | **Partially Complete** | Current import parity and read-only checks pass; prior Section E/F1 evidence supports implementation. Create/edit/archive/restore, draft write/resume across login, and CSV retry lifecycle are not freshly verified here. |
| 8 | Testing and performance report | **Partially Complete** | The report includes prior measured performance and current test results. No fresh latency benchmark, production-scale run, or browser performance audit was done. |
| 9 | Updated technical documentation | **Complete** | Database operations/design and Phase 03 reports now include this verified snapshot and clearly distinguish current results from historical evidence. |

## 10. Remaining approvals and execution sequence

No approval was needed for the read-only database checks, guarded read-only discovery suite, verify-only import check, GET requests, unit tests, frontend tests, typechecks, or builds performed here.

Before further write/restore verification, obtain explicit approval for:

1. Creating one named **synthetic-only disposable database**; applying reviewed migrations to that new database only.
2. Generating synthetic taxonomy/company fixtures and the temporary admin row required by the existing write tests.
3. Using a separate temporary research root populated only with synthetic CSV rows; running the selected admin create/edit/archive/restore/draft/CSV-sync retry tests and confirming pre/post fingerprints.
4. Restoring a backup only into that disposable database, never into `project_atlas_1000_verify`.
5. Any later disposable-database cleanup/drop as a separate approval.

Recommended order: approve and prepare an isolated synthetic target; verify its identity and research-root isolation; run the selected database-write suite and focused Antigravity admin workflows; verify cleanup and fingerprints; then run the remaining post-fix browser/accessibility and performance checks. Do not copy production-derived company data into the test target.

## 11. Final safety status

- Primary database identity confirmed: `project_atlas_1000_verify`.
- 1,001 company rows remain present; their ordered ID digest matches the pre-013 baseline.
- All 18 public base-table row counts and content fingerprints matched before and after the current safe tests.
- No database writes, migrations, account creation, CSV synchronization, restore, or company-record changes were initiated.
- No dependencies or application source were changed. No commit, push, or deployment occurred.
- Phase 03 is **not fully complete**; Deliverables 1 and 5–8 retain the limitations listed above.

## 12. Current synthetic lifecycle and browser verification addendum — 2026-12-21

This addendum supersedes earlier statements in this report that write integration tests were not run. It records the later controlled test run. The primary database remained the application source of truth; only the separately named synthetic database received writes.

### Primary PostgreSQL status

A fresh `BEGIN READ ONLY` check confirmed:

| Item | Result |
|---|---|
| `.env` target | `project_atlas_1000_verify` at `localhost:5432` |
| PostgreSQL | 17.12 (Homebrew) |
| Public base tables | 18 |
| Migrations | 001–013, all recorded |
| Companies | 1,001 total; 1,001 active; 0 archived |
| Verification status | 967 partially verified; 34 verified |

The primary connection was checked before synthetic setup and after all test runs. The guarded discovery suite also compared every tracked table fingerprint before/after and passed. No primary migration, test fixture, admin account, company, draft, CSV sync, archive, or restore write occurred. Browser discovery and latency checks were GET-only.

### Synthetic-only database and safeguards

The explicitly authorized local target was `project_atlas_synthetic_20261221_f7653b14`. Before running migrations it was confirmed absent, local PostgreSQL 17.12 was confirmed on port 5432, and the role's database-creation privilege was checked. The target was created empty and then migrated only via a process-local `DATABASE_URL` override; root `.env` was not changed.

The target has the same 18-table schema and migration history 001–013. The write-test guard now requires both `ATLAS_IT_WRITE_DATABASE_NAME=project_atlas_synthetic_*` and a local PostgreSQL URL, checks `current_database()`, and refuses pre-existing company, admin, evidence, draft, CSV-sync, rate-limit, or non-synthetic taxonomy rows. Test CSVs were built under a temporary root with headers only; repository research rows were not copied into test fixtures.

After test teardown and fingerprint verification, the retained database contained two synthetic industries and four synthetic subcategories; company, admin, draft, source/evidence, sync, and rate-limit tables were empty. The database is intentionally retained under the user's no-database-deletion requirement. It must not be used as the application's primary target.

### Fresh automated verification

| Command/check | Result |
|---|---|
| `npm test --workspace backend` with read URL set to the primary and write URL/name set to the synthetic target | **PASS** — 8 files, 141 passed, 0 failed, 0 skipped |
| Backend integration breakdown | 50 read-only discovery tests; 38 admin auth/company/draft/evidence/archive/restore/CSV-sync tests; 4 shared rate-limit tests; 2 timeout tests |
| Frontend | `npm --prefix frontend test`: **PASS**, 4 files, 63 passed |
| Backend/frontend TypeScript checks | **PASS** |
| Backend TypeScript build | **PASS** |
| Frontend production build | **PASS** — HTML 0.57 kB; CSS 45.41 kB (10.07 kB gzip); JavaScript 441.51 kB (127.28 kB gzip) |
| `git diff --check` | **PASS** |

The synthetic admin tests created temporary administrator rows only in the synthetic database and removed their run-scoped rows afterward. They verified login/error/rate-limit behavior, tokens and protected routes, draft persistence after a separate API-process restart, create and duplicate prevention, editing and evidence/source relationships, archive/read-only inspection/restore safeguards, and CSV synchronization failure/retry/recovery. The test suite's cleanup fingerprint matched its pre-test snapshot.

### Manual browser checks

Using the already-running local application, without starting or restarting services:

- The public landing page and company directory loaded.
- The directory reported 1,001 companies.
- Searching for a known record returned one result; its public profile and source/evidence sections loaded.
- Following the profile's `Digital Payments` link applied a subcategory filter and returned 9 companies.
- Clearing filters returned to the full 1,001-company listing; selecting Next advanced to results 21–40.
- Opening `/account` while signed out routed to the sign-in page rather than displaying the dashboard.

No administrator credentials were entered. Post-fix authenticated UI writes, a real-account login, mobile viewport resizing, screen-reader/contrast review, and live browser CSV retry remain unverified in this session. Automated frontend tests cover safe `/account` and onboarding return paths, unsafe redirects, protected routes, duplicate acknowledgement, and field IDs/names/labels.

### Fresh warm API and PostgreSQL measurements

The local API was already running. One unmeasured warm-up followed by 20 sequential GET samples per endpoint was performed with request bodies consumed and a 10-second per-request timeout. No concurrency or writes were used. All 180 measured requests returned HTTP 200.

| Endpoint | Samples | Average (ms) | Median (ms) | p95 (ms) |
|---|---:|---:|---:|---:|
| Health | 20 | 3.65 | 2.81 | 6.71 |
| Readiness | 20 | 1.96 | 2.00 | 2.73 |
| Company list, page 1 | 20 | 15.95 | 13.63 | 27.41 |
| Search, `q=Stripe` | 20 | 13.73 | 12.91 | 17.30 |
| Subcategory filter | 20 | 29.15 | 29.11 | 31.02 |
| Pagination, page 20 | 20 | 54.98 | 53.74 | 57.64 |
| Company profile | 20 | 5.22 | 5.13 | 7.53 |
| Industries | 20 | 19.92 | 19.47 | 21.91 |
| Filter options | 20 | 31.38 | 30.41 | 33.85 |

Read-only `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` measurements inside a `READ ONLY` transaction were: active-list count 1.920 ms; active search-count query 5.814 ms; page-20 ID selection 6.529 ms. All buffers were shared hits in these samples. These are local observations on 1,001 companies, not SLO results; cold start, concurrency, larger data, and browser rendering were not measured.

### Backup and restore boundary

The existing custom-format backup's `pg_restore --list` command passed again. That backup predates migration 013. No full restore was performed in this addendum: a fresh primary-data restore would require creating and retaining another database containing a copy of the 1,001 primary companies. This verification does not authorize that additional data-bearing target; a current-schema backup/restore rehearsal remains pending separate approval. Historical Section E restore evidence remains historical.

### Updated deliverable status

| Deliverable | Current status | Basis |
|---|---|---|
| 1. PostgreSQL integration | **Partially Complete** | Primary database and read path verified; synthetic writes verified; fresh current-schema backup restore remains unverified. |
| 2. Company listing | **Complete** | Fresh live browser list and automated frontend suite. |
| 3. Search and filtering | **Complete** | Fresh live browser search/filter/pagination and database-backed integration coverage. |
| 4. Company profiles | **Complete** | Fresh live profile navigation and database-backed tests. |
| 5. Backend API integration | **Complete** | Full backend suite passed against guarded read-only primary and synthetic write target; public frontend/API flow also manually checked. |
| 6. Authentication and permissions | **Partially Complete** | Synthetic login, tokens, rate limits and authorization passed; real-account sign-in was not attempted. |
| 7. Data validation and management | **Complete** | Synthetic create/edit/draft/evidence/archive/restore/CSV retry workflows passed with cleanup fingerprints; frontend behavior has automated tests. |
| 8. Testing and performance report | **Partially Complete** | Fresh tests and low-volume measurements recorded; live authenticated browser, mobile/accessibility, cold/load and SLO verification remain open. |
| 9. Technical documentation | **Complete** | Operations, environment, API, and Phase 03 reports updated with verified current evidence and limitations. |

## 13. Final root-cause and backup/restore verification — 2026-12-21

This section supersedes earlier statements in this report that a fresh current-schema restore had not been performed. The authoritative sign-off is [PHASE_03_FINAL_COMPLETION_AND_SIGNOFF_REPORT.md](PHASE_03_FINAL_COMPLETION_AND_SIGNOFF_REPORT.md).

### Primary write-path investigation

- The root `.env` still resolves to `project_atlas_1000_verify`; the connected PostgreSQL instance is 17.12 and the role is the local database owner.
- The database has 13 recorded migrations, through `013_company_archive.sql`; no primary migration was executed during this run.
- The application role has schema `USAGE`/`CREATE`, `SELECT` on all 18 public base tables, and `INSERT`/`UPDATE`/`DELETE` on all 18. There is no database-grant or migration-state blocker.
- The fresh baseline contained 1,001 active companies, zero archived companies, one active administrator, and one saved admin draft. Before any primary write, all 18 table counts/content hashes and the ordered company-ID digest (`b4d2a68742507888cf14222f2eee5f4e`) were captured.
- The only active administrator's password was not supplied, and the task forbids creating/resetting that account. The local computer-use service was blocked by the sandbox at `/Users/nitishkumar/Library/Caches/com.github.computeruse.service/platform-v1`; the user indicated browser access would not be enabled. No password/token was requested or exposed.
- The company-create endpoint clears the authenticated administrator's saved draft after a successful create. The user approved a snapshot/restore procedure, but without an authenticated session it was not invoked. The original draft remains untouched.

**Root cause of the primary API-write verification gap:** not PostgreSQL connectivity, privileges, missing migrations, or the tested synthetic API implementation. It is the unavailable authorized admin browser session, combined with an existing user draft that the create route would clear. No code change or authentication bypass is appropriate. Consequently, no write, archive, restore, or cleanup was attempted against the primary database.

### Current backup and isolated restore

| Step | Exact result |
|---|---|
| Backup command | `pg_dump --format=custom --file=<private temp path> --dbname=project_atlas_1000_verify` — exit 0 |
| Backup | `/var/folders/kq/d8w7gp1d5dn0q7qm6tzkh4pc0000gn/T/project-atlas-primary-20261221-303fe8ed-272a-42d3-9ee1-a22f54b5550b.dump`; 2,246,303 bytes; mode `0600` |
| SHA-256 | `20a3eee4f4d173e6273702996aa10be661721c51d2adc138b71ada3b539744a6` |
| Archive verification | `pg_restore --list` — exit 0; 155 TOC entries; migration table present |
| Restore | Created `project_atlas_restore_verify_20261221_f7653b14` from `template0`, then `pg_restore --exit-on-error --dbname=<restore database> <backup>` — both exit 0; no clean/drop options |
| Restored schema/data | PostgreSQL 17.12; 18 public tables; 13 migrations; 1,001 active companies; zero archived |
| Source vs restore | All 18 table row/content fingerprints, company-ID digest, migration names, PK/FK/unique constraint signature, index signature, and view signature matched. Primary schema has 18 primary keys, 25 foreign keys, 7 unique constraints, zero unvalidated foreign keys/checks, and zero taxonomy-industry mismatches. |
| Retention | Restore database was intentionally left in place. The backup remains in the OS temporary directory, not a durable backup location. |

### Final primary and synthetic state

A final read-only repeat check matched every primary table count/hash and migration name against the captured baseline. It again reported 1,001 active companies, zero archived, and the same ordered ID digest. The synthetic database `project_atlas_synthetic_20261221_f7653b14` returned to its pre-test fixture state: two synthetic industries and four subcategories; zero companies, admins, drafts, sources/evidence, verifications, CSV-sync rows, or rate-limit rows. The synthetic benchmark's test-only research root was removed after exact cleanup.

The original database has not yet been proven through an authenticated application write lifecycle. Do not mark the overall Phase 03 completion criteria satisfied until that authorized live verification and authenticated browser regression are possible.