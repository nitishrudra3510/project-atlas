# Phase 03 Task 04 — Known Limitations and Issues Report

Date: 2026-12-21

## 1. Summary

Created `docs/KNOWN_LIMITATIONS_AND_ISSUES.md`, the single register of outstanding issues. It holds:

- **32 open items and 11 resolved items.** Each has an ID, area, severity, status, evidence, impact, recommended action, type of work and dependency.
- **A priority group for every open item:** must fix before release, required for Phase 03, security and operations, additional improvements, accepted.
- **The archive/restore design decisions,** including the CSV export policy.
- **A recommended order of work.**

No application code, database schema or data was changed. The database was read only, in read-only transactions. Nothing was committed, pushed or deployed.

## 2. Sources reviewed

**Phase 03 reports:**

- `PHASE_03_TASK_01_POSTGRESQL_DATA_INVENTORY_REPORT.md` (sections 6.3, 8, 12, 13)
- `PHASE_03_TASK_01_BACKEND_API_DOCUMENTATION_REPORT.md`
- `PHASE_03_TASK_02_FRONTEND_COMPONENT_DOCUMENTATION_REPORT.md`
- `PHASE_03_TASK_03_INTEGRATION_GUIDELINES_REPORT.md`

**Phase 02 reports:** the risk and limitation sections of the baseline audit, end-to-end readiness, frontend acceptance, frontend authenticated application, PostgreSQL authority, sync reliability and production hardening reports, and the PostgreSQL standardisation report.

**Documentation:**

- `docs/api/BACKEND_API_DOCUMENTATION.md`
- `docs/frontend/FRONTEND_COMPONENT_DOCUMENTATION.md`
- `docs/INTEGRATION_GUIDELINES.md`
- `docs/environment.md`, `docs/database/operations.md`
- the research reports on verification methodology, missing information, dataset statistics, duplicates and the audit of the original 100

**Source code, only to confirm specific items:**

- `backend/src/routes/health.ts`, `db/migrate.ts`, `db/pool.ts`, `services/research-csv-sync.ts`, `app.ts`
- `frontend/src/lib/companyQuery.ts`, `components/AppLayout.tsx`, `pages/admin/AdminNewCompanyPage.tsx`
- `research/scripts/spreadsheet_safe_export.py` (existence)

**Database (read-only):** the Facilio record (company, profile, classifications, sources, field evidence, verification history, CSV-sync state), and its name and website compared with every other company.

## 3. Issue counts

| Severity | Open | Resolved |
|---|---:|---:|
| Critical | 0 | 2 |
| High | 1 | 0 |
| Medium | 20 | 6 |
| Low | 11 | 3 |
| **Total** | **32** | **11** |

| Status of open items | Count |
|---|---:|
| Confirmed defect | 3 (FE-1 dashboard link, FE-2 breadcrumb, DQ-2 Facilio values without evidence) |
| Known limitation | 16 |
| Not implemented | 2 (ARC-1 archive, FE-4 research-status filter) |
| Not verified | 7 |
| Requires decision | 4 (DQ-1, FE-5, AUTH-1, DQ-3) |

Unverified behaviour is kept separate from confirmed defects. For example, the real admin sign-in (TST-1) is "not verified", not "broken". It passed on an exact copy of the database.

## 4. Resolved and outstanding items

**Resolved (11):**

- **Two former outages:** login failed without migration 012, and the company list failed without migration 006.
- **The suspected empty contact update:** not a defect; a regression test was added.
- **The 40 + 2 URL-audit rows:** explained as research attempts and Facilio rows.
- **Phase 02 risks fixed later:** the shared login limiter, the statement timeout, the migration lock, the spreadsheet-safe export.
- **Browser checks:** responsive layouts and draft persistence were verified on 2026-12-21.
- **Duplicates:** none unresolved.

**Outstanding (32).**

The one High item is ARC-1: company deletion with safeguards, required by Phase 03 E, does not exist.

New findings from this task, confirmed in the database:

- **DQ-1, Facilio's identity:** Facilio is publicly labelled "Verified Company". Its stored basis is only "See text below", and its review note relies on its own website and LinkedIn. The project's identity rule needs a source the company does not control, and none is recorded.
- **DQ-2, Facilio's profile values:** founded year, employee range, logo, LinkedIn and careers page have values but no field evidence. The careers page points to the About page.
- **Facilio is not a duplicate:** no other company shares its name or website.
- **Facilio and the research reports:** it was never added to `research-candidates.json` or to the reports, so documents still give 1,000 companies (DOC-1).
- **Facilio's evidence review:** the Phase 02 baseline audit described its five evidence rows as pending. An administrator reviewed them on 2026-12-18 at 16:42, after that audit.
- **REP-1, unpublished work:** 135 uncommitted entries. GitHub does not have the current dataset, migration notes or Phase 03 documents.

## 5. Decisions required

1. **Facilio (DQ-1, DQ-2):** a reviewer either finds an independent identity source or records the identity as not verified, and confirms or clears each unsupported value.
2. **Permissions (AUTH-1):** does "public read, administrator write" satisfy Phase 03 D, or is a second role needed?
3. **Archive design (section 6 of the register):**
   - confirm the visibility rules and the delete guard;
   - confirm that archived records keep blocking duplicates;
   - confirm the CSV policy. The recommendation: leave archived companies out of the normal exports, and write them with archive metadata to a separate archival export. The normal exports feed `db:import`, which knows nothing about archiving, so archived rows left there would return as active after a rebuild. The archival export keeps the complete record for audit and restore.
4. **Logout (AUTH-2):** accept expiry-only tokens with a short lifetime, or add server-side revocation.
5. **Research history in PostgreSQL (DQ-3), and CSV as a full backup (CSV-3):** in scope or not.
6. **Committing (REP-1):** the owner reviews and commits the working tree.

## 6. Recommended implementation order

1. OPS-1 (schema check in readiness) and FE-1 (dashboard filter): small code changes with tests.
2. DQ-1 and DQ-2: Facilio review by a person (after TST-1, the owner's sign-in).
3. REP-1: commit the reviewed work.
4. AUTH-1 decision and archive design confirmation → FE-5 admin read endpoints → ARC-1/ARC-2 (migration, routes, UI, CSV policy, tests) → documentation updates.
5. TST-2, TST-3, TST-5: browser and component tests, including archive flows.
6. CSV-1, OPS-4, AUTH-2; then staging checks OPS-2 and OPS-3.
7. FE-2, FE-3, FE-4, DOC-1, TST-4.

## 7. Completion implications

**Phase 02:**

- Its documentation deliverables are complete: API, frontend and integration documents, and this register.
- Its release risks are now tracked here. The earlier "production release not cleared" items are resolved, except the staging and deployment checks (OPS-2, OPS-3) and the CSV recovery limits (CSV-1).

**Phase 03** cannot be signed off yet:

- **E (deletion with safeguards):** not met until ARC-1 is built.
- **D (permissions):** depends on the AUTH-1 decision.
- **A (verify all 1,001 records):** depends on the Facilio review (DQ-1, DQ-2). The other 1,000 records are covered by the research audit and identity checks.
- **F (integration testing):** the browser checks for company writes (TST-2) are outstanding.
- **B and C** (API and frontend integration) are met, apart from the FE-1 defect.

## 8. Recommended next task

**Schema-compatibility readiness check and dashboard filter fix (OPS-1 and FE-1).**

- **Why first:** OPS-1 is the only issue that has actually taken the application down, twice. Both fixes are small, contained, fully testable code changes, and they need no product decisions.
- **Why not the archive first:** ARC-1 is the highest-severity open item, but it depends on the AUTH-1 decision and the confirmation of the archive design. The owner can make those decisions while these two fixes are done. Archive/restore should follow immediately after.
