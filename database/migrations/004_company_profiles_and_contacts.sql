-- 004: company profile data outside the core companies table. One optional profile row per
-- company; multi-valued business types and public contacts in their own tables. Additive only.

CREATE TABLE company_profiles (
  company_id uuid PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
  founded_year smallint,
  founded_year_basis text,
  employee_range text,
  employee_range_basis text,
  employee_count_as_stated text,
  official_linkedin_url text,
  official_logo_url text,
  official_logo_source_url text,
  public_contact_url text,
  limitations text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_profiles_founded_year_check
    CHECK (founded_year IS NULL OR founded_year BETWEEN 1000 AND 2100),
  CONSTRAINT company_profiles_founded_year_basis_check
    CHECK (founded_year_basis IS NULL OR founded_year_basis ~ '^(Official disclosure|Registry|Third-party)( *[:;(].*)?$'),
  CONSTRAINT company_profiles_founded_year_requires_basis
    CHECK (founded_year IS NULL OR founded_year_basis IS NOT NULL),
  CONSTRAINT company_profiles_employee_range_check
    CHECK (employee_range IS NULL OR employee_range IN (
      '1-10', '11-50', '51-200', '201-500', '501-1,000', '1,001-5,000', '5,001-10,000', '10,001+')),
  CONSTRAINT company_profiles_employee_range_basis_check
    CHECK (employee_range_basis IS NULL OR employee_range_basis ~ '^(Official disclosure|Registry|Third-party)( *[:;(].*)?$'),
  CONSTRAINT company_profiles_employee_range_requires_basis
    CHECK (employee_range IS NULL OR (employee_range_basis IS NOT NULL AND employee_count_as_stated IS NOT NULL)),
  CONSTRAINT company_profiles_employee_stated_not_blank
    CHECK (employee_count_as_stated IS NULL OR length(trim(employee_count_as_stated)) > 0),
  CONSTRAINT company_profiles_linkedin_url_check
    CHECK (official_linkedin_url IS NULL
           OR official_linkedin_url ~ '^https://www\.linkedin\.com/(company|school)/[^/?#[:space:]]+$'),
  CONSTRAINT company_profiles_logo_url_check
    CHECK (official_logo_url IS NULL OR official_logo_url ~ '^https?://[^[:space:]]+$'),
  CONSTRAINT company_profiles_logo_requires_source
    CHECK (official_logo_url IS NULL OR official_logo_source_url IS NOT NULL),
  CONSTRAINT company_profiles_logo_source_url_check
    CHECK (official_logo_source_url IS NULL OR official_logo_source_url ~ '^https?://[^[:space:]]+$'),
  CONSTRAINT company_profiles_contact_url_check
    CHECK (public_contact_url IS NULL OR public_contact_url ~ '^https?://[^[:space:]]+$')
);
CREATE INDEX company_profiles_founded_year_idx ON company_profiles (founded_year);
CREATE INDEX company_profiles_employee_range_idx ON company_profiles (employee_range);
CREATE TRIGGER company_profiles_set_updated_at BEFORE UPDATE ON company_profiles
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();

-- Controlled business-model tags; a company may have several.
CREATE TABLE company_business_types (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  business_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, business_type),
  CONSTRAINT company_business_types_value_check
    CHECK (business_type IN ('B2B', 'B2C', 'B2B2C', 'SaaS', 'Marketplace', 'Service-based',
                             'Product-based', 'Hybrid', 'Consulting', 'Manufacturer',
                             'Platform business', 'Retail', 'Public service'))
);
CREATE INDEX company_business_types_type_idx ON company_business_types (business_type);

-- Public business contacts published by the company (never personal contacts).
CREATE TABLE company_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  location_id uuid,
  contact_type text NOT NULL,
  value text NOT NULL,
  label text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_contacts_type_check CHECK (contact_type IN ('email', 'phone')),
  CONSTRAINT company_contacts_value_not_blank CHECK (length(trim(value)) > 0),
  CONSTRAINT company_contacts_label_not_blank CHECK (length(trim(label)) > 0),
  CONSTRAINT company_contacts_email_format_check
    CHECK (contact_type <> 'email' OR value ~* '^[^@[:space:]]+@[^@[:space:]]+\.[a-z]{2,}$'),
  CONSTRAINT company_contacts_phone_format_check
    CHECK (contact_type <> 'phone' OR value ~ '^[0-9+()./ -]{7,30}$'),
  CONSTRAINT company_contacts_location_same_company_fk
    FOREIGN KEY (company_id, location_id) REFERENCES company_locations (company_id, id) ON DELETE SET NULL (location_id),
  CONSTRAINT company_contacts_company_id_id_unique UNIQUE (company_id, id)
);
CREATE UNIQUE INDEX company_contacts_unique_value_idx
  ON company_contacts (company_id, contact_type, lower(value));
CREATE TRIGGER company_contacts_set_updated_at BEFORE UPDATE ON company_contacts
  FOR EACH ROW EXECUTE FUNCTION atlas_set_updated_at();
