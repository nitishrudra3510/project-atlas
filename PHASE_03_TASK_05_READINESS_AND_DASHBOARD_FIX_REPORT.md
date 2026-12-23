# Phase 03 Task 05 — Readiness Check and Dashboard Link Fix Report

Date: 2026-12-21

## 1. Summary

Both issues are fixed and verified, against real databases and in a real browser.

| Former ID | Issue | Result |
|---|---|---|
| OPS-1 | `/api/health/ready` reported "ready" when migrations were missing | Fixed: returns `503` with `migrations: "pending"` or `"unverified"` |
| FE-1 | Dashboard "Review pending records" showed the whole directory | Fixed: the list is filtered by research status `pending`, and the filter is visible and removable |
| FE-4 | No research-status filter in the discovery panel | Fixed by the same change (it is the same filter) |

No database schema or data changed, no dependency was added, and nothing was committed, pushed or deployed.

## 2. Root causes

**Readiness (OPS-1).** `backend/src/routes/health.ts` ran only `SELECT 1`. It proved that PostgreSQL answered, not that the schema matched the code. A database missing migration 006 or 012 therefore reported "ready" while the company list, filters or login failed with 500.

**Dashboard link (FE-1).** The link `/companies?verification_status=pending` was correct, and the API supports the parameter. However, `toApiQuery` in `frontend/src/lib/companyQuery.ts` forwards only parameters in its known list (`LIST_FILTERS`, `TEXT_FILTERS`, paging and sorting), and `verification_status` was not in it. The filter was silently dropped, and the page listed every company.

## 3. Changes

| File | Change and reason |
|---|---|
| `backend/src/db/migration-status.ts` (new) | One definition of "the shipped migrations": the directory, the file pattern and the order the runner uses. Also `findPendingMigrations`, which reads `SELECT name FROM atlas_migrations` and returns the shipped files not recorded there. Read-only |
| `backend/src/db/migrate.ts` | Uses the shared file listing instead of its own copy, so the runner and the readiness check cannot disagree about which files count. Behaviour unchanged |
| `backend/src/routes/health.ts` | `/ready` keeps the `SELECT 1` step and its unchanged "unavailable" response, then checks the migration history (details below). The file list is read once per process, and again after a failed read |
| `backend/src/app.test.ts` | 4 readiness tests |
| `frontend/src/lib/companyQuery.ts` | Adds `verification_status` to `LIST_FILTERS`. The URL keeps it, the API receives it, the chips, filter count and "Clear all" include it, and a filter change returns to page 1, as for every other filter |
| `frontend/src/components/CompanyFilters.tsx` | A "Research status" checkbox group, labelled with the existing `STATUS_LABELS` and counted from `GET /api/filters` (`verification_statuses`). Without it, the applied filter could not be seen or changed |
| `frontend/src/test/lib.test.ts`, `workspace.test.tsx`, `helpers.tsx` | 3 regression tests. The test data now includes the `pending` status with a count of 0, as the API returns it |
| `docs/api/BACKEND_API_DOCUMENTATION.md` | Readiness responses; migration 012 note updated. Also fixed an older broken anchor (`#patch-apicompaniescompanyidprofile` pointed to a missing heading) |
| `docs/INTEGRATION_GUIDELINES.md`, `docs/database/operations.md` | Readiness now checks migrations: section D, deployment steps, health table, troubleshooting, checklist |
| `docs/frontend/FRONTEND_COMPONENT_DOCUMENTATION.md` | Filter list, test counts, findings F1 and F8 marked resolved |
| `docs/KNOWN_LIMITATIONS_AND_ISSUES.md` | OPS-1, FE-1 and FE-4 moved to Resolved (RES-12 to RES-14); one coverage gap removed from TST-3; counts recomputed |

**How readiness reports each case:**

| Situation | HTTP | Body |
|---|---|---|
| Every shipped migration recorded | 200 | `{"status":"ready","database":"connected","migrations":"current"}` |
| Shipped migrations missing | 503 | `{"status":"not_ready","database":"connected","migrations":"pending","pending_migrations":N}` |
| History unreadable (no `atlas_migrations`, permissions, migration files unreadable) | 503 | `{"status":"not_ready","database":"connected","migrations":"unverified"}` |
| PostgreSQL unavailable | 503 | `{"status":"not_ready","database":"unavailable"}` (unchanged) |

**Design choices:**

- **Names stay in the log.** The names of missing migrations go to the server log, not into the public response, so the endpoint does not reveal schema details.
- **Newer databases count as ready.** A database with migrations newer than the code is reported ready; older code against a newer schema is a normal rolling-deployment state.
- **Nothing is applied.** The check never applies migrations.

## 4. Tests and results

**New tests**

| Test | Checks |
|---|---|
| Backend: ready when every shipped migration is recorded, and only reads | 200 `current`; the only statements sent are `SELECT 1` and `SELECT name FROM atlas_migrations` |
| Backend: not ready while a shipped migration is missing | 503 `pending`, count 1, no file names in the body |
| Backend: not ready when the history cannot be read | 503 `unverified` (simulated `42P01`) |
| Backend: still reports an unavailable database | 503 `unavailable`; the migration history is not queried |
| Frontend: dashboard link applies the filter, shown and removable | Navigates to `/companies?verification_status=pending`; the API request carries it; the filter count and the checked "Pending review" box are shown; removing the chip drops it from the URL and the request |
| Frontend: filter given in the address, as after a reload | The request is `verification_status=pending&page=2`; the chip is shown |
| Frontend: query helpers | `toApiQuery` keeps the filter, `activeFilterCount` counts it, `withoutFilters` removes it and keeps sorting |

**Proof that the tests catch the defects.** I put the original code back and reran:

- with the original `health.ts`, the three migration tests failed and the "unavailable" test passed;
- without `verification_status` in `LIST_FILTERS`, all three frontend tests failed.

The fixes were then restored byte-for-byte (checksums compared).

**Full runs after the change**

| Command | Result |
|---|---|
| `npm test` with both integration databases configured | Backend 8 files, **135 passed** (131 before + 4); frontend 4 files, **49 passed** (46 before + 3) |
| `npm run typecheck` | 0 errors |
| `npm run build` | Backend and frontend built |

## 5. Verification against the real implementation

**Readiness, compiled server, read-only, one instance per database on a spare port:**

| Database | Response | Server log |
|---|---|---|
| `project_atlas_1000_verify` (001–012) | 200 `current` | — |
| `project_atlas_import_verify` (001–006) | 503 `pending`, 6 | Lists 007–012 |
| New empty database (no history table) | 503 `unverified` | `relation "atlas_migrations" does not exist` |

- Liveness stayed 200 in every case.
- The old database still records exactly 6 migrations afterwards.
- The empty database was created for this check and then deleted.
- The running development API reloaded the change and reports 200 `current`.

**Dashboard link in Chrome.**

- **Admin flow:** run on a temporary copy restored from the verified backup of `project_atlas_1000_verify` (with migration 012) and a throwaway admin account, because the real administrator's password is not known to the person verifying. All checks passed:
  - sign-in, then "Review pending records" opens `/companies?verification_status=pending`;
  - the count equals the API's: 0 pending records in this data, shown as "0 companies";
  - the "Pending review" box is checked and the chip is shown;
  - the filter survives a reload;
  - Back returns to the dashboard and Forward restores the filtered list;
  - no page errors.

  The copy and the account were deleted.
- **Live site** (`http://localhost:5173`, read-only), all passed:
  - the Research status "Verified" box gives 34 companies, matching the API, and appears in the URL;
  - a reload keeps the filter;
  - Back and Forward switch between 1,001 and 34;
  - combined with United States it matches the API;
  - "Clear all" removes it;
  - search and page 3 behave as before;
  - no page errors.

## 6. Remaining limitations and unverified behaviour

- **Pending count:** no company currently has research status `pending`, so the dashboard card shows 0 and its link leads to an empty, clearly labelled result. This is the correct data, not a defect.
- **Startup:** the API still starts without checking migrations. Readiness now reports the problem, but deployments must use `/api/health/ready` as their readiness probe for this to prevent traffic.
- **Recorded but changed migrations:** readiness detects missing migrations, not edited ones (a recorded file whose content was changed later). The project rule is never to edit applied migrations.
- **Real admin sign-in** on the live database remains unverified (TST-1), as before.

## 7. Confirmation

- **No database data or schema was changed.**
  - All 17 tables of `project_atlas_1000_verify` have the same content fingerprints as the snapshot taken after migration 012.
  - The login-limit table is empty.
  - The readiness check issues only `SELECT` statements.
  - The only databases written to were the temporary ones made for these checks, which were deleted, and the existing disposable integration-test database, through the normal test suite.
- **No dependency was added**, and no migration file was created or changed.
- **No commit, push or deployment.** Git has 143 entries: the previous 137, two new files (`backend/src/db/migration-status.ts` and this report), and four files that had no earlier changes (`backend/src/routes/health.ts`, `frontend/src/lib/companyQuery.ts`, `frontend/src/components/CompanyFilters.tsx`, `frontend/src/test/lib.test.ts`). The other changed files were already modified before this task, and those earlier changes were kept.
