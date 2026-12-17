CREATE TABLE industries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT industries_name_not_blank CHECK (length(trim(name)) > 0)
);

CREATE TABLE subcategories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  industry_id uuid NOT NULL REFERENCES industries(id) ON DELETE RESTRICT,
  name text NOT NULL,
  slug text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subcategories_name_not_blank CHECK (length(trim(name)) > 0),
  CONSTRAINT subcategories_slug_per_industry UNIQUE (industry_id, slug),
  CONSTRAINT subcategories_industry_id_id_unique UNIQUE (industry_id, id)
);

CREATE TABLE companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL,
  display_name text,
  normalized_name text GENERATED ALWAYS AS (lower(trim(legal_name))) STORED,
  registration_number text,
  registration_country_code char(2),
  website text,
  description text,
  verification_status text NOT NULL DEFAULT 'unverified',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT companies_legal_name_not_blank CHECK (length(trim(legal_name)) > 0),
  CONSTRAINT companies_normalized_name_not_blank CHECK (length(normalized_name) > 0),
  CONSTRAINT companies_verification_status_check
    CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected')),
  CONSTRAINT companies_registration_country_code_check
    CHECK (registration_country_code IS NULL OR registration_country_code ~ '^[A-Z]{2}$')
);

CREATE UNIQUE INDEX companies_duplicate_prevention_idx
  ON companies (normalized_name, COALESCE(registration_country_code, ''));
CREATE UNIQUE INDEX companies_registration_number_unique_idx
  ON companies (registration_country_code, registration_number)
  WHERE registration_number IS NOT NULL AND registration_country_code IS NOT NULL;
CREATE INDEX companies_verification_status_idx ON companies (verification_status);
CREATE INDEX companies_legal_name_idx ON companies (legal_name);

CREATE TABLE company_subcategories (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  industry_id uuid NOT NULL,
  subcategory_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, subcategory_id),
  CONSTRAINT company_subcategories_subcategory_belongs_to_industry_fk
    FOREIGN KEY (industry_id, subcategory_id)
    REFERENCES subcategories(industry_id, id) ON DELETE RESTRICT
);
CREATE INDEX company_subcategories_industry_idx ON company_subcategories (industry_id);

CREATE TABLE company_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  location_name text,
  address_line_1 text,
  address_line_2 text,
  locality text,
  region text,
  postal_code text,
  country_code char(2) NOT NULL,
  is_headquarters boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_locations_country_code_check CHECK (country_code ~ '^[A-Z]{2}$')
);
CREATE INDEX company_locations_company_idx ON company_locations (company_id);
CREATE UNIQUE INDEX company_locations_one_headquarters_idx
  ON company_locations (company_id) WHERE is_headquarters;

CREATE TABLE products_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  offering_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_services_name_not_blank CHECK (length(trim(name)) > 0),
  CONSTRAINT products_services_type_check CHECK (offering_type IN ('product', 'service'))
);
CREATE INDEX products_services_company_idx ON products_services (company_id);

CREATE TABLE research_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  source_type text NOT NULL,
  url text,
  publisher text,
  published_at timestamptz,
  accessed_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT research_sources_name_not_blank CHECK (length(trim(name)) > 0),
  CONSTRAINT research_sources_type_check
    CHECK (source_type IN ('registry', 'company_website', 'filing', 'news', 'other'))
);
CREATE INDEX research_sources_type_idx ON research_sources (source_type);

CREATE TABLE admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_users_email_unique UNIQUE (email),
  CONSTRAINT admin_users_email_lowercase CHECK (email = lower(email)),
  CONSTRAINT admin_users_display_name_not_blank CHECK (length(trim(display_name)) > 0)
);

CREATE TABLE company_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  source_id uuid REFERENCES research_sources(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
  status text NOT NULL,
  notes text,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_verifications_status_check
    CHECK (status IN ('pending', 'verified', 'rejected')),
  CONSTRAINT company_verifications_verified_at_check
    CHECK (status <> 'verified' OR verified_at IS NOT NULL)
);
CREATE INDEX company_verifications_company_created_idx
  ON company_verifications (company_id, created_at DESC);
CREATE INDEX company_verifications_status_idx ON company_verifications (status);
