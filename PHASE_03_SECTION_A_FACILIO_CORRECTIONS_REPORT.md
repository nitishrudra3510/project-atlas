# Phase 03 Section A closure — Facilio corrections report

Date: 2026-12-21. Database: `project_atlas_1000_verify`. Plan: [PHASE_03_SECTION_A_FACILIO_CORRECTION_PLAN.md](PHASE_03_SECTION_A_FACILIO_CORRECTION_PLAN.md).

## 1. Result

| Approved item | Result |
|---|---|
| Database backup, restore check, baseline | **Done and verified** |
| Field-evidence rows (Option B) | **3 of 5 inserted and verified** (founded year, company size, LinkedIn). 2 not inserted: logo and business types. Each needs the Facilio home page as a source, and adding a source is an admin-API step that is blocked |
| Importer rule correction and tests | **Done and verified** |
| Facilio field corrections: identity, research status, legal name, size basis, logo, careers page, e-mail evidence status, classification | **Not applied: blocked.** No admin session is available (section 2) |

**Section A therefore remains open.** Facilio still shows "Verified Company", with the wrong logo and careers values, until the blocked corrections are made.

## 2. Blocker: no admin access

The approved field corrections go through the admin API (`PUT …/identity`, `POST …/verifications`, `PATCH …/profile`, `PATCH …/companies/:id`, `PUT …/classifications`, `POST …/sources`, `PATCH …/field-evidence/:id`). Every one of these needs a signed-in administrator.

- No existing session or token is available to this work.
- The only administrator account's password was changed on 2026-12-20, and the old one is not valid.
- You asked for no temporary account without separate confirmation, and for no bypassing of access controls.

So none of these calls were made, and the same changes were **not** made with direct SQL.

**To unblock, either:**

- sign in yourself and enter the plan's rows 1, 2, 4, 5, 6, 8, 9, 10 and 11 in the admin interface (without the secondary classification you rejected), after which the remaining evidence rows and the verification can be completed; or
- confirm that a dedicated correction account may be created (plan section 4, option 1).

## 3. Exact database changes

All in one transaction. It first confirmed the companies-table fingerprint was unchanged since the baseline, then checked the inserted rows before committing.

| id | field | value | source | basis | status | accessed | notes |
|---|---|---|---|---|---|---|---|
| `22a9a142-5403-50ae-9be7-132fea1f1294` | founded_year | 2017 | `f8f012c7-…` (`https://facilio.com/about/`) | official_disclosure | pending | 2026-12-21 | About page states "When we started Facilio in 2017" |
| `d30addc7-66b3-5047-be03-ddd5ab6f416d` | employee_range | 201-500 | same | official_disclosure | pending | 2026-12-21 | Stated: "250+ Team members" (About page, rendered) |
| `34e68deb-cbec-5c08-8761-851051d7743d` | official_linkedin_url | `https://www.linkedin.com/company/facilio-inc` | same | official_disclosure | pending | 2026-12-21 | Linked from the About and home pages; LinkedIn not accessed |

**Conventions followed:**

- **IDs:** the importer's own pattern, `uuid5(NAMESPACE_URL, "project-atlas:field-evidence:facilio:<field>:<source_id>:")`.
- **Status:** `pending`, with no reviewer and no review date. Nothing is presented as reviewed.
- **Access date:** the date the evidence was read.

**Checks inside the transaction:**

- each value equals the stored profile value;
- the source is an accessed source of Facilio;
- the constraints and foreign keys were accepted.

**Existing evidence and history:** all 5 existing evidence rows (still `verified` by the administrator review of 2026-12-18) and both history rows are unchanged.

**CSV synchronisation.** Direct SQL does not queue an export (migration 010 limits that to API writes). The CSVs were therefore synchronised by running the existing `requestCompanyCsvSync` and `synchronizeCompanyToResearchCsv` functions once against this database, the same functions the admin retry endpoint uses.

- **Result:** `manual_company_csv_sync` for Facilio is `synced`, generation 2.
- **Files changed:**
  - `research/sources/company_field_evidence.csv` gained the 3 rows (8,894);
  - Facilio's `field_source_ids` in `research/companies/company_research_profiles.csv` now lists them.
- **Everything else:** every other row of every research CSV is byte-identical to the archive.

## 4. Backup, baseline and rollback

All backup files are owner-only (`-rw-------`), in `~/.project-atlas/`.

| Item | Detail |
|---|---|
| Database backup | `before_facilio_evidence_2026-12-21.dump`, custom format. Restored into a temporary database, and all 29 fingerprints were identical (18 tables, plus the non-Facilio rows of the 11 company-keyed tables). The temporary database was deleted |
| CSV archive | `before_facilio_evidence_2026-12-21.research-csv.tgz` (`research/companies`, `sources`, `verification`; 19 files) |
| Facilio snapshot | `before_facilio_evidence_2026-12-21.facilio.json` (company, profile, evidence, classifications, history, sync state) |
| Fingerprints | `before_…tables.txt`, `final_facilio_evidence.tables.txt` |

**Rollback, if needed:**

1. In one transaction, `DELETE FROM company_field_evidence` for the three IDs above (nothing references them).
2. Run the same CSV synchronisation, or extract the CSV archive.

For a full restore, use the dump in a new database and copy back as described in the plan.

## 5. Importer change

**Problem.** `db:import --verify-only` treated every non-pending evidence row as invalid, including rows an administrator reviewed through the API.

**Change:**

- `backend/src/db/research-import.ts` exports `FIELD_EVIDENCE_REVIEW_CHECK`: `SELECT id FROM company_field_evidence WHERE verification_status <> 'pending' AND reviewed_by IS NULL`.
- `backend/src/db/import-research.ts` uses it in place of the old rule, `verification_status <> 'pending'`.

**Why this does not weaken the check:**

- The importer never writes `reviewed_by`, so any imported row that is not pending is still reported.
- The database still requires `verified_at` for `verified`.
- If a reviewing account is deleted, `reviewed_by` becomes NULL and the row is reported, which is the safe direction.

**Regression test.** In `backend/src/test/integration/admin.integration.test.ts`, "reviews field evidence of the same company only", on the disposable write database. All changes are rolled back on one dedicated connection.

- A row reviewed through the API is not reported.
- A row set to `unverified` without a reviewer is reported.
- `verified` without `verified_at` is refused by the database (`23514`).

**The test proves the fix.** With the old rule restored, this test fails (1 failed / 36 passed); with the fix, it passes.

**A slip in the first test version.** It ran `BEGIN` and `ROLLBACK` through the connection pool rather than one connection. The run failed before any lasting effect. I checked the test database afterwards: there were no reviewed rows without a reviewer, and the Stripe row it touched was `pending`. The final test uses one dedicated connection.

## 6. Verification results

| Check | Result |
|---|---|
| Three new rows | Present with the values, source, basis, status and date above |
| Facilio identity and classification | Unchanged (identity `verified`, research `verified`, primary Technology Transformation Consulting): the corrections are blocked |
| Section A audit of Facilio | Founded year and LinkedIn are now supported. Still flagged: identity evidence, logo, careers, size basis (still says LinkedIn until the profile correction), legal name, business types, fields without an evidence type |
| Other 1,000 companies | Unchanged: all non-Facilio fingerprints identical. The companies table fingerprint is still `ea4df96d11cf4a09905d8fabd01f19af` (1,001 rows) |
| Tables changed | Only `company_field_evidence` (+3, Facilio) and `manual_company_csv_sync` (Facilio's sync record) |
| `db:import --verify-only` on `project_atlas_1000_verify` | **36 of 36 passed** (was 35 of 36). All 13 tables equal the CSVs |
| Backend tests with both integration databases | 8 files, **135 passed** |
| Frontend tests | 4 files, **49 passed** |
| Type checks | 0 errors |
| Builds | Backend and frontend built |

## 7. Remaining limitations

1. **Blocked admin corrections.** Section 2 lists them; Facilio's public label and two wrong values persist until they are made. **DQ-1 and DQ-2 stay open** in the register.
2. **Two evidence rows missing:** logo and business types. They follow once the home page has been added as a source through the admin API.
3. **E-mail evidence** cites the About page, which does not contain the address. Plan row 9 (mark it unverified, keeping the earlier review in the note) is still to be applied.
4. **No API for profile-field evidence.** The API still cannot attach evidence to profile fields. The three rows were inserted with SQL under the approved Option B.
5. **`research/.atlas-sync/`** now exists as the synchroniser's empty working folder, created and emptied as designed.

## 8. Files

| File | Change |
|---|---|
| `backend/src/db/research-import.ts` | `FIELD_EVIDENCE_REVIEW_CHECK` added |
| `backend/src/db/import-research.ts` | Uses it; old rule removed |
| `backend/src/test/integration/admin.integration.test.ts` | Regression test |
| `research/sources/company_field_evidence.csv`, `research/companies/company_research_profiles.csv` | Facilio rows updated by the synchroniser |
| `docs/KNOWN_LIMITATIONS_AND_ISSUES.md` | RES-15 added for the importer rule; counts updated. DQ-1 and DQ-2 unchanged (still open) |
| This report | New |

No other code or data changed. Nothing was committed, pushed or deployed. No password, token or connection string was printed or stored in the repository.
