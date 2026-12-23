import { once } from "node:events";
import { PassThrough, Readable } from "node:stream";
import PDFDocument from "pdfkit";
import { Zip, ZipDeflate, strToU8 } from "fflate";
import type { getCompanyProfiles } from "./company-profile.js";

export type ExportProfile = Awaited<ReturnType<typeof getCompanyProfiles>>[number];
export type ExportSections = {
  classifications: boolean;
  business_types: boolean;
  locations: boolean;
  offerings: boolean;
  contacts: boolean;
  sources: boolean;
  evidence: boolean;
  verification_history: boolean;
};

export const DEFAULT_EXPORT_SECTIONS: ExportSections = {
  classifications: true,
  business_types: true,
  locations: true,
  offerings: true,
  contacts: true,
  sources: true,
  evidence: true,
  verification_history: true,
};

const columnKeys = [
  "company_id", "display_name", "legal_name", "alternative_names", "website", "description", "detailed_description",
  "mission_vision", "main_business_activities", "target_customers", "specializations", "ownership_type", "careers_page_url",
  "product_website_url", "official_social_profiles", "registration_number", "registration_country_code", "parent_company",
  "founded_year", "founded_year_basis", "employee_range", "employee_range_basis", "employee_count_as_stated",
  "identity_status", "identity_basis", "identity_checked_at", "documentation_status", "documented_fields", "total_fields",
  "missing_fields", "verification_status", "classifications", "business_types", "locations", "products_services", "public_contacts",
  "research_sources", "field_evidence", "verification_history", "research_limitations", "archived_at", "archive_reason",
  "created_at", "updated_at",
] as const;

const columns = columnKeys.map((key) => ({ header: key, key }));
const dateStamp = (date = new Date()) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "").replace("T", "-").replace("Z", "");

function stringifyCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function spreadsheetSafe(value: unknown): string | number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = stringifyCell(value);
  return /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text;
}

export function csvCell(value: unknown): string {
  const text = String(spreadsheetSafe(value));
  return `"${text.replace(/"/g, '""')}"`;
}

function exportRow(profile: ExportProfile, sections: ExportSections): Record<(typeof columnKeys)[number], unknown> {
  return {
    company_id: profile.id,
    display_name: profile.display_name,
    legal_name: profile.legal_name,
    alternative_names: profile.alternative_names,
    website: profile.website,
    description: profile.description,
    detailed_description: profile.detailed_description,
    mission_vision: profile.mission_vision,
    main_business_activities: profile.main_business_activities,
    target_customers: profile.target_customers,
    specializations: profile.specializations,
    ownership_type: profile.ownership_type,
    careers_page_url: profile.careers_page_url,
    product_website_url: profile.product_website_url,
    official_social_profiles: profile.official_social_profiles,
    registration_number: profile.registration_number,
    registration_country_code: profile.registration_country_code,
    parent_company: profile.parent_company,
    founded_year: profile.founded_year,
    founded_year_basis: profile.founded_year_basis,
    employee_range: profile.employee_range,
    employee_range_basis: profile.employee_range_basis,
    employee_count_as_stated: profile.employee_count_as_stated,
    identity_status: profile.identity.status,
    identity_basis: profile.identity.basis,
    identity_checked_at: profile.identity.checked_at,
    documentation_status: profile.documentation.status,
    documented_fields: profile.documentation.documented_fields,
    total_fields: profile.documentation.total_fields,
    missing_fields: profile.documentation.missing_fields,
    verification_status: profile.verification_status,
    classifications: sections.classifications ? profile.classifications : [],
    business_types: sections.business_types ? profile.business_types : [],
    locations: sections.locations ? profile.locations : {},
    products_services: sections.offerings ? profile.products_services : [],
    public_contacts: sections.contacts ? profile.contacts : [],
    research_sources: sections.sources ? profile.sources : [],
    field_evidence: sections.evidence ? profile.field_evidence : [],
    verification_history: sections.verification_history ? profile.verification_history : [],
    research_limitations: profile.research_limitations,
    archived_at: profile.archive?.archived_at ?? null,
    archive_reason: profile.archive?.reason ?? null,
    created_at: profile.created_at,
    updated_at: profile.updated_at,
  };
}

function* csvLines(profiles: ExportProfile[], keys: readonly string[], rowFor: (profile: ExportProfile) => Record<string, unknown>) {
  yield `\uFEFF${keys.map(csvCell).join(",")}\r\n`;
  for (const profile of profiles) {
    const row = rowFor(profile);
    yield `${keys.map((key) => csvCell(row[key])).join(",")}\r\n`;
  }
}

export function createCompaniesCsv(profiles: ExportProfile[], sections: ExportSections) {
  async function* lines() {
    yield* csvLines(profiles, columnKeys, (profile) => exportRow(profile, sections));
  }
  return Readable.from(lines());
}

export function createCompaniesJson(profiles: ExportProfile[], sections: ExportSections) {
  async function* jsonChunks() {
    yield '{"data":[';
    for (let index = 0; index < profiles.length; index += 1) {
      if (index > 0) yield ",";
      yield JSON.stringify(exportRow(profiles[index]!, sections));
    }
    yield "]}";
  }
  return Readable.from(jsonChunks());
}

function xmlEscape(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function columnName(index: number) {
  let name = "";
  for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) {
    name = String.fromCharCode(65 + ((number - 1) % 26)) + name;
  }
  return name;
}

function xlsxCell(reference: string, value: unknown, style?: number) {
  const styleAttribute = style === undefined ? "" : ` s="${style}"`;
  if (typeof value === "number" && Number.isFinite(value)) return `<c r="${reference}"${styleAttribute} t="n"><v>${value}</v></c>`;
  const text = xmlEscape(String(spreadsheetSafe(value)));
  return `<c r="${reference}"${styleAttribute} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

async function* stringChunks(values: AsyncIterable<string>) {
  for await (const value of values) yield strToU8(value);
}

type ZipEntry = { name: string; chunks: AsyncIterable<Uint8Array> };

function textChunks(text: string): AsyncIterable<Uint8Array> {
  return (async function* () { yield strToU8(text); })();
}

function createZipStream(entries: ZipEntry[]) {
  const output = new PassThrough();
  let outputBlocked = false;
  const zip = new Zip((error, chunk, final) => {
    if (error) {
      output.destroy(error);
      return;
    }
    if (chunk.length > 0 && !output.write(Buffer.from(chunk))) outputBlocked = true;
    if (final) output.end();
  });
  const waitForDrain = async () => {
    if (!outputBlocked) return;
    await once(output, "drain");
    outputBlocked = false;
  };
  void (async () => {
    for (const entry of entries) {
      const file = new ZipDeflate(entry.name, { level: 6 });
      zip.add(file);
      for await (const chunk of entry.chunks) {
        file.push(chunk);
        await waitForDrain();
      }
      file.push(new Uint8Array(0), true);
      await waitForDrain();
    }
    zip.end();
  })().catch((error: unknown) => output.destroy(error instanceof Error ? error : new Error("ZIP generation failed")));
  return output;
}

function xlsxPackage(profiles: ExportProfile[], sections: ExportSections): ZipEntry[] {
  const header = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${columns.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${Math.min(32, Math.max(14, column.header.length + 2))}" customWidth="1"/>`).join("")}</cols><sheetData>`;
  async function* worksheet() {
    yield header;
    yield `<row r="1">${columns.map((column, index) => xlsxCell(`${columnName(index)}1`, column.header, 1)).join("")}</row>`;
    for (let rowIndex = 0; rowIndex < profiles.length; rowIndex += 1) {
      const row = exportRow(profiles[rowIndex]!, sections);
      const number = rowIndex + 2;
      yield `<row r="${number}">${columnKeys.map((key, index) => xlsxCell(`${columnName(index)}${number}`, row[key])).join("")}</row>`;
    }
    const lastColumn = columnName(columns.length - 1);
    yield `</sheetData><autoFilter ref="A1:${lastColumn}${profiles.length + 1}"/><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/></worksheet>`;
  }
  return [
    { name: "[Content_Types].xml", chunks: textChunks(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`) },
    { name: "_rels/.rels", chunks: textChunks(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: "xl/workbook.xml", chunks: textChunks(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Companies" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: "xl/_rels/workbook.xml.rels", chunks: textChunks(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { name: "xl/styles.xml", chunks: textChunks(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1D4ED8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`) },
    { name: "xl/worksheets/sheet1.xml", chunks: stringChunks(worksheet()) },
  ];
}

export function createCompaniesXlsx(profiles: ExportProfile[], sections: ExportSections) {
  return createZipStream(xlsxPackage(profiles, sections));
}

function csvSidecar(
  headers: string[],
  rows: AsyncIterable<Record<string, unknown>>,
): AsyncIterable<Uint8Array> {
  async function* lines() {
    yield `\uFEFF${headers.map(csvCell).join(",")}\r\n`;
    for await (const row of rows) yield `${headers.map((header) => csvCell(row[header])).join(",")}\r\n`;
  }
  return stringChunks(lines());
}

export function createCompanyPdf(profile: ExportProfile, sections: ExportSections = DEFAULT_EXPORT_SECTIONS) {
  const output = new PassThrough();
  const pdf = new PDFDocument({ size: "A4", margin: 48, info: { Title: `${profile.display_name} - Project Atlas company report`, Author: "Project Atlas" } });
  pdf.on("error", (error: Error) => output.destroy(error));
  pdf.pipe(output);
  const section = (title: string) => {
    pdf.moveDown(0.7).font("Helvetica-Bold").fontSize(13).fillColor("#17324d").text(title);
    pdf.moveDown(0.25).font("Helvetica").fontSize(9.5).fillColor("#222");
  };
  const field = (label: string, value: unknown) => {
    const text = value === null || value === undefined || value === "" ? "Not recorded" : typeof value === "object" ? JSON.stringify(value) : String(value);
    pdf.font("Helvetica-Bold").text(`${label}: `, { continued: true }).font("Helvetica").text(text);
  };
  const list = (label: string, items: unknown[]) => {
    pdf.font("Helvetica-Bold").text(`${label}:`);
    if (!items.length) pdf.font("Helvetica").text("  None recorded");
    for (const item of items) pdf.font("Helvetica").text(`  - ${typeof item === "object" ? JSON.stringify(item) : String(item)}`);
  };
  pdf.font("Helvetica-Bold").fontSize(22).fillColor("#17324d").text(profile.display_name);
  pdf.moveDown(0.2).font("Helvetica").fontSize(9).fillColor("#555").text(`Project Atlas company report - Generated ${new Date().toISOString()}`);
  section("Company identity and profile");
  field("Legal name", profile.legal_name);
  field("Alternative names", profile.alternative_names.join(", "));
  field("Website", profile.website);
  field("Description", profile.detailed_description ?? profile.description);
  field("Mission or vision", profile.mission_vision);
  field("Registration", profile.registration_number ? `${profile.registration_number}${profile.registration_country_code ? ` (${profile.registration_country_code})` : ""}` : null);
  field("Founded", profile.founded_year);
  field("Employee range", profile.employee_range);
  field("Identity status", `${profile.identity.status}${profile.identity.basis ? ` - ${profile.identity.basis}` : ""}`);
  field("Verification status", profile.verification_status);
  field("Profile documentation", `${profile.documentation.status}; ${profile.documentation.documented_fields}/${profile.documentation.total_fields} documented`);
  if (sections.classifications || sections.business_types) {
    section("Classifications");
    if (sections.classifications) list("Industries and subcategories", profile.classifications.map((item) => `${item.industry.name} / ${item.subcategory.name} (${item.role})`));
    if (sections.business_types) list("Business types", profile.business_types);
  }
  if (sections.locations) {
    section("Locations");
    list("Locations", Object.values(profile.locations).flat().map((location) => [
      location.location_name, location.address_line_1, location.address_line_2, location.locality, location.region, location.postal_code, location.country_code,
    ].filter(Boolean).join(", ")));
  }
  if (sections.offerings) {
    section("Products and services");
    list("Offerings", profile.products_services.map((item) => `${item.name} (${item.offering_type})${item.description ? ` - ${item.description}` : ""}`));
  }
  if (sections.contacts) {
    section("Public contacts and links");
    list("Public contacts", profile.contacts.map((contact) => `${contact.label}: ${contact.value}`));
    field("LinkedIn", profile.linkedin_url);
    field("Public contact page", profile.contact_page_url);
    field("Careers page", profile.careers_page_url);
    field("Product website", profile.product_website_url);
    list("Social profiles", Object.entries(profile.official_social_profiles).map(([name, url]) => `${name}: ${url}`));
  }
  if (sections.sources) {
    section("Research sources");
    list("Sources", profile.sources.map((source) => `${source.name} - ${source.url ?? "URL not recorded"}${source.evidence.map((item) => `; supports: ${item.information_supported ?? "claim not recorded"}`).join("")}`));
  }
  if (sections.evidence || sections.verification_history) {
    section("Field evidence and verification");
    if (sections.evidence) list("Field evidence", profile.field_evidence.map((item) => `${item.field_name}: ${item.field_value ?? "Not recorded"} (${item.verification_status})`));
    if (sections.verification_history) list("Verification history", profile.verification_history.map((item) => `${item.status} - ${item.created_at}${item.notes ? `: ${item.notes}` : ""}`));
  }
  list("Missing information", profile.documentation.missing_fields);
  field("Research limitations", profile.research_limitations);
  field("Last updated", profile.updated_at);
  pdf.end();
  return output;
}

export function createCompleteDatasetZip(
  profiles: ExportProfile[],
  sections: ExportSections,
  includePdfs: boolean,
) {
  async function* locationRows() {
    if (!sections.locations) return;
    for (const profile of profiles) {
      for (const location of Object.values(profile.locations).flat()) {
        yield { company_id: profile.id, company_name: profile.display_name, ...location };
      }
    }
  }
  async function* classificationRows() {
    if (!sections.classifications) return;
    for (const profile of profiles) {
      for (const item of profile.classifications) {
        yield {
          company_id: profile.id,
          company_name: profile.display_name,
          industry_id: item.industry.id,
          industry_name: item.industry.name,
          subcategory_id: item.subcategory.id,
          subcategory_name: item.subcategory.name,
          role: item.role,
          evidence_source_id: item.evidence_source_id,
        };
      }
    }
  }
  async function* sourceRows() {
    if (!sections.sources) return;
    for (const profile of profiles) {
      for (const source of profile.sources) {
        for (const evidence of source.evidence) {
          yield {
            company_id: profile.id,
            company_name: profile.display_name,
            source_id: source.id,
            source_name: source.name,
            source_type: source.source_type,
            source_url: source.url,
            publisher: source.publisher,
            information_supported: evidence.information_supported,
            source_quality: evidence.source_quality,
            access_status: evidence.access_status,
            accessed_at: evidence.accessed_at,
          };
        }
      }
    }
  }
  const generatedAt = new Date().toISOString();
  const summary = [
    "Project Atlas authorized company dataset export",
    `Generated at: ${generatedAt}`,
    `Company records: ${profiles.length}`,
    `Included sections: ${Object.entries(sections).filter(([, included]) => included).map(([name]) => name).join(", ")}`,
    `Individual PDF reports: ${includePdfs ? "included" : "not selected"}`,
    "This archive contains only company research data authorized for the administrator. It excludes credentials and authentication material.",
  ].join("\n");
  const entries: ZipEntry[] = [
    { name: "companies.csv", chunks: stringChunks((async function* () { yield* csvLines(profiles, columnKeys, (profile) => exportRow(profile, sections)); })()) },
    { name: "companies.xlsx", chunks: streamChunks(createCompaniesXlsx(profiles, sections)) },
    { name: "companies.json", chunks: streamChunks(createCompaniesJson(profiles, sections)) },
    { name: "locations.csv", chunks: csvSidecar(["company_id", "company_name", "id", "location_type", "is_primary_headquarters", "location_name", "address_line_1", "address_line_2", "locality", "region", "postal_code", "country_code"], locationRows()) },
    { name: "classifications.csv", chunks: csvSidecar(["company_id", "company_name", "industry_id", "industry_name", "subcategory_id", "subcategory_name", "role", "evidence_source_id"], classificationRows()) },
    { name: "sources.csv", chunks: csvSidecar(["company_id", "company_name", "source_id", "source_name", "source_type", "source_url", "publisher", "information_supported", "source_quality", "access_status", "accessed_at"], sourceRows()) },
    { name: "export-summary.txt", chunks: textChunks(summary) },
  ];
  if (includePdfs) {
    for (const profile of profiles) {
      entries.push({
        name: `company-reports/${profile.id}-${safeFilePart(profile.display_name)}.pdf`,
        chunks: streamChunks(createCompanyPdf(profile, sections)),
      });
    }
  }
  return createZipStream(entries);
}

export function safeFilePart(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "company";
}

async function* streamChunks(stream: Readable) {
  for await (const chunk of stream) yield typeof chunk === "string" ? strToU8(chunk) : new Uint8Array(chunk);
}

export function exportFileName(prefix: string, extension: string, date = new Date()) {
  return `${safeFilePart(prefix)}-${dateStamp(date)}.${extension}`;
}

