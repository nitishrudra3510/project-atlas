# Research import

`npm run db:import` is a controlled data-exchange command. It loads the research exports in `research/` into a PostgreSQL database that already has migrations 001–006 applied, then checks the imported data against the exports. PostgreSQL remains authoritative for live application data. The importer does not delete rows and refuses to replace differing existing values unless `--allow-overwrite` is explicitly supplied. The code is in [`backend/src/db/import-research.ts`](../../backend/src/db/import-research.ts) and [`backend/src/db/research-import.ts`](../../backend/src/db/research-import.ts).

```sh
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:migrate --workspace backend -- --database <database>
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:import -- --database <database>
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:import -- --database <database> --verify-only
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:import -- --database <database> --allow-overwrite
```

`--research-dir <path>` reads the exports from another directory. It is used for testing.

## Safety

- **Target check.** The import runs only if `--database` equals `current_database()` and migrations 001–006 are recorded in `atlas_migrations`. Otherwise nothing is changed.
- **Pre-import checks.** These run before any database work:
  - Every export must exist and have its required columns.
  - Each company's `verification_status` must match its research status through the mapping below.
  - `research_sources.platform` must be constant per source.
  - `company_classifications.csv` and `company_subcategories.csv` must list the same pairs.
- **Conflict preflight.** In a serializable transaction, imported keys are compared with current PostgreSQL values before any write. A difference aborts by default; the error identifies the file, row, table, key and changed columns without printing stored values. `--allow-overwrite` is required to intentionally apply the CSV values.
- **One transaction.** Conflict preflight, all table writes in foreign-key order, and post-import comparison/integrity checks run in one serializable transaction. Any conflict, failing row, or failed verification rolls back the whole import. A failing constraint report names:
  - the export file and the line where the record starts
  - the table and the record key
  - the field or fields involved
  - the constraint, SQLSTATE and the row's values
- **No skipping or deleting.** No row is skipped. Nothing is deleted or truncated.
- **Idempotent upserts.** Once conflicts are approved, rows are upserted on their primary keys, which are the research's deterministic UUIDv5 IDs. Identical values remain no-ops.
- **Other unique keys fail.** A clash on another unique key does not overwrite the existing row; the import fails instead. Such keys include a duplicate public name, source URL, offering name or primary classification.
- **Shared databases.** The importer does not remove rows absent from the CSVs. The final whole-table comparison rejects extra rows and rolls back any writes; therefore imports into a database with admin-managed records require first exporting and reviewing those records. Before any approved import into a shared database:
  - take a restorable backup;
  - run `--verify-only` first to see the differences.
  - use `--allow-overwrite` only when replacing existing PostgreSQL values from the reviewed CSV is intentional.

## Table mapping

Load order and sources:

| # | Table | Export |
| --- | --- | --- |
| 1 | `industries` | `industries/industries.csv` |
| 2 | `subcategories` | `industries/subcategories.csv` |
| 3 | `research_sources` | `sources/research_sources.csv`, with `platform` from `sources/company_source_evidence.csv` |
| 4 | `companies` | `companies/companies.csv` |
| 5 | `company_subcategories` | `companies/company_classifications.csv` |
| 6 | `company_profiles` | `companies/company_research_profiles.csv`, profile columns only |
| 7 | `company_business_types` | `companies/company_business_types.csv` |
| 8 | `company_locations` | `companies/company_locations.csv` |
| 9 | `products_services` | `companies/company_offerings.csv` |
| 10 | `company_contacts` | `companies/company_contacts.csv` |
| 11 | `company_source_evidence` | `sources/company_source_evidence.csv` |
| 12 | `company_field_evidence` | `sources/company_field_evidence.csv` |
| 13 | `company_verifications` | `verification/verification_history.csv` |

Values:
- Empty CSV cells are stored as `NULL`.
- Date-only values are stored as midnight UTC.
- `source_url_http_audit.csv` is a research audit and is not imported.

Column-level rules are in the [company data dictionary](../../research/data-dictionary/company_data_dictionary.md). It covers location types, field-evidence derivation and status mapping.

## Verification

With `--verify-only`, the script performs read-only comparison and integrity checks. An import performs those same checks before committing its serializable transaction.

**Comparison with the exports.** Every imported table is compared with its export, using its key and every imported column. The check reports missing rows, extra rows, value mismatches and duplicate keys in the export.

**Integrity rules.** None of the following may have a violating row:
- **Profiles and classification**
  - Every company has a profile and exactly one primary classification.
  - Each classification's subcategory belongs to the recorded industry.
- **Locations**
  - At most one primary headquarters per company.
  - A primary headquarters must be typed `headquarters`.
  - A registered office is never a headquarters.
- **Evidence coverage**
  - Every location, offering and contact has evidence from its own company.
  - Field evidence, classification evidence and review history each cite a source that is evidenced for the same company.
  - Every source belongs to exactly one company.
- **Statuses**
  - Field evidence is never marked verified just because its company is.
  - Verified review rows have `verified_at`.
  - Every verified company has a verified review.
- **Identity**
  - A verified identity rests on an accessed source of the company.
  - No imported company has a rejected identity.
- **Duplicates and constraints**
  - No duplicate public names, website hosts or source URLs.
  - Every constraint is validated.

The command exits non-zero if any check fails.

## Verified runs

| Date | Database | Companies | Checks |
| --- | --- | ---: | --- |
| 2026-12-18 | `project_atlas_1000_verify` | 1,000 | 36 of 36 passed; a second run changed nothing ([report](../../research/reports/postgresql_import_report.md)) |
| 2026-12-17 | `project_atlas_import_verify` | 100 | 33 of 33 passed; a second run changed nothing (migrations 001–005, before migration 006 existed) |
