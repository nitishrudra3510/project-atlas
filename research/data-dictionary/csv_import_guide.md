# CSV import guide

These are preparation exports, not an instruction to import them. Do not load them into a shared database without explicit approval and a backup.

Use `npm run db:import` to import. It covers every export, checks the target database, runs in one transaction, and verifies the result against the exports. The procedure, mapping and checks are in [Research import](../../docs/database/research-import.md), and column rules are in the [company data dictionary](company_data_dictionary.md). The full dataset was imported and verified only in the isolated database `project_atlas_import_verify`.

Run `python3 research/scripts/build_company_exports.py` to regenerate the exports. Then run `python3 research/scripts/validate_company_research.py`, which:
- verifies structure, relationships, location types, field evidence and taxonomy coverage;
- checks source URL responses;
- regenerates the quality report.

## Safe import procedure

- **Validate first in isolation.** Validate the CSVs, then import into a new, isolated database created for that purpose. Never use a production or existing development database as the validation target.
- **Back up shared databases.** Take and verify a restorable backup before any approved shared-database import.
- **Check before importing.** Run `npm run db:import -- --database <name> --verify-only` first, to see how the target differs from the exports.
- **Updates are limited to research rows.**
  - The importer updates only rows keyed by the research's deterministic IDs.
  - A clash on another unique key fails and rolls back the transaction rather than overwriting data. Such keys include a public name, source URL or offering.
  - Nothing is truncated or deleted.
- **Status mapping.** Research statuses map one-to-one to database statuses: VERIFIED → `verified`, PARTIALLY_VERIFIED → `partially_verified`, UNVERIFIED → `unverified`, REJECTED → `rejected`.
