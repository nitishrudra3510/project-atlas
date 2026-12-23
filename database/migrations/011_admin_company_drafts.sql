CREATE TABLE admin_company_drafts (
  admin_user_id uuid PRIMARY KEY REFERENCES admin_users(id) ON DELETE CASCADE,
  draft jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_company_drafts_object_check
    CHECK (jsonb_typeof(draft) = 'object')
);

CREATE TRIGGER admin_company_drafts_set_updated_at BEFORE UPDATE ON admin_company_drafts
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();