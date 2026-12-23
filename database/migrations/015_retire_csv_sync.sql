-- Retire the runtime PostgreSQL-to-research-CSV projection.
-- CSV imports remain an explicit transport, and historical sync rows are preserved.

DROP TRIGGER IF EXISTS companies_enqueue_csv_sync ON companies;
DROP TRIGGER IF EXISTS company_profiles_enqueue_csv_sync ON company_profiles;
DROP TRIGGER IF EXISTS company_subcategories_enqueue_csv_sync ON company_subcategories;
DROP TRIGGER IF EXISTS company_business_types_enqueue_csv_sync ON company_business_types;
DROP TRIGGER IF EXISTS company_locations_enqueue_csv_sync ON company_locations;
DROP TRIGGER IF EXISTS products_services_enqueue_csv_sync ON products_services;
DROP TRIGGER IF EXISTS company_contacts_enqueue_csv_sync ON company_contacts;
DROP TRIGGER IF EXISTS company_source_evidence_enqueue_csv_sync ON company_source_evidence;
DROP TRIGGER IF EXISTS company_field_evidence_enqueue_csv_sync ON company_field_evidence;
DROP TRIGGER IF EXISTS company_verifications_enqueue_csv_sync ON company_verifications;
DROP TRIGGER IF EXISTS research_sources_enqueue_csv_sync ON research_sources;

DROP FUNCTION IF EXISTS atlas_track_company_csv_sync();
DROP FUNCTION IF EXISTS atlas_track_source_csv_sync();
DROP FUNCTION IF EXISTS atlas_enqueue_company_csv_sync(uuid);
DROP INDEX IF EXISTS manual_company_csv_sync_pending_idx;

COMMENT ON TABLE manual_company_csv_sync IS
  'Legacy CSV synchronization state retained for historical reference; migration 015 retired runtime CSV synchronization.';
