-- 013: company archive (soft deletion) and a guard against accidental hard deletion.
-- Additive: no existing row, column or constraint changes. Every existing company stays active.

ALTER TABLE companies
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archived_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
  ADD COLUMN archive_reason text,
  -- An archived company always has a reason; an active one carries no archive data.
  ADD CONSTRAINT companies_archive_state_check CHECK (
    (archived_at IS NULL AND archived_by IS NULL AND archive_reason IS NULL)
    OR (archived_at IS NOT NULL AND archive_reason IS NOT NULL AND length(trim(archive_reason)) >= 10)
  );

-- Public queries read active companies only.
CREATE INDEX companies_active_idx ON companies (id) WHERE archived_at IS NULL;
CREATE INDEX companies_archived_at_idx ON companies (archived_at) WHERE archived_at IS NOT NULL;

-- Deleting a company would cascade to its sources' evidence, verification history and every related
-- record. Archive instead. An operator who really must delete sets
--   SET LOCAL project_atlas.allow_company_delete = 'on'
-- inside a reviewed transaction (used by the disposable-database test suites for their own records).
CREATE OR REPLACE FUNCTION atlas_prevent_company_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('project_atlas.allow_company_delete', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Companies are archived, not deleted (company %)', OLD.id
      USING ERRCODE = 'restrict_violation',
            HINT = 'Use the admin archive operation; it keeps all evidence and history.';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER companies_prevent_delete BEFORE DELETE ON companies
  FOR EACH ROW EXECUTE FUNCTION atlas_prevent_company_delete();
