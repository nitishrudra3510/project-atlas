# Project Atlas — Phase 03 Final Testing and Performance Report

Date: 2026-12-22

> **Latest execution update:** Section 16 supersedes the earlier test totals in section 15 for this continuation. Backend synthetic-only suite: 94 passed, 50 skipped; frontend: 64 passed. Both typechecks and builds passed. Playwright Chromium launch was blocked before page creation, so zero E2E test bodies ran. The authenticated primary API lifecycle in section 15 is historical, was not repeated, and no primary connection or write occurred in this continuation.

## 1. Executive summary

**VERIFIED:** The current synthetic-only backend suite passed 94 tests (50 primary-read discovery tests skipped), the frontend suite passed 64 tests, and both typechecks and production builds passed. An earlier authenticated API lifecycle used uniquely marked temporary rows in the primary database; exact cleanup and read-only before/after comparison confirmed the 1,001 approved company records, all table fingerprints, original admin, and saved draft were preserved. That lifecycle was not repeated in this continuation.

**PARTIAL:** Chromium 161.0.8219.4 startup was denied by the session sandbox before page creation. Zero Playwright test bodies executed; no authenticated browser QA is claimed.

**PARTIAL:** Existing warm local API latency and read-only PostgreSQL query-plan measurements remain the available performance evidence. No agreed performance target exists, so they are observations, not a pass against a service-level objective. Cold-start, concurrent-load, browser rendering, and production-scale measurements remain unverified.

## 2. System and test environment

| Item | Observed |
|---|---|
| Repository | `main`, tracking `origin/main`; extensive pre-existing modified and untracked work was present and preserved |
| OS | macOS |
| Node.js / npm | `v26.15.0` / `11.21.3` |
| PostgreSQL | `17.12 (Homebrew)` |
| Database | `project_atlas_1000_verify`; 1,001 companies; migrations 001–013 recorded |
| Services | Existing local API on port 3001 and frontend on port 5173 responded; neither was started or restarted for this task |
| Test configuration | Backend Vitest; frontend Vitest with jsdom and Testing Library |
| Data protection | Current database writes were limited to uniquely marked temporary QA rows and a temporary QA admin; exact cleanup and pre/post integrity checks passed |

No dependency was installed during final verification. Commands and requests did not print database URLs, passwords, tokens, administrator identifiers, or company records.

## 3. Existing automated test evidence

These are prior results, reused as historical evidence rather than claimed as current runs:

- The [Section E migration report](PHASE_03_SECTION_E_MIGRATION_013_EXECUTION_REPORT.md) records 141 backend tests passing with the read suite against a 013 copy and write tests against `project_atlas_1000_api_test`, plus a read-only import verification of 36/36 checks. Its admin integration suite used temporary test accounts on the disposable database.
- The [Section D authentication report](PHASE_03_SECTION_D_AUTHENTICATION_COMPLETION_REPORT.md) records authentication, permission, and integration tests on a disposable database. Real administrator sign-in was not verified.
- The [Section F1 defect report](PHASE_03_SECTION_F1_DEFECT_RESOLUTION_REPORT.md) records 63 frontend tests passing after the browser-QA fixes.
- The [Section F1 browser report](PHASE_03_SECTION_F1_BROWSER_QA_REPORT.md) records read-only public and administrator browser checks completed before the F1 fixes.

## 4. Backend testing results

### Executed in this task

Executed as the backend portion of the root workspace command:

```sh
ATLAS_IT_READ_DATABASE_URL= ATLAS_IT_WRITE_DATABASE_URL= npm test
```

Result: **PASS**, exit code 0 — 4 test files passed, 4 integration files skipped; **47 passed, 94 skipped, 0 failed**. The four skipped files are database integration suites. Empty URL values prevented their `beforeAll` setup, test administrators, and test-record writes from running.

The passing unit/API tests cover route construction and access guards, authentication helpers, request validation, structured errors, health/readiness responses with mocked queries, importer behavior, and CSV synchronization behavior with isolated fixtures.

### Coverage boundaries

- The current API reference inventories **37 registered method/path combinations** and cross-checks their implementation/documentation coverage. This is source-level coverage, not a claim that all 37 routes were invoked in this task.
- Read-only API smoke checks and latency samples exercised health, readiness, company listing, search, combined filters/sorting, pagination, a company profile, industries, and filters.
- Authenticated write routes, live login, and error responses from real database writes were not exercised in this task.
- Database-backed integration tests were not run because they require writes and create temporary administrators, contrary to this task's restrictions.

## 5. Frontend testing results

| Check | Command | Result |
|---|---|---|
| Full automated suite | `npm test --workspace frontend` (through root `npm test`) | **PASS** — 4 files, 63 tests passed |
| TypeScript | `npm run typecheck --workspace frontend` (through root `npm run typecheck`) | **PASS** |
| Production build | `npm run build --workspace frontend` (through root `npm run build`) | **PASS** |

Existing browser and component evidence covers discovery, URL-backed search/filter/sort/pagination, profile navigation, login redirects, protected routes, wizard duplicate acknowledgement, archived duplicate display, and read-only archived inspection. The current frontend tests use mocked API responses; they do not prove live administrator write flows.

Responsive behavior was visually checked in the prior Antigravity report at desktop, tablet (`820x1024`), and mobile (`390x844`) sizes. A screen-reader, contrast, and 400% zoom audit remains open (TST-4).

## 6. Integration and database results

### Current read-only checks

- `GET /api/health/ready` returned `200` with database connected and migrations current.
- `GET /api/companies?page=1&page_size=1` returned `200`, `pagination.total = 1001`.
- A profile request for a listed company returned `200`.
- Read-only error/authorization checks returned the expected `400 VALIDATION_ERROR` for an invalid page size, `404 COMPANY_NOT_FOUND` for a nonexistent UUID, and `401 UNAUTHORIZED` for `GET /api/auth/me` and `GET /api/admin/companies` without a token.
- The direct database company count was also 1,001.
- `GET /api/health`, `GET /api/health/ready`, and the frontend `/` returned HTTP 200.

### Database preservation

The opening and ending checks used `BEGIN READ ONLY` against `project_atlas_1000_verify`; both reported PostgreSQL 17.12, 1,001 companies, zero archived companies, and the same 13 migration names. Row counts and content fingerprints matched for all 17 checked tables: companies, industries, subcategories, classifications, profiles, business types, locations, offerings, contacts, sources, source evidence, field evidence, verification history, administrators, drafts, CSV-sync state, and login-rate-limit buckets.

No migration, importer, admin account command, database write, CSV sync, archive, or restore was run. The existing primary database remained at 1,001 companies.

### Prior database-backed integration evidence

The Section E migration report documents the 141-test integration run on isolated targets and the 36/36 read-only import verification. Those results are useful but were **not rerun** here. No claim is made that create/edit/archive/restore UI workflows were freshly tested during this task.

## 7. Browser QA results

### Existing browser evidence

The independent [Antigravity F1 browser report](PHASE_03_SECTION_F1_BROWSER_QA_REPORT.md) records read-only checks of:

- Company listing, search, combined filters, sorting, pagination, profiles, industry navigation, empty/error routes, and responsive layouts.
- Signed-out redirects and no anonymous `/api/admin/*` calls.
- Admin dashboard, account page, admin list/profile tabs, and archive-dialog safeguards without submitting changes.
- No unexpected page-console errors during those checks.

That report predates the F1 fixes and includes the defects subsequently corrected. The [F1 resolution report](PHASE_03_SECTION_F1_DEFECT_RESOLUTION_REPORT.md) records the current fixes and synthetic-fixture tests.

### This task

- **Manually confirmed in a browser during this session:** none.
- **Automated during this session:** frontend component/unit tests; no browser automation.
- **Live HTTP checks during this session:** read-only API responses and latency requests only.
- **Still pending:** a live browser pass of the F1 fixes, real-account login, company create/edit, draft persistence, archive/restore, CSV-sync retry, and broader accessibility checks.

## 8. Performance measurements

### API latency

**Method:** Existing local API at `http://localhost:3001/api`; one warm-up request followed by 20 sequential timed HTTP GET samples per endpoint. Response bodies were discarded after completion. Percentile uses nearest-rank p95. No concurrent requests or writes were issued. The API was already running, so these are warm-process measurements, not cold-start measurements.

Run began at `2026-12-21T10:04:54Z`. All 180 timed requests returned HTTP 200.

| Endpoint | Samples | Average (ms) | Median (ms) | p95 (ms) | Max (ms) |
|---|---:|---:|---:|---:|---:|
| Health | 20 | 2.59 | 1.97 | 4.55 | 6.26 |
| Readiness | 20 | 3.32 | 2.15 | 8.71 | 12.01 |
| Company list, page 1, size 20 | 20 | 14.17 | 12.67 | 18.56 | 23.80 |
| Search, `q=Stripe` | 20 | 12.15 | 12.17 | 13.57 | 14.07 |
| Combined country, business type, verification filter and name sort | 20 | 5.89 | 5.53 | 6.49 | 12.31 |
| Pagination, page 20, size 20 | 20 | 52.36 | 52.15 | 55.92 | 56.23 |
| Company profile | 20 | 4.57 | 4.01 | 7.47 | 7.73 |
| Industries | 20 | 19.28 | 18.90 | 21.23 | 21.54 |
| Filters | 20 | 28.22 | 28.01 | 29.87 | 30.65 |

These results describe one warm local session and one 1,001-company dataset. No agreed latency SLO or production workload was supplied; they do not establish that the service meets a performance target.

### PostgreSQL query plans

Two representative application read queries were run once each with `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)` inside a read-only transaction:

| Query | Planning time | Execution time | Observed plan |
|---|---:|---:|---|
| Active company-list count | 21.958 ms | 2.898 ms | Used `companies_active_idx`; the plan estimated 5 active rows and observed 1,001 |
| Active company search count (`%Stripe%`) | 33.382 ms | 20.964 ms | Used the active-company index, scanned 1,001 companies, and sequentially scanned 1,098 offerings for the text-search subquery |

All reported buffers were shared hits in this run. The estimate discrepancy and scans are observations, not diagnosed defects; at this dataset size the measured execution was short, but larger datasets require a representative benchmark before choosing indexes or declaring scalability.

### Frontend production assets

`npm run build` completed successfully. Vite reported:

| Asset | Raw size | Gzip size |
|---|---:|---:|
| `index.html` | 0.57 kB | 0.34 kB |
| CSS bundle | 45.41 kB | 10.07 kB |
| JavaScript bundle | 441.51 kB | 127.28 kB |

No browser navigation timing, rendering, layout-shift, or Lighthouse result was collected. The browser report provides responsive visual QA, not frontend performance timings.

## 9. Failed, blocked, and unverified checks

- **Blocked by explicit safety restriction:** database-writing integration suites, including tests that create temporary admin accounts and mutate test records. They were skipped deliberately.
- **Not run:** a real administrator login or any current live create/edit/archive/restore flow.
- **Not measured:** cold-start latency, concurrent/load behavior, production-scale data, browser rendering timings, and production deployment performance.
- **Initial benchmark harness attempt:** it reused one timeout signal across all requests, which expired before the sample sequence completed. This was a harness error, not an API failure. The corrected per-request-timeout run completed all 20 samples for each of the nine endpoints with HTTP 200.
- **No agreed thresholds:** no performance pass/fail target was provided; measurements are reported without an “acceptable” conclusion.

## 10. Known limitations and outstanding risks

See the [known limitations register](docs/KNOWN_LIMITATIONS_AND_ISSUES.md). Remaining relevant items include:

- Real administrator sign-in has not been observed on the primary database (TST-1).
- Admin create/edit and CSV-sync retry have not been manually verified in a browser (TST-2, TST-5).
- Several frontend flows still lack component tests (TST-3).
- Screen-reader, contrast, and zoom accessibility checks remain outstanding (TST-4).
- CSV publication replaces files sequentially rather than atomically; shared storage and recovery need operational controls.
- Production TLS/proxy configuration and production deployment behavior remain unverified.
- Performance results are local and small-dataset only; there is no approved latency baseline.

## 11. Final verification status

| Command/check | Result |
|---|---|
| `ATLAS_IT_READ_DATABASE_URL= ATLAS_IT_WRITE_DATABASE_URL= npm test` | **PASS** — backend 47 passed / 94 skipped; frontend 63 passed; 0 failures |
| `npm run typecheck` | **PASS** — backend and frontend |
| `npm run build` | **PASS** — backend and frontend |
| `cd research/scripts && python3 -m unittest test_company_export_preservation test_research_http_audit test_spreadsheet_safe_export` | **PASS** — 6 tests |
| Local API read-only latency run | **PASS** — 180/180 timed GETs HTTP 200 |
| Live API validation/auth error responses | **PASS** — 400, 404, 401, 401 with expected error codes |
| Read-only PostgreSQL EXPLAIN run | **PASS** — two read queries completed; no writes |
| Opening/ending database fingerprints | **PASS** — all 17 checked table counts and fingerprints matched |
| Internal Markdown links and anchors | **PASS** — 302 links checked across 59 Markdown files |
| `git diff --check` | **PASS** |

This report does not mark Phase 03 Section F complete. Controlled write workflows, browser verification of the F1 fixes, performance characterization beyond the local sample, and final regression QA remain outstanding.

## 12. Later PostgreSQL verification addendum — 2026-12-21

This addendum records fresh checks performed after the report sections above were written. It supersedes earlier table-count and “current test” statements only where they conflict with the more recent snapshot; prior API performance samples remain historical and were not repeated.

- Database connection: read-only query confirmed `project_atlas_1000_verify`, PostgreSQL 17.12, schema `public`, and migrations 001–013.
- Current catalog: 18 public base tables (17 application tables plus `atlas_migrations`) and the `company_profile_documentation` view. `project_atlas_1000_verify` contains 1,001 companies and zero archived companies.
- Backend non-database suite: **47 passed, 94 database integration tests skipped, 0 failed**.
- Frontend suite: **63 passed, 0 failed**.
- Guarded read-only discovery integration suite against `project_atlas_1000_verify`: **50 passed, 0 failed**; its pre/post table fingerprints matched.
- Research import verification with `--verify-only`: **36/36 checks passed**; no import mode was run.
- Typechecks and production builds: **passed**. Current Vite assets were 0.57 kB HTML, 45.41 kB CSS (10.07 kB gzip), and 441.51 kB JavaScript (127.28 kB gzip).
- Fresh GET-only checks against the already-running API and Vite proxy returned HTTP 200 for readiness, listing (total 1,001), a profile, search, filters, industries, the frontend shell, and the proxied readiness route.
- Counts and content fingerprints for all 18 public base tables matched before and after the current safe tests. No database writes, migration, restore, account creation, or CSV synchronization was performed.
- A custom-format pre-013 backup was found; checksum and archive-list checks passed. The prior Section E disposable restore is historical evidence; a fresh restore was not attempted because this task prohibited creating another database.

Exact commands, table counts, integrity checks, research-only files, backup limitations, and current deliverable statuses are in the [PostgreSQL integration and final verification report](PHASE_03_POSTGRESQL_INTEGRATION_AND_FINAL_VERIFICATION_REPORT.md).

## 13. Current synthetic lifecycle, browser, and performance verification — 2026-12-21

This later addendum supersedes conflicting statements above that database-writing integration tests were skipped and that no browser checks were manually confirmed. It does not change historical evidence dates. Primary-database actions remained read-only.

### Environment and database safety

- The application configuration still targets local `project_atlas_1000_verify` on PostgreSQL 17.12 at `localhost:5432`. The current primary snapshot contains 18 public base tables, migrations 001–013, and 1,001 active companies (967 partially verified, 34 verified; none archived).
- All database-writing tests used `project_atlas_synthetic_20261221_f7653b14`, a separate local synthetic-only database. The test guard requires a local URL and `project_atlas_synthetic_*` name, verifies `current_database()`, and rejects existing company/admin/evidence/draft/sync/rate-limit data and non-synthetic taxonomy.
- Only temporary synthetic rows were used. Header-only test CSVs were placed under an isolated temporary research root. After cleanup and fingerprint checks, two synthetic industries and four synthetic subcategories remained; company, admin, draft, source/evidence, sync, and rate-limit tables were empty.
- The primary database was never a write target. The read-only discovery integration suite compared before/after fingerprints and passed. No primary migration, admin account creation, import, company mutation, CSV sync, archive, or restore was performed.

### Current automated test results

| Command/check | Result |
|---|---|
| `npm test --workspace backend` with read URL set to primary and write URL/name set to the synthetic target | **PASS** — 8 files; 141 passed, 0 failed, 0 skipped |
| Backend integration suites | **PASS** — 50 read-only discovery tests; 38 admin auth/company/draft/evidence/archive/restore/CSV-sync tests; 4 rate-limit tests; 2 database-timeout tests |
| `npm --prefix frontend test` | **PASS** — 4 files, 63 passed, 0 failed |
| Root `npm run typecheck` | **PASS** — backend and frontend |
| Root `npm run build` | **PASS** — backend and frontend |
| `git diff --check` | **PASS** |
| Post-update Markdown links | **PASS** — 34 local links and heading fragments checked across 7 updated/relevant documents |

The admin integration suite used temporary accounts only in the synthetic database. It covered token and protected-route behavior, login errors and rate limiting, draft save/retrieval after API-process restart/resume/discard, create validation and duplicate prevention, editing and evidence/source relationships, archive inspection and restore safeguards, and CSV synchronization failure/retry/recovery. Run-scoped test data was cleaned and its final fingerprint matched the pre-test state.

Frontend tests additionally covered redirect safety, protected navigation, duplicate warning/acknowledgement, archived duplicate indication, and accessible wizard form identifiers/labels. This is automated component evidence, not an authenticated browser session.

### Manually confirmed browser behavior

The local frontend and API were already running; neither was started or restarted. Public checks were read-only:

- Landing page and directory rendered; directory total was 1,001.
- A known-company search returned one result and its profile/source/evidence view loaded.
- The `Digital Payments` subcategory link applied a filter and returned 9 results.
- Clearing the filter restored 1,001 results; pagination moved to results 21–40.
- Opening `/account` while signed out routed to sign-in.

No real credentials were used. Authenticated admin workflows, mobile viewport resizing, screen-reader/contrast review, and live browser CSV retry remain pending.

### Fresh warm API observations

One warm-up was followed by 20 sequential samples per endpoint, with a 10-second per-request timeout. No concurrency or writes were used. All 180 timed GETs returned HTTP 200; p95 uses nearest-rank.

| Endpoint | Samples | Average (ms) | Median (ms) | p95 (ms) |
|---|---:|---:|---:|---:|
| Health | 20 | 3.65 | 2.81 | 6.71 |
| Readiness | 20 | 1.96 | 2.00 | 2.73 |
| Company list | 20 | 15.95 | 13.63 | 27.41 |
| Search (`q=Stripe`) | 20 | 13.73 | 12.91 | 17.30 |
| Subcategory filter | 20 | 29.15 | 29.11 | 31.02 |
| Page 20 | 20 | 54.98 | 53.74 | 57.64 |
| Company profile | 20 | 5.22 | 5.13 | 7.53 |
| Industries | 20 | 19.92 | 19.47 | 21.91 |
| Filter options | 20 | 31.38 | 30.41 | 33.85 |

Fresh read-only `EXPLAIN ANALYZE` execution times in a `READ ONLY` transaction were 1.920 ms for active-list count, 5.814 ms for active search count, and 6.529 ms for page-20 selection. These single-run local timings and the 1,001-company dataset do not establish an SLO or production-scale performance.

The production bundle remains HTML 0.57 kB, CSS 45.41 kB (10.07 kB gzip), and JavaScript 441.51 kB (127.28 kB gzip). Cold-start, concurrent-load, browser-render, and large-dataset benchmarks remain unmeasured.

### Backup boundary and remaining checks

The existing custom-format backup's archive listing passed again; the backup predates migration 013. No full restore was attempted because it requires creating and retaining a separate database copy containing primary company data. A fresh current-schema restore requires separate approval. Historical Section E restore evidence is not presented as a fresh result.

Remaining QA gaps: real-account sign-in; authenticated browser create/edit/draft/archive/restore and CSV retry; mobile and manual accessibility checks; cold/load/browser-performance work; and a current-schema restore rehearsal. No performance threshold has been defined.

Final post-documentation read-only database check again confirmed the primary database at 1,001 companies, zero archived, 13 migrations, and 18 public tables. The retained synthetic database had two industries and four subcategories; all company, admin, draft, source/evidence, sync, and rate-limit tables were empty.

## 14. Final root-cause, restore, and fresh performance update — 2026-12-21

This update supersedes the prior statement that a current-schema backup restore had not been completed. The authoritative sign-off is [PHASE_03_FINAL_COMPLETION_AND_SIGNOFF_REPORT.md](PHASE_03_FINAL_COMPLETION_AND_SIGNOFF_REPORT.md).

### Regression results

- Fresh backend run: `npm test --workspace backend` with `ATLAS_IT_READ_DATABASE_URL` pointed at the primary and write URL/name restricted to the existing synthetic target — **8 files, 141 passed, 0 failed, 0 skipped**.
- The 50 discovery integration tests used the primary only in read-only transactions; the write/auth/admin/draft/evidence/archive/restore/CSV-sync/rate-limit/timeout tests used `project_atlas_synthetic_20261221_f7653b14`.
- The prior **63/63 frontend tests**, TypeScript checks, and production builds remain the latest frontend evidence; no frontend or application-runtime source was changed in this final verification turn, so they were not redundantly rerun.
- Fresh public API checks and measurements used only GET requests against the existing API. All 220 measured requests (11 endpoints × 20) returned HTTP 200 after one warm-up per endpoint.
- Authenticated synthetic admin API benchmark below exercised the actual Express routes and PostgreSQL services. It is not a browser test.

### Primary read API benchmark

Method: 20 sequential samples per endpoint, one warm-up, 10-second per-request timeout, response bodies consumed, no concurrency or writes. Existing local API; primary dataset contained 1,001 companies. Percentile is nearest-rank p95.

| Endpoint | n | Average ms | Median ms | p95 ms | Statuses |
|---|---:|---:|---:|---:|---|
| Health | 20 | 2.51 | 2.07 | 4.92 | 200 × 20 |
| Readiness | 20 | 4.12 | 1.92 | 6.15 | 200 × 20 |
| Company list | 20 | 45.34 | 17.98 | 90.46 | 200 × 20 |
| Search (`q=Stripe`) | 20 | 19.65 | 16.48 | 30.05 | 200 × 20 |
| Country filter (`US`) | 20 | 62.86 | 60.26 | 74.42 | 200 × 20 |
| Industry filter | 20 | 68.36 | 61.85 | 93.43 | 200 × 20 |
| Subcategory filter | 20 | 54.90 | 54.15 | 60.76 | 200 × 20 |
| Page 20 | 20 | 57.37 | 56.49 | 64.67 | 200 × 20 |
| Company profile | 20 | 8.52 | 6.20 | 8.50 | 200 × 20 |
| Industries | 20 | 33.03 | 20.46 | 50.74 | 200 × 20 |
| Filter options | 20 | 32.95 | 30.18 | 36.40 | 200 × 20 |

These are warm local sequential observations, not production load testing or an SLO result. The list mean is influenced by a high sample relative to its median. No index change was justified by this run.

### Read-only query plans

`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` ran inside `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`; all reported shared reads were zero. Single-run count-query executions were: active list 1.023 ms, search 3.745 ms, country 1.381 ms, industry 2.079 ms, and subcategory 1.587 ms. The page-20 materialized list plan ran in 69.734 ms (2,141 shared hits); a repeat ran in 83.132 ms with default settings and 48.195 ms after a transaction-local `SET LOCAL jit=off`. The profile's main query ran in 0.393 ms using primary-key indexes. The plans used `companies_active_idx`, company/location and company/subcategory indexes, and primary-key lookups; this small dataset supplied no evidence for a new index. The `jit=off` difference is a single-run observation, not a basis for a configuration change.

One initial plan-probe attempt referenced a nonexistent `companies.industry_id`; it failed read-only with a column error. The schema relates companies to industries through `company_subcategories`; corrected plans completed successfully. No database state changed.

### Synthetic authenticated admin API measurements

The existing synthetic DB was preflighted as empty of business/admin rows (two synthetic industries and four subcategories only). A temporary admin signed in through the API; one synthetic company with source/evidence, classification, location, offering, and contact was created. It was retrieved, updated five times, archived/restored three cycles, and checked through the public profile route. Timings include PostgreSQL plus the isolated CSV synchronization and use the exact sample counts below; n=1 values are not statistically meaningful.

| Operation | n | Average ms | Median ms | p95 ms | HTTP |
|---|---:|---:|---:|---:|---:|
| Synthetic admin login | 1 | 126.05 | 126.05 | 126.05 | 200 |
| Protected admin read | 1 | 4.25 | 4.25 | 4.25 | 200 |
| Company create, child records, CSV sync | 1 | 123.66 | 123.66 | 123.66 | 201 |
| Admin profile read | 1 | 6.74 | 6.74 | 6.74 | 200 |
| Company update and CSV sync | 5 | 38.71 | 40.52 | 41.87 | 200 |
| Archive and CSV sync | 3 | 43.21 | 43.56 | 44.85 | 200 |
| Restore and CSV sync | 3 | 49.93 | 52.52 | 54.03 | 200 |

The first benchmark harness had a cleanup-scope error (`hashLoginBucketKey` was not imported). Its cleanup transaction rolled back. Read-only inspection identified exactly one synthetic company, its unique source, and the temporary admin; a separate exact-ID transaction removed only those rows. The synthetic table state then matched the known fixture baseline, and the isolated test research directory was removed. No primary row or file was affected.

### Current backup/restore and remaining blocker

The current-schema backup passed `pg_restore --list` and was restored into the retained `project_atlas_restore_verify_20261221_f7653b14`. All primary table fingerprints and the ordered company-ID digest matched the captured pre-backup snapshot; the restore matches the primary across tables, migrations, constraints, indexes, and views. The backup's exact checksum and restore evidence are recorded in the [PostgreSQL integration report](PHASE_03_POSTGRESQL_INTEGRATION_AND_FINAL_VERIFICATION_REPORT.md).

No live authenticated admin browser session or primary API write was obtained. PostgreSQL connectivity and grants are valid, but the only admin credential was not available; the computer-use tool was denied access to its cache path, and the user did not enable that sandbox access. The primary also has one existing admin draft; company creation would clear it, so it remains untouched. Keyboard/mobile/manual accessibility and live admin browser checks remain unverified.

## 15. Latest regression and data-integrity update — 2026-12-21

This addendum supersedes older statements above that primary database writes were not performed, that 141 backend / 63 frontend tests were the current totals, or that no current browser automation attempt existed.

### Executed API lifecycle and database preservation

An authenticated API lifecycle was exercised against the existing local `project_atlas_1000_verify` database using a temporary QA admin and two uniquely marked temporary companies. It covered login and `/auth/me`, unauthorized access, validation, duplicate prevention, create/update, search/filter/pagination, public and admin profile reads, source/evidence handling, draft version conflicts/preservation/explicit publication, archive/read-only inspection/restore, and CSV synchronization/retry.

The exact temporary records and admin were cleaned. A final read-only comparison matched all primary table fingerprints and company IDs to the pre-test baseline. The database still contains exactly 1,001 approved company records; the original administrator and saved draft are unchanged. No migration, real-company mutation, commit, push, or deployment occurred.

### Current automated results

| Command | Result |
|---|---|
| `npm --prefix backend test` | **PASS** — 8 files; 144 passed, 0 failed |
| `npm --prefix frontend test` | **PASS** — 4 files; 64 passed, 0 failed |
| `npm run typecheck` | **PASS** — backend and frontend |
| `npm run build` | **PASS** — backend and frontend |
| `git diff --check` | **PASS** |
| `npm --prefix frontend run test:e2e -- --list` | **PASS** — three Playwright tests discovered |
| `npm --prefix frontend run test:e2e` | **BLOCKED** — Chromium startup returned `bootstrap_check_in ... Permission denied (1100)`; zero test bodies ran |

The browser suite includes login/protected-navigation/logout, draft/create/duplicate/discovery/edit, and mobile-navigation/keyboard/control-label scenarios. Discovery confirms the tests are registered; it does not verify their browser behavior. The failed launch did not create Playwright fixtures. Previously created synthetic browser fixtures and the temporary credential/fixture files were removed; primary integrity evidence remains separate.

Latest frontend production assets were JavaScript 444.63 kB raw / 128.05 kB gzip and CSS 45.41 kB raw / 10.07 kB gzip. No browser-render benchmark was obtained. Existing API/query-plan timings elsewhere in this report were not rerun and remain low-volume local observations without an agreed SLO.

**Current verification status:** backend and frontend automated tests, typechecks, builds, API lifecycle, and primary cleanup/integrity checks passed. Authenticated browser QA, mobile viewport review, manual accessibility, cold/load/render benchmarks, and an agreed performance threshold remain pending. The Chromium failure is attributed to the sandbox permission denial; it is not an application test assertion failure.

## 16. Synthetic-only continuation and Chromium launch investigation — 2026-12-22

This continuation did not connect to `project_atlas_1000_verify` and did not rerun its previously verified API lifecycle. The root `.env` was inspected without printing secrets; the backend test child received a process-level `DATABASE_URL` explicitly rewritten to `project_atlas_synthetic_20261221_f7653b14`. A read-only `SELECT current_database()` verified the target immediately before the suite. `ATLAS_IT_READ_DATABASE_URL` was unset so no test was configured for the primary.

The existing synthetic QA administrator (one exact, pre-existing ID/e-mail pair) was verified read-only and allowlisted in the synthetic test guard. Business, evidence, draft, sync, and rate-limit tables were empty before the run. The guard permits exactly that one admin and refuses any other admin or test-data rows.

### Actual test/build results

| Command/check | Result |
|---|---|
| `npm --prefix backend test` with write URL/name set only to the existing synthetic DB and exact QA-admin allowlist | **PASS** — 7 files passed, 1 primary-read discovery file skipped; 94 tests passed, 50 skipped, 0 failed |
| `npm --prefix frontend test` | **PASS** — 4 files, 64 tests passed |
| `npm --prefix backend run typecheck` | **PASS** |
| `npm --prefix frontend run typecheck` | **PASS** |
| `npm --prefix backend run build` | **PASS** |
| `npm --prefix frontend run build` | **PASS** — JS 444.63 kB raw / 128.05 kB gzip; CSS 45.41 kB raw / 10.07 kB gzip |
| `git diff --check` | **PASS** |
| Playwright smoke launch | **BLOCKED** — child process exited with `SIGTRAP` after Mach bootstrap `Permission denied (1100)` |
| Playwright E2E bodies | **NOT EXECUTED** — zero scenarios started |

The prior Playwright cache inspection found no installed browser and an absent `.links` directory. Playwright 1.66.1's exact bundled Chromium 161.0.8219.4 and headless shell downloaded successfully to temporary storage. The executable started, then failed at `bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer: Permission denied (1100)`. This was reproduced after the user approved a narrow launch permission; the session sandbox still denied the Mach service registration. The installed Google Chrome 159.0.8154.112 was not used because it does not match Playwright's pinned Chromium. The temporary browser download was removed. This is not an assertion failure, and browser behavior remains unverified.

### Synthetic cleanup and data safety

The backend integration suites created and cleaned run-scoped synthetic rows and passed their internal before/after fingerprints. A separate read-only post-suite inventory confirmed one unchanged pre-existing QA admin; 0 companies, drafts, sources, evidence, verifications, locations, offerings, contacts, CSV-sync rows, or rate-limit rows; and the original 2 synthetic industries / 4 subcategories. No browser or API server or browser fixture was created by this continuation. No primary database query or mutation occurred.

The broader full backend count of 144 passing tests is historical evidence from the earlier run that included primary read-only discovery tests. In this continuation those 50 tests were deliberately skipped rather than targeting the primary; the current result is 94 passed / 50 skipped. No API latency or query-plan benchmark was rerun. Existing low-volume measurements remain descriptive only, with no agreed SLO.

**Current status:** non-browser tests, typechecks, builds, and synthetic cleanup passed. The Playwright suite was not executed because this execution sandbox still denies Chromium's Mach bootstrap check-in, even after browser download and user approval. Existing E2E coverage also does not yet demonstrate every requested workflow (notably discard/version conflict, exact draft version/timestamp preservation, and console/network diagnostics); those remain open and must not be signed off.
