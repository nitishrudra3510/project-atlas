# Schema

The canonical schema is applied in order from [`../migrations/`](../migrations/):

1. `001_initial_schema.sql`: core entities.
2. `002_company_public_name.sql`: public name and nullable legal name.
3. `003_status_classification_location_types.sql`: adds:
   - the `partially_verified` status
   - classification roles
   - location types
   - source platform
   - duplicate-prevention indexes
   - `updated_at` triggers
4. `004_company_profiles_and_contacts.sql`: company profiles, business types and public contacts.
5. `005_source_and_field_evidence.sql`: company-to-source evidence and field-level evidence.
6. `006_identity_and_profile_documentation.sql`: identity status, and a view that derives how complete each profile is.
7. `007_manual_company_entry_fields.sql`: additional profile and company fields used by manual entry.
8. `008_manual_company_csv_sync.sql`: legacy per-company CSV synchronization state, retained for history.
9. `009_company_csv_sync_outbox.sql`: legacy synchronization generations, enqueue triggers, and pending-work index; retired by migration 015.
10. `010_api_write_csv_sync_scope.sql`: legacy application-write synchronization scope; retired by migration 015.
11. `011_admin_company_drafts.sql`: administrator-owned PostgreSQL storage for unfinished company-entry drafts.
12. `012_shared_login_rate_limits.sql`: HMAC-keyed shared login failure counters with bounded expiry.
13. `013_company_archive.sql`: company archive (soft deletion) fields and a trigger that refuses company deletion.
14. `014_admin_company_imports.sql`: administrator-owned import-run history and bounded row staging/outcomes; original file bytes are not retained.
15. `015_retire_csv_sync.sql`: drops automatic CSV synchronization triggers/functions/index and preserves the legacy table and historical rows.

Migrations are additive/decommissioning DDL. None inserts company or administrator records. Migration 015 has no automatic down migration; restoring the retired trigger behavior requires a separately reviewed migration.

PostgreSQL is the operational source of truth. Current application code does not read or write the legacy sync table or project database rows to research CSVs. CSV remains explicit import/export transport and preserved research material; see [PostgreSQL operations](../../docs/database/operations.md).

The visual relationship model, table notes, evidence and location design, and rollback considerations are in [Database design](../../docs/database/database-design.md).
