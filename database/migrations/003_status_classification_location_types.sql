-- 003: verification categories, classification roles, location types, source provenance,
-- duplicate prevention and updated_at maintenance. Additive: no table, column or row is dropped.

-- Centralized updated_at maintenance for every table with an updated_at column.
CREATE OR REPLACE FUNCTION atlas_set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER industries_set_updated_at BEFORE UPDATE ON industries
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
CREATE TRIGGER subcategories_set_updated_at BEFORE UPDATE ON subcategories
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
CREATE TRIGGER companies_set_updated_at BEFORE UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
CREATE TRIGGER company_locations_set_updated_at BEFORE UPDATE ON company_locations
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
CREATE TRIGGER products_services_set_updated_at BEFORE UPDATE ON products_services
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
CREATE TRIGGER research_sources_set_updated_at BEFORE UPDATE ON research_sources
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
CREATE TRIGGER admin_users_set_updated_at BEFORE UPDATE ON admin_users
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
CREATE TRIGGER company_verifications_set_updated_at BEFORE UPDATE ON company_verifications
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();

-- Verification categories. Research statuses map as VERIFIED -> verified,
-- PARTIALLY_VERIFIED -> partially_verified, UNVERIFIED -> unverified, REJECTED -> rejected.
-- 'pending' is kept so existing rows remain valid; existing values are not rewritten.
ALTER TABLE companies DROP CONSTRAINT companies_verification_status_check;
ALTER TABLE companies
  ADD CONSTRAINT companies_verification_status_check
    CHECK (verification_status IN ('unverified', 'pending', 'partially_verified', 'verified', 'rejected'));

ALTER TABLE company_verifications DROP CONSTRAINT company_verifications_status_check;
ALTER TABLE company_verifications
  ADD CONSTRAINT company_verifications_status_check
    CHECK (status IN ('pending', 'unverified', 'partially_verified', 'verified', 'rejected'));

-- Primary/secondary classification with optional evidence source.
ALTER TABLE company_subcategories
  ADD COLUMN classification_role text,
  ADD COLUMN evidence_source_id uuid REFERENCES research_sources(id) ON DELETE SET NULL;

-- Backfill: a company's only classification is its primary one; companies with several
-- existing classifications are marked secondary for manual review (no primary is guessed).
UPDATE company_subcategories cs
   SET classification_role = CASE
         WHEN (SELECT count(*) FROM company_subcategories o WHERE o.company_id = cs.company_id) = 1
           THEN 'primary'
         ELSE 'secondary'
       END;

ALTER TABLE company_subcategories
  ALTER COLUMN classification_role SET DEFAULT 'secondary',
  ALTER COLUMN classification_role SET NOT NULL,
  ADD CONSTRAINT company_subcategories_classification_role_check
    CHECK (classification_role IN ('primary', 'secondary'));
CREATE UNIQUE INDEX company_subcategories_one_primary_idx
  ON company_subcategories (company_id) WHERE classification_role = 'primary';
CREATE INDEX company_subcategories_subcategory_idx ON company_subcategories (subcategory_id);

-- Location types. is_headquarters keeps its meaning as the single *primary* headquarters
-- (existing unique index retained); location_type allows several co-headquarters,
-- regional headquarters, registered offices, operating offices and other locations.
ALTER TABLE company_locations ADD COLUMN location_type text;

-- Backfill only what the existing data states: the flagged headquarters, and rows explicitly
-- named as a registered office. Everything else is 'other' until reviewed; nothing is
-- reclassified as an operating office or headquarters by inference.
UPDATE company_locations
   SET location_type = CASE
         WHEN is_headquarters THEN 'headquarters'
         WHEN location_name ILIKE '%registered office%' THEN 'registered_office'
         ELSE 'other'
       END;

ALTER TABLE company_locations
  ALTER COLUMN location_type SET DEFAULT 'other',
  ALTER COLUMN location_type SET NOT NULL,
  ADD CONSTRAINT company_locations_location_type_check
    CHECK (location_type IN ('headquarters', 'regional_headquarters', 'operating_office',
                             'registered_office', 'other')),
  ADD CONSTRAINT company_locations_primary_hq_type_check
    CHECK (NOT is_headquarters OR location_type = 'headquarters'),
  ADD CONSTRAINT company_locations_company_id_id_unique UNIQUE (company_id, id);
CREATE INDEX company_locations_type_idx ON company_locations (location_type);
CREATE INDEX company_locations_country_idx ON company_locations (country_code);

-- Offerings: duplicate prevention per company and a composite key for evidence references.
ALTER TABLE products_services
  ADD CONSTRAINT products_services_company_id_id_unique UNIQUE (company_id, id);
CREATE UNIQUE INDEX products_services_company_name_unique_idx
  ON products_services (company_id, lower(trim(name)), offering_type);
CREATE INDEX products_services_type_idx ON products_services (offering_type);

-- Research-source provenance: the platform the source belongs to (official company website,
-- GLEIF LEI register, Wellfound, ...); one record per URL. Quality is judged per claim and
-- lives on company_source_evidence (migration 005).
ALTER TABLE research_sources
  ADD COLUMN platform text,
  ADD CONSTRAINT research_sources_platform_not_blank
    CHECK (platform IS NULL OR length(trim(platform)) > 0);
CREATE UNIQUE INDEX research_sources_url_unique_idx
  ON research_sources (url) WHERE url IS NOT NULL;
CREATE INDEX research_sources_platform_idx ON research_sources (platform);
