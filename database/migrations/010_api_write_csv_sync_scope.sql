-- Limit CSV outbox enqueueing to application write transactions.
-- Research CSV imports already originate from the CSV dataset and must not
-- schedule one full export per imported company.

CREATE OR REPLACE FUNCTION atlas_track_company_csv_sync()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  affected_company_id uuid;
BEGIN
  IF current_setting('project_atlas.csv_sync_enabled', true) IS DISTINCT FROM 'true' THEN
    RETURN NULL;
  END IF;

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

CREATE OR REPLACE FUNCTION atlas_track_source_csv_sync()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  affected_company record;
BEGIN
  IF current_setting('project_atlas.csv_sync_enabled', true) IS DISTINCT FROM 'true' THEN
    RETURN NULL;
  END IF;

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
