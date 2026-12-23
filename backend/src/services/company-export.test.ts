import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  createCompaniesCsv,
  createCompaniesJson,
  createCompaniesXlsx,
  createCompanyPdf,
  createCompleteDatasetZip,
  csvCell,
  DEFAULT_EXPORT_SECTIONS,
  type ExportProfile,
} from "./company-export.js";

const profile: ExportProfile = {
  id: "c4a4b67d-6579-4de3-a418-e90ffcae2ee1",
  display_name: "=1+1",
  legal_name: null,
  alternative_names: [],
  website: null,
  description: 'A description, with "quotes"\nand a line break.',
  detailed_description: null,
  mission_vision: null,
  main_business_activities: [],
  target_customers: [],
  specializations: [],
  ownership_type: null,
  careers_page_url: null,
  product_website_url: null,
  official_social_profiles: {},
  parent_company: null,
  registration_number: null,
  registration_country_code: null,
  logo: null,
  linkedin_url: null,
  contact_page_url: null,
  founded_year: null,
  founded_year_basis: null,
  employee_range: null,
  employee_range_basis: null,
  employee_count_as_stated: null,
  identity: { status: "unverified", basis: null, checked_at: null },
  documentation: { status: "limited_information", documented_fields: 0, total_fields: 10, missing_fields: ["legal_name"] },
  verification_status: "unverified",
  archive: null,
  research_limitations: null,
  classifications: [{
    role: "primary",
    industry: { id: "industry-1", name: "Industry", slug: "industry" },
    subcategory: { id: "subcategory-1", name: "Subcategory", slug: "subcategory" },
    evidence_source_id: null,
  }],
  products_services: [],
  business_types: ["B2B"],
  contacts: [],
  locations: { headquarters: [], regional_headquarters: [], operating_offices: [], registered_offices: [], other: [] },
  sources: [],
  field_evidence: [],
  verification_history: [],
  created_at: new Date("2026-01-01T00:00:00.000Z"),
  updated_at: new Date("2026-01-02T00:00:00.000Z"),
};

async function collect(stream: NodeJS.ReadableStream) {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

describe("company export formats", () => {
  it("quotes CSV values and neutralizes spreadsheet formulas", () => {
    expect(csvCell('=HYPERLINK("https://invalid.example","open")')).toBe('"\'=HYPERLINK(""https://invalid.example"",""open"")"');
    expect(csvCell("  @SUM(1,1)")).toBe('"\'  @SUM(1,1)"');
    expect(csvCell("a,b\r\nc")).toBe('"a,b\r\nc"');
  });

  it("streams a well-formed UTF-8 CSV and nested JSON, including empty exports", async () => {
    const csv = await collect(createCompaniesCsv([profile], DEFAULT_EXPORT_SECTIONS));
    const text = csv.toString("utf8");
    expect(text.startsWith("\uFEFF")).toBe(true);
    expect(text).toContain('"\'=1+1"');
    expect(text).toContain('"A description, with ""quotes""\nand a line break."');
    expect(JSON.parse((await collect(createCompaniesJson([profile], DEFAULT_EXPORT_SECTIONS))).toString("utf8")).data[0]).toMatchObject({
      display_name: "=1+1",
      classifications: [{ industry: { name: "Industry" }, subcategory: { name: "Subcategory" } }],
    });
    expect(JSON.parse((await collect(createCompaniesJson([], DEFAULT_EXPORT_SECTIONS))).toString("utf8"))).toEqual({ data: [] });
    expect((await collect(createCompaniesCsv([], DEFAULT_EXPORT_SECTIONS))).toString("utf8")).toContain('"company_id"');
  });

  it("creates a valid XLSX package with a named worksheet, headings and safe text cells", async () => {
    const archive = unzipSync(new Uint8Array(await collect(createCompaniesXlsx([profile], DEFAULT_EXPORT_SECTIONS))));
    expect(strFromU8(archive["xl/workbook.xml"]!)).toContain('name="Companies"');
    const worksheet = strFromU8(archive["xl/worksheets/sheet1.xml"]!);
    expect(worksheet).toContain("company_id");
    expect(worksheet).toContain("&apos;=1+1");
    expect(worksheet).toContain('state="frozen"');
  });

  it("generates readable individual PDFs and a ZIP with required sidecars", async () => {
    const pdf = await collect(createCompanyPdf(profile));
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const archive = unzipSync(new Uint8Array(await collect(createCompleteDatasetZip([profile], DEFAULT_EXPORT_SECTIONS, true))));
    expect(Object.keys(archive)).toEqual(expect.arrayContaining([
      "companies.csv",
      "companies.xlsx",
      "companies.json",
      "locations.csv",
      "classifications.csv",
      "sources.csv",
      "export-summary.txt",
      `company-reports/${profile.id}-1-1.pdf`,
    ]));
    expect(strFromU8(archive["export-summary.txt"]!)).toContain("Company records: 1");
  });

  it("omits unselected related sections from both the main export and ZIP sidecar", async () => {
    const sections = { ...DEFAULT_EXPORT_SECTIONS, classifications: false };
    const json = JSON.parse((await collect(createCompaniesJson([profile], sections))).toString("utf8"));
    expect(json.data[0].classifications).toEqual([]);
    const archive = unzipSync(new Uint8Array(await collect(createCompleteDatasetZip([profile], sections, false))));
    expect(strFromU8(archive["classifications.csv"]!)).toBe("\"company_id\",\"company_name\",\"industry_id\",\"industry_name\",\"subcategory_id\",\"subcategory_name\",\"role\",\"evidence_source_id\"\r\n");
  });
});
