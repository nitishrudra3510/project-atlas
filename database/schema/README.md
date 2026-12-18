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

Migrations are additive. None inserts company or administrator records.

The visual relationship model, table notes, evidence and location design, and rollback considerations are in [Database design](../../docs/database/database-design.md).
