# Web application guide

A React 19 and TypeScript single-page application built with Vite. All data comes from the [REST API](../api/BACKEND_API_DOCUMENTATION.md); the application contains no company or industry records.

## Run and build

| Command | Purpose |
| --- | --- |
| `npm run dev` | Site at <http://localhost:5173>, API at <http://localhost:3001>; `/api` is proxied |
| `npm run build --workspace frontend` | Type-check and build to `frontend/dist/` |
| `npm test --workspace frontend` | Component and unit tests; no database or API needed |

`frontend/dist/` is a static site. The web server must forward `/api` to the API (or the build must set `VITE_API_BASE_URL`) and answer unknown paths with `index.html`, so that links such as `/companies/<id>` work when opened directly. See [environment configuration](../environment.md#frontend).

## Pages

The route table, with the access each page needs, is in the [component documentation](FRONTEND_COMPONENT_DOCUMENTATION.md#3-routes).

## User workflows

**Find companies.** Type in the search box, or tick filters. Values inside one filter are alternatives; different filters must all match. Selected filters appear as chips above the results and can be removed one by one or all together. The address bar always holds the complete search, so a result list can be bookmarked or shared.

**Search from the workspace header.** Enter at least two characters to search the existing company and industry APIs. Suggestions link to the matching company profile or industry; submitting the query opens company discovery with the search in its URL.

**Read the two labels.** One says whether the company itself is verified (*Verified Company*, *Identity Not Verified*, *Identity Rejected*). The other says how much of its profile is documented (*Fully Documented*, *Partially Documented*, *Limited Public Information*). A verified company can have a limited profile. Both can be filtered and sorted.

**Browse by industry.** Open an industry, then a subcategory, to see its companies.

**Edit a record.** Sign in, find the company, and choose a section. Edits show the old and new values for confirmation. An unfinished form is kept while you look at other sections of the same company, but not when you leave the page.

**Add evidence and verify.** Add the source under *Research sources*. New locations, offerings, and contacts can then name it as their evidence source. Under *Verification*, the statuses *Verified* and *Partially verified* need an accessed source of that company. The identity conclusion is recorded separately and leaves the research status unchanged; *Verified* needs a source there too. Under *Field evidence*, each recorded value is reviewed on its own.

Companies, sources, and evidence cannot be deleted, because the API keeps the research record. Locations, offerings, and contacts can be deleted only while no evidence cites them.

## Administrator drafts and downloads

**Save and resume a company draft.** In the add-company wizard, save the current form to your authenticated administrator account. The Dashboard's *Draft management* section shows its name and last-saved time. Choose *Resume draft* to restore it, or use *Discard draft* and confirm to remove only that account's saved version. Starting or creating an independent company does not overwrite or publish a saved draft. Publishing is an explicit action during company creation; a version conflict asks you to reload before updating or discarding.

**Download a company.** On an admin company profile, choose PDF, CSV, or JSON. The PDF is a readable report and labels missing values as not recorded; CSV is spreadsheet-safe; JSON retains nested relationships.

**Export a dataset.** Open *Export & Download Center* from the admin navigation or dashboard. Choose active, archived, or all records; refine by search, industry, subcategory, country, or verification status; then choose either the full matching filter result or selected companies. Selections can include companies from multiple visible pages. Preview the server-side result count before generating CSV, XLSX, JSON, or ZIP. The ZIP includes the matching flat company exports and locations/classifications/sources CSVs; optional individual PDFs are limited to 100 companies. Each export is capped at 5,000 companies. Only active administrators can call these APIs.

### Admin imports

Open **Import Companies** from the Data management navigation group or Dashboard. Use **Basic CSV template** for one company per row or **Complete JSON template** for nested profiles, classifications, locations, offerings, public contacts, sources, and evidence. Template values are labelled as examples; replace or remove the sample record before uploading.

1. Upload a UTF-8 `.csv`, `.xlsx`, or `.json` file (maximum 5 MB and 500 company rows). Excel formulas are rejected; use reviewed values instead.
2. Review and adjust automatic column mappings. Company name is required. Optional nested fields in CSV/XLSX should be supplied as JSON in their mapped column; the complete JSON template shows the expected create shape.
3. Validate the preview. Errors identify the data row and field. Industry/subcategory values can be names, slugs, or IDs; subcategories must belong to their selected industry. Non-empty unmapped columns are highlighted and must be explicitly acknowledged or mapped.
4. Confirm the summary. Confirmed identity matches are skipped. Possible exact public-name matches are skipped by default; review each and select **Import as new** only when it is a distinct company. Invalid rows are not sent to company creation.
5. Review the result report. Failed rows and duplicate/validation details can be downloaded as CSV, as can an import summary. Import history is scoped to the current administrator.

Company rows are created independently through the same PostgreSQL transaction as manual entry. A failed row rolls back its own company and related records without discarding other successful rows. Existing company records are never updated or merged. Newly created companies remain unverified unless an explicitly supplied source-backed verification object passes the normal company-create rules. Uploaded file bytes are not retained; staged row data and results expire after 30 days and are purged on the next Import Center upload/history request.

## Workspace and preferences

The public landing page describes the implemented research features and links directly to company discovery. The admin dashboard derives its counts from the current filters and industry APIs; it does not fabricate task, activity, or notification data. The optional onboarding completion flag and light/dark theme are browser-local preferences, not account or permission settings. The account page is read-only because the backend does not expose profile-editing or account-management endpoints.

## Admin session

- Accounts are created with `npm run admin:create` ([setup](../api/api-reference.md#setup)). There is no registration page, and no default account.
- The token is kept in `sessionStorage`: it survives a reload, applies to one tab, and is removed on sign-out or when the tab closes. Like any token that scripts can read, it would be exposed by a script-injection flaw; the application renders no raw HTML and refuses links that are not `http(s)`.
- The session ends when the token expires or the API rejects it. The sign-in page then says so and returns to the same page after sign-in. Unsaved form input is lost.
- Route protection only decides what is shown. The API enforces access on every request. Every active admin has full access; there are no roles.

## Code structure

Folders, components, the component-to-API mapping, tests and extension rules are in the [component documentation](FRONTEND_COMPONENT_DOCUMENTATION.md).
