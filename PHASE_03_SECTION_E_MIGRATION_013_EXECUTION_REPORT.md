# Phase 03 Section E — Migration 013 Execution Report

Date: 2026-12-21. Approved by the project owner. Target: `project_atlas_1000_verify`.

## 1. Result

Migration `013_company_archive.sql` was applied once, with the repository's migration runner. The database state was then verified directly:

- schema objects present;
- migration recorded once;
- all existing data and the 1,001 company IDs unchanged;
- readiness and public API working;
- read suite 50/50 and importer verification 36/36 on this database;
- research files unchanged.

**Section E is still not complete:** the manual admin-interface browser check remains (section 10).

## 2. Initial state (diagnosed before any change)

| Check | Observation |
|---|---|
| Target | Root `.env` names host `localhost`, port 5432, database `project_atlas_1000_verify` (credentials not printed). `current_database()` = `project_atlas_1000_verify`; PostgreSQL 17.12; system identifier `7718038758032134785` (same as for migration 012) |
| Migration history | 12 rows, 001–012. 013 not recorded |
| Pending files | Exactly one: `013_company_archive.sql`. No recorded migration without a file |
| Schema | None of the 013 objects present (columns, constraint, indexes, trigger, function): **not applied, not partially applied** |
| Runner | `backend/src/db/migrate.ts` with `migration-status.ts`. It applies files matching `^\d+_.+\.sql$` in name order. Each file and its history row run in one transaction, under a PostgreSQL advisory lock |
| Migration file | SHA-256 `64e16e25a3440295…`. Additive only: three nullable columns, one check constraint, one foreign key, two partial indexes, one function, one `BEFORE DELETE` trigger. No INSERT, UPDATE, DELETE, DROP or TRUNCATE. No defaults, so no rows are rewritten |
| Git | 161 working-tree entries; HEAD `926a3d9`. Not modified by this task |
| Earlier backups | `~/.project-atlas/project_atlas_1000_verify_before_012_2026-12-21.dump` and `before_facilio_evidence_2026-12-21.dump` existed; a new backup was taken anyway |

## 3. Pre-migration fingerprints

These were taken in one `REPEATABLE READ READ ONLY` transaction:

- `companies` on its 16 pre-013 columns, as a fixed list, so the new columns cannot mask or cause a difference;
- every other table on whole rows;
- `atlas_migrations` on names;
- the ordered list of company IDs.

| Item | Rows | Hash |
|---|---:|---|
| companies (pre-013 columns) | 1,001 | `e3a03af523a090dc1b19927748181695` |
| company IDs | 1,001 | `b4d2a68742507888cf14222f2eee5f4e` |
| atlas_migrations | 12 | `d98b506a2de40b1a90663eea4ff7646a` |
| 16 other tables | see `~/.project-atlas/before_013_2026-12-21.tables.txt` | — |

The companies hash equals the value recorded before migration 012, so company data has not changed since then. In addition, all 70 research files were hashed with SHA-256.

## 4. Backup

| Item | Evidence |
|---|---|
| File | `~/.project-atlas/project_atlas_1000_verify_before_013_2026-12-21.dump` (custom format, `--no-owner --no-acl`, 2,242,995 bytes, owner-only permissions); SHA-256 in `before_013_2026-12-21.dump.sha256` |
| `pg_restore --list` | Succeeded; 18 table-data entries |
| Full restore | Restored with `--exit-on-error` into a new temporary database; exit 0 |
| Content check | All 19 fingerprints of the restored copy identical to the source |
| Clean-up | Temporary database dropped; the source was rechecked and was still unchanged |

## 5. Command executed

```sh
DATABASE_URL=postgresql://<local-user>@localhost:5432/project_atlas_1000_verify npm run db:migrate
```

- **Exit code:** 0.
- **Runner log:** "Applied database migration 013_company_archive.sql".
- **Scope:** no other migration ran, because none was pending, and no SQL was run outside the runner.

## 6. Schema verification (queried directly)

| Expected | Found |
|---|---|
| `atlas_migrations` row for 013 | Exactly 1; 13 rows in total |
| Columns | `archived_at timestamptz`, `archived_by uuid`, `archive_reason text`, all nullable |
| Foreign key | `companies_archived_by_fkey`: `archived_by` → `admin_users(id) ON DELETE SET NULL` |
| Check constraint | `companies_archive_state_check`, as written in the file |
| Indexes | `companies_active_idx` (`WHERE archived_at IS NULL`), `companies_archived_at_idx` (`WHERE archived_at IS NOT NULL`) |
| Trigger and function | `companies_prevent_delete` (enabled, `BEFORE DELETE … FOR EACH ROW`), `atlas_prevent_company_delete()` |
| Archive data on existing rows | 0 companies with any archive field set |
| Unvalidated constraints | 0 |

The trigger was **not** exercised on this database, because a deletion test would be a write. It was tested on disposable databases in Section E.

## 7. Data verification

| Check | Result |
|---|---|
| Company count | 1,001 before, 1,001 after |
| Company IDs | Identical hash before and after |
| Company data (pre-013 columns) | Identical |
| The other 16 tables | All identical (rows and content) |
| `atlas_migrations` | 12 → 13 rows (the only difference) |
| After the test runs and verification | All fingerprints identical to the post-migration snapshot |
| Research files | All 70 SHA-256 hashes identical; no `research/archive/` created |

## 8. Application checks

| Check | Result (both through the API on port 3001 and the dev proxy on 5173) |
|---|---|
| `GET /api/health/ready` | 200 `{"status":"ready","database":"connected","migrations":"current"}` (before: 503, 1 pending) |
| Company list | 200; total 1,001. Eleven pages of 100 give 1,001 distinct IDs |
| Company profile (Facilio) | 200 |
| Search `stripe` | 200; 1 result |
| Filters | 200; identity counts sum to 1,001 |
| Industries | 200; 20 industries; counts sum to 1,002 (Facilio is counted under two industries, as before) |
| Public contract | No `archived_at` in public list entries and no `archive` block in public profiles, as designed |

## 9. Tests

| Run | Result |
|---|---|
| Backend, all 8 files, read suite on `project_atlas_1000_verify`, write suite on `project_atlas_1000_api_test` | **141 passed, 0 failed.** The read suite fingerprints the database before and after and passed. Before the migration it failed 35 of 50 |
| `db:import --verify-only` on `project_atlas_1000_verify` | **36 of 36 checks passed.** This mode only runs `SELECT` queries; all 13 tables equal the research CSVs |

## 10. Remaining items

- **Manual admin-interface browser check (Section E, outstanding).** Steps are in the [Section E report](PHASE_03_SECTION_E_DATA_MANAGEMENT_COMPLETION_REPORT.md#9-remaining-steps-and-blockers), step 2. It needs your own administrator session; use a test company, never a real one.
- **Register:** OPS-5 is resolved as RES-20. The register now reads 26 open and 20 resolved. Other open items are unchanged.
- **Rollback:** not needed. If ever required, restore the verified backup into a new database and follow the rollback notes in the Section E report; this needs separate approval.

## 11. Constraints observed

- No company data, research file, admin account or Git state was changed.
- No temporary administrator account was created.
- No migration other than 013 was applied, and nothing was committed, pushed or deployed.
- No credential appears in this report or the logs shown.
- The Graphify tool mentioned in the brief was not available in this session and was not needed: migration dependencies were traced in the runner source and the database catalogue.
