# Web application guide

A React 19 and TypeScript single-page application built with Vite. All data comes from the [REST API](../api/api-reference.md); the application contains no company or industry records.

## Run and build

| Command | Purpose |
| --- | --- |
| `npm run dev` | Site at <http://localhost:5173>, API at <http://localhost:3001>; `/api` is proxied |
| `npm run build --workspace frontend` | Type-check and build to `frontend/dist/` |
| `npm test --workspace frontend` | Component and unit tests; no database or API needed |

`frontend/dist/` is a static site. The web server must forward `/api` to the API (or the build must set `VITE_API_BASE_URL`) and answer unknown paths with `index.html`, so that links such as `/companies/<id>` work when opened directly. See [environment configuration](../environment.md#frontend).

## Pages

| Path | Access | Content |
| --- | --- | --- |
| `/companies` | Public | Search, filters, sorting, and paging |
| `/companies/:companyId` | Public | Company profile with sources, evidence, and verification history |
| `/industries`, `/industries/:slug` | Public | Industries, subcategories, and company counts |
| `/admin/login` | Public | Admin sign-in |
| `/admin/companies` | Admin | Find a record |
| `/admin/companies/new` | Admin | Add a company |
| `/admin/companies/:companyId` | Admin | Edit a record, one section at a time |

## User workflows

**Find companies.** Type in the search box, or tick filters. Values inside one filter are alternatives; different filters must all match. Selected filters appear as chips above the results and can be removed one by one or all together. The address bar always holds the complete search, so a result list can be bookmarked or shared.

**Browse by industry.** Open an industry, then a subcategory, to see its companies.

**Edit a record.** Sign in, find the company, and choose a section. Edits show the old and new values for confirmation. An unfinished form is kept while you look at other sections of the same company, but not when you leave the page.

**Add evidence and verify.** Add the source under *Research sources*. New locations, offerings, and contacts can then name it as their evidence source. Under *Verification*, the statuses *Verified* and *Partially verified* need an accessed source of that company. Under *Field evidence*, each recorded value is reviewed on its own.

Companies, sources, and evidence cannot be deleted, because the API keeps the research record. Locations, offerings, and contacts can be deleted only while no evidence cites them.

## Admin session

- Accounts are created with `npm run admin:create` ([setup](../api/api-reference.md#setup)). There is no registration page, and no default account.
- The token is kept in `sessionStorage`: it survives a reload, applies to one tab, and is removed on sign-out or when the tab closes. Like any token that scripts can read, it would be exposed by a script-injection flaw; the application renders no raw HTML and refuses links that are not `http(s)`.
- The session ends when the token expires or the API rejects it. The sign-in page then says so and returns to the same page after sign-in. Unsaved form input is lost.
- Route protection only decides what is shown. The API enforces access on every request. Every active admin has full access; there are no roles.

## Code structure

| Folder in `frontend/src/` | Responsibility |
| --- | --- |
| `api/` | `client.ts` (the only use of `fetch`, errors, token), `atlas.ts` (one function per endpoint), `types.ts` (response types) |
| `auth/` | Session storage, sign-in state, route guard |
| `hooks/` | Loading data with cancellation, company search from the URL, page title |
| `lib/` | URL query, formatting, form rules, labels for controlled values |
| `components/` | Layout, filters, forms, dialogs, and page states |
| `pages/` | One file per page; `pages/admin/fields.ts` defines every admin form |
| `test/` | Tests with synthetic data and a mocked API |

The URL uses the API's own parameter names. `lib/companyQuery.ts` is the only place that reads and changes them.

When the API's validation changes, update `pages/admin/fields.ts`. The API remains the authority: its field errors are shown next to the matching input.
