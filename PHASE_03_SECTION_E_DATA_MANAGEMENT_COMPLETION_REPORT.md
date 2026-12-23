# Phase 03 Section E — Data Management Completion Report

Date: 2026-12-21.

## 1. Status

| Requirement | Result | Complete? |
|---|---|---|
| E1 Company editing | Existing implementation reused unchanged. API, persistence, validation, error responses and isolation between companies verified by automated tests | Automated checks: yes. **Admin-interface browser check: not done** (no admin session; no temporary account, as instructed) |
| E2 Controlled creation | Existing implementation reused unchanged. Required fields, duplicate prevention, taxonomy validation, atomic rollback, and appearance in the public list and profile verified by automated tests | Same as E1 |
| E3 Deletion with safeguards | **Built:** archive and restore (soft deletion), migration 013, admin endpoints and interface, audit, CSV archive mirror, importer protection, delete guard. Verified on disposable databases and on a full copy of the 1,001-company database | **Not live yet:** migration 013 is not applied to `project_atlas_1000_verify` (approval needed, section 9) |
| E4 Consistency | The full lifecycle (create, read, edit, archive, hidden, restore, visible) verified across PostgreSQL, API, counts, search, paging, CSVs and the importer, plus public pages in a browser, on disposable databases | Admin-interface browser lifecycle not done (as E1) |

**Section E is not marked complete.** Two steps remain:

- applying migration 013 to the main database (your approval);
- one manual browser pass of the admin pages with your own account (section 9).

## 2. Existing functionality reused

Editing (`PATCH` company, profile, classifications, business types, child records), creation (`POST /api/admin/companies` with the draft workflow and duplicate check), validation, the transactions, the CSV synchroniser and all tests were reused. No genuine defect was found in E1 or E2.

These existing integration tests cover E1 and E2 and passed:

- **Creation:**
  - creates with classification, profile and business types in one transaction;
  - accepts the complete manual-entry payload atomically.
- **Duplicates:**
  - reports possible duplicates and blocks exact ones;
  - blocks duplicates by public name and by website host.
- **Validation and rollback:**
  - rejects two primary classifications before writing;
  - rolls back the whole create on a database constraint failure.
- **Editing:**
  - updates company fields and refuses status changes through the generic update;
  - updates and validates profile fields;
  - locations, offerings and contacts with cross-company refusal;
  - replaces business types and classifications.
- **Consistency:** every related record stays consistent with its company.

The frontend tests cover creation (only once, even if confirmed twice), edit confirmation with old and new values and API errors on the field, and the paired profile rules.

## 3. Defects found and fixed

| Defect | Fix |
|---|---|
| No way to remove a company safely (Phase 03 E requirement) | Archive and restore (section 4) |
| A direct `DELETE FROM companies` would cascade to all evidence and history | Delete-guard trigger (migration 013) |
| Admin pages read companies through public endpoints, which would hide archived companies from administrators | Admin list and profile endpoints, used by the admin pages |

**Found while testing, kept compatible:** adding `archived_at` to every public list entry broke a strict test of the public list contract. The fix: the field now appears only in admin lists that can include archived companies, and the `archive` block appears only in admin profile responses. The public API contract is unchanged.

**Pre-existing, not fixed (register CSV-5, Low):** when the synchroniser rewrites a company's row in `company_research_profiles.csv`, two derived columns differ in format from the research builder (the business-type separator and the order of `field_source_ids`). The importer does not read them.

## 4. Archive/restore design and safeguards

| Topic | Implementation |
|---|---|
| Schema | Migration `013_company_archive.sql` (additive): `companies.archived_at`, `archived_by` (admin, `ON DELETE SET NULL`), `archive_reason`. A check constraint requires a reason of 10+ characters when archived, and no archive data when active. Indexes for active and archived rows |
| Who | Administrators only (`requireAdmin`); anonymous requests answer 401 |
| Archive | `POST /api/admin/companies/:id/archive` with `{ reason, confirm: true }`. The interface needs a reason and a ticked confirmation before the button is enabled. A repeated archive gives `409 COMPANY_ALREADY_ARCHIVED` |
| Restore | `POST /api/admin/companies/:id/restore` with `{ reason }`. Restoring an active company gives `409 COMPANY_NOT_ARCHIVED` |
| Audit | Each action adds a `company_verifications` entry with the acting admin and the reason. The research status and identity are unchanged |
| Preservation | Nothing is deleted; every relationship stays. Archived companies are read-only (`409 COMPANY_ARCHIVED` for every other write) |
| Visibility | Hidden from the public list, search, filters, profile (404), industry, subcategory and filter counts, global search and the dashboard. Shown in `GET /api/admin/companies?archived=archived\|all` and `GET /api/admin/companies/:id`, with archive details |
| Duplicates | Archived companies keep their name, website and registration number, so a duplicate is still refused. The duplicate check marks such matches `archived: true` |
| CSV export | Archiving moves the company's rows from the active exports to `research/archive/` (same file names) and lists it in `research/archive/archived_companies.csv`. Restoring moves them back. Same staging, journal and lock as other syncs |
| Import | Verification skips archived companies. An import of exports that still contain an archived company's rows is refused, with nothing written, so no silent overwrite, re-creation or unarchiving |
| Hard deletion | No endpoint. A trigger refuses `DELETE FROM companies` unless a reviewed transaction sets `project_atlas.allow_company_delete = 'on'` |
| Rollback of the migration | Drop the trigger and function, the two indexes, the check constraint and the three columns. Archive state is lost, so restore archived companies first |

**Policy points not invented here:**

- **Archive vs. hard delete:** archiving, not deleting, was the design agreed in the plan.
- **Retention of archived records:** they are kept indefinitely. A retention period would be an organisational decision.

## 5. Files changed and migration added

| Area | Files |
|---|---|
| Migration | `database/migrations/013_company_archive.sql` (new) |
| Backend | `services/company-discovery.ts` (archive scope), `services/company-profile.ts` (archive details, hidden publicly), `routes/admin.ts` (admin list and profile, archive, restore, read-only archived companies, duplicate flag), `routes/industries.ts` and `routes/filters.ts` (counts of active companies), `services/research-csv-sync.ts` (archive mirror), `db/research-import.ts` (`belongsToArchived`), `db/import-research.ts` (verification and import protection) |
| Backend tests | `app.test.ts` (27 admin routes now; the route-wide access test covers the new routes automatically), `db/research-import.test.ts` (archived-row matching), `test/integration/admin.integration.test.ts` (lifecycle test; clean-up uses the delete override for its own records) |
| Frontend | `api/types.ts`, `api/atlas.ts`, `lib/companyQuery.ts`, `hooks/useCompanySearch.ts`, `pages/admin/AdminCompaniesPage.tsx` (record status filter, Archived tag), `pages/admin/AdminCompanyPage.tsx` (archive and restore dialogs, archived banner, read-only) |
| Frontend tests | `test/admin.test.tsx` (archive needs reason and confirmation; restore; archived list; admin endpoints), `test/lib.test.ts` (admin-only parameter), `test/helpers.tsx` |
| Documentation | `docs/api/BACKEND_API_DOCUMENTATION.md`, `docs/frontend/FRONTEND_COMPONENT_DOCUMENTATION.md`, `docs/INTEGRATION_GUIDELINES.md`, `docs/database/operations.md`, `docs/database/database-design.md`, `database/schema/README.md`, `docs/KNOWN_LIMITATIONS_AND_ISSUES.md` |

## 6. Database and CSV consistency (E4)

**Automated lifecycle on the disposable database** `project_atlas_1000_api_test` (migrated to 013 after a backup). The new integration test runs, in order:

1. **Create:** the company appears in public search.
2. **Edit:** the change persists.
3. **Archive safeguards:**
   - without a token: 401;
   - without confirmation: 400;
   - with a short reason: 400;
   - archive: 200, with the reason and the acting admin.
4. **Repeated archive:** 409.
5. **Hidden while archived:**
   - public search 0, profile 404;
   - industry count −1 and directory total −1.
6. **Kept for administrators:**
   - the admin list shows it under `archived=archived`, but not under the default;
   - an invalid scope answers 400;
   - the admin profile shows the reason.
7. **Read-only:**
   - an edit answers `409 COMPANY_ARCHIVED`;
   - creating a duplicate answers 409;
   - the duplicate check reports `archived: true`.
8. **CSV:**
   - the company's rows are gone from the active `companies.csv` and `company_classifications.csv`;
   - they are present under `archive/`, and `archived_companies.csv` holds the reason;
   - the history row records the admin.
9. **Delete guard:** `DELETE` is refused by the database (`23001`).
10. **Restore:**
    - without a reason: 400;
    - restore: 200;
    - a repeated restore: 409.
11. **After restore:**
    - visible again with the edited description;
    - counts back to their earlier values;
    - related rows identical (classifications, business types, profile, evidence, sources);
    - same ID;
    - rows back in the active CSVs and gone from the archive files;
    - two history entries.

**Mutation checks** (run with the whole file, then restored byte-for-byte):

- making public lists include archived companies, or removing the archived read-only check, each makes this test fail.

**Real-data check** on a disposable copy of the full `project_atlas_1000_verify`, with 013 applied and a copy of the research files. On the copy, Preply was archived by setting its archive fields directly, because the admin API needs an account. The CSVs were then synchronised with the same code the API uses.

| Check | Archived | Restored |
|---|---|---|
| `db:import --verify-only` against the copied exports | 36/36 passed | 36/36 passed |
| Active CSV exports mentioning Preply | 0 (13 archive files written, 11 holding its rows) | Present again; archive files empty |
| Import of the repository's exports, which still contain Preply | **Refused**: "The exports contain 21 row(s) of archived companies…; nothing was imported". Companies table unchanged, Preply still archived | — |
| `DELETE FROM companies` (Preply) | Refused by the trigger | — |
| API: list total / search "preply" / profile | 1,000 / 0 / 404 | 1,001 / 1 / 200 |
| Education industry count; filter totals | 49; 1,000 | 50; 1,001 |
| Readiness | 200, migrations current | 200 |
| Preply related rows (field evidence, source links, classifications, history) | 8, 3, 1, 2 kept | 8, 3, 1, 2 |
| Browser, public site: list, search, profile, industry page | "1,000 companies", "0 companies", "Company not found", "View 49 companies"; no page errors | "1,001", "1–1 of 1 company", "Preply", "View 50 companies"; no page errors |

After the restore, every active CSV had the same rows as the original exports. The one exception is Preply's row in `company_research_profiles.csv`, where only the two derived columns of CSV-5 differ in format. The copy, its servers and the research copy were deleted afterwards.

## 7. Tests executed

| Suite | Result |
|---|---|
| Backend, all 8 files, write suite on `project_atlas_1000_api_test`, read suite on a 013 copy of the main database (its name check pointed at the copy for that run, then restored byte-for-byte) | **141 passed, 0 failed** |
| Backend read suite against `project_atlas_1000_verify` itself (still at migration 012) | 35 failed, 15 passed. Every failure is a 500 from the missing column; this is expected until migration 013 is applied there (OPS-5) |
| Backend without the read suite (write suite on the disposable database) | 91 passed, 50 skipped |
| Frontend | **54 passed, 0 failed** (50 before + 4 new) |
| Type checks | 0 errors |
| Production builds | Backend and frontend built |
| Permission tests | The route-wide test finds 27 admin routes and refuses every one without a valid token, before any database query |

## 8. Browser verification

- **Done:** public pages on a disposable copy, with an archived and then restored company (section 6).
- **Not done:** the admin interface in a browser (edit, create, archive dialog, restore dialog, archived list). It needs a signed-in administrator; no session was available, and no temporary account was created. Those screens are covered by the frontend tests with a mocked API, and the API by the integration tests.

## 9. Remaining steps and blockers

1. **Apply migration 013 to `project_atlas_1000_verify`** (register OPS-5, High). The running API already uses the new code, so on that database the company list, profiles and filters answer 500, and `/api/health/ready` reports 1 pending migration. Procedure, as for migration 012:
   1. a verified backup;
   2. `npm run db:migrate` (applies only 013, which is additive);
   3. check the fingerprints of all existing data;
   4. rerun the read suite.
2. **Manual admin check, with your own account, once step 1 is done.** On a test company (not a real one):
   1. edit a field and see it saved;
   2. create a company and see it in the public list;
   3. archive it with a reason and confirmation, and confirm it disappears from `/companies` and appears under "Archived companies";
   4. restore it.

   Because the database refuses deletion, remove the test company afterwards by archiving it, or ask for a reviewed deletion.
3. **Unchanged open items:** CSV-5 (Low), TST-2 and the other open register items.

## 10. Register

`docs/KNOWN_LIMITATIONS_AND_ISSUES.md`:

- **Resolved:** ARC-1 (RES-17), ARC-2 (RES-18) and FE-5 (RES-19).
- **Added:** OPS-5 (migration 013 pending on the main database) and CSV-5.
- **Updated:** the archive design section.

Totals: 27 open, 19 resolved.

**Confirmations:**

- No real company record or research file was changed: `project_atlas_1000_verify` has identical fingerprints, and the repository's `research/` has no archive folder.
- Database writes went only to the disposable test database and to temporary copies, which were deleted.
- No admin account was created by hand. The integration suite creates and removes its own test accounts in the disposable database, as before.
- Nothing was committed, pushed or deployed.
