# Checking the website with the current verification database

## Before you start

1. Use an isolated synthetic QA database for verification. Never point tests or browser workflows at the protected primary database.
2. Set a process-level `DATABASE_URL` override for the approved synthetic database; do not change root `.env`. Verify `SELECT current_database()` reports the exact synthetic database before any test-write workflow.

   For a separately approved new empty database, migrations and imports require explicit authorization and must not target protected data:

   ```sh
   createdb <name>
   DATABASE_URL=postgresql://USER@localhost:5432/<name> npm run db:migrate --workspace backend -- --database <name>
   DATABASE_URL=postgresql://USER@localhost:5432/<name> npm run db:import -- --database <name>
   ```

3. Use only a temporary administrator and fixtures permitted by the synthetic database's test guard. Do not replace the existing QA administrator or change root `.env`.
4. Start the frontend/API with explicit synthetic database and API URL settings, then open <http://localhost:5173/companies>.

## Public pages

| Do this | Expect |
| --- | --- |
| Open `/companies` | The current verification database reports 1,001 active companies; each card has an identity label and a profile label |
| Filter *Company identity* or *Profile information* | Counts are database-backed and may change with approved research updates; compare them with `/api/filters` rather than treating older snapshot counts as fixed |
| Search `seek` | SEEK is listed |
| Combine an industry with a country, then remove one chip | The number of results changes and the address bar follows |
| Copy the address into a new tab | The same results |
| Open the last page of results | The last companies, without an error |
| Open a company | The reason for its identity label, the number of documented fields, missing facts shown as not publicly confirmed, sources with access dates |
| Open `/industries` | 20 industries with counts returned from PostgreSQL |

## Admin pages

Use a disposable copy for anything that writes: `createdb -T project_atlas_1000_verify <copy>`.

| Do this | Expect |
| --- | --- |
| Sign in with a wrong password | A general error that does not say which part is wrong |
| Set identity to *Verified* without a source | Refused, with the reason |
| Record an identity conclusion with a source | The label changes, the history gains an entry, the original research status stays |
| Add a contact, then delete it | The profile label follows the stored data |
| Save a draft, reload, and resume it from Dashboard | The saved fields return; cancelling without edits does not delete the saved version |
| Cancel the Dashboard's draft-discard confirmation | The draft remains available |
| Preview an export after setting filters | The count covers all matching records, not just the current page |
| Export CSV/XLSX/JSON and download one profile as PDF/CSV/JSON | Files have the selected format; CSV formula-leading text is neutralized |
| Try an export API request without an admin token | It returns `401`; no company data is returned |
| Download both Import Companies templates | Basic CSV and complete JSON files are labelled as examples and do not write data |
| Upload a small synthetic CSV/JSON/XLSX file, map fields, and validate | Required fields, malformed values, taxonomy references, duplicate matches and unmapped columns are shown before confirmation |
| Confirm an import with new, duplicate and invalid rows | Only new records are created; confirmed duplicates and invalid rows are skipped, possible duplicates require explicit review, and row/error/summary reports remain available |
| Upload the same file twice before finishing | The second active run is rejected; retrying a completed run does not create companies again |
| Try an import endpoint without an admin token or as another administrator | Unauthenticated requests return `401`; another admin cannot read a different owner's import run |

## Automated checks

`npm test` runs the unit and component tests. Import parser and wizard tests do not connect to a database. The admin import integration tests require the synthetic write database, with migration 014 applied there; never run those tests or that migration against `project_atlas_1000_verify`. Independently verify `SELECT current_database()` before any database-writing test. The database tests also need the configured variables; see [Environment configuration](../environment.md#integration-tests).

## Playwright admin checks

Install the browser matching the locked Playwright version with `npm run test:e2e:install --workspace frontend`. Start the backend with an explicit process-level `DATABASE_URL` for the synthetic database, `PORT=3301`, and `CORS_ORIGIN=http://localhost:5174`; start Vite on port 5174 with `API_PROXY_TARGET=http://localhost:3301`. Verify the backend's `SELECT current_database()` result before any write. The application does not require a local research directory.

The suite requires `ATLAS_E2E_EMAIL`, `ATLAS_E2E_PASSWORD`, `ATLAS_E2E_INVALID_EMAIL`, and `ATLAS_E2E_FIXTURE_COMPANY_ID`; `ATLAS_E2E_BASE_URL` and `ATLAS_E2E_API_BASE_URL` can override defaults. Use only a verified synthetic admin and fixture. The suite does not provision its fixtures or automatically remove companies it creates; record exact IDs and clean them up in the same synthetic database after the run. Never point either app or test configuration at `project_atlas_1000_verify`.

**Latest launch verification (2026-12-22):** Playwright 1.66.1's pinned Chromium 161.0.8219.4 downloaded successfully to temporary storage. A no-write smoke launch failed before opening a page: `bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer: Permission denied (1100)` followed by `SIGTRAP`. The installed system Chrome is 159 and was not used because it does not match Playwright's pinned browser. The matching browser was removed after the blocked launch. No Playwright test body ran; this result is a sandbox process-launch limitation, not a passing browser scenario.
