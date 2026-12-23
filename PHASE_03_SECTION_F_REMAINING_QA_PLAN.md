# Project Atlas — Phase 03 Section F: Remaining QA Execution Plan (F2–F6)

**Prepared by:** Antigravity (Independent QA Engineer)  
**Date:** Original plan 2026-12-21; updated 2026-12-22  
**Stage:** Synthetic-only backend testing executed and cleaned. Browser QA remains **BLOCKED** before E2E test bodies because Chromium Mach bootstrap registration is denied by the session sandbox.  
**Status:** Section F is **not complete**.

---

## 1. Current Verified State & Readiness

| Item | Status | Evidence Source |
| --- | --- | --- |
| Primary DB (`project_atlas_1000_verify`) | 1,001 companies, migrations `001`–`013` applied, `ready` | Live `GET http://localhost:3001/api/health/ready` (`{"status":"ready","database":"connected","migrations":"current"}`); [Migration 013 report](file:///Users/nitishkumar/Documents/project-atlas-main/PHASE_03_SECTION_E_MIGRATION_013_EXECUTION_REPORT.md) |
| Existing disposable DB (`project_atlas_1000_api_test`) | **Available & clean**, but has **1,000 companies** (no Facilio) | Verified read-only via `psql`: `migrations=13`, `has_013=1`, `companies=1000`, `archived=0`, `admin_users=0`, `rate_limits=0`, `drafts=0` |
| Live Browser Connection | **Active** (default Chrome profile) | `list_pages` succeeded (13 open tabs, including `http://localhost:5173/dashboard` selected) |
| Copilot F1 Frontend Fixes | Present in working tree (`167` uncommitted entries on `main`, 53 modified tracked files) | [F1 Defect Resolution Report](file:///Users/nitishkumar/Documents/project-atlas-main/PHASE_03_SECTION_F1_DEFECT_RESOLUTION_REPORT.md) (previously reported: frontend `63/63`, typecheck & build passed; **not re-run in this prep stage**) |
| Backend Automated Baseline | Previously reported `141/141` passed; `117` test declarations across 8 files | [Migration 013 report](file:///Users/nitishkumar/Documents/project-atlas-main/PHASE_03_SECTION_E_MIGRATION_013_EXECUTION_REPORT.md); direct `grep` count of `it`/`test` blocks (`19+6+9+9+31+2+37+4`) |
| Frontend Automated Baseline | Previously reported `63/63` passed; `63` test declarations across 4 files | [F1 Defect Resolution Report](file:///Users/nitishkumar/Documents/project-atlas-main/PHASE_03_SECTION_F1_DEFECT_RESOLUTION_REPORT.md); direct `grep` count (`26+14+12+11`) |
| Known Limitations Register | **25 open / 21 resolved** (`RES-21` closed `FE-2`) | [KNOWN_LIMITATIONS_AND_ISSUES.md](file:///Users/nitishkumar/Documents/project-atlas-main/docs/KNOWN_LIMITATIONS_AND_ISSUES.md) |
| Primary `research/archive/` | Absent (0 archived records in primary DB) | Confirmed previously; untouched |
| Tooling available | `psql`, `pg_dump`, `pg_restore` in `/opt/homebrew/bin/` | Confirmed via `which` |

> **Important:** Previously reported test counts (`141/141` backend, `63/63` frontend, `36/36` importer) are treated strictly as **prior baseline reports**, not new QA results. They will be freshly re-executed in **F6**.

---

## 2. Completed vs Pending Checks

To avoid repeating Section F1:

| Area | Already Verified (Do NOT Repeat) | Still Pending (F2–F6) |
| --- | --- | --- |
| **F1 Public Read-Only Browser QA** | Landing, `/companies` listing (1,001), pagination, per-page `50`, sorting, search, 9 combined filters incl. comma `employee_range`, global search, Stripe & Facilio profiles, 20 industries (sum 1,002) & subcategory drill-down, 6 error/empty/help routes, light/dark theme, sidebar collapse, desktop/tablet/mobile visual checks, 6 signed-out redirects w/ 0 `/api/admin/*` calls | **Re-verify only the F1-changed controls:** signed-out `Workspace` breadcrumb → `/companies` (`FE-2`/`RES-21`), single breadcrumb on `/admin/companies/new`, empty archived copy, a11y attributes on updated controls, and post-login `/account` & `/onboarding` redirects |
| **F1 Admin Read-Only Browser QA** | `/dashboard`, `/account`, `/admin/companies` (`Active`, `Archived`, `All`, identity filter, search), Stripe 9-tab navigation, `Archive company` modal safeguard (cancelled) | Live browser verification of Copilot's **8 F1 fixes** (especially duplicate halt on Step 1, `archived` duplicate badge, read-only archived inspection view) |
| **Section D Authentication** | Automated token/password/rate-limit/revocation/route-guard tests (`app.test.ts`, `auth.test.ts`, `admin.integration.test.ts`, `shared-login-rate-limiter.integration.test.ts`); live anonymous 401 sweep; live owner session confirmed active in F1 | End-to-end login redirect for `/account` & `/onboarding` + unsafe targets; confirm sign-out behavior on disposable session (`TST-1` note: owner already has active session, document sign-out check without disrupting primary session) |
| **F2 Functional Workflows** | Backend integration API tests (31 declarations in `admin.integration.test.ts`); mocked frontend tests (`admin.test.tsx`, 26 declarations) | **Live browser write workflows (`TST-2`):** draft save/reload/restore/discard, atomic create + double-submit guard, duplicate halt & acknowledgement, edit all 9 sections w/ confirmation diffs & field-level errors, child CRUD & evidence-cited delete refusal, classification/business-type replacement, add source, identity & verification review, field-evidence review, CSV retry banner (`TST-5`) |
| **F3 Archive & Restore Lifecycle** | Backend integration lifecycle test on `project_atlas_1000_api_test`; mocked frontend tests for archive/restore/read-only inspection | **Live browser end-to-end lifecycle** on disposable DB + temp CSV root: archive → hidden publicly / counts −1 / `404` / read-only archived inspection view (sources, evidence, history visible, no edit controls) / `archived: true` duplicate badge / DB `DELETE` trigger block → restore → visible again / counts restored / 2 audit history rows |
| **F4 CSV & DB Consistency** | Unit tests in `research-csv-sync.test.ts` (9) & `research-import.test.ts` (9); prior `db:import --verify-only` `36/36` on primary DB | Full isolated round-trip on a **copied `research/` tree**: active CSV removal on archive, `research/archive/` + `archived_companies.csv` creation, import refusal when exports contain archived rows, `db:import --verify-only` (archived + restored states), restore back to active CSVs, `CSV-5` format diff documentation, `manual_company_csv_sync` status transitions, startup recovery check |
| **F5 Application Performance** | Statement timeout rollback test (`database-timeout.integration.test.ts`, 2) | **Not previously benchmarked:** API latency (p50/p95/max) across list, search, multi-filter, sort, profile, industries, filters, readiness on 1,001 companies; frontend load/filter responsiveness & production bundle sizes; slow-query check (`EXPLAIN ANALYZE` read-only) |
| **F6 Final Regression** | Prior runs before F1 edits | **Fresh full run after all F2–F5 checks:** backend 8 files (`read` + `write` integration DBs), frontend 4 files, both typechecks, both production builds, 3 Python research test scripts, primary DB `db:import --verify-only`, live smoke check on `:5173`/`:3001`, primary DB fingerprint/count intact (`1,001`), repo cleanliness check |

---

## 3. Automated Test Coverage Map vs Remaining Gaps

### Already Covered by Automated Tests (Verify by Re-running in F6)
- **Backend unit & route (`43` declarations):** `app.test.ts` (19: health/readiness, CORS, HSTS, validation, timeouts, DB errors, route-wide auth across all admin routes, GET-only public routers), `auth.test.ts` (6: scrypt, JWT, config validation, SQL parameterization, LIKE escaping), `research-import.test.ts` (9: archived-row matching, CSV parser, uuidV5, import plan/conflicts), `research-csv-sync.test.ts` (9: date format, malformed CSV, audit merge, staged publication, journal roll-forward & recovery).
- **Backend integration (`74` declarations):** `admin.integration.test.ts` (31: auth, rate limits, drafts, atomic create, outbox enqueue, CSV-originated skip, retry/recovery, Facilio preservation, duplicate prevention, rollback, company/profile/classification/business-type/child CRUD, sources, identity, verification, field-evidence review, archive/restore lifecycle), `discovery.integration.test.ts` (37: list, paging, search, filters, sorting, Stripe/Amazon profiles, industries/subcategories/filters), `shared-login-rate-limiter.integration.test.ts` (4: cross-pool & multi-process limiter, fail-closed), `database-timeout.integration.test.ts` (2: normal query & timeout rollback).
- **Frontend (`63` declarations):** `admin.test.tsx` (26: auth redirects incl. `/account` & `/onboarding` & unsafe targets, breadcrumbs, duplicate wait/halt/badge, empty archived copy, a11y attributes, read-only archived inspection, restore reason validation, drafts/migration, edit confirm/errors, evidence-cited delete block, verification/identity/profile rules, archive/restore), `discovery.test.tsx` (14), `lib.test.ts` (12), `workspace.test.tsx` (11).
- **Research Python (`3` scripts):** `test_company_export_preservation.py`, `test_research_http_audit.py`, `test_spreadsheet_safe_export.py`.

### Genuine Remaining Gaps
1. **Live browser execution of Copilot's F1 fixes** (F1 defect report explicitly used synthetic fixtures only).
2. **Live browser write/lifecycle execution (`TST-2`, `TST-5`)** against a real Express + PostgreSQL + CSV stack (not mocked fetch).
3. **Frontend automated coverage gaps (`TST-3`, low priority — report only unless approved):** CSV-sync retry UI, field-evidence review modal, editing products/services, and `/account` page.
4. **Broader accessibility audit (`TST-4`):** DevTools scanner re-check after Copilot's fix, keyboard tab order, contrast in light/dark themes, and 400% zoom spot-check.
5. **Performance benchmarking (F5):** No latency baseline or bundle-size report exists yet.
6. **Fresh full-stack regression (F6):** Backend tests have not been re-run alongside Copilot's latest frontend state.

---

## 4. Test Environment & Data Safety Strategy

### Recommended Isolated Environment (Zero Risk to Primary Data)
| Component | Primary (UNTOUCHED) | Disposable QA Target (Proposed) |
| --- | --- | --- |
| Database | `project_atlas_1000_verify` (1,001 companies) | Option A (recommended): **new clone** `project_atlas_f_qa_temp` created via `createdb -T project_atlas_1000_verify project_atlas_f_qa_temp` (contains all 1,001 companies incl. Facilio & migration 013).<br>Option B: existing `project_atlas_1000_api_test` (1,000 companies, no Facilio; already has migration 013). |
| Research CSV root | `project-atlas-main/research/` | Temporary copy outside the repo (e.g. `/tmp/atlas-f-qa-research/`) passed via `ATLAS_RESEARCH_ROOT` |
| Backend API | `http://localhost:3001` | Separate instance on **`http://localhost:3002`** pointing at disposable DB + temp CSV root + `CORS_ORIGIN=http://localhost:5174` |
| Frontend UI | `http://localhost:5173` | Separate Vite dev server on **`http://localhost:5174`** with `API_PROXY_TARGET=http://localhost:3002` |
| Admin account (for F2/F3 browser writes) | Existing owner account in primary DB (never modified) | **Do NOT create an account in primary DB.** Requires owner decision (Section 9): either owner signs into the isolated `:5174` app using an approved account on the **disposable DB copy**, or approves creating a throwaway QA admin **only** inside the disposable DB (dropped at cleanup). |
| Backend integration suites (F6) | `ATLAS_IT_READ_DATABASE_URL` → `project_atlas_1000_verify` (read-only w/ fingerprint check) | `ATLAS_IT_WRITE_DATABASE_URL` → `project_atlas_1000_api_test` (existing documented write-test target) |

### Data Safety Rules During Execution
1. Capture pre-QA table counts/fingerprints for `project_atlas_1000_verify` and verify **identical** post-QA counts/fingerprints.
2. Never pass `project_atlas_1000_verify` as `DATABASE_URL` for any mutating server or test.
3. Never point a mutating server at the repository's canonical `research/` directory.
4. Keep Facilio (`DQ-1`, `DQ-2`) unmodified on the primary DB.
5. Minimize `evaluate_script` calls in the browser (use `take_snapshot`, `take_screenshot`, `list_network_requests`, `get_network_request`, `click`, `fill`) to avoid repeated permission prompts.
6. After F2–F4 finish, stop the temporary `:3002` / `:5174` servers, remove `/tmp/atlas-f-qa-research/`, and drop `project_atlas_f_qa_temp` (only after owner confirms evidence is complete).
7. Leave all existing Git working-tree changes intact; never commit, push, reset, or clean.

---

## 5. Exact Test Cases (F2–F6)

### F2 — Functional Workflow Testing (Isolated `:5174` / `:3002` Stack)

| ID | Workflow | Steps | Expected Result | Evidence |
| --- | --- | --- | --- | --- |
| **F2-01** | F1 fix: `Workspace` breadcrumb (`FE-2`/`RES-21`) | Signed-out tab on `/companies`, `/industries`, `/help` → click `Workspace` | Navigates to `/companies` (not `/dashboard` / `/admin/login`). Signed-in tab retains `/dashboard`. | Screenshot + URL |
| **F2-02** | F1 fix: Login redirect (`/account`, `/onboarding`, unsafe targets) | Signed-out tab visits `/account` → signs in; repeat for `/onboarding` and `?` / unsafe `from` | `/account` returns to `/account`; `/onboarding` respects completion flag; external/unsafe targets rejected to safe default. | URL trace + screenshot |
| **F2-03** | F1 fix: Duplicate breadcrumb & empty archived copy | Open `/admin/companies/new` and `/admin/companies?archived=archived` | Exactly 1 breadcrumb nav on wizard; archived empty state says `"No archived companies"` with no `"Clear search"` button. | Screenshots |
| **F2-04** | F1 fix: Duplicate-check halt & stepper guard | Enter `Stripe` on Step 1 → click **Continue** → also click Step 2 in stepper | Wizard **waits** for duplicate check and **stays on Step 1** showing warning + link; stepper cannot bypass until `"Continue as a separate company"` is clicked. Changing name clears prior match/acknowledgement. | Network `200` + screenshots |
| **F2-05** | Draft persistence (`admin_company_drafts`) | Partially fill wizard → click **Save draft** → reload page → verify restored → test **Cancel / Discard** | Draft persists in PostgreSQL across reload; discard removes row (`DELETE /api/admin/company-draft` `204`). Note `FE-3` (`window.confirm`) behavior. | Network + screenshot |
| **F2-06** | Atomic company creation & double-submit | Create synthetic `"QA Atlas Test Corp"` with profile, primary classification, business type, HQ location, offering, contact, and accessed source | `POST /api/admin/companies` `201`; draft cleared; single record created even on rapid double-click; visible on `/companies` and `/companies/:id` (`total` increments by +1). | API response + screenshots |
| **F2-07** | Exact duplicate block | Attempt to create a second company with same website host / legal name + country | Backend rejects `409 DUPLICATE_COMPANY` / `DUPLICATE_COMPANY_WEBSITE`; no partial row created. | API `409` + UI alert |
| **F2-08** | Edit all 9 sections & validation | On `"QA Atlas Test Corp"`: edit Details, Profile (test paired rule: `founded_year` without `basis`), Classifications (move primary safely), Business types, Locations (add/edit/delete uncited), Offerings (add/edit/delete), Contacts (add/edit/delete), Sources (add new source), Verification & Identity (attempt `verified` without source → blocked; then with source), Field evidence (review status) | Confirmation dialog shows old→new diff; partial `PATCH` sends changed fields only; API errors display inline; evidence-cited child records hide Delete & API refuses `409 RECORD_HAS_EVIDENCE`; changes persist after reload. | Screenshots + API statuses |
| **F2-09** | CSV-sync retry (`TST-5`) | Temporarily make temp `ATLAS_RESEARCH_ROOT` non-writable → edit test company → verify `500 CSV_SYNC_FAILED` & DB preserved → restore write permission → click retry / call `POST /api/admin/companies/:id/research-csv-sync` | DB update persists without duplication; retry succeeds `200` and syncs CSVs (`manual_company_csv_sync.status = 'synced'`). | Network + UI banner screenshot |
| **F2-10** | Accessibility spot-check (`TST-4`) | Inspect DevTools Issues panel on discovery, `/admin/companies/new`, `/admin/companies/:id`; keyboard Tab/Escape through dialogs & menus; check dark/light contrast & 400% zoom reflow | Zero missing `id`/`name`/label issues from F1 controls; document any remaining WCAG observations. | DevTools Issues summary + screenshot |

### F3 — Archive & Restore Lifecycle Testing (Isolated `:5174` / `:3002` Stack)

| ID | Check | Steps | Expected Result | Evidence |
| --- | --- | --- | --- | --- |
| **F3-01** | Archive safeguards | Open Archive dialog on `"QA Atlas Test Corp"` → test `<10` char reason and unchecked box | Button stays disabled; direct API call without `confirm: true` or short reason returns `400`. | Screenshot + API `400` |
| **F3-02** | Archive execution & visibility | Archive with valid reason + confirmation checkbox | `200 OK`; warning banner with actor, timestamp, reason; hidden from public `/companies`, global search, `/companies/:id` (`404`), and industry/filter/dashboard counts decrement by `1`. Repeated archive returns `409 COMPANY_ALREADY_ARCHIVED`. | Screenshots + API responses |
| **F3-03** | **F1 fix:** Archived read-only inspection (Finding C) | Open archived `"QA Atlas Test Corp"` at `/admin/companies/:id` | Shows full read-only company/profile facts, classifications, business types, locations, contacts, offerings, sources, field evidence, and verification history **without restoring**. Zero edit/save/delete controls rendered; direct `PATCH` returns `409 COMPANY_ARCHIVED`. | Screenshot + API `409` |
| **F3-04** | **F1 fix:** Archived duplicate badge (Finding A) | In `/admin/companies/new`, enter `"QA Atlas Test Corp"` (or its website host) and click **Continue** | Wizard stays on Step 1; match displays `"Archived"` badge, restore guidance, and link to archived record; API returns `archived: true`. Exact duplicate submit still returns `409`. | Screenshot + API response |
| **F3-05** | Database hard-delete guard | On disposable DB, attempt `DELETE FROM companies WHERE id = '<qa-id>'` (without override) | Refused by trigger `companies_prevent_delete` with SQLSTATE `23001` (`restrict_violation`). | `psql` error output |
| **F3-06** | Restore safeguards & execution | Open Restore dialog → test `<10` char reason (blocked) → restore with valid reason | Repeated restore on active returns `409 COMPANY_NOT_ARCHIVED`; valid restore returns `200`; company reappears publicly with edited fields, original UUID, counts restored (+1), all related rows intact, and **2** audit entries (archive + restore) in `company_verifications` with research/identity status unchanged. | Screenshots + SQL counts |

### F4 — CSV & Database Consistency (Copied Temp `research/` Tree)

| ID | Check | Steps | Expected Result | Evidence |
| --- | --- | --- | --- | --- |
| **F4-01** | Active → Archive CSV mirror | After F3-02, inspect temp `research/` and `research/archive/` | Zero rows for `"QA Atlas Test Corp"` in active CSVs; rows appear under `research/archive/` with matching headers; `research/archive/archived_companies.csv` records `company_id`, `display_name`, `website`, `archived_at`, `archived_by`, `archive_reason`. | Diff/grep counts |
| **F4-02** | Importer protection while archived | Run `npm run db:import -- --database <disposable>` against unmodified repo exports (containing no QA row) or a copy still containing an archived company's rows | Import containing archived company rows is **refused** before writing anything (0 DB rows changed, company stays archived). | CLI output + exit code |
| **F4-03** | Importer `--verify-only` (archived & restored) | Run `db:import --verify-only` against disposable DB + temp CSV root both while archived and after restore | **36/36 checks pass** in both states (note: if cloned from `1001`-company DB, verify Facilio matches too). | CLI output |
| **F4-04** | Restore CSV round-trip & `CSV-5` check | After F3-06, compare active CSVs & `research/archive/` | Rows restored to active CSVs; removed from `research/archive/`; check and log whether `CSV-5` cosmetic formatting diff occurs on `company_research_profiles.csv`. | Row diff summary |
| **F4-05** | Outbox & sync state audit | Query `manual_company_csv_sync` on disposable DB after create/edit/archive/restore | Status ends at `synced`, generation incremented monotonically, `.atlas-sync/` cleaned up (empty). | SQL query output |

### F5 — Application Performance (Read-Only on 1,001-Company Dataset)

| ID | Check | Method | Target / Acceptance Baseline | Evidence |
| --- | --- | --- | --- | --- |
| **F5-01** | API endpoint latency | Run 20 sequential + light concurrent (5-parallel) requests against `:3001` (or cloned `:3002`) for: `/api/health/ready`, `/api/companies?page=1&page_size=20`, `/api/companies?page=1&page_size=100`, `/api/companies?q=stripe`, 9-filter combined query, `/api/companies/:id` (Stripe), `/api/industries`, `/api/filters` | Report p50, p95, max, error rate (0%). Flag any endpoint consistently > `500ms` p95 locally (no timeout `503`). | Timing table |
| **F5-02** | Query plan sanity | Read-only `EXPLAIN (ANALYZE, BUFFERS)` for active list, search, and `filters` queries | Confirm `companies_active_idx` / indexes used appropriately; no runaway seq-scan spikes or errors. | Plan excerpts |
| **F5-03** | Frontend bundle & load metrics | Inspect Vite production build asset sizes (`frontend/dist/assets`) and measure DevTools page load / filter response on `/companies`, `/companies/:id`, `/industries` | Report JS/CSS raw & gzip sizes, DOMContentLoaded / load timing, and note any noticeable jank or layout shift. | Build output + timing |

### F6 — Final Regression Testing

| ID | Check | Command / Action | Expected Result |
| --- | --- | --- | --- |
| **F6-01** | Backend full suite (all 8 files) | `ATLAS_IT_READ_DATABASE_URL=<verify> ATLAS_IT_WRITE_DATABASE_URL=<api_test> npm test --workspace backend` | All tests pass (`0` failed, `0` skipped); primary DB fingerprint check passes inside read suite. |
| **F6-02** | Frontend full suite (all 4 files) | `npm test --workspace frontend` | All `63+` tests pass (`0` failed). |
| **F6-03** | Type checks & production builds | `npm run typecheck && npm run build` | `0` TS errors; both workspaces build cleanly. |
| **F6-04** | Research Python test scripts | Run the 3 `research/scripts/test_*.py` suites | All pass (`0` failed). |
| **F6-05** | Primary DB & CSV parity | `npm run db:import -- --database project_atlas_1000_verify --verify-only` | `36/36` checks pass; `1,001` companies intact; `0` archived; `research/archive/` does not exist in repo. |
| **F6-06** | Live smoke check & repo state | `GET http://localhost:3001/api/health/ready`, `GET http://localhost:5173/api/health/ready`, `GET /api/companies?page_size=1` (`total: 1001`), verify Copilot changes intact in `git status` | Healthy, clean, zero unintended edits. |

---

## 6. Required Evidence for Final Section F Report

Every executed check must record:
- Pass / Fail / Blocked status with exact timestamp.
- Actual vs expected result and HTTP status codes / JSON excerpts (no secrets).
- Browser screenshots for every UI fix and lifecycle state (stored outside repo in artifact directory).
- Console errors / unexpected `401`/`403`/`404`/`500` check.
- Pre- and post-QA primary DB row counts / table fingerprint verification.
- Exact CLI outputs for F4 importer checks, F5 latency tables, and F6 test/build summaries.

---

## 7. Acceptance Criteria to Mark Phase 03 Section F Complete

Section F may be marked **Complete** only when **all** of the following pass:
1. All 8 Copilot F1 fixes verified in a real browser (including `F2-01`–`F2-04`, `F3-03`, `F3-04`).
2. F2 create/draft/edit/child/classification/source/verification/evidence/CSV-retry workflows pass end-to-end on the disposable stack.
3. F3 archive → hidden/read-only/duplicate-protected/delete-guarded → restore lifecycle passes end-to-end.
4. F4 CSV active/archive mirror, importer protection, and `--verify-only` `36/36` pass on the isolated copy.
5. F5 latency, query-plan, and bundle measurements documented with zero critical bottlenecks (or bottlenecks logged in register).
6. F6 fresh regression suites pass 100% (backend, frontend, typecheck, builds, Python tests, primary DB `verify-only`).
7. Primary database (`project_atlas_1000_verify`) and canonical `research/` files are proven unchanged, and temporary disposable resources are cleaned up.
8. Any newly discovered defects are resolved and re-tested, or explicitly accepted & recorded in `docs/KNOWN_LIMITATIONS_AND_ISSUES.md` (with Facilio `DQ-1`/`DQ-2` kept tracked separately as owner decisions).

---

## 8. Unverified / Out-of-Scope Items (Explicitly Tracked)

- Production TLS, `TRUSTED_PROXY_CIDRS`, secret rotation (`OPS-2`).
- Multi-instance shared CSV mount & crash recovery (`OPS-3`, `CSV-2`).
- Server-side logout token revocation (`AUTH-2`).
- Facilio editorial/evidence corrections (`DQ-1`, `DQ-2`) — do not modify during QA.
- Uncommitted Git working tree (`REP-1`) — owner decision before commit/push.

---

## 9. Mutation target and authorization status

The prior request to choose a disposable database/admin strategy is superseded by the Phase 03 final completion directive. That directive authorizes the existing isolated synthetic database `project_atlas_synthetic_20261221_f7653b14`, requires process-level URL override plus independent `current_database()` verification, and identifies one pre-existing QA admin to preserve. No fresh clone or new admin is authorized or needed.

The synthetic database was independently checked read-only and used for the backend integration suite only. No browser server, browser mutation, or browser fixture was created by this continuation. Backend tests created and cleaned run-scoped synthetic rows. Post-suite inventory confirmed the pre-existing QA admin and original synthetic taxonomy were preserved, with no business/draft/evidence/source/sync/rate-limit rows remaining.

Browser launch remains blocked by the session sandbox's Mach bootstrap denial, so no additional approval request for database mutation or authentication is pending. Do not retry by using another tool or bypassing the sandbox.

## 10. Latest execution status and exact remaining work — 2026-12-22

### Executed results

- Backend synthetic-only suite: **94 passed, 50 skipped, 0 failed**; 50 primary-read discovery tests were skipped because the primary URL was unset.
- Frontend suite: **64 passed, 0 failed**.
- Backend/frontend typechecks and production builds: **PASS**.
- `git diff --check`: **PASS**.
- Pinned browser: Playwright 1.66.1 / Chromium 161.0.8219.4. Download succeeded, but the no-write launch failed before page creation with `bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer: Permission denied (1100)` and `SIGTRAP`.
- Playwright test bodies: **0 executed**.

### Remaining work (not passed)

1. Once the host sandbox permits Chromium's Mach bootstrap service registration, run the no-write smoke test and then execute all actual E2E tests against the explicitly verified synthetic database and synthetic backend only.
2. Before claiming full browser coverage, add deterministic fixture setup and exact-ID cleanup for pagination and company tests; add assertions for draft version/timestamp preservation across independent creation, explicit discard, version conflict, console errors, failed API requests, keyboard/focus behavior, and mobile navigation.
3. Execute and capture the browser results for auth/login/logout/protected routes, listing/search/filters/profile, create/update/validation/permissions, full draft save/reload/logout/login/resume/preservation/publish/discard/conflict lifecycle, responsive/accessibility, console/network, then verify exact synthetic cleanup.
4. Rerun the complete relevant suites, typechecks/builds, and diff check after any test/code fixes. Do not repeat primary write/restore verification.
5. Update all final reports from actual test output. Until the browser suite and its coverage gaps are closed, Section F and Phase 03 remain **Partially Complete / Blocked**.

The current external blocker is not a missing package or browser download: the pinned executable fails specifically because the session sandbox denies Chromium's Mach service registration. Do not weaken macOS security or attempt another execution path to evade that policy.
