-- 005: company-to-source evidence and field-level evidence. Sources stay in research_sources;
-- these tables only reference them. Additive only.

-- Database form of company_source_evidence.csv: one row per claim a source supports for a
-- company. A source may support several claims for the same company (for example its
-- headquarters text and, separately, profile fields), each with its own quality judgement.
CREATE TABLE company_source_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES research_sources(id) ON DELETE RESTRICT,
  information_supported text NOT NULL,
  evidence_notes text,
  source_quality text NOT NULL,
  access_status text NOT NULL DEFAULT 'accessed',
  accessed_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_source_evidence_information_not_blank
    CHECK (length(trim(information_supported)) > 0),
  CONSTRAINT company_source_evidence_quality_check
    CHECK (source_quality IN ('high', 'medium', 'limited')),
  CONSTRAINT company_source_evidence_access_status_check
    CHECK (access_status IN ('accessed', 'inaccessible', 'not_found'))
);
CREATE UNIQUE INDEX company_source_evidence_unique_claim_idx
  ON company_source_evidence (company_id, source_id, md5(information_supported));
CREATE INDEX company_source_evidence_source_idx ON company_source_evidence (source_id);
CREATE TRIGGER company_source_evidence_set_updated_at BEFORE UPDATE ON company_source_evidence
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();

-- Field-level evidence: which source supports which value of which field, with its own
-- verification status. A company's overall status never implies a field's status.
CREATE TABLE company_field_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  field_name text NOT NULL,
  field_value text,
  source_id uuid NOT NULL REFERENCES research_sources(id) ON DELETE RESTRICT,
  location_id uuid,
  product_service_id uuid,
  contact_id uuid,
  basis text NOT NULL,
  evidence_notes text,
  verification_status text NOT NULL DEFAULT 'unverified',
  accessed_at date,
  verified_at timestamptz,
  reviewed_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_field_evidence_field_name_check
    CHECK (field_name IN (
      'display_name', 'legal_name', 'website', 'description', 'classification',
      'product_service', 'location', 'founded_year', 'employee_range', 'business_type',
      'official_linkedin_url', 'official_logo_url', 'public_contact_url', 'public_email',
      'public_phone')),
  CONSTRAINT company_field_evidence_basis_check
    CHECK (basis IN ('official_disclosure', 'registry', 'third_party')),
  CONSTRAINT company_field_evidence_status_check
    CHECK (verification_status IN ('pending', 'unverified', 'partially_verified', 'verified', 'rejected')),
  CONSTRAINT company_field_evidence_verified_at_check
    CHECK (verification_status <> 'verified' OR verified_at IS NOT NULL),
  CONSTRAINT company_field_evidence_location_ref_check
    CHECK ((field_name = 'location') = (location_id IS NOT NULL)),
  CONSTRAINT company_field_evidence_offering_ref_check
    CHECK ((field_name = 'product_service') = (product_service_id IS NOT NULL)),
  CONSTRAINT company_field_evidence_contact_ref_check
    CHECK ((field_name IN ('public_email', 'public_phone')) = (contact_id IS NOT NULL)),
  CONSTRAINT company_field_evidence_location_fk
    FOREIGN KEY (company_id, location_id) REFERENCES company_locations (company_id, id) ON DELETE CASCADE,
  CONSTRAINT company_field_evidence_offering_fk
    FOREIGN KEY (company_id, product_service_id) REFERENCES products_services (company_id, id) ON DELETE CASCADE,
  CONSTRAINT company_field_evidence_contact_fk
    FOREIGN KEY (company_id, contact_id) REFERENCES company_contacts (company_id, id) ON DELETE CASCADE
);
-- One evidence row per company, field, source and referenced record.
CREATE UNIQUE INDEX company_field_evidence_unique_idx ON company_field_evidence (
  company_id, field_name, source_id,
  COALESCE(location_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(product_service_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(contact_id, '00000000-0000-0000-0000-000000000000'::uuid)
);
CREATE INDEX company_field_evidence_company_field_idx ON company_field_evidence (company_id, field_name);
CREATE INDEX company_field_evidence_source_idx ON company_field_evidence (source_id);
CREATE INDEX company_field_evidence_status_idx ON company_field_evidence (verification_status);
CREATE INDEX company_field_evidence_location_idx ON company_field_evidence (location_id) WHERE location_id IS NOT NULL;
CREATE INDEX company_field_evidence_offering_idx ON company_field_evidence (product_service_id) WHERE product_service_id IS NOT NULL;
CREATE TRIGGER company_field_evidence_set_updated_at BEFORE UPDATE ON company_field_evidence
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
