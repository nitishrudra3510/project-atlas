import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  addProvenanceExceptionRows,
  assessSourcePlan,
  classifyReadOnlyPlanMigrationState,
  determineImportReadiness,
  insertStatement,
  parseStagingTarget,
  transactionStartStatement,
  verifyClientTlsState,
} from "./staging-import.js";
import { buildImportPlan, loadResearchExports } from "./research-import.js";

const researchRoot = fileURLToPath(new URL("../../../research/", import.meta.url));
const provenanceMigration = new URL("../../../database/migrations/016_field_evidence_provenance_exceptions.sql", import.meta.url);

describe("staging import target safety", () => {
  it("accepts only the configured Neon database, role, and verified TLS setting", () => {
    const target = parseStagingTarget({
      DATABASE_URL: "postgresql://neondb_owner:sample-only@ep-lucky-hall-bookhsq4.c-11.us-east-2.aws.neon.tech/neondb",
      DATABASE_SSL: "true",
    });

    expect(target.hostname).toBe("ep-lucky-hall-bookhsq4.c-11.us-east-2.aws.neon.tech");
    expect(target.database).toBe("neondb");
    expect(target.connectionString).not.toContain("sslmode");
  });

  it.each([
    ["local PostgreSQL", "postgresql://neondb_owner:sample@localhost/neondb", "true"],
    ["wrong database", "postgresql://neondb_owner:sample@ep-lucky-hall-bookhsq4.c-11.us-east-2.aws.neon.tech/project_atlas_1000_verify", "true"],
    ["different Neon project", "postgresql://neondb_owner:sample@ep-example.c-1.us-east-1.aws.neon.tech/neondb", "true"],
    ["wrong role", "postgresql://other_role:sample@ep-lucky-hall-bookhsq4.c-11.us-east-2.aws.neon.tech/neondb", "true"],
    ["TLS disabled", "postgresql://neondb_owner:sample@ep-lucky-hall-bookhsq4.c-11.us-east-2.aws.neon.tech/neondb", "false"],
  ])("rejects %s", (_case, connectionString, ssl) => {
    expect(() => parseStagingTarget({ DATABASE_URL: connectionString, DATABASE_SSL: ssl }))
      .toThrow("Refusing staging import");
  });

  it("rejects a missing TLS configuration", () => {
    expect(() => parseStagingTarget({
      DATABASE_URL: "postgresql://neondb_owner:sample@ep-lucky-hall-bookhsq4.c-11.us-east-2.aws.neon.tech/neondb",
    })).toThrow("DATABASE_SSL must be true");
  });
});

describe("staging PostgreSQL client TLS verification", () => {
  const expectedHostname = "ep-lucky-hall-bookhsq4.c-11.us-east-2.aws.neon.tech";

  it("accepts an encrypted client socket with an authorized certificate and expected SNI", () => {
    expect(() => verifyClientTlsState({
      encrypted: true,
      authorized: true,
      authorizationError: null,
      servername: expectedHostname,
    }, expectedHostname)).not.toThrow();
  });

  it("rejects an unencrypted client connection", () => {
    expect(() => verifyClientTlsState({
      encrypted: false,
      authorized: false,
      authorizationError: null,
      servername: expectedHostname,
    }, expectedHostname)).toThrow("not encrypted");
  });

  it("rejects an invalid or untrusted server certificate", () => {
    expect(() => verifyClientTlsState({
      encrypted: true,
      authorized: false,
      authorizationError: "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      servername: expectedHostname,
    }, expectedHostname)).toThrow("certificate was not authorized");
  });

  it("rejects a TLS connection using the wrong server hostname", () => {
    expect(() => verifyClientTlsState({
      encrypted: true,
      authorized: true,
      authorizationError: null,
      servername: "ep-other-project.c-11.us-east-2.aws.neon.tech",
    }, expectedHostname)).toThrow("expected Neon hostname");
  });

  it("uses verified client TLS even when the Neon proxy's PostgreSQL SSL report is false", () => {
    const proxyObservation = {
      pgStatSsl: false,
      clientTls: {
        encrypted: true,
        authorized: true,
        authorizationError: null,
        servername: expectedHostname,
      },
    };

    expect(() => verifyClientTlsState(proxyObservation.clientTls, expectedHostname)).not.toThrow();
  });
});

describe("approved staging source plan", () => {
  it("defines the dedicated exception table in migration 016", async () => {
    const sql = await readFile(provenanceMigration, "utf8");

    expect(sql).toContain("CREATE TABLE company_field_evidence_provenance_exceptions");
    expect(sql).toContain("original_verification_status text NOT NULL");
    expect(sql).toContain("original_record text NOT NULL");
  });

  it("blocks import until migration 016 and its exception table both exist", () => {
    expect(determineImportReadiness(false, false, 5)).toEqual({
      status: "migration_016_required",
      can_apply: false,
      message: "Migration 016 is not applied and is required before import. 5 provenance exception records are awaiting their dedicated table; they are not stored.",
    });
    expect(determineImportReadiness(true, false, 5)).toEqual({
      status: "provenance_exception_table_missing",
      can_apply: false,
      message: "Migration 016 is recorded, but its required provenance exception table is missing.",
    });
    expect(determineImportReadiness(true, true, 5)).toEqual({
      status: "ready",
      can_apply: true,
      message: null,
    });
  });

  it("keeps plan mode database-enforced read-only and apply mode serializable", () => {
    expect(transactionStartStatement("plan")).toBe("BEGIN READ ONLY");
    expect(transactionStartStatement("apply")).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
  });

  it("allows a read-only baseline plan with migrations 001–015 before migration 016", () => {
    const expected = [
      ...Array.from({ length: 15 }, (_, index) => `${String(index + 1).padStart(3, "0")}_migration.sql`),
      "016_field_evidence_provenance_exceptions.sql",
    ];
    const baseHistory = expected.slice(0, 15).map((name) => ({ name, count: 1 }));

    expect(classifyReadOnlyPlanMigrationState(baseHistory, expected)).toEqual({
      hasProvenanceMigration: false,
      verifiedRange: "001-015",
    });
    expect(classifyReadOnlyPlanMigrationState(
      [...baseHistory, { name: expected[15]!, count: 1 }],
      expected,
    )).toEqual({ hasProvenanceMigration: true, verifiedRange: "001-016" });
    expect(() => classifyReadOnlyPlanMigrationState(
      [...baseHistory.slice(0, 14), { name: "017_unexpected.sql", count: 1 }],
      expected,
    )).toThrow("migration history mismatch");
  });

  it("accounts for all canonical rows and explicitly classifies only the five approved provenance exceptions", async () => {
    const plan = buildImportPlan(await loadResearchExports(researchRoot));
    const assessment = assessSourcePlan(plan);

    expect(Object.fromEntries(plan.map((spec) => [spec.table, spec.rows.length]))).toEqual({
      industries: 20,
      subcategories: 178,
      research_sources: 3_578,
      companies: 1_001,
      company_subcategories: 1_003,
      company_profiles: 1_001,
      company_business_types: 1_977,
      company_locations: 1_112,
      products_services: 1_098,
      company_contacts: 268,
      company_source_evidence: 5_187,
      company_field_evidence: 8_894,
      company_verifications: 3_578,
    });
    expect(plan.reduce((total, spec) => total + spec.rows.length, 0)).toBe(28_895);
    expect(assessment.missingRequiredCells).toBe(0);
    expect(assessment.duplicatePrimaryKeyRows).toBe(0);
    expect(assessment.duplicateConstraints).toEqual([]);
    expect(assessment.issues).toEqual([]);
    expect(assessment.provenanceExceptions.map((exception) => exception.line)).toEqual([8884, 8885, 8886, 8887, 8888]);
  });

  it("preserves source verified rows and inserts explicit provenance_pending rows plus full-value exceptions", async () => {
    const plan = buildImportPlan(await loadResearchExports(researchRoot));
    const assessment = assessSourcePlan(plan);
    const sourceEvidence = plan.find((spec) => spec.table === "company_field_evidence")!;
    const effectivePlan = addProvenanceExceptionRows(plan, assessment);
    const effectiveEvidence = effectivePlan.find((spec) => spec.table === "company_field_evidence")!;
    const exceptions = effectivePlan.find((spec) => spec.table === "company_field_evidence_provenance_exceptions")!;

    expect(sourceEvidence.rows.filter((row) => row.values.verification_status === "verified")).toHaveLength(5);
    expect(effectiveEvidence.rows.filter((row) => row.values.verification_status === "provenance_pending")).toHaveLength(5);
    expect(exceptions.rows).toHaveLength(5);
    for (const exception of exceptions.rows) {
      const source = sourceEvidence.rows.find((row) => row.values.id === exception.values.evidence_id)!;
      expect(source.values.verification_status).toBe("verified");
      expect(exception.values.original_verification_status).toBe("verified");
      expect(JSON.parse(exception.values.original_record ?? "{}")).toEqual(source.values);
    }
    for (const sourceSpec of plan) {
      const stagedSpec = effectivePlan.find((spec) => spec.table === sourceSpec.table)!;
      expect(stagedSpec.rows).toHaveLength(sourceSpec.rows.length);
      for (let index = 0; index < sourceSpec.rows.length; index += 1) {
        const source = sourceSpec.rows[index]!;
        const staged = stagedSpec.rows[index]!;
        const isException = exceptions.rows.some((row) => row.values.evidence_id === source.values.id);
        const expected = isException
          ? { ...source.values, verification_status: "provenance_pending" }
          : source.values;
        expect(staged.values).toEqual(expected);
      }
    }
    expect(effectivePlan.some((spec) => spec.table === "admin_users")).toBe(false);
    expect(effectivePlan.indexOf(exceptions)).toBe(effectivePlan.indexOf(effectiveEvidence) + 1);
  });

  it("allows fully audited verified rows but rejects any other missing-provenance row", async () => {
    const plan = buildImportPlan(await loadResearchExports(researchRoot));
    const evidence = plan.find((spec) => spec.table === "company_field_evidence")!;
    const audited = evidence.rows.find((row) => row.values.verification_status === "pending")!;
    audited.values.verification_status = "verified";
    audited.values.reviewed_by = "dc482034-7e5d-49e9-92e9-784feb89168c";
    audited.values.verified_at = "2026-12-18T16:42:50+05:30";

    let assessment = assessSourcePlan(plan);
    expect(assessment.issues).toEqual([]);
    expect(assessment.provenanceExceptions).toHaveLength(5);

    audited.values.reviewed_by = null;
    audited.values.verified_at = null;
    assessment = assessSourcePlan(plan);
    expect(assessment.issues).toContainEqual(expect.objectContaining({ line: audited.line }));
  });

  it("rejects a changed canonical record even when it reuses an allowlisted exception ID", async () => {
    const plan = buildImportPlan(await loadResearchExports(researchRoot));
    const evidence = plan.find((spec) => spec.table === "company_field_evidence")!;
    evidence.rows.find((row) => row.line === 8884)!.values.source_id = "00000000-0000-4000-8000-000000000001";

    expect(assessSourcePlan(plan).issues).toContainEqual(expect.objectContaining({
      line: 8884,
      rule: "approved provenance exception identifier does not match its canonical source row",
    }));
  });

  it("rejects an allowlisted exception row with an unexpected related-record reference", async () => {
    const plan = buildImportPlan(await loadResearchExports(researchRoot));
    const evidence = plan.find((spec) => spec.table === "company_field_evidence")!;
    evidence.rows.find((row) => row.line === 8884)!.values.contact_id = "00000000-0000-4000-8000-000000000001";

    expect(assessSourcePlan(plan).issues).toContainEqual(expect.objectContaining({
      line: 8884,
      rule: "approved provenance exception identifier does not match its canonical source row",
    }));
  });

  it("rejects changed evidence contents while allowing a later fully audited correction", async () => {
    const changedPlan = buildImportPlan(await loadResearchExports(researchRoot));
    const changedEvidence = changedPlan.find((spec) => spec.table === "company_field_evidence")!;
    changedEvidence.rows.find((row) => row.line === 8884)!.values.field_value = "changed";
    expect(assessSourcePlan(changedPlan).issues).toContainEqual(expect.objectContaining({
      line: 8884,
      rule: "approved provenance exception identifier does not match its canonical source row",
    }));

    const reviewedPlan = buildImportPlan(await loadResearchExports(researchRoot));
    const reviewedEvidence = reviewedPlan.find((spec) => spec.table === "company_field_evidence")!;
    const corrected = reviewedEvidence.rows.find((row) => row.line === 8884)!;
    corrected.values.reviewed_by = "dc482034-7e5d-49e9-92e9-784feb89168c";
    corrected.values.verified_at = "2026-12-18T16:42:50+05:30";
    expect(assessSourcePlan(reviewedPlan).issues).toEqual([]);
    expect(assessSourcePlan(reviewedPlan).provenanceExceptions).toHaveLength(4);
  });

  it("uses insert-only idempotency without update or delete clauses", async () => {
    const plan = buildImportPlan(await loadResearchExports(researchRoot));
    const statement = insertStatement(plan.find((spec) => spec.table === "companies")!, 2);

    expect(statement).toContain("ON CONFLICT (id) DO NOTHING");
    expect(statement).not.toMatch(/DO UPDATE|\bDELETE\b/i);
    expect(statement.match(/\$\d+::/g)).toHaveLength(22);
  });
});
