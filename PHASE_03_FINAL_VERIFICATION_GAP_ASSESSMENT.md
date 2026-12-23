# Project Atlas — Phase 03 Final Verification Gap Assessment

Date: 2026-12-22

> **Latest update:** Section 14 is the current synthetic-only continuation and supersedes section 13's test totals for this run. Backend: 94 passed / 50 skipped; frontend: 64 passed; both typechecks and builds passed. Chromium launch was blocked before any Playwright test body. The primary API lifecycle in section 13 is historical and was not repeated.

## 1. Summary of genuine remaining gaps

This assessment covers Deliverables 5–8 only. The statements below describe earlier assessment stages; sections 13 and 14 record later evidence, with section 14 the latest test and browser status.

| Deliverable | Current assessment | Remaining evidence gap |
|---|---|---|
| 5. Backend API integration | **Partially complete** | Current backend tests and authenticated primary API lifecycle cover public reads and key admin workflows; not all 37 method/path combinations were freshly invoked live, and browser-based integration was not run. |
| 6. Authentication and permissions | **Partially complete** | Temporary QA-admin login, `/auth/me`, unauthorized rejection, token/route tests, and rate-limit tests passed. Real existing-admin browser sign-in and logout/session behavior remain unverified. |
| 7. Data validation and management | **Partially complete** | Current API lifecycle and tests cover creation, duplicates, versioned draft operations, editing, evidence, archive/restore, and CSV retry. Browser lifecycle remains unverified. |
| 8. Final QA | **Partially complete** | Latest synthetic-only run: 94 backend passed / 50 skipped, 64 frontend passed, typechecks/builds passed. Chromium launch failed before E2E execution; mobile/manual accessibility and broader performance tests remain outstanding. |

### Evidence hierarchy and report caveats

- The [final testing and performance report](PHASE_03_FINAL_TESTING_AND_PERFORMANCE_REPORT.md) records historical primary API evidence and, in its latest addendum, the current 94 backend / 50 skipped and 64 frontend results plus the browser startup blocker.
- The [Section E migration 013 execution report](PHASE_03_SECTION_E_MIGRATION_013_EXECUTION_REPORT.md) supersedes the older [Section E data-management report](PHASE_03_SECTION_E_DATA_MANAGEMENT_COMPLETION_REPORT.md) where the latter says migration 013 was still pending. The later report records migration 013 applied and prior database-backed integration evidence.
- The [Section D authentication report](PHASE_03_SECTION_D_AUTHENTICATION_COMPLETION_REPORT.md) counts 23 admin routes; that was before the archive endpoints. The current router and [API documentation](docs/api/BACKEND_API_DOCUMENTATION.md) enumerate 27 admin and 37 total method/path combinations.
- The [F1 browser QA report](PHASE_03_SECTION_F1_BROWSER_QA_REPORT.md) describes the pre-fix UI. The [F1 defect resolution report](PHASE_03_SECTION_F1_DEFECT_RESOLUTION_REPORT.md) documents the later code and synthetic frontend tests; it explicitly does not claim live browser or mutation verification.

## 2. Deliverable 5 — API verification matrix

The route inventory below is the 37 registered method/path combinations in the API reference (10 public/auth/health and 27 admin). Historical automated coverage includes the Section E 141-test integration run and the later 47-pass/94-skip non-database run. The latter skipped all database integration suites. The “live evidence” column refers to the latest reports, not a request made during this assessment.

| Method and path | Existing automated coverage | Latest recorded live evidence | Gap / current-session result |
|---|---|---|---|
| `GET /api/health` | `app.test.ts`: liveness, response headers | Final report: HTTP 200 | No fresh request in this assessment. |
| `GET /api/health/ready` | `app.test.ts`: mocked connected/current, pending, unavailable, and missing-history cases | Final report: HTTP 200, database connected, migrations current | No fresh request in this assessment. |
| `POST /api/auth/login` | `admin.integration.test.ts`: valid/invalid/inactive accounts, body validation, rate limiting; unit tests cover token/password helpers | Section D anonymous checks did not attempt sign-in; final report reports unauthenticated checks only | No live real-account or fresh authenticated login. Integration tests create test admins and write rate-limit state. |
| `GET /api/auth/me` | Admin integration tests cover valid and invalid/expired/revoked tokens; dynamic route-guard test covers invalid credentials | Final report: missing token returns `401`; Section D records an anonymous-token rejection sweep | No fresh authenticated request. |
| `GET /api/companies` | `discovery.integration.test.ts`: list totals, paging, filters, search, sort; `app.test.ts`: validation and mocked response | Final report: HTTP 200, total 1,001; 20-sample list/search/filter/pagination measurements | No fresh request in this assessment. |
| `GET /api/companies/:companyId` | Discovery integration: related profile data, malformed/unknown IDs; `app.test.ts`: mocked profile | Final report: listed profile HTTP 200; unknown UUID HTTP 404 | No fresh request in this assessment. |
| `GET /api/industries` | Discovery integration: taxonomy and company counts | Final report: sampled/benchmarked; earlier browser report lists 20 industries | No fresh request in this assessment. |
| `GET /api/industries/:industry` | Discovery integration: slug and ID, missing and malformed identifiers | Earlier browser report: industry detail and subcategory drill-down | No fresh request in this assessment. |
| `GET /api/subcategories` | Discovery integration: list and industry filter | Section D records public read checks without a token | No fresh request in this assessment. |
| `GET /api/filters` | Discovery integration: filter options and count consistency | Final report: HTTP 200 and benchmarked | No fresh request in this assessment. |
| `GET /api/admin/company-draft` | Admin integration: empty, saved, admin-scoped draft; retrieves from a child API process after restart | F1 browser report observed HTTP 200 with `data: null`; prior browser draft work is recorded in Section D/Section E history | No fresh authenticated request; post-login retrieval is not directly demonstrated. |
| `PUT /api/admin/company-draft` | Admin integration: validation, upsert/update, admin isolation | Earlier component/browser evidence covers save | No fresh request. Requires database writes. |
| `DELETE /api/admin/company-draft` | Admin integration: delete and verify absent; frontend supports discard through Cancel | Earlier browser evidence records draft discard | No fresh request. Requires database writes. |
| `POST /api/admin/companies/duplicate-check` | Admin integration: candidate matches and archived duplicate; frontend tests wait, acknowledge, and render archived fixture | F1 browser report: active Stripe match returned HTTP 200; this was before the UI fix | No fresh post-fix browser/API request; archived visual case used a synthetic fixture. |
| `POST /api/admin/companies` | Admin integration: atomic create, payload/validation, duplicate checks, rollback; frontend test guards against double submission | Historical Section E integration evidence; no fresh live create | No fresh request. Creates company and related records and synchronizes CSVs. |
| `POST /api/admin/companies/:companyId/research-csv-sync` | Admin integration: failed-sync retry, no duplicate record, concurrent retry and process-restart recovery | No live retry recorded | Frontend retry control and real API retry remain unverified in a live browser. |
| `PATCH /api/admin/companies/:companyId` | Admin integration: update, empty/invalid/status changes, duplicate and missing-company behavior; frontend test checks change confirmation | Earlier Section E integration result; F1 browser report inspected but did not save edits | No fresh write request. |
| `PATCH /api/admin/companies/:companyId/profile` | Admin integration: profile update and paired/URL validation; frontend tests paired-field rules | No current live write evidence | No fresh request. |
| `PUT /api/admin/companies/:companyId/classifications` | Admin integration: replacement, primary-role swap, invalid empty/multiple primary | No current live write evidence | No fresh request. |
| `PUT /api/admin/companies/:companyId/business-types` | Admin integration: replacement and invalid values | No current live write evidence | No fresh request. |
| `POST /api/admin/companies/:companyId/locations` | Admin integration: create, headquarters constraints, source/evidence linking | No current live write evidence | No fresh request. |
| `PATCH /api/admin/companies/:companyId/locations/:locationId` | Admin integration: update and cross-company refusal | No current live write evidence | No fresh request. |
| `DELETE /api/admin/companies/:companyId/locations/:locationId` | Admin integration: delete, not-found, evidence-protected refusal | No current live write evidence | No fresh request. |
| `POST /api/admin/companies/:companyId/products-services` | Admin integration: create, duplicate prevention, invalid offering type and evidence | No current live write evidence | No fresh request. |
| `PATCH /api/admin/companies/:companyId/products-services/:offeringId` | Admin integration: update | No current live write evidence | No fresh request. |
| `DELETE /api/admin/companies/:companyId/products-services/:offeringId` | Admin integration: delete and evidence-protected refusal | No current live write evidence | No fresh request. |
| `POST /api/admin/companies/:companyId/contacts` | Admin integration: create, duplicate, invalid type/value, cross-company reference | No current live write evidence | No fresh request. |
| `PATCH /api/admin/companies/:companyId/contacts/:contactId` | Admin integration: update validation, empty-update refusal and unchanged row | No current live write evidence | No fresh request. |
| `DELETE /api/admin/companies/:companyId/contacts/:contactId` | Admin integration: delete and evidence-protected refusal | No current live write evidence | No fresh request. |
| `POST /api/admin/companies/:companyId/sources` | Admin integration: create linked source/evidence and reject duplicate URL | No current live write evidence | No fresh request. |
| `POST /api/admin/companies/:companyId/verifications` | Admin integration: evidence requirements, invalid status/source, verification history | No current live write evidence | No fresh request. |
| `PUT /api/admin/companies/:companyId/identity` | Admin integration: linked-source requirement and separation from research status | No current live write evidence | No fresh request. |
| `PATCH /api/admin/companies/:companyId/field-evidence/:evidenceId` | Admin integration: same-company review, cross-company refusal, constraint checks | No current live write evidence | No fresh request. |
| `GET /api/admin/companies` | Admin integration: active/archived scopes, archive visibility, invalid scope | Final report: anonymous request returns `401`; F1 browser report inspected active/archived lists read-only | No fresh authenticated request. |
| `GET /api/admin/companies/:companyId` | Admin integration: archived detail and archive metadata | F1 browser report inspected an active profile; F1 frontend test covers synthetic archived inspection | No fresh authenticated request; no live archived record inspected post-fix. |
| `POST /api/admin/companies/:companyId/archive` | Admin integration: confirmation/reason validation, public exclusion, read-only state, CSV archive, audit trail | F1 browser report only opened/cancelled archive dialog; Section E records prior integration lifecycle | No live mutation in this assessment. |
| `POST /api/admin/companies/:companyId/restore` | Admin integration: reason validation, lifecycle restoration, visibility/counts/CSV/history | Frontend tests cover safeguard and mock restore; Section E records prior integration lifecycle | No live mutation in this assessment. |

**Coverage conclusion:** source and documentation inventories match at 37 routes. Prior automated suites exercise public discovery, auth, admin workflows, validation, and archive lifecycle; `app.test.ts` dynamically discovers and checks all 27 admin routes for authentication. This is not equivalent to a fresh execution: no tests ran during this assessment, and the complete route/error matrix was not reissued as live HTTP requests. Some individual endpoint failure modes (for example database failure, malformed references, and not-found cases) are not asserted for every handler.

## 3. Deliverable 6 — Authentication and permissions matrix

| Area | Source-level behavior | Automated evidence | Live / real-account evidence and remaining gap |
|---|---|---|---|
| Administrator login | Strict normalized email/password body; scrypt password verification; generic invalid-credential response; no registration endpoint | Unit and prior integration tests cover password/token helpers, valid/invalid/inactive logins, input errors, rate limits | Real owner-account sign-in is explicitly unverified in Section D and was not attempted here. |
| Token generation and expiry | HS256 token with issuer/audience, issue/expiry claims; configured TTL (default 60 minutes per Section D) | Token round-trip, tampering, foreign-secret, and expiry tests | No current token was generated or inspected live. |
| Token verification and revocation | Exact Bearer scheme, signature/issuer/audience/expiry validation; active admin row re-read; deactivation or updated admin row invalidates older token | Unit and prior integration tests cover malformed, tampered, foreign, expired, inactive, and changed-account tokens | Section D records anonymous/forged-token rejection live; no real-account session was tested here. |
| Protected backend routes | `adminRouter.use(requireAdmin)` protects all admin handlers; every active administrator has the same permissions; no separate role or 403 policy | Router-derived test discovers 27 routes and rejects each before a DB query; prior integration tests exercise authenticated workflows | Final report records anonymous `GET /api/admin/companies` as 401. No current authenticated route sweep. |
| Protected frontend routes | `RequireAdmin` preserves requested path; session is checked with `/auth/me`; 401/expiry clears local session | Frontend tests cover protected route redirects, expired/rejected sessions, and no unauthenticated admin API calls | Earlier F1 report covers signed-out routes before the redirect fixes; post-fix behavior has synthetic tests but no new browser pass. |
| Rate limiting | Shared PostgreSQL counters keyed by HMAC(IP/email), default five failures in 15 minutes; returns 429 and Retry-After; requires migration 012 | Prior admin/shared-limiter integration tests cover thresholds, multiple instances/processes, expiry, and fail-closed behavior | No login attempt was made; this assessment did not touch rate-limit rows. |
| Safe return redirects | Login accepts only known same-origin routes; external, protocol-relative, backslash, login-loop, and unknown destinations fall back safely; completed onboarding resolves to dashboard | F1 component tests cover `/account`, incomplete/completed `/onboarding`, and unsafe targets | Not freshly exercised in a live browser after the fix. |
| Logout | Browser sign-out clears session storage and returns to login | Frontend tests cover local sign-out and session clearing | There is no server logout/revocation endpoint. A copied bearer token can remain valid until its expiry; documented limitation, not a newly discovered failure. |
| Unauthorized / forbidden responses | Missing/invalid credentials return 401; unconfigured auth returns 503; no distinct 403 because the system has one admin permission tier | Unit/integration tests cover these response categories | Anonymous live rejection is historical. No real-account verification. |

**Status:** authentication and route protection are strongly supported by source and prior automated evidence, but real-account login and post-fix live browser verification remain open. Do not create or recover an account for this assessment.

## 4. Deliverable 7 — Data-management workflow verification matrix

| Workflow | Frontend implementation | Backend endpoint / database operation | Existing automated evidence | Actual evidence and missing verification |
|---|---|---|---|---|
| A. Company creation and validation | Eight-step wizard validates required fields, sources, classifications, and paired profile/verification requirements; submits once | `POST /api/admin/companies`; transactional insert of company and related records; draft is deleted after successful create; CSV sync follows | Admin integration tests cover atomic/basic and full payload creation, malformed fields, taxonomy constraints and rollback. Frontend test covers one submit and a mocked create. | Prior database-backed test evidence exists; no live create in this task. End-to-end create with browser, API, DB, and CSV remains pending. |
| B. Duplicate prevention | Wizard checks on the Basic step, shows matches, requires acknowledgement to continue; archived matches are labelled | `POST /api/admin/companies/duplicate-check`; create performs authoritative duplicate checks and returns conflict | Backend integration tests cover candidate matching, name/domain duplicate rejection and archived match. F1 frontend tests cover async wait, acknowledgement, stepper guard, archived badge. | F1 browser report observed an active match before the fix. Post-fix behavior is synthetic-only; no live archived match or post-fix browser result. |
| C. Draft save | Save Draft sends current wizard state; Cancel confirms before deleting saved draft | `PUT /api/admin/company-draft`; upsert JSONB by `admin_user_id` in `admin_company_drafts` | Backend integration tests cover save/update/admin scope; frontend mock covers save and success feedback | Prior browser evidence records a saved draft; not rerun here. |
| D. Draft retrieval after refresh or re-login | On `/admin/companies/new` mount, frontend concurrently fetches industries, filters, and `GET /api/admin/company-draft`; a returned draft populates the wizard. Legacy local draft is migrated once. | `GET /api/admin/company-draft` selects JSONB by authenticated admin ID | Backend integration test reads the row after starting a separate API process, proving backend persistence across process restart. Frontend mock test saves, unmounts/remounts, and sees the saved value. | Earlier browser evidence records retrieval after reload. Explicit sign-out/sign-in and retrieval for the same admin have not been separately recorded. Current task did not run it. |
| E. Draft resume and discard | Resume is automatic: open the new-company wizard and the retrieved values populate it. Cancel invokes confirmation, `DELETE`, then returns to admin list. There is no separate draft picker or Resume button. | `GET` for resume; `DELETE /api/admin/company-draft` for discard | Backend tests verify delete and isolation. Frontend test verifies save/reload but does not exercise Cancel/discard. Historical browser evidence records discard. | User-facing automatic resume exists; no current live test. Explicit re-login and UI discard should be checked in controlled QA. |
| F. Existing company edit and persistence | Admin detail editor loads profile; sections submit changes and show confirmation/API errors | `PATCH` company/profile, `PUT` classifications/business types, and child create/update/delete endpoints; transactional PostgreSQL mutations and CSV sync | Backend integration tests cover generic/profile edits, classifications, business types, locations, offerings, contacts. Frontend test covers confirmation diff and mocked API errors. | Earlier browser report inspected tabs without saving. No current persisted edit/reload verification. |
| G. Archive and restore | Admin detail shows archived record read-only; Archive and Restore controls require reason/confirmation safeguards | `POST .../:companyId/archive` and `/restore`; update archive columns, append verification-history audit, synchronize active/archive CSV exports | Backend integration lifecycle test covers visibility, read-only archive, duplicate blocking, delete guard and restore. Frontend tests cover archived inspection and dialog safeguards with fixtures/mocks. | Historical integration evidence only; previous browser report cancelled the archive dialog. No live mutation lifecycle in this assessment. |
| H. Evidence and source protection | Wizard/editor links sources to claims; archived detail renders sources, source evidence, field evidence, and verification history read-only | Source, verification, identity and field-evidence endpoints; child delete handlers refuse evidence-backed deletion | Admin integration tests cover source dedupe/linkage, verification evidence requirements, identity source linkage, field review and evidence-protected child deletion. F1 frontend test covers archived evidence display. | No fresh database/API operation. UI archived fixture is not live DB evidence. |
| I. CSV synchronization and retry | Create/edit/archive/restore show synchronization errors; retry action calls the retry endpoint | `manual_company_csv_sync` state plus research CSV filesystem synchronization; retry/recovery endpoint | Backend integration tests cover transactional enqueue, CSV-originated suppression, failure, retry, concurrency and restart recovery; unit tests cover sync/importer logic | Prior API integration tests passed historically. CSV retry UI is not covered by the current admin component tests cited in the QA plan, and no live browser retry has been executed. |

### Draft retrieval/resume finding

Saved drafts are not merely acknowledged by the save API: the UI fetches the authenticated administrator’s stored draft during wizard initialization and uses it to populate state. The backend integration test also reads the stored JSONB after starting a separate API process, and the frontend test remounts the wizard against a mocked saved-draft response. Historical browser evidence records restoration after page reload.

The implemented user-facing workflow is automatic resume by revisiting `/admin/companies/new`, not a separate “saved drafts” inbox or explicit Resume button. The backend key is the administrator ID, so a same-admin login should retrieve that admin’s row, but the reports do not establish a fresh sign-out/sign-in browser check. That cross-login behavior remains **unverified**, not an implementation absence. Discard is a distinct UI action through Cancel and the DELETE endpoint; frontend mock coverage for clicking and confirming that action is not present in the cited test.

## 5. Deliverable 8 — Focused Antigravity regression plan

Do not repeat the already completed public company listing/search/profile pass unless a regression appears. Run this plan only against a separately approved synthetic-only environment, never the primary database or the current real-company-derived write target.

| Order | Scenario | Procedure and expected result | Evidence to capture |
|---:|---|---|---|
| 1 | Login and protected navigation | In an approved test session, open a protected route while signed out; confirm redirect to login and no admin API call. Sign in, verify `/account` return, incomplete/completed onboarding behavior, safe fallback for external/protocol-relative targets, then sign out. | URLs, page state, network statuses; no credentials/tokens in evidence. |
| 2 | Duplicate warning and acknowledgement | Use synthetic known match. Confirm check completes before navigation, warning remains on Basic, stepper cannot bypass, changed identity fields clear stale acknowledgment, acknowledgement permits progression, and exact duplicate create remains blocked. Repeat with archived synthetic match and confirm badge/read-only inspection link. | UI screenshots, duplicate-check payload/status, no duplicate record created. |
| 3 | Required-field validation | Attempt wizard progression/create with missing name, invalid URL/country, missing primary classification, incomplete sources, and invalid evidence-backed status. Confirm actionable field/step message and no create request until valid. | UI errors and request log showing no premature POST. |
| 4 | Draft retrieval and discard | Save partial draft; reload; sign out and back in as the same approved test admin; revisit wizard and verify fields resume. Confirm Cancel prompt, decline once, then confirm discard and verify another load starts blank. | Network GET/PUT/DELETE status, UI state, scoped DB row checks in synthetic DB only. |
| 5 | Edit workflow | Change a synthetic company field; inspect old/new confirmation; save; reload and verify persistence. Exercise one profile and one child/evidence-protection path, not every tab if the purpose is final regression. | UI, API status/body shape, before/after synthetic DB values. |
| 6 | Archive and restore | Verify reason/confirmation gates, archive, public exclusion and admin read-only inspection (sources/evidence/history), archived duplicate blocking, then restore with a reason and confirm visibility/data/history. | UI, statuses, synthetic DB/archive metadata and CSV state; no direct real-data edits. |
| 7 | Responsive UI and accessibility | Check updated wizard/admin pages at desktop, 820×1024, and 390×844; keyboard through stepper/dialogs; inspect labels/id/name and focus; perform screen-reader/contrast and 400% zoom checks. | Screenshots, accessibility findings, keyboard/focus observations. |
| 8 | CSV synchronization status | Force a sync failure only in the isolated temp research root; verify clear error and retry control; restore temp root and retry; confirm `synced` state and no duplicate company. | API status, UI banner, synthetic sync state and temp CSV diff. |

Pre-F1 read-only responsive screenshots are historical baseline only; they do not prove this post-fix regression pass.

## 6. Isolated database feasibility and approval requirements

### Targets inspected from source and historical reports

- The integration helper [helpers.ts](backend/src/test/integration/helpers.ts) accepts only `project_atlas_1000_verify` for read tests and `project_atlas_1000_api_test` for write tests. The guard checks `current_database()` and refuses a different name.
- The primary `project_atlas_1000_verify` is prohibited for writes. The latest prior read-only fingerprint evidence records 1,001 companies and migrations 001–013.
- Historical QA reports describe `project_atlas_1000_api_test` as “clean” for temporary tables/accounts, but also record **1,000 existing real-company rows** and migration 013. Its company dataset is production-derived, so it is not an acceptable experimental write target under this request.
- `admin.integration.test.ts` creates three temporary admin rows during setup and inserts a fourth temporary admin in the token-revocation test. It writes drafts, company/source/evidence/verification/sync rows, modifies temporary research CSVs, and cleans records by run-specific selectors. It uses `SET LOCAL project_atlas.allow_company_delete = 'on'` only to clean up its own generated company, then checks a fingerprint.
- The suite is not ready to use on a synthetic-only database unchanged: it has hard-coded Stripe/Facilio IDs, checks preservation of Facilio research rows, and expects the research companies CSV to contain at least 1,000 rows. The copied research root is also derived from the repository’s real-company research exports.
- The Section F QA plan proposes cloning the 1,001-company primary database. That conflicts with the current prohibition on production-like data for experimental writes and is not recommended here.

**Feasibility conclusion:** There is no currently documented write-test target that satisfies “synthetic-only data.” Do not point the suite at either existing database. A future safe run needs a new, dedicated database containing only schema migrations and generated synthetic taxonomy/company fixtures, plus a synthetic-only temporary research tree. The test setup must first be adjusted to remove real-company IDs/row-count assumptions. This assessment did not create a database, run migrations, create accounts/records, or execute database-writing tests.

### Tests safe to run without database writes

These are safe by design; they were **not rerun during this assessment** because the prior report already records results and no source/tests changed:

1. Backend unit/API tests with DB integration URLs blank: `ATLAS_IT_READ_DATABASE_URL= ATLAS_IT_WRITE_DATABASE_URL= npm test --workspace backend` (prior result: 47 passed, 94 database tests skipped).
2. Frontend mocked tests: `npm test --workspace frontend` (prior result: 63 passed).
3. Focused non-DB backend coverage if a retest is needed: `npm test --workspace backend -- src/app.test.ts src/auth/auth.test.ts src/db/research-import.test.ts src/services/research-csv-sync.test.ts`.
4. Type checks and builds: `npm run typecheck` and `npm run build` (these do not connect to a database).
5. The discovery integration suite is read-only by source and guarded to `project_atlas_1000_verify`; it may be run only as a read test with an authorized local URL if genuinely needed. It was not necessary to repeat the prior successful evidence.
6. `db:import -- --database project_atlas_1000_verify --verify-only` is documented as SELECT-only and was previously reported 36/36; do not run the importing mode.

### Tests requiring explicit approval and a safe target

- Any admin API integration run that creates temporary admins, drafts, companies, sources, or sync state.
- Shared-login-rate-limiter integration tests, which write temporary hashed rate-limit buckets even though they do not create an administrator.
- Database timeout integration tests until their target and transaction effects are confirmed for the approved isolated DB.
- Browser login/write/lifecycle/CSV tests that need a test administrator, synthetic record, or a writable CSV root.
- Creation of a synthetic-only database, applying migrations to that new database, seeding synthetic fixtures, creating a temporary test administrator, or modifying test setup to remove real-data assumptions.

**Precise approval request for a future run:** approve creation of one named, disposable, synthetic-only PostgreSQL database from the repository schema/migrations; allow migration execution and insertion of generated taxonomy/company/admin fixtures only in that target; allow adapting integration fixtures to remove real-company IDs/row-count assumptions; allow one throwaway test admin generated by the test setup; and allow a temporary research directory populated only with synthetic CSV rows. The approved run would execute the selected DB integration and Antigravity workflows, capture pre/post fingerprints, clean synthetic rows and temporary files, verify the target remains isolated, and then drop the disposable database only with separate explicit cleanup approval. No real or production-derived company data would be copied.

## 7. Exact outstanding approval questions

No approval is needed for the non-database tests listed above. Before any database-writing verification, obtain explicit approval for:

1. The name and creation of a new synthetic-only disposable DB and permission to apply migrations to that DB.
2. Test-only schema/taxonomy/company fixture writes and the generated temporary admin account.
3. Temporary CSV output under a synthetic-only research root and the exact cleanup procedure.
4. Any future database drop/cleanup, which should be separately confirmed after evidence capture.

No approval request to reuse `project_atlas_1000_api_test` or clone `project_atlas_1000_verify` is recommended because both involve real-company data.

## 8. Recommended execution sequence

1. Preserve current worktree; agree on a synthetic-only test target and approve the test-fixture changes described above.
2. Prepare and independently verify the new target name, isolation, migration history, synthetic taxonomy, test-admin creation path, and temp research root before enabling any write test.
3. Run the existing safe no-DB unit tests and frontend mock tests; run the read-only discovery suite only if fresh evidence is required.
4. Adapt and run focused backend tests for login/rate limiting, draft persistence/retrieval, create/duplicate/edit, evidence, archive/restore, and CSV retry on the synthetic target. Verify cleanup/fingerprints.
5. Run the focused Antigravity regression plan against separate app instances wired only to the synthetic DB and temp CSV root. Do not use the real administrator account.
6. Run focused frontend tests, TypeScript checks, and builds after any test/UI changes; record exact commands/results and distinguish synthetic, read-only, and live-account evidence.
7. Update Deliverables 5–8 statuses only after evidence is captured. Keep real-account sign-in, broader accessibility, and any production behavior explicitly pending unless separately verified.

## 9. Final verification status for this assessment

- Report written: `PHASE_03_FINAL_VERIFICATION_GAP_ASSESSMENT.md` (the path existed as an empty untracked file and has been populated).
- Application/test files changed: none.
- Tests and live requests executed in this assessment: none.
- Database connections, writes, migrations, account creation, and company-record changes: none.
- Existing repository changes: preserved; this report remains uncommitted.
- Deliverables 5–8 remain **Partially complete / Pending final QA**, as detailed above. No deliverable is promoted to complete on source existence alone.

## 10. Later PostgreSQL verification addendum — 2026-12-21

The original assessment above was a point-in-time gap review with no tests run. The later [PostgreSQL integration and final verification report](PHASE_03_POSTGRESQL_INTEGRATION_AND_FINAL_VERIFICATION_REPORT.md) records fresh, safe evidence:

- The local read-only connection confirmed `project_atlas_1000_verify`, PostgreSQL 17.12, migrations 001–013, 1,001 companies, 18 public base tables, and one documentation view.
- The guarded database-backed discovery suite passed **50/50** tests and asserted unchanged table fingerprints.
- The importer `--verify-only` command passed **36/36** checks without writes.
- Backend non-database tests passed **47** with **94** database tests skipped; frontend tests passed **63**; typechecks and production builds passed.
- Fresh GET checks through the local API and Vite `/api` proxy succeeded. All 18 public base-table counts and content fingerprints matched before/after current safe tests.
- No migration, write suite, admin account creation, restore, or database mutation occurred. A checksum-valid backup exists, but it predates migration 013; no fresh restore was attempted because creating another database was prohibited.

Updated status: Deliverable 5 remains **Partially Complete** (public read integration freshly verified; authenticated writes not freshly run); Deliverable 6 remains **Partially Complete** (no real-admin login or write-based rate-limit test); Deliverable 7 remains **Partially Complete** (no create/edit/archive/restore/draft-write/CSV-retry lifecycle run); Deliverable 8 remains **Partially Complete / Pending final QA** (no fresh performance benchmark or post-fix admin browser pass). All database-writing verification still requires explicit approval for a synthetic-only disposable database and temporary research root.

## 11. Current synthetic lifecycle and browser verification addendum — 2026-12-21

The original assessment and its later addendum predate the authorized synthetic-only run described in the [PostgreSQL integration report](PHASE_03_POSTGRESQL_INTEGRATION_AND_FINAL_VERIFICATION_REPORT.md). This section supersedes their statements that no write tests were run or that synthetic database creation still needs approval. It does not supersede the limitations around primary-data restore, real-account access, and live authenticated browser QA.

### Verification outcomes

- **Deliverable 5 — Backend API integration: Complete for the documented application workflows.** Backend suite passed 141/141 tests, including 50 read-only primary discovery tests and synthetic auth/company/draft/evidence/archive/restore/CSV-sync/rate-limit/timeout tests. Fresh read-only browser/API requests exercised the public listing, search, subcategory filter, pagination, profile, industries, and filters. No claim is made that each of the 37 method/path combinations was manually called; route-guard and endpoint tests provide automated coverage.
- **Deliverable 6 — Authentication and permissions: Partially Complete.** Synthetic login, token verification, protected/forbidden routes, safe redirect handling in frontend tests, and login rate limits passed. No real administrator account credentials were used, so live primary-account sign-in remains unverified.
- **Deliverable 7 — Data management: Complete for synthetic automated workflow verification.** Synthetic tests passed for create/required-field validation, duplicate blocking, draft save/retrieve after API-process restart/resume/discard, edit persistence, source/evidence associations, archive read-only inspection, safeguarded restore, and CSV synchronization failure/retry/recovery. Run-scoped records were cleaned and fingerprints matched. The equivalent authenticated browser workflows were not manually exercised.
- **Deliverable 8 — Final QA: Partially Complete.** Public browser regression, frontend unit tests, backend integration tests, typechecks/builds, and low-volume fresh performance samples are recorded. Post-fix authenticated browser lifecycle testing, mobile viewport recheck, manual screen-reader/contrast review, cold/load/browser-render measurements, and an agreed performance baseline remain outstanding.

### Workflow matrix current state

| Workflow | Automated evidence | Remaining gap |
|---|---|---|
| Company creation and validation | Synthetic create and invalid-input tests passed | Authenticated browser submission not observed |
| Duplicate prevention | Synthetic backend duplicate tests and frontend wizard tests passed | Browser acknowledgement flow not manually repeated |
| Draft save | Synthetic persistence test passed | None for tested API lifecycle |
| Draft retrieval after refresh/re-login | Retrieval after independent API-process restart passed | Real-account browser session not tested |
| Draft resume/discard | Synthetic resume/discard tests passed | Browser confirmation not observed |
| Existing company edit/update persistence | Synthetic edit test passed | Browser edit/save not observed |
| Archive and restore | Synthetic archive, inspection, and restore-guard tests passed | Browser lifecycle not observed; no primary company was changed |
| Evidence/source protection | Synthetic relationship and archived read-only tests passed | Manual browser inspection not repeated |
| CSV synchronization/retry | Synthetic failure/retry/recovery tests passed with header-only CSV fixtures | No live browser sync against real research exports |

### Test target and remaining approval boundary

The write-test target `project_atlas_synthetic_20261221_f7653b14` is local, synthetic-only, migration-current through 013, and retained by design. The harness requires an explicit synthetic database name plus local PostgreSQL, validates the connected database, rejects non-synthetic pre-existing records, and verifies cleanup fingerprints. The legacy production-derived `project_atlas_1000_api_test` was not used. The primary `project_atlas_1000_verify` was used only for guarded read-only discovery and GET requests and remains at 1,001 companies.

Safe checks already run successfully: full backend suite with guarded target separation, frontend tests, TypeScript checks, production builds, read-only browser/API checks, backup archive listing, and local latency sampling. No further account creation, primary writes, migration, or full restore is needed to reproduce these results.

A fresh restore of the pre-013 backup into a new target would copy primary-company data and require another database. That operation and any production-data clone remain **not approved and not performed**. Fresh real-administrator sign-in also remains unverified because account credentials are not available and must not be sought or exposed.

### Current status

The synthetic database-backed verification gaps for Deliverables 5–7 are substantially closed by executed automated tests; only Deliverable 6's live real-account verification remains partial. Deliverable 8 remains partial pending the specifically listed manual/browser/performance work. Deliverable 1 remains partial pending a current-schema restore rehearsal; the application-to-primary PostgreSQL read path and primary data integrity are verified. No task is marked complete solely on code presence.

## 12. Final root-cause and sign-off update — 2026-12-21

The later [completion and sign-off report](PHASE_03_FINAL_COMPLETION_AND_SIGNOFF_REPORT.md) supersedes the earlier pending-restore statements and records the final evidence.

- **Primary database writes:** PostgreSQL 17.12 connection, migration 001–013 state, schema access, and `SELECT/INSERT/UPDATE/DELETE` privileges for the app role were verified. No DB permission or migration defect was found. Primary writes were not attempted because no authorized admin login was available and local browser automation was blocked by the sandbox; the user did not enable browser access. No authentication bypass or credential collection was attempted.
- **Draft safety:** the baseline contains one administrator-owned draft. `POST /api/admin/companies` clears the current administrator's draft. The user approved an in-memory snapshot/restore procedure, but no authenticated create was executed, so the draft remains unchanged.
- **Backup/restore:** completed. The fresh primary backup was checksummed and listed, then restored into the retained `project_atlas_restore_verify_20261221_f7653b14`. All table fingerprints, company ID digest, migrations, constraints, indexes, and views matched.
- **Synthetic workflows:** the fresh backend suite passed 141/141 with primary reads and synthetic writes. A separate synthetic API benchmark verified login, create/children/evidence, update, archive, restore, public archive hiding, and cleanup. An initial benchmark cleanup-script error rolled back; the exact synthetic rows were then safely removed and final counts/fixtures verified.
- **Performance:** fresh primary read API measurements and synthetic admin API measurements are recorded in the testing/performance and authoritative sign-off reports. No SLO was supplied; no speculative index/configuration changes were made.
- **Browser QA:** authenticated admin UI, responsive mobile, keyboard, accessibility, and console/network review remain blocked by the sandbox's denied computer-use cache path and unavailable user authentication. Public browsing and live HTTP checks do not substitute for those checks.

### Updated completion status

| Requirement area | Status | What remains |
|---|---|---|
| PostgreSQL primary connectivity, migration/schema integrity, read path | **Verified** | None for read-only access |
| Backup/restore | **Verified** | Keep the local backup moved to a durable approved location before relying on it operationally; restore DB is intentionally retained |
| Synthetic DB-backed admin lifecycle | **Verified** | None for tested API workflows; browser E2E is separate |
| Original-primary API write lifecycle | **Blocked** | Existing admin must authenticate locally; preserve and compare the existing draft and baseline around the authorized synthetic record lifecycle |
| Authenticated browser QA | **Blocked** | Sandbox policy must permit the computer-use service cache path; then user enters credentials locally without sharing them |
| Performance | **Measured, no SLO** | Agree on an SLO/load profile before claiming performance acceptance |

Do not mark Phase 03 complete until primary API writes and authenticated browser regression are actually completed. The current blockers are external access/user-state prerequisites, not a discovered database privilege or synthetic API workflow defect.

## 13. Latest executed verification update — 2026-12-21

This update supersedes earlier statements in sections 1–12 that no primary API write workflow was executed, that the latest suites were 141/63, or that draft retrieval had no explicit user-facing chooser. The versioned draft API and explicit draft-selection UX are documented in the [backend API guide](docs/api/BACKEND_API_DOCUMENTATION.md) and [frontend component guide](docs/frontend/FRONTEND_COMPONENT_DOCUMENTATION.md).

### Deliverable 5 — current API verification

The backend suite passed **144 tests across 8 files**. An authenticated API lifecycle was also performed against `project_atlas_1000_verify` with a temporary QA admin and uniquely scoped temporary companies. It exercised login, `/auth/me`, unauthorized rejection, validation, duplicate blocking, create/update, search/filter/pagination, public/admin profiles, source/evidence associations, draft version conflicts/preservation/explicit publication, archive/read-only inspection/restore, and CSV sync/retry.

| Verification type | Result |
|---|---|
| Current automated API/unit/integration tests | 144 passed; no failures |
| Current authenticated live API lifecycle | Key read/write workflows above passed; temporary rows/admin cleaned |
| Fresh primary GET checks / performance samples | Existing read samples and query plans remain documented in the final testing report; not rerun in this update |
| 37 documented method/path combinations | Existing test and route coverage remains; not every combination was individually called live in this update |
| Browser-mediated API integration | Not verified; Playwright browser launch was blocked before test bodies |

Final read-only checks matched all primary table fingerprints and company IDs to the pre-test baseline. The primary still contains exactly 1,001 approved company records; original administrator and saved draft unchanged. No migration was run.

### Deliverable 6 — current authentication and permission matrix

| Behavior | Evidence | Current limitation |
|---|---|---|
| Administrator login | Temporary QA admin authenticated through API; backend tests also pass | Existing administrator's real browser sign-in not tested |
| Token verification / current-user route | `/auth/me` passed; token and auth middleware covered by backend tests | No claim of browser token persistence/re-login |
| Unauthorized access | Missing/invalid authorization rejected in API verification and tests | Browser UI unauthorized state not executed post-fix |
| Forbidden and protected routes | Covered by backend auth tests and current route behavior checks | No role matrix beyond the implemented admin role |
| Login rate limiting | Backend integration tests passed; the current full suite passed | No new stress test or real-user rate-limit test |
| Safe return destinations | Frontend tests cover allowlisted same-origin redirects and unsafe destinations | Browser redirect flow not executed because Chromium did not start |
| Logout | Component and route behavior exists in the suite | Playwright logout test was discovered but not executed; server-side token revocation is not claimed |

### Deliverable 7 — workflow verification matrix

| Workflow | Frontend evidence | Backend/API/database evidence | Status / missing check |
|---|---|---|---|
| A. Company create and required-field validation | Component tests cover wizard behavior | Actual API validation/create passed; PostgreSQL row lifecycle cleaned | API verified; authenticated browser submission pending |
| B. Duplicate prevention | Wizard component tests cover warning/acknowledgement | Duplicate API request was blocked | Browser acknowledgement flow pending |
| C. Draft save | Component tests and versioned API contract | Save/version-conflict tests and current API lifecycle passed | Verified through automated/API paths |
| D. Draft retrieval after refresh/re-login | UI exposes explicit resume/keep/discard selection | Prior integration tests retrieve after API-process restart; draft data and version behavior were exercised | Browser refresh/re-login not executed |
| E. Draft resume/discard/publish | Component tests cover chooser and publish acknowledgement | Resume/discard/preservation lifecycle covered by integration suite; current API checked preservation and explicit publication | Browser interactions pending |
| F. Existing company edit/update persistence | Admin component tests cover edit form | Current authenticated update request persisted and read back | API verified; browser save pending |
| G. Archive and restore | Admin page controls are covered by source/component evidence | Archive inspection, public exclusion, restore safeguards passed through API/integration tests | API verified; browser lifecycle pending |
| H. Evidence and source protection | Company profile/admin UI component coverage | Source/evidence create/read and archived read-only protection covered | Automated/API verified; visual browser inspection pending |
| I. CSV sync and retry | Sync status is available in admin UI | Failure/retry/recovery passed in isolated integration tests; current API sync/retry was exercised with isolated research root | Backend/API verified; browser status display pending |

### Deliverable 8 — final regression and test status

| Check | Current result |
|---|---|
| `npm --prefix backend test` | **PASS** — 8 files, 144 passed, 0 failed |
| `npm --prefix frontend test` | **PASS** — 4 files, 64 passed, 0 failed |
| `npm run typecheck` | **PASS** — backend and frontend |
| `npm run build` | **PASS** — backend and frontend |
| Playwright `--list` | **PASS** — three tests discovered |
| Playwright execution | **BLOCKED** — `bootstrap_check_in ... Permission denied (1100)` at Chromium startup; zero test bodies ran |
| `git diff --check` | **PASS** |

Post-fix browser login/protected navigation, duplicate acknowledgement, draft retrieval, edit, archive/restore, responsive behavior, accessibility, and CSV-sync UI status remain pending. No Playwright assertion failed because execution never reached any test. The browser permission denial must be resolved by the host sandbox; do not retry by launching Chromium through another route.

### Isolated target, cleanup, and approval boundary

- The authorized API write lifecycle used the existing primary only for the temporary, uniquely marked QA records described above. Exact cleanup and full before/after fingerprints confirmed no approved company or saved admin state changed.
- The dedicated synthetic database remains the appropriate target for future write-heavy browser tests. The browser suite requires an already provisioned synthetic administrator and duplicate-match fixture; it does not provision or automatically clean created companies. Before any rerun, use only a disposable synthetic target, record exact fixture/created IDs, and confirm cleanup scope.
- No migration, database creation, restore, or additional account creation is needed for the completed evidence. Do not run browser mutation tests against the primary. No credentials were printed or included in this report.

### Current status and sequence

Deliverables 5–8 remain **Partially Complete**: authenticated API lifecycle and automated regression evidence are current, but not every documented route was freshly invoked, real-account browser sign-in and post-fix admin browser flows remain unverified, and manual mobile/accessibility/performance acceptance is outstanding.

Recommended next steps: (1) run the already prepared Playwright suite only in the isolated synthetic environment after establishing fixture cleanup; (2) resolve host permission for Chromium without bypassing the sandbox; (3) complete desktop/mobile authenticated regression and manual accessibility checks; (4) agree on a performance SLO/load profile before claiming performance acceptance; (5) update sign-off only from captured test output. No primary database write approval is requested for those next steps.

## 14. Synthetic-only continuation and final browser blocker — 2026-12-22

This update supersedes earlier addenda where the test totals or synthetic-admin inventory differ. No original-primary database connection or write was used during this continuation.

### Browser launch investigation

- Installed package: `@playwright/test` **1.66.1**.
- Playwright-pinned browser: **Chromium 161.0.8219.4**, downloaded successfully into temporary storage and invoked for a no-network smoke test.
- Result: the Chromium child process exited with `SIGTRAP` after `bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer: Permission denied (1100)`. This occurred before opening a page. The launch denial persisted after explicit user approval; no alternative browser/tool was used to bypass it.
- The system Google Chrome version **159.0.8154.112** was not used because it is not the Playwright-pinned browser. The prior Playwright cache lacked an installed browser and its `.links` directory; browser download itself succeeded.
- The temporary pinned browser download was removed. The root cause of the remaining blocker is the session sandbox's denial of Chromium Mach service registration, not a Playwright assertion.
- **Playwright execution: 0 test bodies.** No browser workflow is marked passed.

### Executed non-browser verification

| Check | Result |
|---|---|
| Backend suite on synthetic write target | **94 passed, 50 skipped, 0 failed** (7 files passed, primary-read discovery file skipped) |
| Frontend suite | **64 passed** (4 files) |
| Backend/frontend typechecks | **PASS** |
| Backend/frontend production builds | **PASS** |
| `git diff --check` | **PASS** |

The backend process received an explicit synthetic `DATABASE_URL`; an immediate read-only `SELECT current_database()` verified `project_atlas_synthetic_20261221_f7653b14`. The primary discovery-test URL was unset. The exact pre-existing QA admin ID/e-mail was allowlisted by the write-test guard; the guard refused any other admin or business data.

Post-suite read-only inventory confirmed the same one QA administrator, no company/draft/source/evidence/verification/location/offering/contact/sync/rate-limit rows, and the original 2 synthetic industries / 4 subcategories. The integration suites' before/after fingerprints passed; the pre-existing QA admin and synthetic taxonomy were preserved.

### Updated gap matrix

| Deliverable | Current status | Exact remaining evidence |
|---|---|---|
| 5. Backend API integration | **Partially Complete** | Prior API lifecycle evidence remains; current synthetic backend suite passed 94 tests. The 50 read-only discovery tests were skipped to avoid the primary, and not every documented route was newly invoked. |
| 6. Authentication/permissions | **Partially Complete** | Backend auth/permission tests ran on synthetic and passed. No browser login/logout/session behavior ran. The existing synthetic QA admin was preserved; no password reset or credential exposure occurred. |
| 7. Data validation/management | **Partially Complete** | Synthetic backend lifecycle suite passed and cleanup was verified. No browser create/edit/draft/publish/discard/archive workflow ran. |
| 8. Final QA | **Partially Complete** | Unit/integration tests, typechecks/builds passed; Playwright smoke launch blocked and E2E bodies did not execute. |

The checked-in Playwright scenarios also require further work before they can substantiate all requested coverage: the fresh synthetic baseline has fewer than two pages of companies, and the suite does not yet assert draft discard/version-conflict UI, unchanged draft version/timestamp across independent creation, console errors, or failed requests. These are test-coverage gaps, not passing results.

### Required external action

The current execution sandbox must allow the pinned Chromium child process to register `org.chromium.Chromium.MachPortRendezvousServer`. User approval alone did not change that policy. Do not retry by launching through another tool or disabling macOS protections. Until the host policy permits this operation, authenticated browser QA cannot be completed in this session and Phase 03 cannot be signed off.