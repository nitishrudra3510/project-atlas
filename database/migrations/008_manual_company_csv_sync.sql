-- 008: track automatic research-CSV synchronization for manual company entries.
-- The CSVs remain the existing research exports; this table provides retry/recovery state.

CREATE TABLE IF NOT EXISTS manual_company_csv_sync (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  status text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT manual_company_csv_sync_status_check
    CHECK (status IN ('pending', 'synced', 'failed')),
  CONSTRAINT manual_company_csv_sync_attempts_nonnegative
    CHECK (attempts >= 0)
);

CREATE TRIGGER manual_company_csv_sync_set_updated_at BEFORE UPDATE ON manual_company_csv_sync
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
