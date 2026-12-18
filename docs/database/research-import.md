# Research import

`npm run db:import` loads the research exports in `research/` into a PostgreSQL database that already has migrations 001–005 applied. It then checks the imported data against the exports. The code is in [`backend/src/db/import-research.ts`](../../backend/src/db/import-research.ts) and [`backend/src/db/research-import.ts`](../../backend/src/db/research-import.ts).

```sh
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:migrate
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:import -- --database <database>
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:import -- --database <database> --verify-only
```

`--research-dir <path>` reads the exports from another directory. It is used for testing.

## Safety

- **Target check.** The import runs only if `--database` equals `current_database()` and migrations 001–005 are recorded in `atlas_migrations`. Otherwise nothing is changed.
- **Pre-import checks.** These run before any database work:
  - Every export must exist and have its required columns.
  - Each company's `verification_status` must match its research status through the mapping below.
  - `research_sources.platform` must be constant per source.
  - `company_classifications.csv` and `company_subcategories.csv` must list the same pairs.
- **One transaction.** All tables are loaded in foreign-key order. The first failing row rolls back the whole import, and the report names:
  - the export file and the line where the record starts
  - the table and the record key
  - the field or fields involved
  - the constraint, SQLSTATE and the row's values
- **No skipping or deleting.** No row is skipped. Nothing is deleted or truncated.
- **Idempotent upserts.** Rows are upserted on their primary keys, which are the research's deterministic UUIDv5 IDs. A row is updated only when a value differs, so a second run reports every row as "already identical".
- **Other unique keys fail.** A clash on another unique key does not overwrite the existing row; the import fails instead. Such keys include a duplicate public name, source URL, offering name or primary classification.
- **Shared databases.** The importer refreshes rows that carry research IDs. Before any approved import into a shared database:
  - take a restorable backup;
  - run `--verify-only` first to see the differences.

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

After importing, or with `--verify-only`, the script runs two groups of checks.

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
- **Duplicates and constraints**
  - No duplicate public names or source URLs.
  - Every constraint is validated.

The command exits non-zero if any check fails.

## Verified run

On 2026-12-17 the full dataset was imported into the isolated database `project_atlas_import_verify` (PostgreSQL 17.12):

- 13 tables and 3,508 rows.
- All 33 checks passed.
- A second run changed 0 rows.

No configured project database was used.
