import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** One parsed CSV record with the physical line on which it starts (header is line 1). */
export interface CsvRecord {
  line: number;
  values: Record<string, string>;
}

export interface CsvFile {
  headers: string[];
  records: CsvRecord[];
}

/** RFC 4180 parser: quoted fields, doubled quotes, and newlines inside quotes. */
export function parseCsv(text: string): CsvFile {
  const rows: { line: number; fields: string[] }[] = [];
  let fields: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;
  const input = text.startsWith("\uFEFF") ? text.slice(1) : text;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (char === "\n") line += 1;
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      fields.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      fields.push(field);
      rows.push({ line: recordLine, fields });
      fields = [];
      field = "";
      line += 1;
      recordLine = line;
    } else {
      field += char;
    }
  }
  if (inQuotes) throw new Error(`Unterminated quoted field starting on line ${recordLine}`);
  if (field !== "" || fields.length > 0) {
    fields.push(field);
    rows.push({ line: recordLine, fields });
  }

  const [header, ...body] = rows;
  if (!header) throw new Error("CSV file is empty");
  const headers = header.fields;
  const records = body.map(({ line: recordStart, fields: values }) => {
    if (values.length !== headers.length) {
      throw new Error(`Line ${recordStart}: expected ${headers.length} fields, found ${values.length}`);
    }
    return {
      line: recordStart,
      values: Object.fromEntries(headers.map((name, column) => [name, values[column] ?? ""])),
    };
  });
  return { headers, records };
}

const URL_NAMESPACE = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";

/** RFC 4122 version-5 UUID, identical to Python's uuid.uuid5. */
export function uuidV5(name: string, namespace = URL_NAMESPACE): string {
  const hash = createHash("sha1")
    .update(Buffer.from(namespace.replace(/-/g, ""), "hex"))
    .update(name, "utf8")
    .digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Research verification labels -> database statuses (migration 003). */
export const RESEARCH_STATUS_TO_DATABASE: Readonly<Record<string, string>> = {
  VERIFIED: "verified",
  PARTIALLY_VERIFIED: "partially_verified",
  UNVERIFIED: "unverified",
  REJECTED: "rejected",
};

export type Value = string | null;

export interface ImportRow {
  file: string;
  line: number;
  values: Record<string, Value>;
}

/**
 * How one export maps to one table. `columns` lists database columns with an optional
 * SQL type for parameter casts; `verify` lists the SQL expression that renders each column
 * back in its CSV form, so imported rows can be compared with the exports exactly.
 */
export interface TableSpec {
  table: string;
  files: string[];
  key: string[];
  columns: Record<string, string>;
  rows: ImportRow[];
  verify?: Record<string, string>;
}

export interface ImportConflict {
  table: string;
  file: string;
  line: number;
  recordKey: string;
  columns: string[];
}

export class ImportConflictError extends Error {
  constructor(conflicts: ImportConflict[]) {
    const details = conflicts.slice(0, 20).map(
      (conflict) =>
        `  ${conflict.file}:${conflict.line} ${conflict.table} key ${conflict.recordKey}: ${conflict.columns.join(", ")}`,
    );
    const remaining = conflicts.length - details.length;
    super([
      `Import refused: ${conflicts.length} existing row(s) differ from the CSV exports.`,
      ...details,
      ...(remaining > 0 ? [`  ...and ${remaining} additional conflicting row(s)`] : []),
      "Review the differences first. Use --allow-overwrite only when replacing PostgreSQL values is intentional.",
    ].join("\n"));
  }
}

export function assertImportConflictsAllowed(conflicts: ImportConflict[], allowOverwrite: boolean): void {
  if (conflicts.length > 0 && !allowOverwrite) throw new ImportConflictError(conflicts);
}

export const RESEARCH_FILES = {
  industries: "industries/industries.csv",
  subcategories: "industries/subcategories.csv",
  companies: "companies/companies.csv",
  classifications: "companies/company_classifications.csv",
  legacySubcategories: "companies/company_subcategories.csv",
  profiles: "companies/company_research_profiles.csv",
  businessTypes: "companies/company_business_types.csv",
  locations: "companies/company_locations.csv",
  offerings: "companies/company_offerings.csv",
  contacts: "companies/company_contacts.csv",
  sources: "sources/research_sources.csv",
  sourceEvidence: "sources/company_source_evidence.csv",
  fieldEvidence: "sources/company_field_evidence.csv",
  verifications: "verification/verification_history.csv",
} as const;

type FileKey = keyof typeof RESEARCH_FILES;

const REQUIRED_HEADERS: Record<FileKey, string[]> = {
  industries: ["id", "name", "slug", "description"],
  subcategories: ["id", "industry_id", "name", "slug", "description"],
  companies: ["id", "legal_name", "display_name", "registration_number", "registration_country_code", "website", "description", "verification_status", "identity_status", "identity_basis", "identity_checked_at"],
  classifications: ["company_id", "industry_id", "subcategory_id", "classification_role", "evidence_source_id"],
  legacySubcategories: ["company_id", "industry_id", "subcategory_id"],
  profiles: ["company_id", "founded_year", "founded_year_basis", "employee_range", "employee_range_basis", "employee_count_as_stated", "official_linkedin_url", "official_logo_url", "official_logo_source_url", "public_contact_url", "research_verification_status", "limitations"],
  businessTypes: ["company_id", "business_type"],
  locations: ["id", "company_id", "location_name", "address_line_1", "address_line_2", "locality", "region", "postal_code", "country_code", "is_headquarters", "location_type"],
  offerings: ["id", "company_id", "name", "description", "offering_type"],
  contacts: ["id", "company_id", "location_id", "contact_type", "value", "label"],
  sources: ["id", "name", "source_type", "url", "publisher", "published_at", "accessed_at", "notes"],
  sourceEvidence: ["company_id", "source_id", "information_supported", "evidence_notes", "source_quality", "access_status", "accessed_at", "platform"],
  fieldEvidence: ["id", "company_id", "field_name", "field_value", "source_id", "location_id", "product_service_id", "contact_id", "basis", "evidence_notes", "verification_status", "accessed_at"],
  verifications: ["id", "company_id", "source_id", "reviewed_by", "status", "notes", "verified_at"],
};
const OPTIONAL_HEADERS: Partial<Record<FileKey, string[]>> = {
  fieldEvidence: ["reviewed_by", "verified_at"],
};

export class ExportError extends Error {}

export async function loadResearchExports(researchRoot: string): Promise<Record<FileKey, CsvFile>> {
  const entries = await Promise.all(
    (Object.keys(RESEARCH_FILES) as FileKey[]).map(async (key) => {
      const file = RESEARCH_FILES[key];
      let parsed: CsvFile;
      try {
        parsed = parseCsv(await readFile(path.join(researchRoot, file), "utf8"));
      } catch (error) {
        throw new ExportError(`${file}: ${(error as Error).message}`);
      }
      const missing = REQUIRED_HEADERS[key].filter((header) => !parsed.headers.includes(header));
      if (missing.length) throw new ExportError(`${file}: missing column(s) ${missing.join(", ")}`);
      for (const header of OPTIONAL_HEADERS[key] ?? []) {
        if (!parsed.headers.includes(header)) parsed.headers.push(header);
      }
      return [key, parsed] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<FileKey, CsvFile>;
}

/** Empty CSV cells are NULLs. */
const nullable = (value: string | undefined): Value => (value === undefined || value === "" ? null : value);

function pick(file: string, record: CsvRecord, mapping: Record<string, string | ((values: Record<string, string>) => Value)>): ImportRow {
  const values: Record<string, Value> = {};
  for (const [column, source] of Object.entries(mapping)) {
    values[column] = typeof source === "function" ? source(record.values) : nullable(record.values[source]);
  }
  return { file, line: record.line, values };
}

const DATE_ONLY = "to_char(%s AT TIME ZONE 'UTC', 'YYYY-MM-DD')";
const dateOnly = (column: string) => DATE_ONLY.replace("%s", column);

/**
 * Builds the ordered import plan (foreign-key dependency order) and checks cross-file rules
 * that the database cannot express: status mapping, platform consistency, classification parity.
 */
export function buildImportPlan(exports: Record<FileKey, CsvFile>): TableSpec[] {
  const problems: string[] = [];
  const f = RESEARCH_FILES;

  // Explicit verification-status mapping: companies.csv must agree with the research label.
  const researchStatus = new Map(
    exports.profiles.records.map((record) => [record.values.company_id!, record.values.research_verification_status!]),
  );
  for (const record of exports.companies.records) {
    const label = researchStatus.get(record.values.id!);
    const expected = label === undefined ? undefined : RESEARCH_STATUS_TO_DATABASE[label];
    if (expected === undefined) {
      problems.push(`${f.companies} line ${record.line}: company ${record.values.id} has no mappable research status (${label ?? "missing profile"})`);
    } else if (record.values.verification_status !== expected) {
      problems.push(`${f.companies} line ${record.line} field verification_status: '${record.values.verification_status}' does not match research status ${label} -> '${expected}'`);
    }
  }

  // research_sources.platform comes from company_source_evidence.csv and must be constant per source.
  const platformBySource = new Map<string, string>();
  for (const record of exports.sourceEvidence.records) {
    const sourceId = record.values.source_id ?? "";
    const platform = record.values.platform ?? "";
    const known = platformBySource.get(sourceId);
    if (known !== undefined && known !== platform) {
      problems.push(`${f.sourceEvidence} line ${record.line} field platform: '${platform}' conflicts with '${known}' for source ${sourceId}`);
    }
    platformBySource.set(sourceId, platform);
  }
  for (const record of exports.sources.records) {
    if (!platformBySource.has(record.values.id!)) {
      problems.push(`${f.sources} line ${record.line}: source ${record.values.id} has no evidence row, so its platform is unknown`);
    }
  }

  // company_classifications.csv supersedes company_subcategories.csv; both must list the same pairs.
  const pairs = (file: CsvFile) => file.records.map((r) => `${r.values.company_id}|${r.values.industry_id}|${r.values.subcategory_id}`).sort().join("\n");
  if (pairs(exports.classifications) !== pairs(exports.legacySubcategories)) {
    problems.push(`${f.classifications}: classification pairs differ from ${f.legacySubcategories}`);
  }

  if (problems.length) throw new ExportError(problems.join("\n"));

  const timestampCast = "timestamptz";
  return [
    {
      table: "industries",
      files: [f.industries],
      key: ["id"],
      columns: { id: "uuid", name: "text", slug: "text", description: "text" },
      rows: exports.industries.records.map((r) => pick(f.industries, r, { id: "id", name: "name", slug: "slug", description: "description" })),
    },
    {
      table: "subcategories",
      files: [f.subcategories],
      key: ["id"],
      columns: { id: "uuid", industry_id: "uuid", name: "text", slug: "text", description: "text" },
      rows: exports.subcategories.records.map((r) =>
        pick(f.subcategories, r, { id: "id", industry_id: "industry_id", name: "name", slug: "slug", description: "description" }),
      ),
    },
    {
      table: "research_sources",
      files: [f.sources, f.sourceEvidence],
      key: ["id"],
      columns: { id: "uuid", name: "text", source_type: "text", url: "text", publisher: "text", published_at: timestampCast, accessed_at: timestampCast, notes: "text", platform: "text" },
      rows: exports.sources.records.map((r) =>
        pick(f.sources, r, {
          id: "id", name: "name", source_type: "source_type", url: "url", publisher: "publisher",
          published_at: "published_at", accessed_at: "accessed_at", notes: "notes",
          platform: (values) => platformBySource.get(values.id!) ?? null,
        }),
      ),
      verify: { published_at: dateOnly("published_at"), accessed_at: dateOnly("accessed_at") },
    },
    {
      table: "companies",
      files: [f.companies],
      key: ["id"],
      columns: { id: "uuid", legal_name: "text", display_name: "text", registration_number: "text", registration_country_code: "text", website: "text", description: "text", verification_status: "text", identity_status: "text", identity_basis: "text", identity_checked_at: "date" },
      rows: exports.companies.records.map((r) =>
        pick(f.companies, r, {
          id: "id", legal_name: "legal_name", display_name: "display_name", registration_number: "registration_number",
          registration_country_code: "registration_country_code", website: "website", description: "description", verification_status: "verification_status",
          identity_status: "identity_status", identity_basis: "identity_basis", identity_checked_at: "identity_checked_at",
        }),
      ),
    },
    {
      table: "company_subcategories",
      files: [f.classifications],
      key: ["company_id", "subcategory_id"],
      columns: { company_id: "uuid", industry_id: "uuid", subcategory_id: "uuid", classification_role: "text", evidence_source_id: "uuid" },
      rows: exports.classifications.records.map((r) =>
        pick(f.classifications, r, { company_id: "company_id", industry_id: "industry_id", subcategory_id: "subcategory_id", classification_role: "classification_role", evidence_source_id: "evidence_source_id" }),
      ),
    },
    {
      table: "company_profiles",
      files: [f.profiles],
      key: ["company_id"],
      columns: {
        company_id: "uuid", founded_year: "smallint", founded_year_basis: "text", employee_range: "text", employee_range_basis: "text",
        employee_count_as_stated: "text", official_linkedin_url: "text", official_logo_url: "text", official_logo_source_url: "text",
        public_contact_url: "text", limitations: "text",
      },
      rows: exports.profiles.records.map((r) =>
        pick(f.profiles, r, {
          company_id: "company_id", founded_year: "founded_year", founded_year_basis: "founded_year_basis", employee_range: "employee_range",
          employee_range_basis: "employee_range_basis", employee_count_as_stated: "employee_count_as_stated", official_linkedin_url: "official_linkedin_url",
          official_logo_url: "official_logo_url", official_logo_source_url: "official_logo_source_url", public_contact_url: "public_contact_url", limitations: "limitations",
        }),
      ),
    },
    {
      table: "company_business_types",
      files: [f.businessTypes],
      key: ["company_id", "business_type"],
      columns: { company_id: "uuid", business_type: "text" },
      rows: exports.businessTypes.records.map((r) => pick(f.businessTypes, r, { company_id: "company_id", business_type: "business_type" })),
    },
    {
      table: "company_locations",
      files: [f.locations],
      key: ["id"],
      columns: {
        id: "uuid", company_id: "uuid", location_name: "text", address_line_1: "text", address_line_2: "text", locality: "text",
        region: "text", postal_code: "text", country_code: "text", is_headquarters: "boolean", location_type: "text",
      },
      rows: exports.locations.records.map((r) =>
        pick(f.locations, r, {
          id: "id", company_id: "company_id", location_name: "location_name", address_line_1: "address_line_1", address_line_2: "address_line_2",
          locality: "locality", region: "region", postal_code: "postal_code", country_code: "country_code", is_headquarters: "is_headquarters", location_type: "location_type",
        }),
      ),
    },
    {
      table: "products_services",
      files: [f.offerings],
      key: ["id"],
      columns: { id: "uuid", company_id: "uuid", name: "text", description: "text", offering_type: "text" },
      rows: exports.offerings.records.map((r) =>
        pick(f.offerings, r, { id: "id", company_id: "company_id", name: "name", description: "description", offering_type: "offering_type" }),
      ),
    },
    {
      table: "company_contacts",
      files: [f.contacts],
      key: ["id"],
      columns: { id: "uuid", company_id: "uuid", location_id: "uuid", contact_type: "text", value: "text", label: "text" },
      rows: exports.contacts.records.map((r) =>
        pick(f.contacts, r, { id: "id", company_id: "company_id", location_id: "location_id", contact_type: "contact_type", value: "value", label: "label" }),
      ),
    },
    {
      table: "company_source_evidence",
      files: [f.sourceEvidence],
      key: ["id"],
      columns: {
        id: "uuid", company_id: "uuid", source_id: "uuid", information_supported: "text", evidence_notes: "text",
        source_quality: "text", access_status: "text", accessed_at: "date",
      },
      rows: exports.sourceEvidence.records.map((r) =>
        pick(f.sourceEvidence, r, {
          // The export has no id column; derive a deterministic one so re-imports update in place.
          id: (values) =>
            uuidV5(`project-atlas:source-evidence:${values.company_id}:${values.source_id}:${createHash("sha1").update(values.information_supported ?? "", "utf8").digest("hex")}`),
          company_id: "company_id", source_id: "source_id", information_supported: "information_supported", evidence_notes: "evidence_notes",
          source_quality: "source_quality", access_status: "access_status", accessed_at: "accessed_at",
        }),
      ),
    },
    {
      table: "company_field_evidence",
      files: [f.fieldEvidence],
      key: ["id"],
      columns: {
        id: "uuid", company_id: "uuid", field_name: "text", field_value: "text", source_id: "uuid", location_id: "uuid",
        product_service_id: "uuid", contact_id: "uuid", basis: "text", evidence_notes: "text", verification_status: "text",
        accessed_at: "date", reviewed_by: "uuid", verified_at: timestampCast,
      },
      rows: exports.fieldEvidence.records.map((r) =>
        pick(f.fieldEvidence, r, {
          id: "id", company_id: "company_id", field_name: "field_name", field_value: "field_value", source_id: "source_id", location_id: "location_id",
          product_service_id: "product_service_id", contact_id: "contact_id", basis: "basis", evidence_notes: "evidence_notes",
          verification_status: "verification_status", accessed_at: "accessed_at", reviewed_by: "reviewed_by", verified_at: "verified_at",
        }),
      ),
      verify: { verified_at: "to_char(verified_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')" },
    },
    {
      table: "company_verifications",
      files: [f.verifications],
      key: ["id"],
      columns: { id: "uuid", company_id: "uuid", source_id: "uuid", reviewed_by: "uuid", status: "text", notes: "text", verified_at: timestampCast },
      rows: exports.verifications.records.map((r) =>
        pick(f.verifications, r, { id: "id", company_id: "company_id", source_id: "source_id", reviewed_by: "reviewed_by", status: "status", notes: "notes", verified_at: "verified_at" }),
      ),
      verify: { verified_at: dateOnly("verified_at") },
    },
  ];
}

/** Parameterised upsert keyed on the table's primary key; re-running with the same exports is a no-op. */
export function upsertStatement(spec: TableSpec): string {
  const columns = Object.keys(spec.columns);
  const placeholders = columns.map((column, index) => `$${index + 1}::${spec.columns[column]}`);
  const updatable = columns.filter((column) => !spec.key.includes(column));
  const conflict = updatable.length
    ? `DO UPDATE SET ${updatable.map((column) => `${column} = EXCLUDED.${column}`).join(", ")}
       WHERE (${updatable.map((column) => `${spec.table}.${column}`).join(", ")}) IS DISTINCT FROM (${updatable.map((column) => `EXCLUDED.${column}`).join(", ")})`
    : "DO NOTHING";
  return `INSERT INTO ${spec.table} (${columns.join(", ")}) VALUES (${placeholders.join(", ")}) ON CONFLICT (${spec.key.join(", ")}) ${conflict}`;
}

/** SELECT that renders each imported column as its CSV text ('' for NULL). */
export function verifyStatement(spec: TableSpec): string {
  const expressions = Object.keys(spec.columns).map(
    (column) => `coalesce((${spec.verify?.[column] ?? column})::text, '') AS ${column}`,
  );
  return `SELECT ${expressions.join(", ")} FROM ${spec.table}`;
}

/**
 * Field evidence leaves `pending` only through an administrator review, which records the reviewer
 * (`PATCH /api/admin/companies/:id/field-evidence/:evidenceId`). The importer never writes `reviewed_by`,
 * so imported evidence with any other status is still reported; the database separately requires
 * `verified_at` for `verified` rows. Returns the violating rows.
 */
/** Companies archived in PostgreSQL, and the sources that belong to them. */
export interface ArchivedRecords {
  companies: ReadonlySet<string>;
  sources: ReadonlySet<string>;
}

/**
 * True when a row of `table` belongs to an archived company. Archived companies are exported to
 * research/archive/, not to the active exports, so these rows are neither compared nor imported.
 */
export function belongsToArchived(table: string, row: Record<string, unknown>, archived: ArchivedRecords): boolean {
  const value = (column: string) => (row[column] === null || row[column] === undefined ? "" : String(row[column]));
  if (table === "companies") return archived.companies.has(value("id"));
  if (table === "research_sources") return archived.sources.has(value("id"));
  return archived.companies.has(value("company_id"));
}

export const FIELD_EVIDENCE_REVIEW_CHECK = {
  name: "field evidence leaves 'pending' only through a recorded administrator review",
  sql: "SELECT id FROM company_field_evidence WHERE verification_status NOT IN ('pending', 'provenance_pending') AND reviewed_by IS NULL",
} as const;

export const rowKey = (spec: TableSpec, values: Record<string, Value>) => spec.key.map((column) => values[column] ?? "").join("|");

/** Returns existing rows whose imported key matches but whose imported values differ. */
export function findImportConflicts(
  spec: TableSpec,
  databaseRows: Array<Record<string, string>>,
): ImportConflict[] {
  const existingByKey = new Map(databaseRows.map((row) => [rowKey(spec, row), row]));
  return spec.rows.flatMap((row) => {
    const recordKey = rowKey(spec, row.values);
    const existing = existingByKey.get(recordKey);
    if (!existing) return [];
    const columns = Object.keys(spec.columns).filter(
      (column) => (row.values[column] ?? "") !== (existing[column] ?? ""),
    );
    return columns.length
      ? [{ table: spec.table, file: row.file, line: row.line, recordKey, columns }]
      : [];
  });
}
