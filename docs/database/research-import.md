# Research import

`npm run db:import` is a controlled data-exchange command. It loads the research exports in `research/` into a PostgreSQL database that already has migrations 001–006 applied, then checks the imported data against the exports. PostgreSQL remains authoritative for live application data. The importer does not delete rows and refuses to replace differing existing values unless `--allow-overwrite` is explicitly supplied. The code is in [`backend/src/db/import-research.ts`](../../backend/src/db/import-research.ts) and [`backend/src/db/research-import.ts`](../../backend/src/db/research-import.ts).

```sh
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:migrate --workspace backend -- --database <database>
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:import -- --database <database>
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:import -- --database <database> --verify-only
DATABASE_URL=postgresql://user@localhost:5432/<database> npm run db:import -- --database <database> --allow-overwrite
```

`--research-dir <path>` reads the exports from another directory. It is used for testing.

## Neon staging population

For the approved 1,001-company dataset, use the separate staging command rather than the general importer:

```sh
npm run db:import:staging --workspace backend -- --source-only
npm run db:import:staging --workspace backend -- --plan
npm run db:import:staging --workspace backend -- --migrate-provenance-exceptions
npm run db:import:staging --workspace backend -- --plan
npm run db:import:staging --workspace backend -- --apply
```

`--source-only` reports the canonical repository dataset without connecting. All connected modes explicitly parse only the gitignored root `.env.staging.local`; they do not load root `.env`. The command requires `DATABASE_SSL=true`, the verified Project Atlas staging Neon endpoint, database path `neondb`, and role `neondb_owner`. TLS uses Node's PostgreSQL client socket with `rejectUnauthorized: true` and SNI set to the expected Neon hostname. The importer verifies that this live client socket is encrypted, certificate-authorized, and using the expected hostname. It does not use PostgreSQL's `pg_stat_ssl` value as proof of client encryption: Neon may terminate TLS at its proxy, making the backend server's SSL report differ from the original client-to-proxy TLS session. Before each schema or data write it also verifies the configured Neon endpoint, `current_database()`, `current_user`, and migration history. Import writes require migrations 001–016 exactly once.

The first read-only `--plan` verifies migrations 001–015, staging identity and TLS, existing table counts, row conflicts, and current integrity without requiring migration 016. Review that report before running `--migrate-provenance-exceptions`. That command applies only migration 016, after independently verifying migrations 001–015 and the staging identity. Migration 016 adds the explicit `provenance_pending` evidence status and a sidecar exception table; it does not change company data. The command is repeatable and records the migration in `atlas_migrations`. Run `--plan` again afterward to verify migrations 001–016 and re-evaluate the derived exception rows before any import.

The read-only `--plan` reports source rows, existing staging counts, missing required fields, duplicates, exact matches, conflicts, integrity checks, and proposed inserts. Before migration 016 it inspects the canonical rows against the existing schema and explicitly reports `NOT READY`: migration 016 is required, and the five provenance exceptions are awaiting their dedicated table and have not been stored. It does not propose inserts into that absent table. The machine-readable report records migration 016 status, exception-table existence, pending exception count, and `import_readiness.can_apply`. After migration 016, the plan requires the table to exist before reporting readiness and plans the five explicit exception-sidecar rows; the plan itself still does not store them. The complete import therefore contains 28,895 operational source rows plus five derived audit-exception rows. `--apply` requires migrations 001–016 and confirms the exception table exists before proceeding. It repeats all checks inside a serializable transaction, inserts in batches of 100, and rechecks target identity and migration history before every batch. Existing primary-key rows must exactly match the source; differing rows abort the transaction. The staging importer uses `ON CONFLICT DO NOTHING` for repeatability and never updates or deletes records. Admin creation remains separate: this company-data importer does not write or copy `admin_users`, admin credentials, saved drafts, or Import Center history. A batch or integrity failure rolls back the transaction and reports the failing source file and line without logging row values or credentials.

Every imported field-evidence row preserves `reviewed_by` and `verified_at` when those optional columns are present in the export. A `verified` row without both is a hard error unless it is one of the five exact allowlisted evidence IDs documented below. Each exception must still match its original line, company, field, source, related record, and complete mapped-row SHA-256 fingerprint; changed evidence is rejected. For those five only, the importer preserves the original CSV row and its original `verified` status in `company_field_evidence_provenance_exceptions`, while inserting the visible operational evidence row with status `provenance_pending`. This is an explicit exception, not an audited verification or a silent status downgrade. Any other row missing required provenance remains a hard validation failure. A later authoritative correction that supplies complete reviewer and timestamp data passes through the normal audited-record validation. No rows are skipped.

Each invocation writes a machine-readable report to `research/reports/staging-import-report.json`. It contains expected source counts, provenance exceptions, target/preflight status, existing and final table counts when available, conflicts, row-level failures, and import outcomes; it never includes credentials or source field values. Run the read-only plan first and review this report before `--apply`. If the execution environment cannot resolve or connect to Neon, the report records the blocker and leaves database counts unavailable; API responses are not used as a substitute.

### Facilio provenance investigation

The five affected rows are `company_field_evidence.csv` lines 8884–8888 for company `2f48bd69-e493-46e8-9fe3-7780b98875cf`. Their source IDs resolve to the Facilio Official About Page (`f8f012c7-7292-420d-9ef1-dd7e98950f04`, `https://facilio.com/about/`) and Official Contact Page (`0d7257e2-6d26-4256-b38e-d26a00a85a80`, `https://facilio.com/contact/`).

| CSV line | Evidence ID | Field / related record | Status | Provenance found |
| ---: | --- | --- | --- | --- |
| 8884 | `09512390-c69d-494c-ae88-e8cb0cb0706e` | `product_service`; Connected Buildings (`c06c60fd-a2a8-48b8-85f7-82c81618be51`) | `verified` | No reviewer or field-review timestamp in the export or record-specific repository history. |
| 8885 | `1cfa1313-587a-4818-9248-2cab275a3117` | `product_service`; Atom Suite of AI Agents (`6867df6e-2090-4ca9-ab94-c65fcefabc7c`) | `verified` | No reviewer or field-review timestamp in the export or record-specific repository history. |
| 8886 | `fd463bb6-bf82-40ba-8176-269c476005ee` | `product_service`; Connected CMMS (`e528f54c-808d-4af4-b5af-ff3031db62db`) | `verified` | No reviewer or field-review timestamp in the export or record-specific repository history. |
| 8887 | `9e8da920-dc3e-4dcf-9bb3-4b0b24ee4fd6` | `public_contact_url` | `verified` | No reviewer or field-review timestamp. Its note says the evidence “remains pending review,” which conflicts with the status and needs owner clarification. |
| 8888 | `a4804276-1a61-4413-b804-2f7b3b1d1398` | `public_email`; contact `928b16fa-c26c-4b86-a7ce-9eeeb1979fd2` (“Sales Enquiries”) | `verified` | The Facilio correction plan records a prior administrator review at `2026-12-18 16:42:50 +05:30`, but does not identify the reviewer ID. This does not provide complete importable provenance. |

The correction plan also states that the live database had five verified field-evidence rows with reviewer and date values. It does not map those values to all five evidence IDs. The other repository sources do not supply that mapping: the research profile contains source IDs only; source access dates are not review times; the verification-history CSV is company-level; the URL audit records fetches rather than administrator reviews; and the prior CSV commit did not contain these rows. The protected baseline database was not queried for this investigation. The five allowlisted rows can therefore be imported without claiming they are audited: each is represented as `provenance_pending` and retained in the exception table until the dataset owner supplies complete audit provenance and an administrator performs a genuine review.

**Required dataset-owner follow-up:** provide an authoritative, reviewed export keyed by all five evidence IDs with the original `reviewed_by` administrator ID and `verified_at` timestamp for each row, and clarify whether line 8887’s “pending review” note is stale or its `verified` status is incorrect. Do not copy the email timestamp to other rows or change any status without the owner’s evidence-backed decision. These unresolved provenance values do not block import because the exception is explicit, preserved, and displayed as `provenance_pending`.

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
| 13 | `company_field_evidence_provenance_exceptions` | Explicit exceptions derived from the five allowlisted rows in `sources/company_field_evidence.csv` |
| 14 | `company_verifications` | `verification/verification_history.csv` |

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
