# CSV import guide

These are preparation exports, not an instruction to import them. Do not load them into a shared database without explicit approval and a backup.

Use `npm run db:import` only as a reviewed exchange operation. It checks the target database, compares existing rows before writing, runs in one serializable transaction, and verifies the result before commit. Differing existing values abort by default. After review and backup, `--allow-overwrite` is required to intentionally apply CSV values over PostgreSQL values. The procedure, mapping and checks are in [Research import](../../docs/database/research-import.md), and column rules are in the [company data dictionary](company_data_dictionary.md). The full dataset was imported and verified only in the isolated database `project_atlas_1000_verify`.

Run `python3 research/scripts/build_company_exports.py` to regenerate the exports. Then run `python3 research/scripts/validate_company_research.py`, which:
- verifies structure, relationships, location types, field evidence and taxonomy coverage;
- checks source URL responses;
- regenerates the quality report.

## Safe import procedure

- **Validate first in isolation.** Validate the CSVs, then import into a new, isolated database created for that purpose. Never use a production or existing development database as the validation target.
- **Back up shared databases.** Take and verify a restorable backup before any approved shared-database import.
- **Check before importing.** Run `npm run db:import -- --database <name> --verify-only` first, to see how the target differs from the exports.
- **Updates are controlled.**
  - Existing rows are compared by deterministic IDs; differing values cause the default import to abort before writing.
  - `--allow-overwrite` is an explicit authorization to update those matching rows.
  - A clash on another unique key fails and rolls back rather than overwriting data. Nothing is truncated or deleted.
- **Status mapping.** Research statuses map one-to-one to database statuses: VERIFIED → `verified`, PARTIALLY_VERIFIED → `partially_verified`, UNVERIFIED → `unverified`, REJECTED → `rejected`.
