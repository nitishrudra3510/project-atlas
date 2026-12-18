-- 006: separate company identity from profile completeness. Additive: no existing column, constraint
-- or value is changed. companies.verification_status stays as the original research status (audit trail).

-- Identity: is this a genuine company that has been established as the one described?
ALTER TABLE companies
  ADD COLUMN identity_status text NOT NULL DEFAULT 'unverified',
  ADD COLUMN identity_basis text,
  ADD COLUMN identity_checked_at date,
  ADD CONSTRAINT companies_identity_status_check
    CHECK (identity_status IN ('verified', 'unverified', 'rejected')),
  ADD CONSTRAINT companies_identity_basis_not_blank
    CHECK (identity_basis IS NULL OR length(trim(identity_basis)) > 0),
  -- A conclusion needs its reason and the date it was reached; 'unverified' needs neither.
  ADD CONSTRAINT companies_identity_conclusion_requires_basis
    CHECK (identity_status = 'unverified' OR (identity_basis IS NOT NULL AND identity_checked_at IS NOT NULL));
CREATE INDEX companies_identity_status_idx ON companies (identity_status);

-- Existing rows stay 'unverified' until an identity review is recorded or imported: the research
-- status mixed identity with completeness, so it cannot be converted automatically.

-- Profile documentation is derived from stored data, so it can never disagree with the profile.
-- Twelve fields count; a field counts as documented when a value is stored.
CREATE VIEW company_profile_documentation AS
WITH fields AS (
  SELECT c.id AS company_id,
         array_remove(ARRAY[
           CASE WHEN c.legal_name IS NULL THEN 'legal_name' END,
           CASE WHEN c.description IS NULL THEN 'description' END,
           CASE WHEN NOT EXISTS (SELECT 1 FROM products_services o WHERE o.company_id = c.id) THEN 'products_services' END,
           CASE WHEN NOT EXISTS (SELECT 1 FROM company_business_types b WHERE b.company_id = c.id) THEN 'business_type' END,
           CASE WHEN NOT EXISTS (SELECT 1 FROM company_locations l WHERE l.company_id = c.id AND l.location_type = 'headquarters') THEN 'headquarters' END,
           CASE WHEN p.founded_year IS NULL THEN 'founded_year' END,
           CASE WHEN p.employee_range IS NULL THEN 'employee_range' END,
           CASE WHEN p.official_logo_url IS NULL THEN 'official_logo_url' END,
           CASE WHEN p.official_linkedin_url IS NULL THEN 'official_linkedin_url' END,
           CASE WHEN p.public_contact_url IS NULL THEN 'public_contact_url' END,
           CASE WHEN NOT EXISTS (SELECT 1 FROM company_contacts k WHERE k.company_id = c.id AND k.contact_type = 'email') THEN 'public_email' END,
           CASE WHEN NOT EXISTS (SELECT 1 FROM company_contacts k WHERE k.company_id = c.id AND k.contact_type = 'phone') THEN 'public_phone' END
         ], NULL) AS missing_fields
    FROM companies c LEFT JOIN company_profiles p ON p.company_id = c.id
)
SELECT company_id,
       CASE WHEN cardinality(missing_fields) = 0 THEN 'fully_documented'
            WHEN cardinality(missing_fields) <= 6 THEN 'partially_documented'
            ELSE 'limited_information'
       END AS documentation_status,
       12 - cardinality(missing_fields) AS documented_fields,
       12 AS total_fields,
       missing_fields
  FROM fields;
