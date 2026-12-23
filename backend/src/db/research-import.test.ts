import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import {
  belongsToArchived,
  assertImportConflictsAllowed,
  ExportError,
  RESEARCH_STATUS_TO_DATABASE,
  buildImportPlan,
  findImportConflicts,
  loadResearchExports,
  parseCsv,
  upsertStatement,
  uuidV5,
} from "./research-import.js";

const researchRoot = fileURLToPath(new URL("../../../research/", import.meta.url));

describe("archived companies", () => {
  it("matches rows of archived companies, and only those, in every company-owned table", () => {
    const archived = { companies: new Set(["c-archived"]), sources: new Set(["s-archived"]) };
    expect(belongsToArchived("companies", { id: "c-archived" }, archived)).toBe(true);
    expect(belongsToArchived("companies", { id: "c-active" }, archived)).toBe(false);
    expect(belongsToArchived("company_locations", { id: "l-1", company_id: "c-archived" }, archived)).toBe(true);
    expect(belongsToArchived("company_field_evidence", { id: "e-1", company_id: "c-active" }, archived)).toBe(false);
    expect(belongsToArchived("research_sources", { id: "s-archived" }, archived)).toBe(true);
    expect(belongsToArchived("research_sources", { id: "s-active" }, archived)).toBe(false);
    expect(belongsToArchived("industries", { id: "c-archived" }, archived)).toBe(false);
  });
});

describe("parseCsv", () => {
  it("handles quotes, doubled quotes, embedded newlines and record line numbers", () => {
    const parsed = parseCsv('id,notes\n1,"say ""hi"", then\nleave"\n2,plain\n');
    expect(parsed.headers).toEqual(["id", "notes"]);
    expect(parsed.records).toEqual([
      { line: 2, values: { id: "1", notes: 'say "hi", then\nleave' } },
      { line: 4, values: { id: "2", notes: "plain" } },
    ]);
  });

  it("rejects rows with the wrong number of fields", () => {
    expect(() => parseCsv("a,b\n1\n")).toThrow("Line 2: expected 2 fields, found 1");
  });
});

describe("uuidV5", () => {
  it("matches Python uuid.uuid5(NAMESPACE_URL, ...) used by the research exports", () => {
    expect(uuidV5("project-atlas:company:stripe")).toBe("5c794884-c34e-523b-ae38-0892ab5ac696");
  });
});

describe("import plan", () => {
  it("maps research statuses explicitly", () => {
    expect(RESEARCH_STATUS_TO_DATABASE).toEqual({
      VERIFIED: "verified",
      PARTIALLY_VERIFIED: "partially_verified",
      UNVERIFIED: "unverified",
      REJECTED: "rejected",
    });
  });

  it("builds every table from the current exports in dependency order", async () => {
    const plan = buildImportPlan(await loadResearchExports(researchRoot));
    expect(plan.map((spec) => spec.table)).toEqual([
      "industries", "subcategories", "research_sources", "companies", "company_subcategories", "company_profiles",
      "company_business_types", "company_locations", "products_services", "company_contacts",
      "company_source_evidence", "company_field_evidence", "company_verifications",
    ]);
    expect(upsertStatement(plan[0]!)).toContain("ON CONFLICT (id) DO UPDATE");
  });

  it("detects differing imported values for an existing primary key", () => {
    const spec = {
      table: "companies",
      files: ["companies.csv"],
      key: ["id"],
      columns: { id: "uuid", display_name: "text", website: "text" },
      rows: [{
        file: "companies.csv",
        line: 42,
        values: { id: "company-1", display_name: "New name", website: "https://new.example/" },
      }],
    };

    expect(findImportConflicts(spec, [
      { id: "company-1", display_name: "Old name", website: "https://new.example/" },
    ])).toEqual([{
      table: "companies",
      file: "companies.csv",
      line: 42,
      recordKey: "company-1",
      columns: ["display_name"],
    }]);
    expect(findImportConflicts(spec, [
      { id: "company-1", display_name: "New name", website: "https://new.example/" },
    ])).toEqual([]);
  });

  it("rejects conflicts by default and permits them only with explicit overwrite", () => {
    const conflicts = [{
      table: "companies",
      file: "companies.csv",
      line: 42,
      recordKey: "company-1",
      columns: ["display_name"],
    }];

    expect(() => assertImportConflictsAllowed(conflicts, false)).toThrow(/Import refused: 1 existing row/);
    expect(() => assertImportConflictsAllowed(conflicts, true)).not.toThrow();
    expect(() => assertImportConflictsAllowed([], false)).not.toThrow();
  });

  it("refuses a company whose database status disagrees with its research status", async () => {
    const exports = await loadResearchExports(researchRoot);
    const record = exports.companies.records.find((r) => r.values.verification_status === "partially_verified")!;
    record.values.verification_status = "pending";
    expect(() => buildImportPlan(exports)).toThrow(ExportError);
    expect(() => buildImportPlan(exports)).toThrow(/field verification_status: 'pending' does not match research status PARTIALLY_VERIFIED/);
  });
});
