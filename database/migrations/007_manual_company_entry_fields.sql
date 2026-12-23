-- 007: optional fields needed by the complete manual company-entry form.
-- Additive only: existing companies keep all values and constraints unchanged.

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS alternative_names text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS parent_company_id uuid REFERENCES companies(id) ON DELETE SET NULL;

ALTER TABLE companies
  ADD CONSTRAINT companies_parent_not_self
    CHECK (parent_company_id IS NULL OR parent_company_id <> id);
CREATE INDEX IF NOT EXISTS companies_parent_company_idx ON companies(parent_company_id);

ALTER TABLE company_profiles
  ADD COLUMN IF NOT EXISTS detailed_description text,
  ADD COLUMN IF NOT EXISTS mission_vision text,
  ADD COLUMN IF NOT EXISTS main_business_activities text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS target_customers text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS specializations text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS ownership_type text,
  ADD COLUMN IF NOT EXISTS careers_page_url text,
  ADD COLUMN IF NOT EXISTS product_website_url text,
  ADD COLUMN IF NOT EXISTS official_social_profiles jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE company_profiles
  ADD CONSTRAINT company_profiles_ownership_not_blank
    CHECK (ownership_type IS NULL OR btrim(ownership_type) <> ''),
  ADD CONSTRAINT company_profiles_careers_url
    CHECK (careers_page_url IS NULL OR careers_page_url ~ '^https?://[^[:space:]]+$'),
  ADD CONSTRAINT company_profiles_product_url
    CHECK (product_website_url IS NULL OR product_website_url ~ '^https?://[^[:space:]]+$'),
  ADD CONSTRAINT company_profiles_social_profiles_object
    CHECK (jsonb_typeof(official_social_profiles) = 'object');
