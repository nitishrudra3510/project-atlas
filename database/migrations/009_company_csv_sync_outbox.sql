-- 009: durable, transaction-coupled work tracking for PostgreSQL-to-research-CSV exports.

ALTER TABLE manual_company_csv_sync
  DROP CONSTRAINT manual_company_csv_sync_status_check,
  ADD CONSTRAINT manual_company_csv_sync_status_check
    CHECK (status IN ('pending', 'processing', 'synced', 'failed')),
  ADD COLUMN requested_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN processing_started_at timestamptz,
  ADD COLUMN sync_generation bigint NOT NULL DEFAULT 1,
  ADD COLUMN synced_generation bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT manual_company_csv_sync_generation_check
    CHECK (sync_generation > 0 AND synced_generation >= 0 AND synced_generation <= sync_generation);

UPDATE manual_company_csv_sync
   SET synced_generation = sync_generation,
       processing_started_at = NULL
 WHERE status = 'synced';

CREATE INDEX manual_company_csv_sync_pending_idx
  ON manual_company_csv_sync (requested_at, company_id)
  WHERE status IN ('pending', 'processing');

CREATE OR REPLACE FUNCTION atlas_enqueue_company_csv_sync(p_company_id uuid)
RETURNS void
LANGUAGE sql
AS $$
  INSERT INTO manual_company_csv_sync (
    company_id, status, attempts, last_error, synced_at, requested_at,
    processing_started_at, sync_generation, synced_generation
  )
  SELECT p_company_id, 'pending', 0, NULL, NULL, now(), NULL, 1, 0
   WHERE EXISTS (SELECT 1 FROM companies WHERE id = p_company_id)
  ON CONFLICT (company_id) DO UPDATE
     SET status = 'pending',
         last_error = NULL,
         synced_at = NULL,
         requested_at = now(),
         processing_started_at = NULL,
         sync_generation = manual_company_csv_sync.sync_generation + 1;
$$;

CREATE OR REPLACE FUNCTION atlas_track_company_csv_sync()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  affected_company_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'companies' THEN
    affected_company_id := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    affected_company_id := OLD.company_id;
  ELSE
    affected_company_id := NEW.company_id;
  END IF;

  PERFORM atlas_enqueue_company_csv_sync(affected_company_id);
  RETURN NULL;
END;
$$;

CREATE TRIGGER companies_enqueue_csv_sync
  AFTER INSERT OR UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE TRIGGER company_profiles_enqueue_csv_sync
  AFTER INSERT OR UPDATE OR DELETE ON company_profiles
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE TRIGGER company_subcategories_enqueue_csv_sync
  AFTER INSERT OR UPDATE OR DELETE ON company_subcategories
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE TRIGGER company_business_types_enqueue_csv_sync
  AFTER INSERT OR UPDATE OR DELETE ON company_business_types
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE TRIGGER company_locations_enqueue_csv_sync
  AFTER INSERT OR UPDATE OR DELETE ON company_locations
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE TRIGGER products_services_enqueue_csv_sync
  AFTER INSERT OR UPDATE OR DELETE ON products_services
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE TRIGGER company_contacts_enqueue_csv_sync
  AFTER INSERT OR UPDATE OR DELETE ON company_contacts
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE TRIGGER company_source_evidence_enqueue_csv_sync
  AFTER INSERT OR UPDATE OR DELETE ON company_source_evidence
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE TRIGGER company_field_evidence_enqueue_csv_sync
  AFTER INSERT OR UPDATE OR DELETE ON company_field_evidence
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE TRIGGER company_verifications_enqueue_csv_sync
  AFTER INSERT OR UPDATE OR DELETE ON company_verifications
  FOR EACH ROW EXECUTE FUNCTION atlas_track_company_csv_sync();

CREATE OR REPLACE FUNCTION atlas_track_source_csv_sync()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  affected_company record;
BEGIN
  FOR affected_company IN
    SELECT DISTINCT company_id
      FROM company_source_evidence
     WHERE source_id = NEW.id
  LOOP
    PERFORM atlas_enqueue_company_csv_sync(affected_company.company_id);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE TRIGGER research_sources_enqueue_csv_sync
  AFTER UPDATE ON research_sources
  FOR EACH ROW EXECUTE FUNCTION atlas_track_source_csv_sync();
