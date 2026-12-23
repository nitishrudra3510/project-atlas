# Project Atlas — Phase 03 Section F1 Defect Resolution

Date: Original report 2026-12-21; updated 2026-12-22

## 1. Summary

Implemented fixes for the confirmed Section F1 frontend defects and archived-record inspection request. Changes preserve backend duplicate prevention and archive/restore safeguards. No backend source, migrations, database records, real company data, or Git history were changed.

**VERIFIED:** Frontend TypeScript check passed; all 63 frontend tests passed; the frontend production build passed; `git diff --check` passed.

**LIMITATION:** Verification used synthetic frontend API fixtures. No live browser session, primary database, disposable database, archive/restore API mutation, CSV synchronization, or performance test was run as part of this task.

Section F1 is **not marked complete**. Controlled mutation testing, full archive/restore lifecycle and CSV-sync validation, performance benchmarking, and final regression QA remain separate work.

## 2. Baseline and preservation

**VERIFIED:** Before implementation, `git status --short` showed extensive pre-existing changes and untracked reports, research files, source files, and migrations on branch `main`. Relevant UI files were already modified before this task. Those changes were inspected and preserved; edits were integrated rather than reverted or replaced wholesale.

**VERIFIED:** No database commands, migrations, application writes, admin-account creation, commit, push, or deployment were performed.

## 3. Findings and resolution

### A. Duplicate company wizard — Fixed

- **Original problem:** Continue advanced from Basic to Overview immediately after a duplicate check found a match, so the warning was hidden. Direct step navigation could also bypass the check.
- **Root cause:** `next()` awaited `checkDuplicates()` but ignored its result and always changed the step. The step buttons navigated directly.
- **Files changed:** `frontend/src/pages/admin/AdminNewCompanyPage.tsx`, `frontend/src/test/admin.test.tsx`.
- **Fix:** The wizard waits for duplicate-check completion before leaving Basic. Unacknowledged matches keep the user on Basic, including when using the step navigation. The user must choose “Continue as a separate company” before progressing. Changes to duplicate-identifying fields clear the previous matches/acknowledgement; stale in-flight responses are ignored. A failed duplicate request does not advance. Existing backend duplicate prevention is unchanged.
- **Tests added:** Delayed duplicate response remains on Basic until completion; warning is shown on Basic; stepper cannot bypass the warning; acknowledgement allows continuation without a second check.
- **Verification:** Included in passing frontend suite.
- **Status:** **Fixed**.

### B. Archived duplicate indicator — Fixed

- **Original problem:** The frontend response type omitted `archived` and the duplicate panel had no archived label or guidance.
- **Root cause:** Frontend type and rendering did not reflect the backend match response.
- **Files changed:** `frontend/src/api/atlas.ts`, `frontend/src/pages/admin/AdminNewCompanyPage.tsx`, `frontend/src/test/admin.test.tsx`.
- **Fix:** Added `archived: boolean` to the duplicate result type. Archived matches show an “Archived” badge and advise inspection/restoration of the existing record. The separate-company acknowledgement remains a user choice; backend duplicate blocking remains authoritative.
- **Tests added:** Archived fixture displays the badge, guidance, and link to the archived record.
- **Verification:** Frontend test passed with a synthetic archived match. No live archived record was created or changed.
- **Status:** **Fixed**.

### C. Login redirect and unsafe targets — Fixed

- **Original problem:** A protected `/account` redirect was discarded after login. `/onboarding` handling was not explicit, and return-target safety needed a strict boundary.
- **Root cause:** `returnPath()` only accepted `/admin/*` and `/dashboard`.
- **Files changed:** `frontend/src/pages/admin/LoginPage.tsx`, `frontend/src/test/helpers.tsx`, `frontend/src/test/admin.test.tsx`.
- **Fix:** Accepts only known same-origin workspace route paths and rejects external, protocol-relative, backslash, login-loop, and other unrecognized destinations. `/account` is restored after login. An incomplete onboarding redirect returns to `/onboarding`; an already-completed onboarding redirect resolves to `/dashboard`. Normal onboarding fallback behavior remains.
- **Tests added:** Post-login `/account`; incomplete and completed `/onboarding`; external and unsafe return targets.
- **Verification:** Included in passing frontend suite.
- **Status:** **Fixed**.

### D. Workspace breadcrumb for signed-out users — Fixed (FE-2)

- **Original problem:** Signed-out visitors following “Workspace” from public pages were sent to protected `/dashboard` and then to sign-in.
- **Root cause:** The breadcrumb destination did not depend on authentication state.
- **Files changed:** `frontend/src/components/AppLayout.tsx`, `frontend/src/test/admin.test.tsx`, `docs/KNOWN_LIMITATIONS_AND_ISSUES.md`.
- **Fix:** Signed-out visitors are directed to `/companies`; authenticated users retain `/dashboard`.
- **Tests added:** Public and authenticated breadcrumb destination assertions.
- **Verification:** Included in passing frontend suite. The live browser route was not re-run.
- **Status:** **Fixed**. The issue register records the resolution as RES-21.

### E. Duplicate breadcrumbs on the new-company page — Fixed

- **Original problem:** `/admin/companies/new` rendered both the app-level breadcrumb and the page-level “Manage companies / Add a company” breadcrumb.
- **Root cause:** Both layout and page rendered a breadcrumb on this route.
- **Files changed:** `frontend/src/components/AppLayout.tsx`, `frontend/src/test/admin.test.tsx`.
- **Fix:** The app-level workspace breadcrumb is omitted on this route; the more specific page breadcrumb remains.
- **Tests added:** The wizard asserts exactly one breadcrumb navigation.
- **Verification:** Included in passing frontend suite.
- **Status:** **Fixed**.

### F. Archived-company empty state — Fixed

- **Original problem:** An empty archived list displayed generic search/add-company copy and a “Clear search” action despite no search.
- **Root cause:** The admin list used one empty state for all scopes.
- **Files changed:** `frontend/src/pages/admin/AdminCompaniesPage.tsx`, `frontend/src/test/admin.test.tsx`.
- **Fix:** An empty, unsearched archived scope now says “No archived companies” and explains that there are no archived records to inspect.
- **Tests added:** Archived empty-state title/copy and absence of the misleading action.
- **Verification:** Included in passing frontend suite using a synthetic empty response.
- **Status:** **Fixed**.

### G. Accessibility findings — Fixed in affected controls

- **Original problem:** F1 reported four form controls without `id` or `name`, and one without an associated label.
- **Root cause:** Shared search/filter and repeated-form controls relied on ARIA-only labels or lacked stable form attributes.
- **Files changed:** `frontend/src/components/CompanyFilters.tsx`, `frontend/src/components/SearchInput.tsx`, `frontend/src/components/GlobalSearch.tsx`, `frontend/src/components/RecordForm.tsx`, `frontend/src/pages/CompaniesPage.tsx`, `frontend/src/pages/admin/AdminCompaniesPage.tsx`, `frontend/src/pages/admin/AdminNewCompanyPage.tsx`, `frontend/src/pages/admin/AdminCompanyPage.tsx`, `frontend/src/pages/admin/LoginPage.tsx`, `frontend/src/test/admin.test.tsx`.
- **Fix:** Added IDs/names and explicit label associations to search, filter, year-range, repeated form, login, and lifecycle controls. Existing labels and keyboard behavior are preserved.
- **Tests added:** Visible controls on discovery and the initial company-entry form are checked for IDs, names, and associated labels or accessible names.
- **Verification:** Included in passing frontend suite. A browser accessibility scanner, screen reader, contrast check, and 400% zoom audit were not run.
- **Status:** **Fixed** for the reported missing attributes/association; broader accessibility conformance remains **not verified** (TST-4 remains open).

### H. Archived company inspection without restoring — Fixed

- **Original problem:** Admin detail pages hid all company content when a record was archived, leaving no way to inspect sources, evidence, and verification history before deciding whether to restore.
- **Root cause:** `AdminCompanyPage` rendered the editor only when `data.archive` was null and rendered no alternate archived view.
- **Files changed:** `frontend/src/pages/admin/AdminCompanyPage.tsx`, `frontend/src/test/admin.test.tsx`.
- **Fix:** Archived admin profiles now render a read-only inspection view of company/profile information, classifications, business types, locations, contacts, products/services, sources and source evidence, field evidence, and verification history. Mutating editor controls remain absent. The existing guarded Restore button/dialog remains available and requires a reason; archive/restore endpoints and public archive exclusion were not changed.
- **Tests added:** Synthetic archived profile displays source claims, evidence and review history; verifies the editor actions are absent and no write request occurs. Restore reason length is checked before a restore request; existing successful restore UI coverage remains.
- **Verification:** Frontend tests used isolated synthetic fixtures. Existing backend integration tests cover archive read access, archived read-only mutations, duplicate prevention, restore reason validation, and the archive/restore lifecycle, but were not run here because they require database writes. No live archive/restore or CSV lifecycle test was run.
- **Status:** **Fixed** in the admin UI; live lifecycle verification remains outstanding by design.

## 4. Files changed by this task

- `frontend/src/pages/admin/AdminNewCompanyPage.tsx`
- `frontend/src/api/atlas.ts`
- `frontend/src/pages/admin/LoginPage.tsx`
- `frontend/src/components/AppLayout.tsx`
- `frontend/src/pages/admin/AdminCompanyPage.tsx`
- `frontend/src/pages/admin/AdminCompaniesPage.tsx`
- `frontend/src/components/CompanyFilters.tsx`
- `frontend/src/components/SearchInput.tsx`
- `frontend/src/components/GlobalSearch.tsx`
- `frontend/src/components/RecordForm.tsx`
- `frontend/src/pages/CompaniesPage.tsx`
- `frontend/src/test/admin.test.tsx`
- `frontend/src/test/helpers.tsx`
- `docs/KNOWN_LIMITATIONS_AND_ISSUES.md`
- `PHASE_03_SECTION_F1_DEFECT_RESOLUTION_REPORT.md`

These source files had pre-existing changes before this task; the list identifies files touched, not wholly new files or exclusively task-owned diffs.

## 5. Verification

| Check | Result |
|---|---|
| Focused frontend admin/discovery tests | **PASS** — 40 tests |
| Full frontend test suite | **PASS** — 63 tests across 4 files |
| Frontend TypeScript check | **PASS** — `npm run typecheck --workspace frontend` |
| Frontend production build | **PASS** — `npm run build --workspace frontend` |
| `git diff --check` | **PASS** |
| Backend tests/typecheck | **Not run** — no backend source changed |
| Database-writing integration tests | **Not run** — database preservation rules; existing integration tests require writes |
| Live browser QA | **Not run** — this task used isolated component fixtures and did not interact with any live administrator session |
| Primary database preservation | **No database access performed** |

## 6. Remaining limitations

- The new UI behavior has automated-test coverage but was not rechecked in a live browser with an authenticated admin.
- Archived UI fixtures establish rendering behavior, not a fresh database/API lifecycle proof. The existing backend archive integration test was inspected but not executed.
- The Section E report records that migration 013 has been applied to the primary database, but this task did not connect to or alter it.
- TST-4's broader accessibility audit (screen reader, contrast, zoom) remains open. CSV sync, archive/restore lifecycle verification, performance benchmarking, and final regression QA are also separate tasks.
- No migration was applied, and no application data or research records were modified.

## 7. Final synthetic-only verification update — 2026-12-22

This continuation changed no application runtime behavior. It updated the backend integration-test safety guard to permit exactly the one pre-existing synthetic QA admin when both exact ID and e-mail allowlist values are supplied, while preserving the guard's refusal of other admin/business data. The frontend package scripts and setup/verification documentation were updated to make the pinned Playwright installation and isolated test setup reproducible.

### Results

- Backend suite against the explicitly selected synthetic database: **94 passed, 50 skipped, 0 failed**. The 50 skipped cases are primary read-only discovery tests; the primary connection variable was unset rather than pointed at another database.
- Frontend suite: **64 passed, 0 failed**.
- Backend and frontend typechecks: **PASS**.
- Backend and frontend production builds: **PASS**.
- `git diff --check`: **PASS**.
- Synthetic cleanup: run-scoped backend test rows were cleaned; read-only post-run verification found the one pre-existing QA admin unchanged, no company/draft/evidence/source/sync/rate-limit rows, and 2 industries / 4 subcategories preserved.

The Playwright package is 1.66.1 and its pinned Chromium is 161.0.8219.4. Download succeeded, but the smoke launch failed before a page was created at Chromium Mach bootstrap registration with `Permission denied (1100)` and `SIGTRAP`. **Zero Playwright test bodies executed.** Therefore this continuation neither discovered nor fixed a browser-exposed application defect, and does not claim the requested UI workflows passed. Browser coverage gaps (including discard/version-conflict UI, exact draft version/timestamp preservation, and console/network diagnostics) remain open.

No original-primary database connection or mutation occurred during this continuation; the previously verified primary lifecycle was not repeated. Section F1 remains **Partially Complete / Blocked**, not closed.
