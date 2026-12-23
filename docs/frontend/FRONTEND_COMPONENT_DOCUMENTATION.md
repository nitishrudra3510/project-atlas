# Project Atlas frontend: component documentation

This is the reference for developers who maintain or extend the web application. It describes the code as it is on 2026-12-22. Where this document and the source disagree, the source is right; please correct this document.

Related documents:

- [Backend API documentation](../api/BACKEND_API_DOCUMENTATION.md): every endpoint, its validation and errors.
- [Web application guide](frontend-guide.md): what users can do, in plain language.
- [Checking the website](verification-guide.md): manual checks against a database.
- [Environment configuration](../environment.md#frontend): `VITE_API_BASE_URL` and `API_PROXY_TARGET`.

## 1. Architecture

A single-page application: React 19, TypeScript, Vite 6, React Router 7. Its only runtime dependencies beyond React and the router are `lucide-react` (icons) and Vite's React plugin. There is no global state library, CSS framework or data-fetching library.

```text
index.html → src/main.tsx
  BrowserRouter (useTransitions={false}: filters are URL-controlled)
    App.tsx
      ThemeProvider          light/dark preference (localStorage)
        AuthProvider         admin session (sessionStorage), connects the API client to the token
          ToastProvider      success messages
            Routes           "/" = LandingPage; everything else inside AppLayout
```

**Data flow.** Every piece of company data comes from the REST API; nothing about companies is stored in the bundle or in browser storage.

1. A page calls a function from `api/atlas.ts` (`discoveryApi`, `authApi` or `adminApi`).
2. That function calls `apiRequest`/`apiData`/`apiDownload` in `api/client.ts`, the only place that calls `fetch`.
3. Reads go through the `useApi` hook, which cancels superseded requests with `AbortController`, so a slow old answer can never replace a newer one.
4. Writes are made directly in event handlers. After a successful write, the page reloads the affected data and shows a toast.

**Company discovery state lives in the URL.** The query string uses the API's own parameter names (`q`, `industry`, `country`, `sort`, `page`, …). `lib/companyQuery.ts` is the only module that reads and changes it. The same parameters are sent to `GET /api/companies`, so a result list can be bookmarked, shared and navigated with Back and Forward. Search, filtering, sorting and paging all happen in PostgreSQL, through the API.

## 2. Folder structure

| Path in `frontend/` | Responsibility |
|---|---|
| `index.html`, `src/main.tsx` | Entry point; mounts the router and `App` |
| `src/App.tsx` | Providers and the route table |
| `src/api/client.ts` | `fetch` wrapper: base URL, JSON, bearer token, authenticated multipart upload, binary downloads, `ApiError`, 401 handling |
| `src/api/atlas.ts` | One function per endpoint used by the UI (`discoveryApi`, `authApi`, `adminApi`) |
| `src/api/types.ts` | TypeScript types of API responses and controlled vocabularies |
| `src/auth/` | `AuthContext.tsx` (session state, login, logout, expiry), `session.ts` (sessionStorage), `RequireAdmin.tsx` (route guard), `onboarding.ts` (local "introduction completed" flag) |
| `src/theme/ThemeContext.tsx` | Light/dark theme, stored in `localStorage` (`atlas.theme`) |
| `src/hooks/` | `useApi` (load with cancellation), `useCompanySearch` (company list from the URL), `useDocumentTitle` |
| `src/lib/` | `companyQuery.ts` (URL ↔ API query), `format.ts` (countries, dates, safe links), `forms.ts` (form values ↔ payloads, validation), `vocabulary.ts` (labels for controlled values) |
| `src/components/` | Shared building blocks (section 4.3) |
| `src/pages/` | One component per route; admin pages in `pages/admin/` |
| `src/pages/admin/fields.ts` | Field definitions for every admin edit form |
| `src/styles.css` | All styles: design tokens, light and dark themes, breakpoints |
| `src/test/` | Vitest + Testing Library tests with a mocked `fetch` |
| `vite.config.ts` | Dev/preview server on port 5173, `/api` proxy (`API_PROXY_TARGET`, default `http://localhost:3001`) |
| `vitest.config.ts` | jsdom environment, `src/test/setup.ts` |

## 3. Routes

Defined in `src/App.tsx`. Every route except `/` renders inside `AppLayout`.

| Path | Component | Access |
|---|---|---|
| `/` | `LandingPage` | Public; own layout (no sidebar) |
| `/companies` | `CompaniesPage` | Public |
| `/companies/:companyId` | `CompanyPage` | Public |
| `/industries` | `IndustriesPage` | Public |
| `/industries/:industry` | `IndustryPage` | Public |
| `/help` | `HelpPage` | Public |
| `/admin/login` | `LoginPage` | Public; redirects away when already signed in |
| `/dashboard` | `AdminDashboardPage` | Admin |
| `/onboarding` | `OnboardingPage` | Admin |
| `/account` | `AccountPage` | Admin |
| `/admin` | Redirects to `/admin/companies` | Admin |
| `/admin/companies` | `AdminCompaniesPage` | Admin |
| `/admin/companies/new` | `AdminNewCompanyPage` | Admin |
| `/admin/companies/:companyId` | `AdminCompanyPage` (section chosen by `?section=`) | Admin |
| `/admin/imports` | `ImportCenterPage` | Admin |
| `/admin/exports` | `ExportCenterPage` | Admin |
| `*` | `NotFoundPage` | Public |

**Protected routes.** `RequireAdmin` wraps the admin routes:

- Without a session it redirects to `/admin/login`, passing the requested path in the router state.
- While a session restored from storage is being confirmed with `GET /api/auth/me`, it shows "Checking your session".

After sign-in, `LoginPage` honors only known same-origin workspace destinations: `/dashboard`, `/account`, `/onboarding`, `/admin`, `/admin/companies`, `/admin/companies/new`, and a UUID company-management path. External, protocol-relative, backslash-containing, and unrecognized destinations are rejected. A request to `/onboarding` goes to `/dashboard` when that administrator has already completed onboarding in this browser; otherwise the normal fallback is `/onboarding` on first use and `/dashboard` afterward.

The guard only decides what is shown. The API checks the token on every admin request.

**Navigation.** `AppLayout` provides:

- **Sidebar:** Companies and Industries for everyone; Dashboard, Manage companies, and Add a company when signed in; Import Companies and Export & Download Center are grouped under Data management; Help.
- **Top bar:** global search, help, theme switch, and either the account menu (account page, theme, sign out) or a Sign in button.
- **Breadcrumb:** on top-level pages.
- **Small screens:** a menu button opens the sidebar as an overlay. Escape or clicking outside closes the menus.
- **Sidebar collapse preference:** kept in `localStorage` (`atlas.sidebar.collapsed`).

## 4. Components

### 4.1 Public pages

| Component | What it does |
|---|---|
| `LandingPage` | Static introduction with links to discovery and sign-in. Makes no API calls |
| `CompaniesPage` | Company discovery: search box, filter panel (`CompanyFilters`), active-filter chips (`ActiveFilters`), sort and page-size selects, result list, `Pagination`. The heading counts companies, industries and countries from the API |
| `CompanyPage` | Full profile: identity and documentation labels, classification, overview, missing-information list, products and services, business information, locations grouped by type, contacts, and a research section with sources, field evidence and verification history. Shows an Edit link when signed in |
| `IndustriesPage` | All industries with company and subcategory counts |
| `IndustryPage` | One industry and its subcategories, linking to the filtered company list |
| `HelpPage` | Static help text |
| `NotFoundPage` | Unknown paths |

### 4.2 Admin pages

| Component | What it does |
|---|---|
| `LoginPage` | E-mail and password form with client checks, a show-password toggle, and messages for wrong credentials, rate limiting, "not set up on this server" (`AUTH_NOT_CONFIGURED`) and expired sessions |
| `AdminDashboardPage` | Four metrics (companies, verified research status, industries, countries), research/taxonomy cards, account-owned draft management, and links to admin tasks. Metrics are computed from `GET /api/filters` and `GET /api/industries`; it shows no invented activity |
| `OnboardingPage` | Three-step introduction. Completion is stored per admin ID in `localStorage` |
| `AccountPage` | Read-only account details, session expiry time, theme switch, sign out |
| `AdminCompaniesPage` | Admin list: search, identity filter, record status (active, archived, all), sort, table with an "Archived" tag, paging. Uses the admin list endpoint |
| `AdminNewCompanyPage` | Eight-step creation wizard with a draft saved in PostgreSQL (section 4.4) |
| `AdminCompanyPage` | Edits an existing company one section at a time: details, profile facts, classification (`ClassificationEditor`), locations / products and services / contacts (`ChildRecords`), research sources, verification (identity conclusion and research review), and field-evidence review. Provides PDF, CSV, and JSON downloads. Reads the admin profile endpoint. "Archive company" needs a reason and a ticked confirmation; an archived company shows who archived it, when and why, hides the edit sections and offers "Restore company" (reason required) |
| `ImportCenterPage` | Authenticated multi-step CSV/XLSX/JSON import: upload and preview, automatic/manual mapping, server validation and duplicate review, explicit confirmation, paginated row results, import history, templates, and protected CSV error/summary reports. It never writes company records before confirmation |
| `ExportCenterPage` | Builds an authenticated all-matching-filter or selected-company export; supports search, industry/subcategory, country, verification status, and active/archived scope. Previews server-side count before generation, retains checked IDs across visible pages, and offers CSV, XLSX, JSON, or ZIP with optional data sections and up to 100 included company PDFs |
| `ChildRecords` | Shared add/edit/delete list for locations, offerings and contacts. Offers no delete for records that evidence cites, and warns before editing them |
| `ClassificationEditor` | Replaces the classification set; exactly one primary is required |

### 4.3 Shared components

| Component | Purpose |
|---|---|
| `AppLayout` | Shell: skip link, sidebar, top bar, breadcrumb, `<main id="main">` that receives focus after each navigation |
| `GlobalSearch` | Header search. From two characters, it waits 250 ms, then requests `GET /api/companies?q=…&page_size=5` and `GET /api/industries`, and filters industries and subcategories in the browser. Enter opens `/companies?q=…` |
| `SearchInput` | Text input that searches 350 ms after typing stops, or on Enter |
| `CompanyFilters`, `ActiveFilters` | Checkbox groups (industry, subcategory, country, business type, company size, identity, profile information, research status), location text, founded-year range, removable chips. Choosing industries removes subcategories outside them |
| `Pagination` | First, last and neighbouring pages, with gaps; `aria-current` on the current page |
| `RecordForm` | Generic create/edit form built from `fields.ts`. Validates locally, shows API field errors next to the inputs, and in edit mode confirms the old and new values before sending only the changed fields |
| `Dialog`, `ConfirmDialog` | Modal dialogs on the native `<dialog>` element, which provides the focus trap and Escape; focus returns to the opener |
| `Toast` | Success messages in a `role="status"` region, hidden after 6 seconds |
| `states.tsx` | `LoadingState` (`role="status"`), `EmptyState`, `ErrorState` (`role="alert"`, optional Try again) |
| `ui.tsx` | `IdentityBadge`, `ProfileDocumentation`, `StatusBadge`, `CompanyLogo`, `ExternalLink` (only `http(s)`, `rel="noopener noreferrer"`), `Missing` ("Not publicly available"), `Fact`, `PageHeading`, `Notice` |

### 4.4 Draft workflow (`AdminNewCompanyPage`)

1. On opening, the page loads industries, filter options and `GET /api/admin/company-draft` together.
2. If a server draft exists, the page offers **Resume saved draft**, **Start a new company and keep this draft**, or **Discard saved draft**. Starting a new entry does not overwrite the saved draft. A legacy draft in `localStorage` (`project-atlas.manual-company-draft`) is migrated once and removed.
3. **Resume** copies the saved values into the wizard. **Save draft** sends `PUT /api/admin/company-draft` with the current version and shows "Draft saved to PostgreSQL". There is one versioned draft per admin; stale updates and deletes return a conflict rather than overwriting newer work.
4. **Leaving with unsaved changes:** the browser asks before closing or reloading the tab (`beforeunload`).
5. **Steps:** Basic, Overview, Classification, Locations, Offerings & contacts, Sources & evidence, Verification, Review. Each step is checked before moving on.
6. **Duplicate check:** continuing from Basic calls `POST /api/admin/companies/duplicate-check`. Matches block navigation until the administrator acknowledges that the company is distinct.
7. **Create independently:** sends `POST /api/admin/companies` with the new record and leaves an existing saved draft unchanged.
8. **Publish a resumed draft:** the Review step requires the explicit **Publish this saved draft and remove it only after successful creation** checkbox. The API removes only the matching draft version in the same transaction as successful creation.
9. **Persistence:** successful creation is committed transactionally to PostgreSQL; there is no secondary filesystem synchronization step.
10. **Discard / Cancel:** Discard asks for confirmation and deletes only the current authenticated admin's matching draft version. Cancel never deletes a saved draft; if the resumed form has unsaved changes, it asks before leaving and preserves the saved version.

## 5. Component-to-API mapping

All paths are under the API base URL (default `/api`). "Token" means the request carries `Authorization: Bearer <token>`.

| Component | Client function | Method and path | Token |
|---|---|---|---|
| `CompaniesPage` (via `useCompanySearch`), `GlobalSearch` | `discoveryApi.companies` | `GET /companies?<query>` | No |
| `AdminCompaniesPage` (via `useCompanySearch("admin")`) | `adminApi.companies` | `GET /admin/companies?<query>&archived=…` | Yes |
| `CompanyPage` | `discoveryApi.company` | `GET /companies/:companyId` | No |
| `AdminCompanyPage` | `adminApi.company` | `GET /admin/companies/:companyId` | Yes |
| `AdminCompanyPage` (archive, restore) | `adminApi.archiveCompany`, `adminApi.restoreCompany` | `POST /admin/companies/:companyId/archive`, `…/restore` | Yes |
| `CompaniesPage`, `IndustriesPage`, `GlobalSearch`, `AdminDashboardPage`, `AdminCompanyPage`, `AdminNewCompanyPage` | `discoveryApi.industries` | `GET /industries` | No |
| `IndustryPage` | `discoveryApi.industry` | `GET /industries/:slug` | No |
| `CompaniesPage`, `AdminDashboardPage`, `AdminCompanyPage`, `AdminNewCompanyPage` | `discoveryApi.filters` | `GET /filters` | No |
| `LoginPage` (via `AuthContext.login`) | `authApi.login` | `POST /auth/login` | No |
| `AuthContext` (session restored from storage) | `authApi.me` | `GET /auth/me` | Yes |
| `AdminDashboardPage`, `AdminNewCompanyPage` | `adminApi.getCompanyDraft` | `GET /admin/company-draft` | Yes |
| `AdminNewCompanyPage` | `adminApi.saveCompanyDraft` / `deleteCompanyDraft` | `PUT` / `DELETE /admin/company-draft` | Yes |
| `AdminNewCompanyPage` | `adminApi.checkDuplicateCompanies` | `POST /admin/companies/duplicate-check` | Yes |
| `AdminNewCompanyPage` | `adminApi.createCompany` | `POST /admin/companies` | Yes |
| `AdminDashboardPage` | `adminApi.deleteCompanyDraft` | `DELETE /admin/company-draft` | Yes |
| `ExportCenterPage` | `adminApi.previewExport` | `POST /admin/exports/preview` | Yes |
| `ExportCenterPage` | `adminApi.exportCompanies` | `POST /admin/exports` | Yes |
| `AdminCompanyPage` | `adminApi.downloadCompany` | `GET /admin/companies/:companyId/download?format=pdf|csv|json` | Yes |
| `ImportCenterPage` | `adminApi.importTemplate`, `uploadCompanyImport`, `importRun`, `importRows`, `validateCompanyImport`, `executeCompanyImport`, `importHistory`, `deleteCompanyImport`, `downloadImportReport` | `GET /admin/imports/templates/*`, `POST /admin/imports`, `GET /admin/imports[/:id]`, `GET /admin/imports/:id/rows`, `POST /admin/imports/:id/validate`, `POST /admin/imports/:id/execute`, `DELETE /admin/imports/:id`, `GET /admin/imports/:id/{errors,summary}.csv` | Yes |
| `AdminCompanyPage` (details) | `adminApi.updateCompany` | `PATCH /admin/companies/:companyId` | Yes |
| `AdminCompanyPage` (profile facts) | `adminApi.updateProfile` | `PATCH /admin/companies/:companyId/profile` | Yes |
| `ClassificationEditor` | `adminApi.replaceClassifications` | `PUT /admin/companies/:companyId/classifications` | Yes |
| `AdminCompanyPage` (business types) | `adminApi.replaceBusinessTypes` | `PUT /admin/companies/:companyId/business-types` | Yes |
| `ChildRecords` | `adminApi.createChild` / `updateChild` / `deleteChild` | `POST` / `PATCH` / `DELETE /admin/companies/:companyId/{locations,products-services,contacts}[/:id]` | Yes |
| `AdminCompanyPage` (sources) | `adminApi.addSource` | `POST /admin/companies/:companyId/sources` | Yes |
| `AdminCompanyPage` (verification) | `adminApi.setIdentity` | `PUT /admin/companies/:companyId/identity` | Yes |
| `AdminCompanyPage` (verification) | `adminApi.addVerification` | `POST /admin/companies/:companyId/verifications` | Yes |
| `AdminCompanyPage` (field evidence) | `adminApi.reviewFieldEvidence` | `PATCH /admin/companies/:companyId/field-evidence/:evidenceId` | Yes |

API endpoints the frontend does not call: `GET /subcategories` (subcategories come nested in `GET /industries`), `GET /health` and `GET /health/ready`.

## 6. API client and error handling

- **Base URL.** `VITE_API_BASE_URL`, default `/api`, fixed at build time. In development and preview, Vite forwards `/api` to `API_PROXY_TARGET` (default `http://localhost:3001`). No absolute API address is hard-coded in the source.
- **Requests.** JSON bodies with `Content-Type: application/json`. `encodeURIComponent` is applied to every path parameter.
- **Responses.** `apiData` unwraps the `{ data }` envelope. `GET /companies` returns `{ data, pagination }` and is read whole. A `204` returns `undefined`.
- **Errors.** Every failure becomes an `ApiError` with `status`, `code`, `message` and field `details`:
  - **No response** (network failure): status `0`, code `NETWORK_ERROR`.
  - **A proxy or gateway answered instead of the API** (no API error body): `UNEXPECTED_RESPONSE`.
  - Pages show `error.message` through `ErrorState`, a form notice, or next to a field. `RecordForm` maps `details[].path` to the matching input.
- **Authentication.** `AuthProvider` hands the client a `getToken` callback (`configureAuth`). Requests marked `authenticated` carry the bearer token. A `401` on such a request ends the session ("Your session has ended"). A 401 on a public request does not.

## 7. Authentication and session state

| Topic | Behaviour |
|---|---|
| Login | `POST /api/auth/login`. The token, its expiry time and the admin (`id`, `email`, `display_name`) are kept as one session object |
| Storage | `sessionStorage` key `atlas.admin.session`. It survives a reload, is limited to one tab and is cleared when the tab closes. It is never written to `localStorage`, a URL or the console |
| Restored session | Confirmed with `GET /api/auth/me`. A 401 clears it; a network failure keeps it |
| Expiry | A timer ends the session at `expires_at` |
| Logout | "Sign out" in the account menu or on the account page. It clears the session in the browser only; the API has no logout endpoint, so the token stays valid until it expires |
| Permissions | One role: every active admin can do everything. There is no registration, password change or password recovery in the UI or the API |
| Other local storage | `atlas.theme`, `atlas.sidebar.collapsed`, `atlas.onboarding.<adminId>`, and a legacy draft key that is migrated and removed. All are display or onboarding preferences, not data |

## 8. UI states and feedback

| State | Implementation |
|---|---|
| Loading | `LoadingState` (spinner, `role="status"`). During company-list updates the previous results stay visible with a small spinner and `aria-busy` |
| Empty | `EmptyState`. Company list: "No companies match" with "Clear search and filters". A page past the end: "This page does not exist" with a link to page 1 |
| Error | `ErrorState` with the API message and Try again. Unknown company or industry: "not found" without retry. An invalid company query (for example an unknown sort) offers "Reset search". Filter options have their own error state, so the result list still works |
| Validation | Client-side checks before sending (login, `RecordForm`, wizard steps, founded-year range). API validation errors appear next to the field or above the form |
| Success | Toast (for example "Draft saved to PostgreSQL", "<company> was created") |
| Confirmation | Edits show the old and new values before saving. Deletes use `ConfirmDialog`, except the draft wizard's Cancel (finding F3) |
| Missing data | Missing facts are shown as "Not publicly available", never left blank. The profile lists the missing fields |

## 9. Responsive behaviour

`styles.css` has breakpoints at 1180, 1100, 900, 680 and 600 px.

- **Below 900 px:** the sidebar becomes an overlay opened by the menu button, and the filter panel is opened with a "Filters" button showing the number of active filters.
- **At 600–680 px and below:** multi-column grids stack.
- **Wide tables:** admin tables and evidence tables scroll horizontally inside their container.

Verified on 2026-12-21 in Chrome against the live site: at 390, 820 and 1440 px, the company list and a company profile render without horizontal page scrolling, and the filters can be reached.

## 10. Accessibility

What the code provides (no formal audit has been made, and no WCAG conformance is claimed):

- **Keyboard and focus:**
  - A skip link is the first focusable element.
  - `<main>` receives focus after each route change.
  - `:focus-visible` outlines are styled.
  - Dialogs use the native `<dialog>`: focus is trapped, Escape closes them, and focus returns to the opener.
- **Semantics:**
  - Landmarks: `nav` with labels, `main`, `aside`, and `role="search"`.
  - Breadcrumbs mark the current page with `aria-current`; pagination marks it with `aria-current="page"`.
  - Loading states use `role="status"` and errors `role="alert"`.
  - The result count is a live `status` region.
  - Wide tables are focusable scroll regions with labels.
- **Forms:** every input has a label or `aria-label`. Errors use `aria-invalid` and `aria-describedby`, and focus moves to the first invalid field.
- **Motion:** `prefers-reduced-motion` is respected.

Verified in the browser: the skip link comes first, and keyboard navigation moves focus to the main content.

Not verified: screen-reader behaviour, colour contrast measurements and zoom to 400%.

## 11. Testing

| Item | Detail |
|---|---|
| Framework | Vitest 4 with jsdom, Testing Library (React, user-event) |
| Command | `npm test --workspace frontend` (no database or API needed) |
| Test double | `src/test/helpers.tsx` replaces `fetch` with handlers keyed by `"METHOD /path"`. An unexpected request fails the test |
| Result on 2026-12-21 (after Task 05) | 4 files, 49 tests passed. Type check: 0 errors. Production build: passed |

| File | Covers |
|---|---|
| `discovery.test.tsx` (14) | Listing, combined search/filter/sort/paging in one query and the URL, subcategory pruning, year-range validation, empty and error states, stale-response protection, industries, company profile labels, missing data, location types, unsafe links, unknown company |
| `admin.test.tsx` (13) | Protected routes and return after sign-in, login validation, rejected and rate-limited logins, revoked and expired sessions, sign out, creation (once, even when confirmed twice), draft save/restore and legacy-draft migration, edit confirmation with API field errors, refused deletion of cited records, source required for verification, identity conclusion, paired profile rules, one primary classification |
| `workspace.test.tsx` (11) | Landing page, dashboard metrics and their failure, the dashboard's pending-records link (filter applied, shown and removable), a research-status filter given in the address, onboarding completion, theme preference, global search (results, loading, empty, failure, closing) |
| `lib.test.ts` (11) | Safe links, dates, place labels, query building (including the research-status filter), comma lists, page reset, page list, form payloads and validation |

**Not covered by automated frontend tests:**

- Field-evidence review
- Editing products and services
- The account page
- Duplicate-match acknowledgement in the wizard
- Responsive layout

The browser checks in the [Task 02 report](../../PHASE_03_TASK_02_FRONTEND_COMPONENT_DOCUMENTATION_REPORT.md) cover some of these by hand.

## 12. Extending the frontend

- **Adding an endpoint:**
  1. Add the response type to `api/types.ts`.
  2. Add one function to the matching object in `api/atlas.ts`. Use `apiData` for `{ data }` responses, `authenticated: true` (or the `write` helper) for admin calls, and `encodeURIComponent` for path parameters.
  3. Never call `fetch` elsewhere.
- **Loading data in a page:** use `useApi(key, (signal) => …)`. The key must change whenever the request changes, and the `signal` must be passed on. Render `LoadingState`, `ErrorState` (with `onRetry={reload}`) and `EmptyState` rather than custom markup.
- **Adding a discovery filter:**
  1. Confirm the API accepts the parameter.
  2. Add its name to `LIST_FILTERS` or `TEXT_FILTERS` in `lib/companyQuery.ts`. `toApiQuery` drops any parameter it does not know (this caused finding F1).
  3. Add its options and title to `CompanyFilters`.
- **Adding an admin form field:** add it to `pages/admin/fields.ts`. `RecordForm` handles labels, validation, change confirmation and API field errors. Keep the client rules no stricter than the API's; the API is the authority.
- **Adding a page:**
  1. Create one component in `pages/` (or `pages/admin/`).
  2. Call `useDocumentTitle`.
  3. Register the route in `App.tsx`. Admin pages go inside a `RequireAdmin` route, and still rely on the API for access control.
  4. Add a sidebar entry in `AppLayout` if needed, and a breadcrumb label in `WorkspaceCrumb`.
- **Styles:** use the tokens and classes in `styles.css`. Check both themes and the breakpoints above.
- **Links to external sites:** always through `ExternalLink` or `safeUrl`, never with raw URLs from the API.
- **Tests:** add a test in `src/test/` using `mockApi` and `renderApp` from `helpers.tsx`. Assert on what the user sees and on the requests sent.

## 13. Known limitations and findings

| ID | Finding | Classification |
|---|---|---|
| F1 | The dashboard link "Review pending records" dropped its `verification_status` filter and showed the whole directory | Resolved 2026-12-21 (Task 05): `verification_status` is now a list filter in `lib/companyQuery.ts`, with a "Research status" group and chip; verified in the browser |
| F2 | The "Workspace" breadcrumb links to `/dashboard`, an admin-only page. Signed-out visitors who use it are sent to the sign-in page | Implemented, needs a decision |
| F3 | Cancelling the creation wizard uses the browser's `window.confirm`, unlike every other destructive action, which uses `ConfirmDialog` | Implemented, inconsistent |
| F4 | The admin pages used the public endpoints, so archived companies could not have been managed | Resolved in Section E: admin list and profile endpoints |
| F5 | Sign out does not invalidate the token on the server; it stays valid until it expires. The API has no logout endpoint | Not implemented (backend) |
| F6 | There is one role; there is no registration, password change or recovery | Not implemented, by design |
| F7 | Company deletion and archiving did not exist | Resolved in Section E: archive and restore (no hard deletion) |
| F8 | The research-status filter was not offered in the discovery filters | Resolved 2026-12-21 (Task 05), together with F1 |
| F9 | Screen-reader, contrast and zoom behaviour have not been tested | Not verified |
