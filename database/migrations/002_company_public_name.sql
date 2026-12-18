UPDATE companies
   SET display_name = legal_name
 WHERE display_name IS NULL OR length(trim(display_name)) = 0;

DROP INDEX companies_duplicate_prevention_idx;
ALTER TABLE companies DROP CONSTRAINT companies_normalized_name_not_blank;
ALTER TABLE companies DROP COLUMN normalized_name;
ALTER TABLE companies ALTER COLUMN legal_name DROP NOT NULL;
ALTER TABLE companies ALTER COLUMN display_name SET NOT NULL;

ALTER TABLE companies
  ADD CONSTRAINT companies_display_name_not_blank
    CHECK (length(trim(display_name)) > 0);

ALTER TABLE companies
  ADD COLUMN normalized_name text
    GENERATED ALWAYS AS (lower(trim(display_name))) STORED;

ALTER TABLE companies
  ADD CONSTRAINT companies_normalized_name_not_blank
    CHECK (length(trim(normalized_name)) > 0);

CREATE UNIQUE INDEX companies_duplicate_prevention_idx
  ON companies (normalized_name, COALESCE(registration_country_code, ''));
