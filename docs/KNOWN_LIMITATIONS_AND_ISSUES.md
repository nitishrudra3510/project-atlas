# Known limitations and open issues

The single register of outstanding issues in Project Atlas, consolidated on 2026-12-21 (last updated after Task 05, the same day) from the Phase 02 and Phase 03 reports and checked against the source code and the primary database (`project_atlas_1000_verify`, read-only).

When an item is fixed, update its status here rather than adding a new document. Details live in the linked references; this register summarises them.

## Definitions

**Severity**

| Level | Meaning |
|---|---|
| Critical | Data loss, serious security risk, or the application fails |
| High | Important required functionality is missing or broken |
| Medium | Functional limitation, data-accuracy concern, or incomplete verification |
| Low | Usability or documentation improvement |

**Status:** Confirmed defect · Known limitation · Not implemented · Not verified · Requires decision · Resolved.

"Not verified" means nobody has observed the behaviour. It is not a claim that the behaviour is wrong.

**Work type:** Code · Migration · Docs · Manual check · Decision.

## Summary

| Severity | Open | Resolved |
|---|---:|---:|
| Critical | 0 | 2 |
| High | 0 | 2 |
| Medium | 15 | 12 |
| Low | 10 | 5 |
| **Total** | **25** | **21** |

| Status (open items) | Count |
|---|---:|
| Confirmed defect | 1 |
| Known limitation | 15 |
| Not implemented | 0 |
| Not verified | 7 |
| Requires decision | 2 |

## 1. Must fix before release

| ID | Area | Issue | Severity | Status | Evidence | Impact | Recommended action | Work | Dependency |
|---|---|---|---|---|---|---|---|---|---|
| DQ-1 | Data quality | Facilio is labelled "Verified Company" on evidence that does not meet the project's identity rule | Medium | Requires decision | Database: identity `verified`, basis text is only "See text below"; the review note cites the "official website and LinkedIn company profile". The rule in [verification methodology](../research/reports/verification_methodology.md#identity) needs an independent source (Wikidata item or GLEIF record). The research never opened LinkedIn, and Facilio has no such source. Its research status is also `verified`, while its own note says the registered entity and employee count need checking | One public record states a stronger conclusion than its evidence supports | A reviewer finds an independent source, or records identity `unverified` with the reason (`PUT …/identity`), and replaces the placeholder basis. Do not change it automatically | Decision, Manual check | Admin sign-in (TST-1) |
| REP-1 | Repository | The final work exists only in the local working tree | Medium | Known limitation | 135 uncommitted Git entries. GitHub (`origin/main` = `926a3d9`) lacks, among others, the 1,000-company dataset updates, migration notes and all Phase 03 documents. Nine Python bytecode files are tracked and modified | Risk of losing work; reviewers on GitHub see an older state | The owner reviews and commits (excluding bytecode, which belongs in `.gitignore`) | Decision | — |

## 2. Required for Phase 03 completion

| ID | Area | Issue | Severity | Status | Evidence | Impact | Recommended action | Work | Dependency |
|---|---|---|---|---|---|---|---|---|---|
| TST-1 | Testing | Sign-in with the real administrator account on the live database was not observed | Medium | Not verified | The sole active admin's password changed 2026-12-20 and was not available. DB connectivity and grants are valid; browser access was sandbox-blocked and not enabled. The primary also has one saved admin draft that create clears. Synthetic login and lockout pass ([API docs §9](api/BACKEND_API_DOCUMENTATION.md#9-migration-012-and-login), [final sign-off](../PHASE_03_FINAL_COMPLETION_AND_SIGNOFF_REPORT.md)) | Live account behavior and admin session remain unverified | The account owner authenticates locally in the browser; do not share credentials. Preserve/restore the existing draft and compare primary fingerprints around any approved test write | Manual check | — |
| TST-2 | Testing | Creating and editing companies in the browser was not exercised in Phase 03 | Medium | Not verified | Current backend suite: 141/141 passed, including 38 synthetic admin integration tests; authenticated synthetic API create/update/archive/restore also passed. Frontend component tests use a mocked API; no browser run ([Task 02 §3.3](../PHASE_03_TASK_02_FRONTEND_COMPONENT_DOCUMENTATION_REPORT.md#33-browser-checks-admin-flows), [final sign-off](../PHASE_03_FINAL_COMPLETION_AND_SIGNOFF_REPORT.md)) | Phase 03 F browser write evidence remains incomplete | Run the admin lifecycle in the browser against the synthetic database after local admin authentication; do not use the primary for UI mutation until the draft-preservation procedure is ready | Manual check | TST-1 |
| TST-3 | Testing | Frontend automated tests miss several flows | Medium | Not verified | No tests for: CSV-sync retry, field-evidence review, editing products and services, the account page. Duplicate acknowledgement in the wizard is now covered by Section F1 regression tests ([F1 report](../PHASE_03_SECTION_F1_DEFECT_RESOLUTION_REPORT.md)) | Regressions in the remaining flows would go unnoticed | Add component tests with `mockApi` | Code | — |
| DQ-2 | Data quality | Facilio has stored profile values without field evidence, and was never checked against the research reports | Medium | Confirmed defect | Founded year, employee range, logo, LinkedIn and careers page have values but no field-evidence row; the careers page is set to the About page. Only 5 evidence rows exist (offerings, contact page, e-mail), verified by an admin on 2026-12-18. Facilio is not in `research-candidates.json` or `research/reports/`. No duplicate: no other company shares its name or website | Unsupported values are shown publicly next to supported ones | Review each value against its source: add evidence or clear it. Then add Facilio to the dataset reports | Manual check, Decision | DQ-1 |
| DOC-1 | Documentation | Some documents still give the earlier 1,000-company count or describe the URL-audit rows as unexplained | Low | Known limitation | `README.md` and `research/reports/*` describe 1,000 exported companies; the database has 1,001 (Facilio). The inventory report lists 40 + 2 audit rows as open, but they are explained (RES-4) | Readers may doubt the counts | Note Facilio in `README.md` and the dataset statistics, and add a correction note to the inventory report | Docs | DQ-2 |

## 3. Security and operational improvements

| ID | Area | Issue | Severity | Status | Evidence | Impact | Recommended action | Work | Dependency |
|---|---|---|---|---|---|---|---|---|---|
| CSV-5 | CSV sync | Historical derived CSV formatting could differ from the research builder | Low | Retired by migration 015 | Automatic PostgreSQL-to-CSV synchronization was removed; migrations 009–010 remain historical schema and `manual_company_csv_sync` rows are preserved | None in current API runtime; explicit CSV import remains reviewed | No runtime sync changes planned | Closed | — |
| AUTH-2 | Security | Signing out only clears the browser; the token remains valid until it expires (default 60 min) | Medium | Known limitation | No logout route; `frontend/src/auth/AuthContext.tsx` `logout` clears `sessionStorage` only | A copied token works after sign-out | Accept with a short `AUTH_TOKEN_TTL_MINUTES`, or add a server-side revocation (token version on `admin_users`, already used for revocation on account changes) and `POST /api/auth/logout` | Decision, Code | — |
| CSV-1 | CSV sync | Failed automatic CSV updates required manual retry/recovery | Medium | Retired by migration 015 | The automatic synchronization service and retry endpoint were removed; legacy state is preserved but unused | None in current API runtime | No action; use PostgreSQL backups for application recovery | Closed | — |
| CSV-2 | CSV sync | API instances had to share a CSV folder and coordinate file publication | Medium | Retired by migration 015 | No normal application request writes research CSV files | None in current API runtime | No shared runtime filesystem needed | Closed | — |
| CSV-3 | CSV exchange | Research CSVs are not a complete backup of every PostgreSQL field | Medium | Accepted | [Data dictionary](../research/data-dictionary/company_data_dictionary.md); several operational entities have no CSV contract | Re-importing CSVs cannot restore the complete database | Rely on verified PostgreSQL backups; retain CSV for reviewed exchange/research only | Decision | — |
| OPS-2 | Deployment | Production HTTPS proxy, `TRUSTED_PROXY_CIDRS`, database TLS and secret provisioning have not been exercised | Medium | Not verified | Phase 02 Task 03 report, risk 3; [Integration §H](INTEGRATION_GUIDELINES.md#h-deployment-and-reverse-proxy) | Unknown behaviour in the real environment | Run the [acceptance checklist](INTEGRATION_GUIDELINES.md#j-integration-acceptance-checklist) in staging | Manual check | — |
| OPS-3 | Deployment | Legacy multi-instance CSV publication and recovery were not tested | Medium | Retired by migration 015 | The application no longer publishes operational CSV projections | No current runtime impact | No action for current architecture | Closed | — |
| OPS-4 | Operations | The migration runner has no `--database` guard; it applies every pending migration to whatever `DATABASE_URL` names | Low | Known limitation | `backend/src/db/migrate.ts`; Phase 02 PostgreSQL authority report | Migrating the wrong database by mistake | Add `--database <name>` checked against `current_database()`, as import and admin creation already do | Code | — |

## 4. Additional improvements

| ID | Area | Issue | Severity | Status | Evidence | Impact | Recommended action | Work | Dependency |
|---|---|---|---|---|---|---|---|---|---|
| FE-3 | Frontend | Cancelling the new-company wizard uses `window.confirm`, unlike other confirmations | Low | Known limitation | `cancel` in `AdminNewCompanyPage.tsx` | Inconsistent look; native dialogs cannot be styled | Use `ConfirmDialog` | Code | — |
| TST-4 | Accessibility | Screen-reader behaviour, colour contrast and 400% zoom have not been tested; no WCAG claim is made | Medium | Not verified | [frontend docs §10](frontend/FRONTEND_COMPONENT_DOCUMENTATION.md#10-accessibility) | Unknown barriers for some users | Audit with a screen reader, a contrast checker and zoom | Manual check | — |
| TST-5 | Testing | Browser retry of a failed automatic CSV update was not exercised | Low | Retired by migration 015 | The retry route and UI control were removed with runtime synchronization | Not applicable to current architecture | No action | Closed | — |
| DQ-3 | Data governance | Research workflow data stays outside PostgreSQL (candidate JSON, collected evidence, URL audit results, duplicate and correction ledgers) | Low | Requires decision | [Inventory §8](../PHASE_03_TASK_01_POSTGRESQL_DATA_INVENTORY_REPORT.md#8-postgresql-only-permanent-application-data-and-missing-structures) | Research history is not queryable through the API | Decide whether research history is in scope for PostgreSQL | Decision | — |

## 5. Accepted limitations

These need no work unless the requirement changes; the reason is given for each.

| ID | Area | Issue | Severity | Status | Evidence | Why accepted |
|---|---|---|---|---|---|---|
| DQ-4 | Data quality | Profiles are incomplete: 91 companies lack a headquarters, and few have a company size (24.5%), e-mail (16.8%) or phone (9.9%). 56 have limited information | Medium | Known limitation | [Missing information](../research/reports/missing_information.md), [dataset statistics](../research/reports/dataset_statistics.md) | The assignment puts accuracy over quantity; gaps are shown as such, never estimated |
| DQ-5 | Data quality | All imported field-evidence rows are `pending`: values are sourced, not individually reviewed by a person | Medium | Known limitation | 8,886 imported rows; [verification methodology](../research/reports/verification_methodology.md#profile-documentation) | By design: the import never marks evidence verified; review happens in the admin UI |
| DQ-6 | Data quality | Instrument's identity is not verified (no independent source found) | Low | Known limitation | [Audit of the original 100](../research/reports/existing_company_audit.md) | Correctly labelled "Identity Not Verified" |
| CSV-4 | CSV sync | CSV files were published one by one | Low | Retired by migration 015 | The application no longer publishes database-derived CSV files | Not applicable to current architecture |
| API-1 | API | Some conflict errors include a database constraint name | Low | Known limitation | [API docs §5](api/BACKEND_API_DOCUMENTATION.md#5-error-handling) | Documented contract; no SQL, values or credentials are exposed |
| CORS-1 | Integration | Only one browser origin can be allowed | Low | Known limitation | `cors` setup in `backend/src/app.ts` | Same-origin deployment needs none; one site origin is the supported model |

## 6. Archive/restore design decisions

Implemented in Phase 03 Section E as described below (RES-17 to RES-19). Current archive state is represented in PostgreSQL; old research CSV mirrors, if present, are historical artifacts only.

| Topic | Recommendation |
|---|---|
| Visibility | Archived companies disappear from every public route: list, profile (404), industry and filter counts, global search. Admins see them through new admin read endpoints (FE-5), with a filter for active, archived or all |
| Deletion | No hard delete. A trigger refuses `DELETE FROM companies` (ARC-2) |
| Schema | Additive migration: `archived_at`, `archived_by` (admin) and `archive_reason` on `companies`. A reason is required when archived |
| Audit | Archive and restore each add an entry to `company_verifications`, the existing history, with the actor and reason. The research status and identity status are unchanged |
| Editing | Writes to an archived company are refused (`409`) until it is restored |
| Duplicates | Archived companies keep their unique name, website and registration number. Creating a duplicate is refused, and the message points to the archived record so it can be restored. Re-creating it would split its evidence history |
| CSV export | **Leave archived companies out of the normal exports. Write them, with archive metadata, to a separate archival export (for example `research/archive/`)** |

**Why this CSV policy:**

1. **The normal exports are the import source for new databases.** `npm run db:import` knows nothing about archiving, so an archived company left in them would come back as active after a rebuild.
2. **Moving all of the company's rows together keeps both file sets consistent.** That means its sources, evidence, locations and history. The importer's checks already require every source to belong to exactly one company, so nothing in the active files would point at a missing company.
3. **Nothing is lost.** The archival export keeps the full record, plus who archived it, when and why, for audit and restore.

**Compatibility points to handle in the implementation:**

- **Import check.** `db:import --verify-only` compares whole tables and would report the archived companies as extra database rows. It must ignore archived rows, or compare them with the archival export.
- **Synchronisation.** It currently rewrites a company's rows in place. Archiving must remove them from the active files and add them to the archival files; restoring does the reverse. Both must use the same journal and lock.
- **Research scripts.** Scripts that validate the active exports need no change. Any script that rebuilds the exports from `research-candidates.json` must learn to leave archived companies out.
- **Consumers.** Anything reading the CSVs directly will no longer see archived companies; this must be announced.

## 7. Resolved items (kept for the record)

| ID | Issue | Severity | Resolution | Evidence |
|---|---|---|---|---|
| RES-1 | Every login returned 500: migration 012 missing on the primary database | Critical | Migration 012 applied on 2026-12-21 after a verified backup; all data fingerprints unchanged | [API docs §9](api/BACKEND_API_DOCUMENTATION.md#9-migration-012-and-login) |
| RES-2 | Company list and filters returned 500: migration 006 missing on the configured database | Critical | Migration 006 applied on 2026-12-18; data unchanged | Session record of 2026-12-18; the primary database now has 001–013 |
| RES-3 | Empty contact update (`PATCH …/contacts/:id` with `{}`) suspected to build invalid SQL | Medium | Not a defect in current code: it returns 400. A regression test was added | `admin.integration.test.ts`; [API docs](api/BACKEND_API_DOCUMENTATION.md#locations-productsservices-and-contacts) |
| RES-4 | 40 URL-audit rows without a matching source, and 2 with an unknown company slug | Medium | Explained, no data problem: the 40 are recorded location-research attempts that were never evidence; the 2 belong to Facilio, which is not in the candidate file | Task 01 follow-up, 2026-12-21 |
| RES-5 | Login rate limiting was per process, not shared between instances | Medium | Shared PostgreSQL limiter (migration 012); tested across processes | `shared-login-rate-limiter.integration.test.ts` |
| RES-6 | No database statement timeout | Medium | `DATABASE_STATEMENT_TIMEOUT_MS` (default 60 s) | `backend/src/db/pool.ts` |
| RES-7 | Migration runner could run twice at once | Medium | Advisory lock in `backend/src/db/migrate.ts` | Source |
| RES-8 | Spreadsheet formula injection from CSV values | Medium | Separate spreadsheet-safe copy (`research/scripts/spreadsheet_safe_export.py`); canonical CSVs unchanged by design | [environment](environment.md#spreadsheet-safe-csv-copy) |
| RES-9 | Responsive layouts and live discovery not checked in a browser | Low | Checked on 2026-12-21 at 390, 820 and 1440 px against the live site: 18 of 18 public checks passed | [Task 02 report](../PHASE_03_TASK_02_FRONTEND_COMPONENT_DOCUMENTATION_REPORT.md#32-browser-checks-public-pages) |
| RES-10 | Duplicate companies in the dataset | Low | 29 related pairs among the 1,000 were each decided "keep both"; Facilio matches no other name or website | [Duplicate report](../research/reports/duplicate_detection_report.md) |
| RES-11 | Admin draft persistence unverified in a browser | Low | Save, reload, restore and discard verified on a database copy, 2026-12-21 | Task 02 report §3.3 |
| RES-12 | `/api/health/ready` did not detect missing migrations (former OPS-1); this had caused two outages | Medium | Readiness now compares the shipped migration files with `atlas_migrations` (read-only) and returns 503 `pending` or `unverified`. 4 regression tests; checked against real databases: fully migrated 200, 001–006 database 503 (6 pending), empty database 503 (unverified) | [Task 05 report](../PHASE_03_TASK_05_READINESS_AND_DASHBOARD_FIX_REPORT.md), [API docs](api/BACKEND_API_DOCUMENTATION.md#get-apihealthready) |
| RES-13 | Dashboard "Review pending records" showed the whole directory (former FE-1) | Medium | `verification_status` is a list filter in `lib/companyQuery.ts`: sent to the API, kept in the URL, shown as a chip, cleared with the other filters. 3 regression tests; browser: link, reload, Back/Forward | [Task 05 report](../PHASE_03_TASK_05_READINESS_AND_DASHBOARD_FIX_REPORT.md) |
| RES-14 | No research-status filter in the discovery panel (former FE-4) | Low | "Research status" checkbox group, using the counts from `GET /api/filters`; part of the RES-13 change | [Task 05 report](../PHASE_03_TASK_05_READINESS_AND_DASHBOARD_FIX_REPORT.md) |
| RES-15 | `db:import --verify-only` failed on any database where an administrator had reviewed field evidence (rule "none verified"); found in Section A | Medium | The rule now reports evidence that left `pending` without a recorded administrator reviewer (`FIELD_EVIDENCE_REVIEW_CHECK` in `backend/src/db/research-import.ts`); imported rows never carry a reviewer, so they are still caught. Regression test in `admin.integration.test.ts`; `--verify-only` on `project_atlas_1000_verify`: 36 of 36 | [Facilio corrections report](../PHASE_03_SECTION_A_FACILIO_CORRECTIONS_REPORT.md) |
| RES-16 | Permissions undecided: one administrator role, public visitors without accounts (former AUTH-1) | Medium | Decided in the Phase 03 Section D brief: anonymous read of discovery, profiles and taxonomy; every change for authenticated administrators only; no registration or further roles. Verified: all 23 admin routes refuse missing, malformed, forged, tampered, expired and unsigned tokens before any database query; public routers expose only `GET` | [Section D report](../PHASE_03_SECTION_D_AUTHENTICATION_COMPLETION_REPORT.md), [permission matrix](api/BACKEND_API_DOCUMENTATION.md#permission-matrix) |
| RES-17 | Company deletion with safeguards did not exist (former ARC-1, Phase 03 E) | High | Archive and restore by administrators only (reason required; archive also needs an explicit confirmation), audited in the verification history, hidden from public views and active exports, kept for administrators, read-only while archived. Migration 013. Verified on disposable databases and on a copy of the 1,001-company database; migration 013 applied to `project_atlas_1000_verify` on 2026-12-21 (RES-20) | [Section E report](../PHASE_03_SECTION_E_DATA_MANAGEMENT_COMPLETION_REPORT.md) |
| RES-18 | A direct `DELETE FROM companies` would cascade to all evidence (former ARC-2) | Medium | Trigger in migration 013 refuses it unless a reviewed transaction sets `project_atlas.allow_company_delete = 'on'`; tested | [Section E report](../PHASE_03_SECTION_E_DATA_MANAGEMENT_COMPLETION_REPORT.md) |
| RES-19 | Admin pages read companies through the public endpoints (former FE-5) | Medium | `GET /api/admin/companies` (with `archived` = active, archived or all) and `GET /api/admin/companies/:id`; the admin pages use them | [Section E report](../PHASE_03_SECTION_E_DATA_MANAGEMENT_COMPLETION_REPORT.md) |
| RES-20 | Migration 013 was not applied to `project_atlas_1000_verify`, so its company list, profiles and filters answered 500 (former OPS-5) | High | Applied on 2026-12-21 with approval, after a backup proven by full restore; recorded once; all existing data fingerprints and the 1,001 company IDs unchanged; readiness reports migrations current; read suite 50/50 and `db:import --verify-only` 36/36 on that database | [Migration 013 report](../PHASE_03_SECTION_E_MIGRATION_013_EXECUTION_REPORT.md) |
| RES-21 | The signed-out workspace breadcrumb pointed to protected `/dashboard` (FE-2) | Low | Public users now follow the breadcrumb to `/companies`; authenticated users retain `/dashboard`. Frontend regression tests cover both states | [Section F1 defect report](../PHASE_03_SECTION_F1_DEFECT_RESOLUTION_REPORT.md) |

## 8. Recommended order

1. ~~OPS-1 and FE-1~~: resolved on 2026-12-21 (RES-12, RES-13).
2. **DQ-1 and DQ-2.** Reviewer decisions on the Facilio record, after the owner confirms the live sign-in (TST-1). No code needed.
3. **REP-1.** Commit the reviewed working tree so the repository matches the delivered state.
4. **Archive:**
   1. ~~Decide AUTH-1~~ (decided, RES-16); archive built (RES-17 to RES-19) — [archive design](#6-archiverestore-design-decisions).
   2. ~~Build FE-5 (admin read endpoints)~~: done (RES-19).
   3. ~~Build ARC-1 and ARC-2~~: done (RES-17, RES-18); migration 013 applied to the primary database (RES-20).
   4. Update the API, frontend and integration documents.
5. **TST-2, TST-3 and TST-5** on a disposable database, including archive flows.
6. **Operational hardening:** CSV-1, OPS-4 and AUTH-2, then the staging checks OPS-2 and OPS-3.
7. **Low-priority polish:** FE-3, DOC-1 and the TST-4 accessibility audit.
