-- Preserve source-verified field evidence whose administrator provenance is missing
-- without presenting it as an audited verification.

ALTER TABLE company_field_evidence
  DROP CONSTRAINT company_field_evidence_status_check;

ALTER TABLE company_field_evidence
  ADD CONSTRAINT company_field_evidence_status_check
  CHECK (verification_status IN (
    'pending', 'unverified', 'partially_verified', 'verified', 'rejected',
    'provenance_pending'
  ));

ALTER TABLE company_field_evidence
  ADD CONSTRAINT company_field_evidence_provenance_pending_audit_check
  CHECK (
    verification_status <> 'provenance_pending'
    OR (reviewed_by IS NULL AND verified_at IS NULL)
  );

CREATE TABLE company_field_evidence_provenance_exceptions (
  evidence_id uuid PRIMARY KEY
    REFERENCES company_field_evidence(id) ON DELETE RESTRICT,
  exception_code text NOT NULL
    CHECK (exception_code = 'verified_without_review_provenance'),
  original_verification_status text NOT NULL
    CHECK (original_verification_status = 'verified'),
  source_file text NOT NULL
    CHECK (source_file = 'sources/company_field_evidence.csv'),
  source_line integer NOT NULL CHECK (source_line > 1),
  original_record text NOT NULL
    CHECK (jsonb_typeof(original_record::jsonb) = 'object'),
  resolution_status text NOT NULL DEFAULT 'pending'
    CHECK (resolution_status IN ('pending', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT company_field_evidence_provenance_resolution_check
    CHECK ((resolution_status = 'pending') = (resolved_at IS NULL))
);

CREATE INDEX company_field_evidence_provenance_exceptions_status_idx
  ON company_field_evidence_provenance_exceptions (resolution_status, created_at);

CREATE FUNCTION atlas_resolve_field_evidence_provenance_exception()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.verification_status = 'provenance_pending'
     AND NEW.verification_status <> 'provenance_pending'
     AND NEW.reviewed_by IS NOT NULL THEN
    UPDATE company_field_evidence_provenance_exceptions
       SET resolution_status = 'resolved',
           resolved_at = COALESCE(NEW.verified_at, now())
     WHERE evidence_id = NEW.id
       AND resolution_status = 'pending';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER company_field_evidence_resolve_provenance_exception
  AFTER UPDATE OF verification_status ON company_field_evidence
  FOR EACH ROW
  EXECUTE FUNCTION atlas_resolve_field_evidence_provenance_exception();
