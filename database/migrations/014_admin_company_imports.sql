-- 014: Admin company import runs and row outcomes. Uploaded file bytes are never retained.

CREATE TABLE admin_company_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid REFERENCES admin_users(id) ON DELETE SET NULL,
  original_filename text NOT NULL,
  file_sha256 char(64) NOT NULL,
  file_format text NOT NULL CHECK (file_format IN ('csv', 'xlsx', 'json')),
  status text NOT NULL DEFAULT 'uploaded'
    CHECK (status IN ('uploaded', 'validated', 'processing', 'completed', 'completed_with_errors')),
  headers jsonb NOT NULL DEFAULT '[]'::jsonb,
  mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_rows integer NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  valid_rows integer NOT NULL DEFAULT 0 CHECK (valid_rows >= 0),
  invalid_rows integer NOT NULL DEFAULT 0 CHECK (invalid_rows >= 0),
  duplicate_rows integer NOT NULL DEFAULT 0 CHECK (duplicate_rows >= 0),
  possible_duplicate_rows integer NOT NULL DEFAULT 0 CHECK (possible_duplicate_rows >= 0),
  created_count integer NOT NULL DEFAULT 0 CHECK (created_count >= 0),
  skipped_count integer NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  unmapped_columns jsonb NOT NULL DEFAULT '[]'::jsonb,
  processing_started_at timestamptz,
  duration_ms integer CHECK (duration_ms IS NULL OR duration_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  CONSTRAINT admin_company_imports_filename_check
    CHECK (length(trim(original_filename)) BETWEEN 1 AND 255)
);

CREATE UNIQUE INDEX admin_company_imports_active_file_idx
  ON admin_company_imports (admin_user_id, file_sha256)
  WHERE admin_user_id IS NOT NULL AND status IN ('uploaded', 'validated', 'processing');
CREATE INDEX admin_company_imports_owner_created_idx
  ON admin_company_imports (admin_user_id, created_at DESC);
CREATE INDEX admin_company_imports_expiry_idx
  ON admin_company_imports (expires_at);

CREATE TABLE admin_company_import_rows (
  import_id uuid NOT NULL REFERENCES admin_company_imports(id) ON DELETE CASCADE,
  row_number integer NOT NULL CHECK (row_number > 0),
  source_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  normalized_payload jsonb,
  status text NOT NULL DEFAULT 'uploaded'
    CHECK (status IN (
      'uploaded', 'valid', 'invalid', 'confirmed_duplicate', 'possible_duplicate',
      'created', 'skipped_duplicate', 'failed'
    )),
  match_type text CHECK (match_type IN ('website', 'legal_name', 'registration_number', 'display_name')),
  matched_company_id uuid REFERENCES companies(id) ON DELETE SET NULL,
  created_company_id uuid REFERENCES companies(id) ON DELETE SET NULL,
  issues jsonb NOT NULL DEFAULT '[]'::jsonb,
  outcome_message text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (import_id, row_number)
);

CREATE INDEX admin_company_import_rows_status_idx
  ON admin_company_import_rows (import_id, status, row_number);

CREATE TRIGGER admin_company_imports_set_updated_at BEFORE UPDATE ON admin_company_imports
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();

CREATE TRIGGER admin_company_import_rows_set_updated_at BEFORE UPDATE ON admin_company_import_rows
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
