# Project Atlas — Phase 03 Final Completion and Sign-off

Date: 2026-12-22

> **Latest verification update:** Section 11 records the 2026-12-22 synthetic-only continuation and supersedes section 10 for current test totals: backend 94 passed / 50 skipped, frontend 64 passed, builds and typechecks passed. Chromium launch remains blocked before any Playwright test body. The authorized primary API lifecycle in section 10 is historical; it was not repeated, and no primary connection or write occurred in this continuation.

## Executive decision

**Phase 03 is not signed off as complete.** The primary PostgreSQL connection, privileges, migration state, integrity, current backup/restore, primary read API, authorized temporary primary API lifecycle, synthetic database-backed admin lifecycle, and performance observations are verified. No original-company record was changed.

The remaining completion criteria include a post-fix authenticated admin browser regression, mobile/accessibility review, and broader performance characterization. Playwright test discovery succeeded, but Chromium startup was blocked by the macOS sandbox before any test body ran. The API lifecycle was verified separately through authenticated requests using a temporary QA admin and uniquely scoped temporary companies; cleanup and before/after integrity checks succeeded. The original admin and saved draft were preserved. No auth bypass or account reset was attempted.

The database and application code showed no primary write blocker: the connected role owns the database and has the required schema and table privileges, and all 13 migrations are present. Synthetic and temporary-primary API lifecycle tests passed. No database migration was run.

## 1. Scope and preserved state

- The repository was already extensively dirty on branch `main`; existing changes were preserved. No commit, push, deployment, dependency installation, primary migration, or primary write occurred in this verification.
- No application runtime code was changed in this final verification turn. Synthetic-only integration guards and fixtures from the preceding work remain in the worktree.
- All database connection strings, passwords, tokens, and cookies were kept out of output and reports.
- The application configuration still targets `project_atlas_1000_verify`. The synthetic and restore-verification databases are separate and are not application targets.

## 2. Primary database investigation and final integrity

| Check | Result |
|---|---|
| Database / PostgreSQL | `project_atlas_1000_verify`; PostgreSQL 17.12 (Homebrew), local port 5432 |
| Connected role | `nitishkumar`, database owner |
| Migration history | 13 rows, `001_initial_schema.sql` through `013_company_archive.sql` |
| Public base tables | 18 |
| Constraints / integrity | 18 primary keys; 25 foreign keys; 7 unique constraints; 0 unvalidated foreign keys/checks; 0 taxonomy-industry mismatches |
| Companies | 1,001 total, all active, zero archived |
| Ordered company ID digest | `b4d2a68742507888cf14222f2eee5f4e` |
| Admins and drafts at baseline | One active admin; one admin draft |
| CSV-sync backlog at baseline | Zero pending/processing and zero failed rows |
| Schema/table privileges | Schema `USAGE` and `CREATE`; `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on all 18 public base tables |

Before any possible primary mutation, a repeatable-read, read-only snapshot recorded row counts and content hashes for all public tables, migration names, and the ordered company ID digest. A final read-only comparison reported `primaryMatchesPreBackupBaseline: true`: all table counts/hashes, migration names, and company IDs match. The primary still contains exactly the same 1,001 approved company records.

At the time of this original snapshot, no primary mutation had been attempted because it required an authorized admin session. The later section 10 records the authorized temporary API lifecycle and exact cleanup. The saved draft remains unchanged after that cleanup. The write-route mechanism uses parameterized SQL and transactions; archive is soft-delete; migration 013 protects hard deletion behind a transaction-local override. The create route's saved-draft behavior was subsequently fixed and tested with versioned explicit publication.

### Root cause of the original-primary write verification gap

There was no connectivity, migration, or database-grant failure. Primary writes were not previously verified because safe test runs intentionally excluded them. Completing the requested live test requires an existing admin to authenticate. The password was not available, resetting/creating an admin is prohibited, and the computer-use server failed before accessing the local browser:

`/Users/nitishkumar/Library/Caches/com.github.computeruse.service/platform-v1` — sandbox operation not permitted.

The user selected not to enable that browser access. No credential was requested, stored, or inferred, and no token was forged. Until an authorized local admin session can be used, an actual primary API create/edit/archive/restore cannot be truthfully claimed.

## 3. Fresh backup and restore verification

The backup was created from the primary using `pg_dump` without exposing credentials:

```sh
pg_dump --format=custom --file=<private temp path> --dbname=project_atlas_1000_verify
```

| Evidence | Result |
|---|---|
| Backup file | `/var/folders/kq/d8w7gp1d5dn0q7qm6tzkh4pc0000gn/T/project-atlas-primary-20261221-303fe8ed-272a-42d3-9ee1-a22f54b5550b.dump` |
| Size / permissions | 2,246,303 bytes; mode `0600` |
| SHA-256 | `20a3eee4f4d173e6273702996aa10be661721c51d2adc138b71ada3b539744a6` |
| `pg_restore --list <backup>` | Exit 0; 155 TOC entries; migration table present |
| Restore target | `project_atlas_restore_verify_20261221_f7653b14`, created from `template0` |
| Restore command | `pg_restore --exit-on-error --dbname=project_atlas_restore_verify_20261221_f7653b14 <backup>` — exit 0 |

The restore database was not dropped or reset. It contains the primary data copy and must not be used as the application database. The backup remains in the macOS temporary directory, not a durable backup location; move it to the approved secure backup destination before relying on long-term retention.

Source and restore matched across all 18 public table counts/content hashes, 1,001-company count and ordered ID digest, 13 migration names, constraints, indexes, and view definitions. Both reported zero archived companies and zero taxonomy industry/subcategory mismatches. The restore check completed without modifying the primary.

## 4. Synthetic database-backed workflows

The existing target `project_atlas_synthetic_20261221_f7653b14` was reused; it was not recreated. Its write-test guard requires a local PostgreSQL URL, an explicit `project_atlas_synthetic_*` database name, exact connected-database validation, and synthetic-only preflight. It is separate from both the primary and restore target.

### Automated integration run

Command: `npm test --workspace backend`, with the primary configured as the read-only integration target and the synthetic target configured for write suites.

**Result: 8 files passed; 141 tests passed, 0 failed, 0 skipped.**

- 50 database-backed discovery tests ran against the primary inside the read-only guard with before/after fingerprints.
- Auth, company create/edit, duplicate blocking, child records, sources/evidence, drafts, archive/restore, CSV synchronization and retry, shared rate limits, and database-timeout suites wrote only synthetic data.
- The test suite cleaned its run-scoped rows and passed fingerprint checks.

### Synthetic actual-route lifecycle benchmark

A temporary synthetic admin authenticated through the API. A synthetic company with classification, source evidence, location, offering, and contact was created and read back; it was updated five times, archived/restored three cycles, and checked through both admin and public profile routes. The company was hidden from public retrieval while archived and visible after restore.

| Operation | Samples | Average / median / p95 (ms) | HTTP |
|---|---:|---:|---:|
| Admin login | 1 | 126.05 / 126.05 / 126.05 | 200 |
| Protected admin read | 1 | 4.25 / 4.25 / 4.25 | 200 |
| Company create, child rows and CSV sync | 1 | 123.66 / 123.66 / 123.66 | 201 |
| Admin profile read | 1 | 6.74 / 6.74 / 6.74 | 200 |
| Company update and CSV sync | 5 | 38.71 / 40.52 / 41.87 | 200 |
| Archive and CSV sync | 3 | 43.21 / 43.56 / 44.85 | 200 |
| Restore and CSV sync | 3 | 49.93 / 52.52 / 54.03 | 200 |

These are API-plus-CSV timings on a tiny synthetic dataset; single-sample percentiles are descriptive only.

**Cleanup incident and recovery:** the first standalone benchmark harness had a cleanup-script error (`hashLoginBucketKey` was not in scope). Its cleanup transaction rolled back. Read-only inspection found exactly one marker company, one unique source, and the temporary admin. A separate exact-ID cleanup transaction removed only those synthetic rows. The synthetic database then contained its two synthetic industries and four subcategories, with zero companies, admins, drafts, sources/evidence, verifications, sync rows, or rate-limit rows. The isolated test research directory was removed after cleanup verification. No primary row or research file was involved.

## 5. Authenticated browser QA

**Not completed.** The local computer-use call failed at the sandbox cache path listed above, and the user indicated browser access would not be enabled. No sign-in attempt or admin browser mutation occurred. No credentials were requested or used.

The following are therefore not verified in a live authenticated browser: login/logout and session persistence, protected admin navigation, create/edit, draft resume, browser validation and duplicate acknowledgement, source/evidence screens, archive/restore, archived read-only inspection, mobile layout, keyboard/focus behavior, manual accessibility, browser console, and authenticated 401/403/500 behavior.

Prior public browser evidence and fresh live HTTP reads confirm listing/search/filter/pagination/profile behavior, but they do not substitute for this admin regression. Frontend component tests remain mocked for API behavior.

## 6. Fresh primary read performance

Method: one warm-up followed by 20 sequential GET samples per endpoint, 10-second per-request timeout, response bodies consumed, no concurrency or writes. All 220 samples returned HTTP 200. Dataset: 1,001 primary companies. p95 uses nearest-rank.

| Endpoint | Average (ms) | Median (ms) | p95 (ms) |
|---|---:|---:|---:|
| Health | 2.51 | 2.07 | 4.92 |
| Readiness | 4.12 | 1.92 | 6.15 |
| Company listing | 45.34 | 17.98 | 90.46 |
| Search (`q=Stripe`) | 19.65 | 16.48 | 30.05 |
| Country filter | 62.86 | 60.26 | 74.42 |
| Industry filter | 68.36 | 61.85 | 93.43 |
| Subcategory filter | 54.90 | 54.15 | 60.76 |
| Page 20 | 57.37 | 56.49 | 64.67 |
| Company profile | 8.52 | 6.20 | 8.50 |
| Industries | 33.03 | 20.46 | 50.74 |
| Filter options | 32.95 | 30.18 | 36.40 |

Fresh read-only `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` count-query execution times were 1.023 ms (active list), 3.745 ms (search), 1.381 ms (country), 2.079 ms (industry), and 1.587 ms (subcategory). The page-20 materialized query measured 69.734 ms in one plan and 83.132 ms on a repeat; with transaction-local `jit=off`, it measured 48.195 ms. The profile main query measured 0.393 ms. Plans used the active-company, location, subcategory and primary-key indexes; all reported shared reads were zero. There is no agreed SLO, and this small sequential test is not load testing. No index or runtime configuration change was justified.

One initial plan probe referred to `companies.industry_id`, which does not exist; it failed read-only. The relationship is represented by `company_subcategories`; corrected plans completed with the proper join.

## 7. Other regression evidence

- Backend: current 141/141 run above.
- Frontend: latest available run was 63/63 tests passed.
- Backend/frontend TypeScript checks and production builds: passed in the prior verification; no app/frontend source change in this final verification required rerunning them.
- Public browser/API: live API GETs returned 200; prior manually observed public navigation covered listing, search, filters, pagination, and profiles.
- Primary data: final all-table fingerprint comparison and ID digest matched the captured baseline.
- Synthetic data: exact test-only records removed and fixture counts restored.
- No primary migration, company update/deletion, synthetic admin creation on primary, commit, push, or deployment occurred.

## 8. Phase 03 requirements and status

| # | Requirement | Status | Evidence / root cause / remaining work |
|---:|---|---|---|
| 1 | Fully integrated PostgreSQL database | **Partially Complete** | Primary connection, privileges, migration state, read API and integrity are verified; fresh backup/restore passes. Actual authenticated primary API writes remain unverified because no authorized admin session was available. |
| 2 | Functional company listing interface | **Complete** | Prior public browser checks and fresh live API results show the 1,001-company listing works. |
| 3 | Search and filtering | **Complete** | Fresh live API checks and timings cover search, country, industry, subcategory, pagination and filter options; prior public browser navigation passed. |
| 4 | Individual company profiles | **Complete** | Fresh live API profile retrieval and prior public profile navigation passed. |
| 5 | Complete backend API integration | **Partially Complete** | Synthetic API workflows and primary read routes pass; actual primary authenticated write behavior is not verified. |
| 6 | Authentication and permissions | **Partially Complete** | Synthetic login/tokens/rate limits/protected routes pass; real primary admin login cannot be claimed without local user authentication. |
| 7 | Data validation and management | **Partially Complete** | Synthetic create/edit/draft/evidence/archive/restore/CSV retry workflows pass. Live authenticated browser and primary API lifecycle remain open. |
| 8 | Testing and performance report | **Partially Complete** | Reports now include fresh integration, backup/restore and performance evidence. Authenticated browser, mobile/accessibility, and agreed load/SLO tests remain outstanding. |
| 9 | Updated technical documentation | **Complete** | Operations and final reports now document the verified database, restore, testing, performance, safety boundaries, and remaining blockers. |

## 9. Precise action required for full sign-off

To finish the primary write and browser gates without exposing credentials:

1. Enable the sandbox's computer-use service access to `/Users/nitishkumar/Library/Caches/com.github.computeruse.service/platform-v1`.
2. Authenticate as the existing administrator locally in the browser; do not send the password, token, or cookie in chat.
3. Use the already-captured baseline and the approved draft snapshot/restore procedure around the one uniquely marked synthetic company lifecycle; verify the company, child/source records, sync artifacts, draft hash/timestamp, all table fingerprints, and company-ID digest afterward.
4. Run the synthetic-backed admin UI regression for desktop/mobile, keyboard, labels/focus, console/network errors, create/edit/draft/duplicate/evidence/archive/restore/unauthorized behavior.
5. Move the current backup from `$TMPDIR` to an approved durable secure backup location if it must survive OS temporary-directory cleanup.

Until these actions and their evidence exist, **do not mark Phase 03 complete**. No existing approved company record has been changed, and the saved admin draft has been left untouched.

## 10. Latest API lifecycle, browser automation, and regression update — 2026-12-21

This update supersedes earlier statements in sections 1–9 that primary API writes were not performed and that the current test counts were 141 backend / 63 frontend. It does not supersede the browser, mobile, accessibility, or performance limitations stated above.

### Primary database and API lifecycle

- The target was the existing `project_atlas_1000_verify` database on local PostgreSQL 17.12. No migration was run.
- A temporary QA administrator and two uniquely marked temporary company records were used for authenticated API verification, then removed using exact-ID cleanup. The lifecycle exercised login, `/auth/me`, unauthorized rejection, input validation, duplicate blocking, create/update, search/filter/pagination, public and admin profile reads, source/evidence associations, versioned draft save and conflict handling, draft preservation and explicit publication, archive/read-only inspection/restore, and CSV synchronization/retry.
- Read-only comparisons after cleanup matched the baseline for all primary table fingerprints and company IDs. Exactly 1,001 approved company records remain; the pre-existing administrator and saved draft are unchanged.
- No production/approved company record was edited or deleted. No auth bypass was used. No commit, push, or deployment occurred.

### Current automated verification

| Command | Result |
|---|---|
| `npm --prefix backend test` | **PASS** — 8 files, 144 tests passed, 0 failed |
| `npm --prefix frontend test` | **PASS** — 4 files, 64 tests passed, 0 failed |
| `npm run typecheck` | **PASS** — backend and frontend |
| `npm run build` | **PASS** — backend and frontend production builds |
| `git diff --check` | **PASS** |
| `npm --prefix frontend run test:e2e -- --list` | **PASS** — 3 Playwright tests discovered |
| `npm --prefix frontend run test:e2e` | **BLOCKED** — Chromium failed during startup with `bootstrap_check_in ... Permission denied (1100)`; no test body executed |

The latest frontend production assets were JavaScript 444.63 kB raw / 128.05 kB gzip and CSS 45.41 kB raw / 10.07 kB gzip. Browser loading/rendering performance was not measured.

### Outstanding verification and status

Authenticated browser QA (login/logout, protected navigation, duplicate acknowledgement, draft retrieval/resume, create/edit, archive/restore), mobile viewport review, and manual keyboard/screen-reader/contrast checks remain unverified. The browser failure is a sandbox permission blocker, not a Playwright assertion failure. The existing warm API and query-plan measurements remain the available performance evidence; they were not repeated during this update, and no agreed SLO exists.

Deliverables 5–8 remain **Partially Complete**: the API and data-management lifecycle has current authenticated API evidence, but not every documented method/path was freshly invoked and the post-fix authenticated browser workflow was not executed. Authentication behavior is covered by API tests, but real-account browser sign-in remains unverified. The testing report includes the actual browser blocker and current test counts, while broader browser and performance criteria remain open. No primary migration or change to approved company data occurred.

## 11. Synthetic-only continuation and sign-off decision — 2026-12-22

**Decision: Phase 03 remains NOT COMPLETE and is not signed off.** This continuation attempted the pinned browser smoke launch, completed synthetic-only non-browser verification, and verified synthetic cleanup. It did not repeat the prior primary API write/restore lifecycle and did not connect to the original primary database.

### Actual results

| Verification | Result |
|---|---|
| Playwright package / required browser | `@playwright/test` 1.66.1 / Chromium 161.0.8219.4 |
| Chromium no-write smoke launch | **BLOCKED** before page creation: Mach bootstrap `Permission denied (1100)`, then `SIGTRAP` |
| Playwright test bodies | **0 executed** |
| Backend synthetic-only suite | **94 passed, 50 skipped, 0 failed**; 7 files passed, primary-read discovery file skipped |
| Frontend suite | **64 passed, 0 failed** across 4 files |
| Backend/frontend typechecks | **PASS** |
| Backend/frontend production builds | **PASS** |
| `git diff --check` | **PASS** |

The backend test process used an explicit process-level URL for `project_atlas_synthetic_20261221_f7653b14`, independently verified with read-only `current_database()`. The primary read-test URL was unset. The exact pre-existing synthetic QA administrator was allowlisted by the write-test guard and preserved. Suite cleanup and a separate read-only inventory confirmed zero synthetic companies/drafts/related test records, one unchanged QA admin, and the original 2 industries / 4 subcategories.

Chromium downloaded successfully, but launch remained blocked after user approval at `bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer: Permission denied (1100)`. System Chrome 159.0.8154.112 was not used because it is not the version pinned by Playwright. No alternative execution path was used to bypass the sandbox.

### Outstanding completion gate

Browser authentication and navigation, company workflows, the full draft lifecycle regression, mobile/accessibility interactions, browser console/network checks, and E2E cleanup remain unverified. The existing E2E suite also lacks assertions for some requested cases, including UI discard/version-conflict handling, exact draft version/timestamp preservation, and console/network diagnostics. Current API and component-test evidence does not substitute for those browser checks. Performance evidence remains limited to previously recorded low-volume measurements; no production-scale or agreed-SLO claim is made.

The required external action is for the host execution sandbox to permit the pinned Chromium child process to register its Mach bootstrap service. Approval alone did not alter the sandbox policy. Do not weaken macOS protections or bypass the sandbox. Phase 03 may be signed off only after the remaining E2E coverage is implemented, test bodies execute and pass, cleanup is verified, and all final deliverables are updated from actual output.
