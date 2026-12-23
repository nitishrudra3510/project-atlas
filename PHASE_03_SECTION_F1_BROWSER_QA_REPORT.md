# Project Atlas — Phase 03 Section F1: Browser QA Report

**Prepared by:** Antigravity (Independent Browser QA Engineer)  
**Date:** Original manual session 2026-12-21; updated 2026-12-22  
**Environment:** Original manual session: frontend `http://localhost:5173` · Backend `http://localhost:3001` (proxied via `/api`) · Database `project_atlas_1000_verify` (1,001 companies, migration 013 applied)  
**Browser:** Default Google Chrome profile connected via Chrome DevTools MCP (`chrome://inspect/#remote-debugging`)  
**Mode:** Original manual session was strictly **read-only**. The 2026-12-22 continuation used the synthetic DB for backend tests only; zero browser fixtures or browser mutations were performed and zero Playwright test bodies executed.  
**Status:** Read-only public and administrator browser checks complete. **Full QA is NOT complete:** write/archive/restore flows and live `archived: true` scenarios remain pending controlled testing on a disposable database copy or approved test record (see Section 8).

---

## 1. Executive Summary

| Category | Passed | Failed / Defect | Blocked / Pending | Minor Observation |
| --- | ---: | ---: | ---: | ---: |
| Public application & discovery | 14 | 1 (`FE-2`, pre-existing) | 0 | 0 |
| Signed-out route protection | 6 routes | 0 | 0 | 0 |
| Administrator read-only screens | 4 | 1 (**NEW**, duplicate warning skipped) | 0 | 2 (empty copy, double breadcrumb) |
| Three onboarding findings (A, B, C) | — | 1 partial (`B`), 1 partial (`A`) | 1 (`C`) | — |
| Browser console & network health | Clean | 0 unexpected errors | 0 | DevTools a11y flags (5) |

**Headline new defect found:** On `/admin/companies/new`, clicking **Continue** after entering an existing company name (`Stripe`) fires `POST /api/admin/companies/duplicate-check` (`200 OK`, matching Stripe), but unconditionally advances straight to **Step 2**, where the `"Possible duplicate companies"` warning is **not rendered**. The administrator only sees the warning if they click **Back** to Step 1.

---

## 2. Session Isolation & Safety Verification

- **Admin tab (Page 9, `http://localhost:5173/dashboard`):** `atlas.admin.session` was **present** (`true`). Used strictly for read-only admin checks; returned cleanly to `/dashboard` afterwards. Never signed out; `sessionStorage` untouched.
- **Signed-out QA tab (Page 14, `isolatedContext=qa-signed-out`):** `atlas.admin.session` was **absent** (`false`). Used for all public application, responsive, and signed-out redirect checks; closed after testing.
- *(Note: An earlier temporary tab, Page 13, saw an external `POST /api/auth/login [200]` before isolation, so all public/signed-out checks were isolated into Page 14 to guarantee clean state.)*
- No tokens, passwords, secrets, or personal administrator email addresses are included in this report.

---

## 3. Tested Pages & Workflows

### 3.1 Public Application QA (Isolated Signed-Out Tab)

| # | Page / Workflow | Check Performed | Result | Evidence |
| ---: | --- | --- | --- | --- |
| 1 | Landing (`/`) | Content, links, layout, console/network | **PASS** | Clean render; 0 errors/warnings; footer notes Privacy/Terms unpublished. Desktop `scrollWidth === innerWidth` (`1680`). Screenshot: [step 38](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/38/media_0.png) |
| 2 | Navigation breadcrumb | `Workspace` breadcrumb while signed out on `/companies`, `/industries`, `/help` | **FAIL** (`FE-2`) | Links to `href="/dashboard"`, redirecting signed-out users to `/admin/login`. Confirmed in [AppLayout.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/components/AppLayout.tsx#L46). |
| 3 | Company list (`/companies`) | Initial total, subtitle, row range & first rows vs `GET /api/companies` | **PASS** | Subtitle: `1,001 researched companies across 20 industries and 48 countries.` Range: `1–20 of 1,001 companies`. API: `total: 1001, page_size: 20, total_pages: 51`. First 3 match: `1871`, `2U`, `360Learning`. Screenshot: [step 64](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/64/media_0.png) |
| 4 | Pagination | Page 2 (`?page=2`) and per-page size change (`50`) | **PASS** | Page 2 shows `21–40 of 1,001 companies` (`Adani Group`, `Adecco Group`, `adesso` match API). Switching per-page to `50` resets to page 1 (`?page_size=50`), `1–50 of 1,001 companies`, 50 cards rendered. |
| 5 | Sorting | `name:desc`, `founded_year:asc`, `employee_range:desc` | **PASS** | URL params & UI order match API 1:1: `name:desc` (`Zuora, Zscaler, Zopa, Zoom, ZIM`), `founded_year:asc` (`Freshfields 1743`, `Osborne Clarke 1748`, `Lloyd's Register 1760`, `JLL 1783`, `Norton Rose Fulbright 1794`), `employee_range:desc` (`Accenture, Acciona, Adobe, Ahold Delhaize, Airbus` — all `10,001+`). |
| 6 | Search | `q=stripe`, `q=xyznonexistent9999`, Clear action | **PASS** | `stripe` → `1–1 of 1 company` (`Stripe`, API `total: 1`). `xyznonexistent9999` → empty state with `"Clear all"` / `"Clear search and filters"`; clicking clear restores `1–20 of 1,001 companies`. |
| 7 | Combined filters & URL history | 9 simultaneous filters (incl. comma-bearing `employee_range=1,001-5,000`), reload, Back/Forward | **PASS** | `?industry=ecommerce-retail&subcategory=online-retailers&country=DE&business_type=B2C&employee_range=1%2C001-5%2C000&identity_status=verified&documentation_status=partially_documented&founded_from=2010&founded_to=2020` shows 9 chips, 7 checked boxes (incl. `1,001-5,000 employees 45` — no comma split bug), `1–1 of 1 company` (`About You`, API HTTP 200 match). Persists across reload, Back (`?q=stripe`), and Forward (`About You`). |
| 8 | Verification status filter | `?verification_status=pending` | **PASS** | Active chip `Research status: Pending review`, `0 companies`, `"No companies match"` (matches API `total: 0`). |
| 9 | Global search bar | Type `Facilio`, type `Stripe`, click through | **PASS** | Dropdown displays `Facilio / Business Consulting` and `Stripe / Finance and Fintech`; clicking Stripe navigates to `/companies/5c794884-c34e-523b-ae38-0892ab5ac696`. |
| 10 | Company profile (Stripe) | All sections, evidence, verification history vs API | **PASS** | HTTP 200; dual HQ (`Dublin, Ireland — One Wilton Park` & `San Francisco, United States`), `Verified Company`, `Partially Documented (9 of 12)` listing missing `Legal name`, `Business e-mail`, `Business phone`, Founded `2009`, Size `5,001-10,000`, `B2B, Product-based`, Product `Programmable financial infrastructure`, 11 sources, expandable `Field-level evidence (9)` and `Verification history (11)`. Screenshot: [step 144](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/144/media_0.png) |
| 11 | Company profile (Facilio) | All sections, evidence, history vs API (read-only) | **PASS** (display matches API; known DQ issues noted) | HTTP 200; 2 industries / 3 classifications, `201-500`, Founded `2017`, `sales@facilio.com`, 3 products, 2 sources, expandable `Field-level evidence (8)` and `Verification history (2)`. Known data-quality labels documented in Section 5. Screenshot: [step 161](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/161/media_0.png) |
| 12 | Industry explorer (`/industries` & detail) | 20 industries, count sum, subcategory drill-down | **PASS** | `20 industries with 178 subcategories`; counts sum to **1,002** (16×50 + `Business Consulting` 51 + `Other` 51 + `SaaS` 51 + `Startups` 49 — Facilio spans 2 industries). `Education and EdTech` subcategories sum to 50 (`3+2+6+6+14+7+8+4`); clicking `K-12 Education` (14) opens `/companies?industry=education-edtech&subcategory=k12-education` displaying `14 companies`. Screenshot: [step 178](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/178/media_0.png) |
| 13 | Error, empty & help routes | 6 edge URLs | **PASS** | `/companies/00000000-0000-0000-0000-000000000000` (API 404, clean `"Company not found"`); `/companies/not-a-uuid` (API 400, clean error UI); `/companies?page=9999` (`"This page does not exist"`, `"The results have 51 pages."`, `"Go to the first page"`); `/industries/nonexistent-industry-qa` (API 404, clean `"Industry not found"`); `/this-page-does-not-exist-qa` (`NotFoundPage`); `/help` renders cleanly. |
| 14 | Theme & sidebar toggles | Light/dark theme, collapse/expand sidebar | **PASS** | Both toggle cleanly (`"Switch to light theme"`, `"Expand sidebar"` with tooltips); restored afterwards. Screenshot: [step 224](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/224/media_0.png) |
| 15 | Responsive layouts | `/`, `/companies`, Stripe profile, `/industries` at `1440x900`, `820x1024`, `390x844` | **PASS** (visually verified) | No visible horizontal overflow or clipping across desktop, tablet, or mobile. Mobile filter drawer and mobile nav menu open and close cleanly with `Escape`. *(Note: To avoid repeated `evaluate_script` permission prompts per user preference, numeric `scrollWidth <= innerWidth` was queried once at desktop `/` `1680px` -> `1680 <= 1680`; other viewports verified via screenshots & DOM snapshots.)* |
| 16 | Signed-out protected routes | `/dashboard`, `/account`, `/onboarding`, `/admin`, `/admin/companies`, `/admin/companies/new` | **PASS** | All 6 redirect immediately to `/admin/login`. `list_network_requests` confirmed **0** `/api/admin/*` calls. |

### 3.2 Administrator Read-Only QA (Existing Session, Page 9)

| # | Page / Workflow | Check Performed | Result | Evidence |
| ---: | --- | --- | --- | --- |
| 1 | `/dashboard` | Metrics vs `GET /api/filters` & `GET /api/industries` | **PASS** | `1,001` companies (`filters` sums: `1000+1=1001`, `34+967=1001`, `1+944+56=1001`), `34` verified research status, `20` industries (sum 1,002), `48` countries, `0` pending, `178` subcategories. Screenshot: [step 26](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/26/media_0.png) |
| 2 | `/account` | Read-only render | **PASS** | Shows display name (`Project Atlas Admin`), access level (`Administrator`), session expiry timestamp, theme toggle, security limitations note, and Sign out button (not clicked). |
| 3 | `/admin/companies` | Default `Active`, identity filter, `Archived`, `Active and archived`, search | **PASS** (minor copy issue) | Default Active: `1,001 companies`. `Identity Not Verified`: `1 company` (`Instrument`). `Archived companies` (`?archived=archived`): API HTTP 200, `total: 0`. `Active and archived` (`?archived=all`): API HTTP 200, `1,001 companies` (`archived_at: null`). Search `Stripe`: `1 company` (`No primary headquarters` accurately reflects dual non-primary HQs). Screenshots: [Active (step 320)](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/320/media_0.png), [Archived empty (step 333)](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/333/media_0.png) |
| 4 | `/admin/companies/:id` (Stripe) | All 9 tabs + Archive dialog safeguard (cancelled) | **PASS** | Navigated `details`, `profile`, `classification` (1), `locations` (2), `offerings` (1), `contacts` (0), `sources` (11), `verification`, `evidence` (9) without modifying/saving. Clicked `Archive company`: modal requires reason (`>= 10` chars) + confirmation checkbox; submit button starts disabled. Clicked **Cancel**. Screenshots: [Editor (step 354)](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/354/media_0.png), [Archive dialog (step 374)](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/374/media_0.png) |
| 5 | `/admin/companies/new` | Draft check, wizard read-only, duplicate-check flow | **FAIL** (**NEW** bug) + duplicate breadcrumb | `GET /api/admin/company-draft` → HTTP 200 `{"data":null}` (clean, no existing draft). Entering `Stripe` and clicking **Continue** triggers duplicate check HTTP 200 but skips straight to Step 2 hiding the warning (see Section 4 #1). Exited via sidebar without saving/discarding/submitting. |

---

## 4. Failed Checks & Defects (With Reproduction Steps)

### Defect 1 — **NEW (High UX / Duplicate-Prevention Impact):** Add-a-Company duplicate warning is skipped when clicking Continue
- **Page:** `/admin/companies/new`
- **Source location:** [AdminNewCompanyPage.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminNewCompanyPage.tsx#L257-L278), [L480-L489](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminNewCompanyPage.tsx#L480-L489)
- **Reproduction steps:**
  1. Sign in as administrator and open `/admin/companies/new`.
  2. On Step 1 (`Basic company information`), enter `Stripe` into `Public company name`.
  3. Click **Continue**.
- **Actual behaviour:**
  - `POST /api/admin/companies/duplicate-check` returns HTTP `200` with a match for `Stripe`:
    ```json
    {"data":{"matches":[{"id":"5c794884-c34e-523b-ae38-0892ab5ac696","display_name":"Stripe","legal_name":null,"website":"https://stripe.com/","registration_number":null,"registration_country_code":null,"archived":false,"matched_fields":["public name"]}]}}
    ```
  - However, `next()` calls `await checkDuplicates()` and then unconditionally executes `setStep((value) => Math.min(value + 1, steps.length - 1))`. The UI immediately moves to **Step 2 (`Company overview and details`)**, where the duplicate-warning region is **not rendered**.
  - Only if the user clicks **Back** to Step 1 does the `"Possible duplicate companies"` panel (link to Stripe, `Matched: public name`, `"Continue as a separate company"`) appear.
- **Expected behaviour:** When `checkDuplicates()` finds unacknowledged matches (`matches.length > 0 && !duplicateAcknowledged`), the wizard should remain on Step 1 and display the `"Possible duplicate companies"` warning so the administrator must explicitly review or acknowledge it before advancing. *(Note: exact duplicates remain protected at submit time by backend `409` checks, so this is a UX/workflow defect rather than a database-integrity bypass.)*
- **Screenshots:**
  - Step 2 immediately after Continue (warning hidden): [step 403](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/403/media_0.png)
  - Step 1 after clicking Back (warning visible): [step 412](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/412/media_0.png)
- **Severity:** **Medium** (workflow/UX defect; administrators can unknowingly fill all 8 steps before hitting backend `409`).
- **Recommended action for Claude Code:** Have `checkDuplicates()` return a boolean (or matched list) and halt `next()` on Step 0 when unacknowledged matches exist (or display the duplicate warning banner across steps / inline at Step 0 while staying on Step 0). Add a frontend regression test in `frontend/src/test/admin.test.tsx`.

### Defect 2 — Pre-existing (`FE-2`, Confirmed Live): `Workspace` breadcrumb routes signed-out visitors to `/dashboard`
- **Pages:** `/companies`, `/industries`, `/help` (while signed out)
- **Source location:** [AppLayout.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/components/AppLayout.tsx#L46)
- **Reproduction steps:** Open `/companies`, `/industries`, or `/help` in a signed-out browser tab and inspect/click the `"Workspace"` breadcrumb link.
- **Actual behaviour:** Links to `href="/dashboard"`, redirecting anonymous users to `/admin/login`.
- **Expected behaviour:** Public visitors clicking the root breadcrumb should stay within the public area (e.g., `/companies` or `/`), or the root breadcrumb should be hidden when signed out.
- **Severity:** **Low** (existing register item `FE-2`).
- **Recommended action:** Change the root breadcrumb destination when `!session` (or hide it for unauthenticated views).

---

## 5. Investigation of the Three Onboarding Findings (A, B, C)

### Finding A — Archived company indicator in duplicate-check UI
- **Actual browser behaviour:** Triggering `POST /api/admin/companies/duplicate-check` with `Stripe` returned HTTP `200` with `"archived": false` present in the JSON match object. However, due to **Defect 1** above, the warning did not show until navigating Back to Step 1. With 0 archived companies in `project_atlas_1000_verify`, an `"archived": true` match could not be triggered live without mutating data.
- **Expected behaviour:** When a duplicate match has `archived: true`, the wizard should clearly label it `Archived` (e.g., `<span className="tag">Archived</span>`) and indicate that restoring the existing record is preferred over creating a duplicate.
- **Relevant API response (live):** `POST /api/admin/companies/duplicate-check` → `200 OK`:
  ```json
  {"data":{"matches":[{"id":"5c794884-c34e-523b-ae38-0892ab5ac696","display_name":"Stripe","legal_name":null,"website":"https://stripe.com/","registration_number":null,"registration_country_code":null,"archived":false,"matched_fields":["public name"]}]}}
  ```
- **Screenshot evidence:** [step 403](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/403/media_0.png) (Step 2, hidden), [step 412](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/412/media_0.png) (Step 1 after Back, visible without archived tag).
- **Reproducible?** **Partially verified live** (backend `archived` field confirmed live; missing TS type in [atlas.ts](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/api/atlas.ts#L51) and missing badge render in [AdminNewCompanyPage.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminNewCompanyPage.tsx#L154), [L480-L489](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminNewCompanyPage.tsx#L480-L489) confirmed in code). Full `archived: true` visual reproduction requires a disposable DB copy.
- **Classification:** **Genuine defect** (Low/Medium severity — TypeScript contract mismatch + missing UI tag for archived matches, compounded by Defect 1).
- **Recommended action:** Add `archived: boolean` to the `checkDuplicateCompanies` return type in `atlas.ts` and `matches` state in `AdminNewCompanyPage.tsx`, render `<span className="tag">Archived</span>` when `match.archived` is true, and test with an archived fixture in `admin.test.tsx`.

### Finding B — Post-login redirect behaviour for `/account`
- **Actual browser behaviour:** In the isolated signed-out tab, navigating to `http://localhost:5173/account` redirected to `http://localhost:5173/admin/login` with **zero** `/api/admin/*` calls. Inspecting `window.history.state` confirmed:
  ```json
  {"usr":{"from":"/account"},"key":"k5bysl88","idx":0}
  ```
  Login credentials were **not** submitted in the isolated tab (to respect read-only/safety rules and avoid modifying sessions or rate-limit counters).
- **Expected behaviour:** After signing in from a redirect originating at `/account`, the user should return to `/account` (matching `/dashboard` and `/admin/*` behaviour).
- **Relevant API response:** None (zero `/api/admin/*` or `/api/auth/login` calls fired on redirect).
- **Screenshot evidence:** [step 291](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/291/media_0.png) (`/account` redirected to `/admin/login`).
- **Reproducible?** **Redirect handoff reproduced live; post-login drop confirmed by source inspection** at [LoginPage.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/LoginPage.tsx#L11-L16) (`from.startsWith("/admin/") || from === "/dashboard"` excludes `"/account"` and `"/onboarding"`). Post-submit completion requires controlled login testing.
- **Classification:** **Confirmed minor defect** (Low severity — UX mismatch where `RequireAdmin` passes `from: "/account"`, but `LoginPage` discards it).
- **Recommended action:** Include `from === "/account"` (and optionally `from === "/onboarding"`) in `returnPath()` in `LoginPage.tsx` (respecting onboarding completion rules if intended), and add a test case in `frontend/src/test/admin.test.tsx`.

### Finding C — Visibility of archived company details and history without restoring
- **Actual browser behaviour:** Switching `Record status` on `/admin/companies` to `Archived companies` (`?archived=archived`) returned 0 rows. Because archiving an existing company is prohibited under read-only testing, an archived company's detail/restore screen could not be opened on `project_atlas_1000_verify`.
- **Expected behaviour (design decision needed):** Confirm whether hiding all company fields, sources, evidence, and verification history while archived (showing only warning banner + `Restore company` button) is intentional, or whether admins should have read-only inspection of archived details/history before deciding to restore.
- **Relevant API response (live):** `GET /api/admin/companies?archived=archived` → `200 OK`:
  ```json
  {"data":[],"pagination":{"page":1,"page_size":20,"total":0,"total_pages":0}}
  ```
- **Screenshot evidence:** [step 333](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/333/media_0.png) (empty `Archived companies` list).
- **Reproducible?** **Not reproducible live on read-only primary DB** (0 archived records). Source-level guard confirmed at [AdminCompanyPage.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminCompanyPage.tsx#L95) (`{!data.archive && <div className="editor">...</div>}`).
- **Classification:** **Unverified live / design decision + pending controlled testing** (Low severity; requires disposable DB copy with an archived test company).
- **Recommended action:** Verify archived detail view on a disposable database copy in Section F2 and confirm with the project owner whether read-only viewing of archived records/history should be enabled.

---

## 6. Minor UI, Accessibility & Data-Quality Observations

1. **Misleading empty state copy on `/admin/companies?archived=archived` (Low):** Displays `"No companies match — Check the spelling, or add the company if it is missing."` and a `"Clear search"` button even when no search query is entered and the filter is simply `Archived companies` (0 archived records). Screenshot: [step 333](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/333/media_0.png).
2. **Duplicate breadcrumbs on `/admin/companies/new` (Low):** Renders two stacked breadcrumb bars: `Workspace / Add a company` (from `AppLayout`) and `Manage companies / Add a company` (from `AdminNewCompanyPage`).
3. **Accessibility DevTools issues on Page 9 (Low/Medium, `TST-4`):**
   - `A form field element should have an id or name attribute` (count: `4`).
   - `No label associated with a form field` (count: `1`).
4. **Facilio display consistency note (pre-existing `DQ-1`/`DQ-2`, NOT modified):**
   - Primary: `Business Consulting / Technology Transformation Consulting`; secondary: `SaaS and Technology Products / Cloud Platform Products` and `Developer Tools`.
   - Identity badge: `Verified Company` (`identity.basis`: `"See text below"`, checked `18 Dec 2026`); research status: `Verified`; documentation: `Partially documented` (`10/12`, missing `headquarters`, `public_phone`).
   - Company-level `employee_range_basis` still shows `"Third-party: LinkedIn company profile – https://www.linkedin.com/company/facilio-inc/"`, while the newer `field_evidence` row (`2026-12-21`) cites official About page `"250+ Team members"` and notes it replaces the earlier LinkedIn basis. `research_limitations` mentions LinkedIn `51–200` vs official `250+`.

---

## 7. Browser Diagnostics (Console & Network)

- **Unexpected app console errors:** **0** across all public and admin screens tested.
- **Unexpected 401 / 403 / 500 responses:** **0**.
- **Expected / benign messages logged:**
  - `GET /companies/00000000-0000-0000-0000-000000000000` (`404`): intentional invalid-ID test.
  - `GET /companies/not-a-uuid` (`400`): intentional invalid-UUID test.
  - `GET /industries/nonexistent-industry-qa` (`404`): intentional nonexistent-industry test.
  - `GET /api/companies?verification_status=pending&limit=1` (`400`, Page 9): triggered by QA agent's own ad-hoc diagnostic `fetch` using `limit` instead of `page_size` (not an app request).
  - `WebSocket connection to 'ws://localhost:5173/?token=...' failed: Page entered Back-Forward Cache`: benign Vite HMR disconnect on browser bfcache.
  - `net::ERR_ABORTED` on duplicate initial fetches: normal React StrictMode dev double-mount abort followed by `200`/`304`.

---

## 8. Screenshot Evidence Index

All screenshots are stored outside the repository in the browser QA agent's artifact folder:

| Screen / Viewport | File |
| --- | --- |
| Admin `/dashboard` (desktop) | [step 26/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/26/media_0.png) |
| Public `/` (desktop) | [step 38/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/38/media_0.png) |
| Public `/` (tablet `820x1024`) | [step 278/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/278/media_0.png) |
| Public `/` (mobile `390x844`) | [step 257/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/257/media_0.png) |
| `/companies` (desktop `1440x900`) | [step 64/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/64/media_0.png) |
| `/companies` (tablet `820x1024`) | [step 238/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/238/media_0.png) |
| `/companies` (mobile `390x844`) | [step 243/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/243/media_0.png) |
| Mobile filter drawer open (`390x844`) | [step 247/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/247/media_0.png) |
| Mobile nav menu open (`390x844`) | [step 252/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/252/media_0.png) |
| Stripe profile (desktop) | [step 144/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/144/media_0.png) |
| Stripe profile (tablet `820x1024`) | [step 274/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/274/media_0.png) |
| Stripe profile (mobile `390x844`) | [step 262/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/262/media_0.png) |
| Facilio profile (desktop) | [step 161/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/161/media_0.png) |
| `/industries` (desktop) | [step 178/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/178/media_0.png) |
| `/industries` (tablet `820x1024`) | [step 271/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/271/media_0.png) |
| `/industries` (mobile `390x844`) | [step 267/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/267/media_0.png) |
| `/help` dark theme + collapsed sidebar | [step 224/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/224/media_0.png) |
| Finding B: `/account` → `/admin/login` | [step 291/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/291/media_0.png) |
| `/admin/companies` Active (`1,001`) | [step 320/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/320/media_0.png) |
| Finding C: `/admin/companies?archived=archived` (empty) | [step 333/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/333/media_0.png) |
| `/admin/companies/:id` Stripe editor | [step 354/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/354/media_0.png) |
| `Archive company` safeguards dialog (cancelled) | [step 374/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/374/media_0.png) |
| Defect 1 / Finding A: Step 2 right after Continue (warning hidden) | [step 403/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/403/media_0.png) |
| Defect 1 / Finding A: Step 1 after Back (warning visible) | [step 412/media_0.png](file:///Users/nitishkumar/.gemini/antigravity/brain/e6f22465-c4da-434d-be13-a252e7620c53/.system_generated/steps/412/media_0.png) |

---

## 9. Unverified Workflows (Pending Controlled Write Testing / Section F2)

The following require database mutations, login submissions, or disposable fixtures and were intentionally **not** executed during read-only Section F1:

1. **Company creation & double-submit protection** (saving a new record, verifying appearance in `/companies`, CSV export row creation).
2. **Draft save, reload persistence, restore, and discard** (`PUT` / `DELETE /api/admin/company-draft` and `window.confirm` `FE-3`).
3. **Editing all 9 sections** of an existing test company (confirm dialog diffs, validation error mapping, child record add/edit/delete, evidence-cited delete refusal, classification & business-type replacement, adding sources, identity/verification review, field-evidence review).
4. **Full archive & restore lifecycle** (Section E manual browser check + Finding C + Finding A `archived: true` duplicate UI check + verifying public `404`, decremented counts, `research/archive/` CSV mirror, and restoration).
5. **CSV-sync retry banner in browser (`TST-5`)** using a non-writable `ATLAS_RESEARCH_ROOT`.
6. **Submitting real login from `/account` redirect** (Finding B end-to-end verification after fix) and **sign-out flow** (deferred to avoid interrupting the active QA admin session).
7. **Automated numeric overflow measurement** across every responsive viewport (avoided repeated `evaluate_script` prompts per user request; visual screenshots showed no overflow) and **full WCAG / screen-reader / contrast / 400% zoom audit (`TST-4`)**.

## 10. Final automated browser attempt — 2026-12-22

This addendum supersedes any implication that earlier manual/public browser evidence constitutes completion of authenticated Playwright QA.

- `@playwright/test`: **1.66.1**.
- Playwright-pinned Chromium: **161.0.8219.4**. The browser downloaded successfully to temporary storage.
- The no-write smoke launch failed before a page was created: `bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer: Permission denied (1100)`, followed by `SIGTRAP`.
- The same denial persisted after explicit user approval. Google Chrome 159.0.8154.112 was not used because it is not the pinned compatible executable. No alternate tool or execution route was used to bypass the session sandbox.
- **Playwright test bodies executed: 0.** No authentication, company, draft, responsive, accessibility, console, or network scenario is marked passed.
- The synthetic database was not mutated by a browser workflow. Non-browser test cleanup and the synthetic inventory are recorded in the final testing report.

The existing Playwright scenarios still need added coverage for draft discard/version conflicts, exact saved-draft version/timestamp preservation across independent company creation, console/network diagnostics, and sufficient deterministic fixtures for pagination. Browser QA remains **BLOCKED / NOT COMPLETE**. The host execution sandbox must allow Chromium's Mach bootstrap service registration before these tests can execute; do not weaken macOS protections or bypass the sandbox.
