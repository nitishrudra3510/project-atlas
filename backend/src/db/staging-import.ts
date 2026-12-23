import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { TLSSocket } from "node:tls";
import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";
import pg, { type Client as PgClient, type DatabaseError } from "pg";
import {
  buildImportPlan,
  loadResearchExports,
  rowKey,
  type ImportRow,
  type TableSpec,
  type Value,
} from "./research-import.js";

const { Client } = pg;
const BATCH_SIZE = 100;
const EXPECTED_DATABASE = "neondb";
const EXPECTED_ROLE = "neondb_owner";
const EXPECTED_NEON_ENDPOINT = "ep-lucky-hall-bookhsq4.c-11.us-east-2.aws.neon.tech";
const REPOSITORY_ROOT = new URL("../../../", import.meta.url);
const ENV_FILE = fileURLToPath(new URL(".env.staging.local", REPOSITORY_ROOT));
const RESEARCH_ROOT = fileURLToPath(new URL("research/", REPOSITORY_ROOT));
const MIGRATIONS_ROOT = fileURLToPath(new URL("database/migrations/", REPOSITORY_ROOT));
const REPORT_FILE = fileURLToPath(new URL("research/reports/staging-import-report.json", REPOSITORY_ROOT));
const PROVENANCE_MIGRATION = "016_field_evidence_provenance_exceptions.sql";
const PROTECTED_DATABASE = "project_atlas_1000_verify";

const APPROVED_PROVENANCE_EXCEPTIONS = new Map<string, {
  line: number;
  company_id: string;
  field_name: string;
  source_id: string;
  content_sha256: string;
  product_service_id?: string;
  contact_id?: string;
  location_id?: string;
}>([
  ["09512390-c69d-494c-ae88-e8cb0cb0706e", {
    line: 8884,
    company_id: "2f48bd69-e493-46e8-9fe3-7780b98875cf",
    field_name: "product_service",
    source_id: "f8f012c7-7292-420d-9ef1-dd7e98950f04",
    content_sha256: "42176c7a07ea6ad98ceb30f8d1bd22a535c389aa962a909bb3ccd19dcc68f409",
    product_service_id: "c06c60fd-a2a8-48b8-85f7-82c81618be51",
  }],
  ["1cfa1313-587a-4818-9248-2cab275a3117", {
    line: 8885,
    company_id: "2f48bd69-e493-46e8-9fe3-7780b98875cf",
    field_name: "product_service",
    source_id: "f8f012c7-7292-420d-9ef1-dd7e98950f04",
    content_sha256: "a6e3724cef408bd456f22dadbda01de7b89eeda08c09f19e84ebdc5019351ad5",
    product_service_id: "6867df6e-2090-4ca9-ab94-c65fcefabc7c",
  }],
  ["fd463bb6-bf82-40ba-8176-269c476005ee", {
    line: 8886,
    company_id: "2f48bd69-e493-46e8-9fe3-7780b98875cf",
    field_name: "product_service",
    source_id: "f8f012c7-7292-420d-9ef1-dd7e98950f04",
    content_sha256: "9bc4def0533ea10c71ceec6538e4e94b7c51a7d92e28a6b0e0f01e3719ce2ba3",
    product_service_id: "e528f54c-808d-4af4-b5af-ff3031db62db",
  }],
  ["9e8da920-dc3e-4dcf-9bb3-4b0b24ee4fd6", {
    line: 8887,
    company_id: "2f48bd69-e493-46e8-9fe3-7780b98875cf",
    field_name: "public_contact_url",
    source_id: "0d7257e2-6d26-4256-b38e-d26a00a85a80",
    content_sha256: "f75fec20c0c00f9a8c8d97ab412d757e80e9fefb61a822d83d3afdd4d3482d21",
  }],
  ["a4804276-1a61-4413-b804-2f7b3b1d1398", {
    line: 8888,
    company_id: "2f48bd69-e493-46e8-9fe3-7780b98875cf",
    field_name: "public_email",
    source_id: "f8f012c7-7292-420d-9ef1-dd7e98950f04",
    content_sha256: "d75227e1ad7bffc143507e5888f7149b03e01088866e57dd3b5c4ed89c93ca37",
    contact_id: "928b16fa-c26c-4b86-a7ce-9eeeb1979fd2",
  }],
]);

const REQUIRED_COLUMNS: Record<string, string[]> = {
  industries: ["id", "name", "slug"],
  subcategories: ["id", "industry_id", "name", "slug"],
  research_sources: ["id", "name", "source_type"],
  companies: ["id", "display_name", "verification_status", "identity_status"],
  company_subcategories: ["company_id", "industry_id", "subcategory_id", "classification_role"],
  company_profiles: ["company_id"],
  company_business_types: ["company_id", "business_type"],
  company_locations: ["id", "company_id", "country_code", "is_headquarters", "location_type"],
  products_services: ["id", "company_id", "name", "offering_type"],
  company_contacts: ["id", "company_id", "contact_type", "value", "label"],
  company_source_evidence: ["id", "company_id", "source_id", "information_supported", "source_quality", "access_status"],
  company_field_evidence: ["id", "company_id", "field_name", "source_id", "basis", "verification_status"],
  company_field_evidence_provenance_exceptions: [
    "evidence_id", "exception_code", "original_verification_status", "source_file", "source_line",
    "original_record", "resolution_status",
  ],
  company_verifications: ["id", "company_id", "status"],
};

const COUNT_TABLES = [
  "industries",
  "subcategories",
  "research_sources",
  "companies",
  "company_subcategories",
  "company_profiles",
  "company_business_types",
  "company_locations",
  "products_services",
  "company_contacts",
  "company_source_evidence",
  "company_field_evidence",
  "company_field_evidence_provenance_exceptions",
  "company_verifications",
  "admin_users",
  "admin_company_drafts",
  "admin_company_imports",
  "admin_company_import_rows",
] as const;

export interface StagingTarget {
  connectionString: string;
  hostname: string;
  database: string;
}

export type ImportReadinessStatus =
  | "unverified"
  | "migration_016_required"
  | "provenance_exception_table_missing"
  | "schema_mismatch"
  | "ready";

export interface ImportReadiness {
  status: ImportReadinessStatus;
  can_apply: boolean;
  message: string | null;
}

export function determineImportReadiness(
  provenanceMigrationApplied: boolean,
  exceptionTableExists: boolean,
  pendingExceptionRecords: number,
): ImportReadiness {
  if (!provenanceMigrationApplied) {
    const tableMessage = exceptionTableExists
      ? "The exception table exists, but migration 016 is not recorded as applied."
      : `${pendingExceptionRecords} provenance exception records are awaiting their dedicated table; they are not stored.`;
    return {
      status: "migration_016_required",
      can_apply: false,
      message: `Migration 016 is not applied and is required before import. ${tableMessage}`,
    };
  }
  if (!exceptionTableExists) {
    return {
      status: "provenance_exception_table_missing",
      can_apply: false,
      message: "Migration 016 is recorded, but its required provenance exception table is missing.",
    };
  }
  return {
    status: "ready",
    can_apply: true,
    message: null,
  };
}

export function transactionStartStatement(mode: "plan" | "apply"): string {
  return mode === "apply" ? "BEGIN ISOLATION LEVEL SERIALIZABLE" : "BEGIN READ ONLY";
}

export interface SourceIssue {
  rule: string;
  file: string;
  line: number;
}

export interface SourceAssessment {
  missingRequiredCells: number;
  duplicatePrimaryKeyRows: number;
  duplicateConstraints: SourceIssue[];
  issues: SourceIssue[];
  provenanceExceptions: Array<{ evidenceId: string; file: string; line: number; fieldName: string }>;
}

export interface ExistingAssessment {
  table: string;
  sourceRows: number;
  existingRows: number;
  identicalRows: number;
  identicalKeys: Set<string>;
  conflictingRows: Array<{ row: ImportRow; columns: string[] }>;
}

class SafeStagingError extends Error {}

export interface ClientTlsState {
  encrypted: boolean;
  authorized: boolean;
  authorizationError: Error | string | null;
  servername: string | false | null | undefined;
}

export function verifyClientTlsState(state: ClientTlsState, expectedHostname: string): void {
  if (!state.encrypted) {
    throw new SafeStagingError("Refusing operation: the PostgreSQL client connection is not encrypted.");
  }
  if (!state.authorized || state.authorizationError !== null) {
    throw new SafeStagingError("Refusing operation: the PostgreSQL server certificate was not authorized.");
  }
  if (typeof state.servername !== "string" ||
      state.servername.toLowerCase() !== expectedHostname.toLowerCase()) {
    throw new SafeStagingError("Refusing operation: PostgreSQL TLS did not use the expected Neon hostname.");
  }
}

function assertClientTls(client: PgClient, target: StagingTarget): void {
  const stream = client.connection.stream;
  if (!(stream instanceof TLSSocket)) {
    throw new SafeStagingError("Refusing operation: the PostgreSQL client connection is not a TLS socket.");
  }
  verifyClientTlsState({
    encrypted: stream.encrypted,
    authorized: stream.authorized,
    authorizationError: stream.authorizationError,
    servername: stream.servername,
  }, target.hostname);
}

export function parseStagingTarget(env: Record<string, string | undefined>): StagingTarget {
  if (env.DATABASE_SSL !== "true") {
    throw new SafeStagingError("Refusing staging import: DATABASE_SSL must be true.");
  }
  if (!env.DATABASE_URL) {
    throw new SafeStagingError("Refusing staging import: DATABASE_URL is missing from .env.staging.local.");
  }

  let url: URL;
  try {
    url = new URL(env.DATABASE_URL);
  } catch {
    throw new SafeStagingError("Refusing staging import: DATABASE_URL is invalid.");
  }
  const hostname = url.hostname.toLowerCase();
  const projectHostname = hostname.replace("-pooler.c-11.", ".c-11.");
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new SafeStagingError("Refusing staging import: DATABASE_URL must use PostgreSQL.");
  }
  if (!hostname.endsWith(".neon.tech") || projectHostname !== EXPECTED_NEON_ENDPOINT ||
      ["localhost", "127.0.0.1", "::1"].includes(hostname)) {
    throw new SafeStagingError("Refusing staging import: DATABASE_URL host must belong to the verified Project Atlas staging Neon project.");
  }
  if (database !== EXPECTED_DATABASE) {
    throw new SafeStagingError(`Refusing staging import: DATABASE_URL must target database '${EXPECTED_DATABASE}'.`);
  }
  if (decodeURIComponent(url.username) !== EXPECTED_ROLE) {
    throw new SafeStagingError(`Refusing staging import: DATABASE_URL must use the staging role '${EXPECTED_ROLE}'.`);
  }

  for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey", "sslpassword", "uselibpqcompat"]) {
    url.searchParams.delete(key);
  }
  return { connectionString: url.toString(), hostname, database };
}

function rowDuplicates(spec: TableSpec): SourceIssue[] {
  const firstByKey = new Set<string>();
  const duplicates: SourceIssue[] = [];
  for (const row of spec.rows) {
    const key = rowKey(spec, row.values);
    if (firstByKey.has(key)) {
      duplicates.push({ rule: `${spec.table} primary key`, file: row.file, line: row.line });
    } else {
      firstByKey.add(key);
    }
  }
  return duplicates;
}

function uniqueConstraintDuplicates(
  spec: TableSpec,
  rule: string,
  keyFor: (row: ImportRow) => string | null,
): SourceIssue[] {
  const firstByKey = new Set<string>();
  const duplicates: SourceIssue[] = [];
  for (const row of spec.rows) {
    const key = keyFor(row);
    if (key === null) continue;
    if (firstByKey.has(key)) {
      duplicates.push({ rule, file: row.file, line: row.line });
    } else {
      firstByKey.add(key);
    }
  }
  return duplicates;
}

function normalizedUrlHost(value: Value | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function canonicalTimestamp(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/i.exec(value);
  if (!match) return null;
  const epoch = Date.parse(`${match[1]}${match[3]}`);
  const fraction = match[2] ?? "";
  if (!Number.isFinite(epoch) || fraction.length > 6 && /[1-9]/.test(fraction.slice(6))) return null;
  const utcSecond = new Date(epoch).toISOString().slice(0, 19);
  return `${utcSecond}.${fraction.slice(0, 6).padEnd(6, "0")}Z`;
}

export function assessSourcePlan(plan: TableSpec[]): SourceAssessment {
  let missingRequiredCells = 0;
  let duplicatePrimaryKeyRows = 0;
  const duplicateConstraints: SourceIssue[] = [];
  const issues: SourceIssue[] = [];
  const provenanceExceptions: SourceAssessment["provenanceExceptions"] = [];
  const byTable = new Map(plan.map((spec) => [spec.table, spec]));

  for (const spec of plan) {
    for (const row of spec.rows) {
      for (const column of REQUIRED_COLUMNS[spec.table] ?? []) {
        if (row.values[column] === null || row.values[column] === "") {
          missingRequiredCells += 1;
          issues.push({ rule: `${spec.table}.${column} is required`, file: row.file, line: row.line });
        }
      }
      if (spec.table === "companies" && row.values.identity_status !== "unverified") {
        for (const column of ["identity_basis", "identity_checked_at"]) {
          if (row.values[column] === null || row.values[column] === "") {
            missingRequiredCells += 1;
            issues.push({ rule: `companies.${column} required for identity conclusion`, file: row.file, line: row.line });
          }
        }
      }
      if (spec.table === "company_profiles") {
        if (row.values.founded_year && !row.values.founded_year_basis) {
          missingRequiredCells += 1;
          issues.push({ rule: "company_profiles.founded_year_basis required", file: row.file, line: row.line });
        }
        if (row.values.employee_range && (!row.values.employee_range_basis || !row.values.employee_count_as_stated)) {
          missingRequiredCells += 1;
          issues.push({ rule: "company_profiles employee range requires basis and stated count", file: row.file, line: row.line });
        }
        if (row.values.official_logo_url && !row.values.official_logo_source_url) {
          missingRequiredCells += 1;
          issues.push({ rule: "company_profiles.official_logo_source_url required", file: row.file, line: row.line });
        }
      }
      if (spec.table === "company_field_evidence") {
        const status = row.values.verification_status;
        if (!["pending", "unverified", "partially_verified", "verified", "rejected"].includes(status ?? "")) {
          issues.push({ rule: "field evidence has an unsupported source verification status", file: row.file, line: row.line });
        } else if (status !== "pending") {
          const exception = APPROVED_PROVENANCE_EXCEPTIONS.get(row.values.id ?? "");
          const exceptionMatches = exception !== undefined &&
            row.line === exception.line &&
            row.values.company_id === exception.company_id &&
            row.values.field_name === exception.field_name &&
            row.values.source_id === exception.source_id &&
            row.values.product_service_id === (exception.product_service_id ?? null) &&
            row.values.contact_id === (exception.contact_id ?? null) &&
            row.values.location_id === (exception.location_id ?? null) &&
            createHash("sha256").update(JSON.stringify(row.values)).digest("hex") === exception.content_sha256;
          const missingReviewer = !row.values.reviewed_by;
          const missingVerifiedAt = status === "verified" && !row.values.verified_at;
          const missingProvenance = missingReviewer || missingVerifiedAt;
          if (row.values.verified_at && !canonicalTimestamp(row.values.verified_at)) {
            issues.push({ rule: "field evidence verified_at must be an ISO-8601 timestamp with timezone and at most microsecond precision", file: row.file, line: row.line });
          }

          if (exception && missingProvenance && !exceptionMatches) {
            issues.push({ rule: "approved provenance exception identifier does not match its canonical source row", file: row.file, line: row.line });
          } else if (exceptionMatches && status === "verified" && missingReviewer && missingVerifiedAt) {
            provenanceExceptions.push({
              evidenceId: row.values.id!,
              file: row.file,
              line: row.line,
              fieldName: row.values.field_name!,
            });
          } else if (missingReviewer || missingVerifiedAt) {
            missingRequiredCells += Number(missingReviewer) + Number(missingVerifiedAt);
            issues.push({
              rule: "field evidence review status lacks required reviewer and/or verified_at audit data",
              file: row.file,
              line: row.line,
            });
          }
        }
      }
    }
    duplicatePrimaryKeyRows += rowDuplicates(spec).length;
  }

  const spec = (table: string) => {
    const found = byTable.get(table);
    if (!found) throw new SafeStagingError(`Source plan is missing required table '${table}'.`);
    return found;
  };
  duplicateConstraints.push(
    ...uniqueConstraintDuplicates(spec("companies"), "companies normalized name and country", (row) =>
      `${(row.values.display_name ?? "").trim().toLowerCase()}|${row.values.registration_country_code ?? ""}`),
    ...uniqueConstraintDuplicates(spec("companies"), "companies registration number and country", (row) =>
      row.values.registration_number && row.values.registration_country_code
        ? `${row.values.registration_country_code}|${row.values.registration_number}`
        : null),
    ...uniqueConstraintDuplicates(spec("companies"), "companies website host", (row) => normalizedUrlHost(row.values.website)),
    ...uniqueConstraintDuplicates(spec("industries"), "industries slug", (row) => row.values.slug ?? null),
    ...uniqueConstraintDuplicates(spec("subcategories"), "subcategories industry and slug", (row) =>
      `${row.values.industry_id}|${row.values.slug}`),
    ...uniqueConstraintDuplicates(spec("research_sources"), "research_sources URL", (row) => row.values.url ?? null),
    ...uniqueConstraintDuplicates(spec("company_subcategories"), "company primary classification", (row) =>
      row.values.classification_role === "primary" ? row.values.company_id ?? null : null),
    ...uniqueConstraintDuplicates(spec("company_locations"), "company primary headquarters", (row) =>
      row.values.is_headquarters === "true" ? row.values.company_id ?? null : null),
    ...uniqueConstraintDuplicates(spec("products_services"), "products_services company, name and type", (row) =>
      `${row.values.company_id}|${(row.values.name ?? "").trim().toLowerCase()}|${row.values.offering_type}`),
    ...uniqueConstraintDuplicates(spec("company_contacts"), "company_contacts company, type and value", (row) =>
      `${row.values.company_id}|${row.values.contact_type}|${(row.values.value ?? "").toLowerCase()}`),
    ...uniqueConstraintDuplicates(spec("company_source_evidence"), "company_source_evidence claim", (row) =>
      `${row.values.company_id}|${row.values.source_id}|${row.values.information_supported}`),
    ...uniqueConstraintDuplicates(spec("company_field_evidence"), "company_field_evidence claim and reference", (row) =>
      [row.values.company_id, row.values.field_name, row.values.source_id, row.values.location_id,
        row.values.product_service_id, row.values.contact_id].join("|")),
  );

  const companies = new Set(spec("companies").rows.map((row) => row.values.id ?? ""));
  const sources = new Set(spec("research_sources").rows.map((row) => row.values.id ?? ""));
  const industries = new Set(spec("industries").rows.map((row) => row.values.id ?? ""));
  const profiles = new Set(spec("company_profiles").rows.map((row) => row.values.company_id ?? ""));
  const locations = new Map(spec("company_locations").rows.map((row) => [row.values.id ?? "", row.values.company_id ?? null]));
  const offerings = new Map(spec("products_services").rows.map((row) => [row.values.id ?? "", row.values.company_id ?? null]));
  const contacts = new Map(spec("company_contacts").rows.map((row) => [row.values.id ?? "", row.values.company_id ?? null]));
  const subcategories = new Map(spec("subcategories").rows.map((row) => [row.values.id ?? "", row.values.industry_id ?? null]));
  const sourcePairs = new Set(spec("company_source_evidence").rows.map((row) =>
    `${row.values.company_id}|${row.values.source_id}`));
  const sourceCompanies = new Map<string, Set<string>>();
  for (const row of spec("company_source_evidence").rows) {
    const sourceId = row.values.source_id ?? "";
    const companyId = row.values.company_id ?? "";
    const companyIds = sourceCompanies.get(sourceId) ?? new Set<string>();
    companyIds.add(companyId);
    sourceCompanies.set(sourceId, companyIds);
  }
  const fieldEvidence = spec("company_field_evidence").rows;
  const locationEvidence = new Set(fieldEvidence.filter((row) => row.values.location_id)
    .map((row) => `${row.values.company_id}|${row.values.location_id}`));
  const offeringEvidence = new Set(fieldEvidence.filter((row) => row.values.product_service_id)
    .map((row) => `${row.values.company_id}|${row.values.product_service_id}`));
  const contactEvidence = new Set(fieldEvidence.filter((row) => row.values.contact_id)
    .map((row) => `${row.values.company_id}|${row.values.contact_id}`));
  const verifiedHistory = new Set(spec("company_verifications").rows
    .filter((row) => row.values.status === "verified")
    .map((row) => row.values.company_id));
  const accessedSourcePairs = new Set(spec("company_source_evidence").rows
    .filter((row) => row.values.access_status === "accessed")
    .map((row) => `${row.values.company_id}|${row.values.source_id}`));
  const issue = (row: ImportRow, rule: string) => issues.push({ rule, file: row.file, line: row.line });

  for (const [sourceId, companyIds] of sourceCompanies) {
    if (companyIds.size !== 1) {
      const row = spec("company_source_evidence").rows.find((entry) => entry.values.source_id === sourceId)!;
      issue(row, "research source must be linked to exactly one company");
    }
  }
  for (const row of spec("subcategories").rows) {
    if (!industries.has(row.values.industry_id ?? "")) issue(row, "subcategory industry reference is missing");
  }
  for (const row of spec("companies").rows) {
    if (!profiles.has(row.values.id ?? "")) issue(row, "company profile is missing");
    if (row.values.identity_status === "rejected") issue(row, "rejected company identity cannot be imported");
    if (row.values.verification_status === "verified" && !verifiedHistory.has(row.values.id)) {
      issue(row, "verified company has no verified review history");
    }
    if (row.values.identity_status === "verified" && !spec("company_source_evidence").rows.some((evidence) =>
      evidence.values.company_id === row.values.id && evidence.values.access_status === "accessed")) {
      issue(row, "verified identity has no accessed source evidence");
    }
  }
  for (const row of spec("company_subcategories").rows) {
    if (!companies.has(row.values.company_id ?? "") || subcategories.get(row.values.subcategory_id ?? "") !== row.values.industry_id) {
      issue(row, "classification company or taxonomy reference is missing");
    }
    if (row.values.evidence_source_id && !sources.has(row.values.evidence_source_id)) {
      issue(row, "classification evidence source is missing");
    }
    if (row.values.evidence_source_id && !sourcePairs.has(`${row.values.company_id}|${row.values.evidence_source_id}`)) {
      issue(row, "classification evidence source is not linked to the same company");
    }
  }
  for (const table of ["company_profiles", "company_business_types", "company_locations", "products_services", "company_contacts", "company_source_evidence", "company_field_evidence", "company_verifications"]) {
    for (const row of spec(table).rows) {
      if (!companies.has(row.values.company_id ?? "")) issue(row, `${table} company reference is missing`);
    }
  }
  const sourcesWithEvidence = new Set(spec("company_source_evidence").rows.map((row) => row.values.source_id));
  for (const row of spec("research_sources").rows) {
    if (!sourcesWithEvidence.has(row.values.id ?? "")) issue(row, "research source has no company evidence link");
  }
  const primaryClassificationCounts = new Map<string, number>();
  for (const row of spec("company_subcategories").rows) {
    if (row.values.classification_role === "primary" && row.values.company_id) {
      primaryClassificationCounts.set(row.values.company_id, (primaryClassificationCounts.get(row.values.company_id) ?? 0) + 1);
    }
  }
  for (const row of spec("companies").rows) {
    if (primaryClassificationCounts.get(row.values.id ?? "") !== 1) {
      issue(row, "company must have exactly one primary classification");
    }
  }
  for (const row of spec("company_contacts").rows) {
    if (row.values.location_id && locations.get(row.values.location_id) !== row.values.company_id) {
      issue(row, "contact location must belong to its company");
    }
    if (!contactEvidence.has(`${row.values.company_id}|${row.values.id}`)) {
      issue(row, "contact has no field-level source evidence");
    }
  }
  for (const row of spec("company_locations").rows) {
    if (row.values.is_headquarters === "true" && row.values.location_type !== "headquarters") {
      issue(row, "primary headquarters must use headquarters location type");
    }
    if (row.values.location_type === "registered_office" && row.values.is_headquarters === "true") {
      issue(row, "registered office cannot be flagged as primary headquarters");
    }
    if (!locationEvidence.has(`${row.values.company_id}|${row.values.id}`)) {
      issue(row, "location has no field-level source evidence");
    }
  }
  for (const row of spec("products_services").rows) {
    if (!offeringEvidence.has(`${row.values.company_id}|${row.values.id}`)) {
      issue(row, "offering has no field-level source evidence");
    }
  }
  for (const row of fieldEvidence) {
    if (!sources.has(row.values.source_id ?? "")) issue(row, "field evidence source reference is missing");
    if (row.values.location_id && locations.get(row.values.location_id) !== row.values.company_id) {
      issue(row, "field evidence location must belong to its company");
    }
    if (row.values.product_service_id && offerings.get(row.values.product_service_id) !== row.values.company_id) {
      issue(row, "field evidence offering must belong to its company");
    }
    if (row.values.contact_id && contacts.get(row.values.contact_id) !== row.values.company_id) {
      issue(row, "field evidence contact must belong to its company");
    }
    if (!sourcePairs.has(`${row.values.company_id}|${row.values.source_id}`)) {
      issue(row, "field evidence source is not linked to the same company");
    }
  }
  for (const row of spec("company_verifications").rows) {
    if (!companies.has(row.values.company_id ?? "") || (row.values.source_id && !sources.has(row.values.source_id))) {
      issue(row, "verification company or source reference is missing");
    }
    if (row.values.source_id && !sourcePairs.has(`${row.values.company_id}|${row.values.source_id}`)) {
      issue(row, "verification source is not linked to the same company");
    }
    if (row.values.status === "verified" && !row.values.verified_at) {
      issue(row, "verified history row must have verified_at");
    }
  }

  const knownExceptions = new Set(provenanceExceptions.map((exception) => exception.evidenceId));
  for (const [evidenceId, expected] of APPROVED_PROVENANCE_EXCEPTIONS) {
    const row = spec("company_field_evidence").rows.find((entry) => entry.values.id === evidenceId);
    if (!row) {
      issues.push({
        rule: "approved provenance exception is missing from the canonical export",
        file: "sources/company_field_evidence.csv",
        line: expected.line,
      });
    } else if (!knownExceptions.has(evidenceId) &&
      (row.values.verification_status !== "verified" || !row.values.reviewed_by || !row.values.verified_at)) {
      issues.push({
        rule: "approved provenance exception changed without complete administrator review provenance",
        file: row.file,
        line: row.line,
      });
    }
  }

  return { missingRequiredCells, duplicatePrimaryKeyRows, duplicateConstraints, issues, provenanceExceptions };
}

export function addProvenanceExceptionRows(plan: TableSpec[], assessment: SourceAssessment): TableSpec[] {
  const fieldEvidence = plan.find((spec) => spec.table === "company_field_evidence");
  if (!fieldEvidence) throw new SafeStagingError("Source plan is missing company_field_evidence.");
  if (!assessment.provenanceExceptions.length) return plan;

  const exceptionsById = new Map(assessment.provenanceExceptions.map((exception) => [exception.evidenceId, exception]));
  const evidenceRows = fieldEvidence.rows.map((row) => {
    if (!exceptionsById.has(row.values.id ?? "")) return row;
    return {
      ...row,
      values: { ...row.values, verification_status: "provenance_pending" },
    };
  });
  const exceptionSpec: TableSpec = {
    table: "company_field_evidence_provenance_exceptions",
    files: [fieldEvidence.files[0]!],
    key: ["evidence_id"],
    columns: {
      evidence_id: "uuid",
      exception_code: "text",
      original_verification_status: "text",
      source_file: "text",
      source_line: "integer",
      original_record: "text",
      resolution_status: "text",
    },
    rows: assessment.provenanceExceptions.map((exception) => {
      const original = fieldEvidence.rows.find((row) => row.values.id === exception.evidenceId)!;
      return {
        file: exception.file,
        line: exception.line,
        values: {
          evidence_id: exception.evidenceId,
          exception_code: "verified_without_review_provenance",
          original_verification_status: original.values.verification_status ?? null,
          source_file: exception.file,
          source_line: String(exception.line),
          original_record: JSON.stringify(original.values),
          resolution_status: "pending",
        },
      };
    }),
  };
  const result = plan.map((spec) => spec === fieldEvidence ? { ...spec, rows: evidenceRows } : spec);
  const evidenceIndex = result.findIndex((spec) => spec.table === "company_field_evidence");
  result.splice(evidenceIndex + 1, 0, exceptionSpec);
  return result;
}

function assertPlanIsSafe(assessment: SourceAssessment): void {
  if (assessment.missingRequiredCells || assessment.duplicatePrimaryKeyRows || assessment.duplicateConstraints.length || assessment.issues.length) {
    console.error(`Source preflight rejected: missing required cells=${assessment.missingRequiredCells}; duplicate primary-key rows=${assessment.duplicatePrimaryKeyRows}; duplicate constraint rows=${assessment.duplicateConstraints.length}; other validation issues=${assessment.issues.length}.`);
    const blockedRows = new Set([...assessment.issues, ...assessment.duplicateConstraints]
      .map((issue) => `${issue.file}:${issue.line}`)).size;
    console.error(`Record disposition: imported=0; skipped=0; rejected=${blockedRows}; failed=0; remaining source rows not attempted because the import is atomic.`);
    throw new SafeStagingError("No database writes were attempted.");
  }
}

async function assertStagingIdentity(client: PgClient, target: StagingTarget): Promise<void> {
  assertClientTls(client, target);
  const configuredUrl = new URL(target.connectionString);
  const configuredDatabase = decodeURIComponent(configuredUrl.pathname.replace(/^\//, ""));
  if (!configuredUrl.hostname.toLowerCase().endsWith(".neon.tech") || configuredDatabase !== EXPECTED_DATABASE ||
      target.hostname !== configuredUrl.hostname.toLowerCase() || target.database !== EXPECTED_DATABASE) {
    throw new SafeStagingError("Refusing operation: configured target is not the expected Neon staging database.");
  }
  const { rows } = await client.query<{ database_name: string; role_name: string }>(`
    SELECT current_database() AS database_name,
           current_user AS role_name
  `);
  const identity = rows[0];
  if (identity?.database_name === PROTECTED_DATABASE) {
    throw new SafeStagingError("Refusing operation: connected database is the protected primary database.");
  }
  if (identity?.database_name !== EXPECTED_DATABASE) {
    throw new SafeStagingError("Refusing operation: current_database() is not neondb.");
  }
  if (identity.role_name !== EXPECTED_ROLE) {
    throw new SafeStagingError("Refusing operation: current_user is not the expected staging role.");
  }
}

async function requiredMigrationNames(): Promise<string[]> {
  const entries = await readdir(MIGRATIONS_ROOT, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && /^\d{3}_[a-z0-9_-]+\.sql$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

function validateMigrationHistory(
  rows: Array<{ name: string; count: number }>,
  expectedNames: string[],
): void {
  const applied = new Map(rows.map((row) => [row.name, row.count]));
  const missing = expectedNames.filter((name) => !applied.has(name));
  const repeated = rows.filter((row) => row.count !== 1);
  const unexpected = rows.filter((row) => !expectedNames.includes(row.name));
  if (missing.length || repeated.length || unexpected.length) {
    throw new SafeStagingError(`Refusing staging import: migration history mismatch (expected ${expectedNames.length} repository migrations, missing ${missing.length}, repeated ${repeated.length}, unexpected ${unexpected.length}).`);
  }
}

export function classifyReadOnlyPlanMigrationState(
  rows: Array<{ name: string; count: number }>,
  expected: string[],
): { hasProvenanceMigration: boolean; verifiedRange: "001-015" | "001-016" } {
  const base = expected.filter((name) => name !== PROVENANCE_MIGRATION);
  if (!expected.includes(PROVENANCE_MIGRATION) || base.length !== 15) {
    throw new SafeStagingError("Refusing staging plan: expected repository migrations 001–015 and the additive 016 migration.");
  }
  const hasProvenanceMigration = rows.some((row) => row.name === PROVENANCE_MIGRATION);
  validateMigrationHistory(rows, hasProvenanceMigration ? expected : base);
  return {
    hasProvenanceMigration,
    verifiedRange: hasProvenanceMigration ? "001-016" : "001-015",
  };
}

async function assertMigrations(client: PgClient, expected?: string[]): Promise<void> {
  const expectedNames = expected ?? await requiredMigrationNames();
  const result = await client.query<{ name: string; count: number }>(
    "SELECT name, count(*)::int AS count FROM public.atlas_migrations GROUP BY name",
  );
  validateMigrationHistory(result.rows, expectedNames);
}

async function assertReadOnlyPlanMigrationState(
  client: PgClient,
): Promise<{ hasProvenanceMigration: boolean; verifiedRange: "001-015" | "001-016" }> {
  const expected = await requiredMigrationNames();
  const result = await client.query<{ name: string; count: number }>(
    "SELECT name, count(*)::int AS count FROM public.atlas_migrations GROUP BY name",
  );
  return classifyReadOnlyPlanMigrationState(result.rows, expected);
}

async function assertWritePreconditions(client: PgClient, target: StagingTarget): Promise<void> {
  await assertStagingIdentity(client, target);
  await assertMigrations(client);
}

async function applyProvenanceMigration(client: PgClient, target: StagingTarget): Promise<boolean> {
  const expected = await requiredMigrationNames();
  const base = expected.filter((name) => name !== PROVENANCE_MIGRATION);
  if (!expected.includes(PROVENANCE_MIGRATION) || base.length !== 15) {
    throw new SafeStagingError("Refusing provenance migration: expected migrations 001–015 and the additive 016 migration.");
  }

  await assertStagingIdentity(client, target);
  const history = await client.query<{ name: string; count: number }>(
    "SELECT name, count(*)::int AS count FROM public.atlas_migrations GROUP BY name",
  );
  const alreadyApplied = history.rows.some((row) => row.name === PROVENANCE_MIGRATION);
  if (alreadyApplied) {
    await assertMigrations(client, expected);
    return false;
  }
  await assertMigrations(client, base);

  await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
  try {
    await assertStagingIdentity(client, target);
    await assertMigrations(client, base);
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [1_666_889_540, 1]);
    await assertStagingIdentity(client, target);
    await assertMigrations(client, base);
    const sql = await readFile(path.join(MIGRATIONS_ROOT, PROVENANCE_MIGRATION), "utf8");
    await client.query(sql);
    await assertStagingIdentity(client, target);
    await assertMigrations(client, base);
    await client.query("INSERT INTO public.atlas_migrations (name) VALUES ($1)", [PROVENANCE_MIGRATION]);
    await assertWritePreconditions(client, target);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

interface TableInventory {
  counts: Record<string, number>;
  publicTableNames: string[];
  missingRequiredTables: string[];
}

async function tableCounts(client: PgClient, printInventory = false): Promise<TableInventory> {
  const counts: Record<string, number> = {};
  const existing = new Set((await client.query<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
  )).rows.map((row) => row.table_name));
  const publicTableNames = [...existing].sort();
  if (printInventory) {
    console.log(`Public table inventory (${publicTableNames.length}): ${publicTableNames.join(", ")}`);
  }
  const missingRequiredTables: string[] = [];
  for (const table of COUNT_TABLES) {
    if (!existing.has(table)) {
      if (table !== "company_field_evidence_provenance_exceptions") missingRequiredTables.push(table);
      continue;
    }
    const count = await client.query<{ count: number }>(`SELECT count(*)::int AS count FROM public."${table}"`);
    counts[table] = count.rows[0]!.count;
  }
  return { counts, publicTableNames, missingRequiredTables };
}

async function databaseIntegrityChecks(
  client: PgClient,
  includeProvenanceExceptions = true,
): Promise<Array<{ name: string; violations: number }>> {
  const checks: Array<[string, string]> = [
    ["companies_without_profile", "SELECT count(*)::int AS count FROM companies c WHERE NOT EXISTS (SELECT 1 FROM company_profiles p WHERE p.company_id = c.id)"],
    ["companies_without_exactly_one_primary_classification", `SELECT count(*)::int AS count FROM (
      SELECT c.id FROM companies c LEFT JOIN company_subcategories cs ON cs.company_id = c.id
      GROUP BY c.id HAVING count(*) FILTER (WHERE cs.classification_role = 'primary') <> 1
    ) invalid`],
    ["classification_industry_mismatch", `SELECT count(*)::int AS count FROM company_subcategories cs
      JOIN subcategories s ON s.id = cs.subcategory_id WHERE cs.industry_id <> s.industry_id`],
    ["classification_evidence_without_same_company_source_evidence", `SELECT count(*)::int AS count FROM company_subcategories cs
      WHERE cs.evidence_source_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM company_source_evidence e
        WHERE e.company_id = cs.company_id AND e.source_id = cs.evidence_source_id
      )`],
    ["sources_without_company_evidence", `SELECT count(*)::int AS count FROM research_sources s
      WHERE NOT EXISTS (SELECT 1 FROM company_source_evidence e WHERE e.source_id = s.id)`],
    ["sources_linked_to_multiple_companies", `SELECT count(*)::int AS count FROM (
      SELECT source_id FROM company_source_evidence GROUP BY source_id HAVING count(DISTINCT company_id) <> 1
    ) invalid`],
    ["field_evidence_without_same_company_source_evidence", `SELECT count(*)::int AS count FROM company_field_evidence f
      WHERE NOT EXISTS (
        SELECT 1 FROM company_source_evidence e
        WHERE e.company_id = f.company_id AND e.source_id = f.source_id
      )`],
    ["verification_without_same_company_source_evidence", `SELECT count(*)::int AS count FROM company_verifications v
      WHERE v.source_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM company_source_evidence e
        WHERE e.company_id = v.company_id AND e.source_id = v.source_id
      )`],
    ["verified_verification_without_timestamp", `SELECT count(*)::int AS count FROM company_verifications
      WHERE status = 'verified' AND verified_at IS NULL`],
    ["verified_company_without_verified_history", `SELECT count(*)::int AS count FROM companies c
      WHERE c.verification_status = 'verified'
        AND NOT EXISTS (SELECT 1 FROM company_verifications v
                        WHERE v.company_id = c.id AND v.status = 'verified')`],
    ["verified_identity_without_accessed_evidence", `SELECT count(*)::int AS count FROM companies c
      WHERE c.identity_status = 'verified'
        AND NOT EXISTS (SELECT 1 FROM company_source_evidence e
                        WHERE e.company_id = c.id AND e.access_status = 'accessed')`],
    ["locations_without_field_evidence", `SELECT count(*)::int AS count FROM company_locations l
      WHERE NOT EXISTS (SELECT 1 FROM company_field_evidence f WHERE f.company_id = l.company_id AND f.location_id = l.id)`],
    ["offerings_without_field_evidence", `SELECT count(*)::int AS count FROM products_services p
      WHERE NOT EXISTS (SELECT 1 FROM company_field_evidence f WHERE f.company_id = p.company_id AND f.product_service_id = p.id)`],
    ["contacts_without_field_evidence", `SELECT count(*)::int AS count FROM company_contacts c
      WHERE NOT EXISTS (SELECT 1 FROM company_field_evidence f WHERE f.company_id = c.company_id AND f.contact_id = c.id)`],
    ["verified_field_evidence_without_audit", `SELECT count(*)::int AS count FROM company_field_evidence
      WHERE verification_status = 'verified' AND (reviewed_by IS NULL OR verified_at IS NULL)`],
    ...(includeProvenanceExceptions ? [["provenance_exception_mismatch", `SELECT
      (SELECT count(*) FROM company_field_evidence f
       WHERE f.verification_status = 'provenance_pending'
         AND NOT EXISTS (SELECT 1 FROM company_field_evidence_provenance_exceptions x
                         WHERE x.evidence_id = f.id AND x.resolution_status = 'pending'))
      +
      (SELECT count(*) FROM company_field_evidence_provenance_exceptions x
       JOIN company_field_evidence f ON f.id = x.evidence_id
       WHERE (x.resolution_status = 'pending'
              AND (f.verification_status <> 'provenance_pending' OR f.reviewed_by IS NOT NULL OR f.verified_at IS NOT NULL))
          OR (x.resolution_status = 'resolved' AND (f.verification_status = 'provenance_pending' OR x.resolved_at IS NULL))
          OR x.original_verification_status <> 'verified'
          OR COALESCE(x.original_record::jsonb ->> 'verification_status', '') <> 'verified')::int AS count`] as [string, string]] : []),
    ["unvalidated_foreign_keys", `SELECT count(*)::int AS count FROM pg_constraint
      WHERE contype = 'f' AND conrelid::regclass::text IN (
        'companies', 'company_profiles', 'company_subcategories', 'company_business_types',
        'company_locations', 'products_services', 'company_contacts', 'research_sources',
        'company_source_evidence', 'company_field_evidence', 'company_verifications',
        ${includeProvenanceExceptions ? "'company_field_evidence_provenance_exceptions'" : "''"}
      ) AND NOT convalidated`],
  ];
  const results: Array<{ name: string; violations: number }> = [];
  for (const [name, sql] of checks) {
    const result = await client.query<{ count: number }>(sql);
    results.push({ name, violations: result.rows[0]!.count });
  }
  return results;
}

interface StagingImportReport {
  schema_version: 2;
  generated_at: string;
  status: "source_only" | "preflight" | "planned" | "schema_migrated" | "completed" | "blocked";
  target: { database: string; hostname: string | null };
  database: {
    connected: boolean;
    identity_verified: boolean;
    tls_verified: boolean;
    migrations_verified: boolean;
    migration_state: "unverified" | "001-015" | "001-016";
    public_table_count: number | null;
    provenance_exception_table_exists: boolean | null;
    counts: Record<string, number> | null;
    integrity_checks: Array<{ name: string; violations: number }>;
  };
  import_readiness: ImportReadiness & {
    migration_016_applied: boolean | null;
    exception_table_exists: boolean | null;
    pending_exception_records: number;
  };
  prior_user_confirmed_preflight: {
    evidence_source: string;
    target_database: string;
    migrations_applied_exactly_once: string;
    public_table_count: number;
    operational_source_rows: number;
    existing_operational_rows: number;
    proposed_operational_inserts: number;
    conflicts: number;
    database_writes: number;
    migration_016_applied: boolean;
    exception_table_exists: boolean | null;
    import_ready: boolean;
  } | null;
  source: {
    total_operational_rows: number;
    total_import_rows: number;
    derived_exception_rows: number;
    table_rows: Record<string, number>;
    missing_required_cells: number;
    duplicate_primary_key_rows: number;
    duplicate_constraint_rows: number;
    issues: SourceIssue[];
    duplicate_constraints: SourceIssue[];
    provenance_exceptions: Array<{
      evidence_id: string;
      file: string;
      line: number;
      field_name: string;
      original_status: "verified";
      planned_operational_status: "provenance_pending";
    }>;
  };
  tables: Array<{
    table: string;
    source_rows: number;
    existing_rows: number | null;
    identical_rows: number;
    proposed_inserts: number | null;
    inserted_rows: number | null;
    final_rows: number | null;
    conflicting_rows: number;
  }>;
  outcome: { imported: number; skipped_identical: number; rejected: number; failed: number; unattempted: number; updates: 0; deletions: 0 };
  conflicts: Array<{ table: string; file: string; line: number; columns: string[] }>;
  row_failures: Array<{ table: string; file: string; line: number; sqlstate: string; constraint: string | null }>;
  blocker: string | null;
}

function createReport(
  plan: TableSpec[],
  assessment: SourceAssessment,
  targetHost: string | null,
  importPlan: TableSpec[] = plan,
): StagingImportReport {
  const tableRows = Object.fromEntries(plan.map((spec) => [spec.table, spec.rows.length]));
  const totalRows = Object.values(tableRows).reduce((sum, count) => sum + count, 0);
  const totalImportRows = importPlan.reduce((sum, spec) => sum + spec.rows.length, 0);
  return {
    schema_version: 2,
    generated_at: new Date().toISOString(),
    status: "source_only",
    target: { database: EXPECTED_DATABASE, hostname: targetHost },
    database: {
      connected: false,
      identity_verified: false,
      tls_verified: false,
      migrations_verified: false,
      migration_state: "unverified",
      public_table_count: null,
      provenance_exception_table_exists: null,
      counts: null,
      integrity_checks: [],
    },
    import_readiness: {
      status: "unverified",
      can_apply: false,
      message: null,
      migration_016_applied: null,
      exception_table_exists: null,
      pending_exception_records: assessment.provenanceExceptions.length,
    },
    prior_user_confirmed_preflight: null,
    source: {
      total_operational_rows: totalRows,
      total_import_rows: totalImportRows,
      derived_exception_rows: totalImportRows - totalRows,
      table_rows: tableRows,
      missing_required_cells: assessment.missingRequiredCells,
      duplicate_primary_key_rows: assessment.duplicatePrimaryKeyRows,
      duplicate_constraint_rows: assessment.duplicateConstraints.length,
      issues: assessment.issues,
      duplicate_constraints: assessment.duplicateConstraints,
      provenance_exceptions: assessment.provenanceExceptions.map((exception) => ({
        evidence_id: exception.evidenceId,
        file: exception.file,
        line: exception.line,
        field_name: exception.fieldName,
        original_status: "verified",
        planned_operational_status: "provenance_pending",
      })),
    },
    tables: importPlan.map((spec) => ({
      table: spec.table,
      source_rows: spec.rows.length,
      existing_rows: null,
      identical_rows: 0,
      proposed_inserts: null,
      inserted_rows: null,
      final_rows: null,
      conflicting_rows: 0,
    })),
    outcome: { imported: 0, skipped_identical: 0, rejected: 0, failed: 0, unattempted: totalImportRows, updates: 0, deletions: 0 },
    conflicts: [],
    row_failures: [],
    blocker: null,
  };
}

async function saveReport(report: StagingImportReport): Promise<void> {
  report.generated_at = new Date().toISOString();
  await writeFile(REPORT_FILE, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

function verificationColumns(spec: TableSpec): string[] {
  return Object.keys(spec.columns).map((column) =>
    `coalesce((${spec.verify?.[column] ?? column})::text, '') AS ${column}`,
  );
}

function matchingRowsStatement(spec: TableSpec, rows: ImportRow[]): { sql: string; values: Value[] } {
  const values: Value[] = [];
  const keyTypes = spec.key.map((key) => spec.columns[key] ?? "text");
  const tuples = rows.map((row) => {
    const placeholders = spec.key.map((key, index) => {
      values.push(row.values[key] ?? null);
      return `$${values.length}::${keyTypes[index]}`;
    });
    return placeholders.length === 1 ? placeholders[0]! : `(${placeholders.join(", ")})`;
  });
  const predicate = spec.key.length === 1
    ? `${spec.key[0]} IN (${tuples.join(", ")})`
    : `(${spec.key.join(", ")}) IN (${tuples.join(", ")})`;
  return {
    sql: `SELECT ${verificationColumns(spec).join(", ")} FROM ${spec.table} WHERE ${predicate}`,
    values,
  };
}

function valuesMatch(spec: TableSpec, source: ImportRow, databaseRow: Record<string, string>): boolean {
  return Object.keys(spec.columns).every((column) => {
    const sourceValue = source.values[column] ?? "";
    const databaseValue = databaseRow[column] ?? "";
    if (column === "verified_at" && sourceValue && databaseValue) {
      return canonicalTimestamp(sourceValue) === canonicalTimestamp(databaseValue);
    }
    return sourceValue === databaseValue;
  });
}

async function assessExistingRows(client: PgClient, plan: TableSpec[]): Promise<ExistingAssessment[]> {
  const assessments: ExistingAssessment[] = [];
  for (const spec of plan) {
    const found = new Map<string, Record<string, string>>();
    for (let offset = 0; offset < spec.rows.length; offset += BATCH_SIZE) {
      const batch = spec.rows.slice(offset, offset + BATCH_SIZE);
      const query = matchingRowsStatement(spec, batch);
      const result = await client.query<Record<string, string>>(query.sql, query.values);
      for (const row of result.rows) found.set(rowKey(spec, row as Record<string, Value>), row);
    }
    const conflictingRows: Array<{ row: ImportRow; columns: string[] }> = [];
    const identicalKeys = new Set<string>();
    for (const row of spec.rows) {
      const key = rowKey(spec, row.values);
      const existing = found.get(key);
      if (!existing) continue;
      if (valuesMatch(spec, row, existing)) {
        identicalKeys.add(key);
      } else {
        const columns = Object.keys(spec.columns).filter((column) =>
          (row.values[column] ?? "") !== (existing[column] ?? ""));
        conflictingRows.push({ row, columns });
      }
    }
    const count = await client.query<{ count: number }>(`SELECT count(*)::int AS count FROM public."${spec.table}"`);
    assessments.push({
      table: spec.table,
      sourceRows: spec.rows.length,
      existingRows: count.rows[0]!.count,
      identicalRows: identicalKeys.size,
      identicalKeys,
      conflictingRows,
    });
  }
  return assessments;
}

function printPreflight(
  plan: TableSpec[],
  counts: Record<string, number>,
  assessments: ExistingAssessment[],
  source: SourceAssessment,
  mode: "plan" | "apply",
  migrationState: "001-015" | "001-016",
  readiness: ImportReadiness,
  exceptionTableExists: boolean,
): void {
  console.log(`Staging target: Neon ${EXPECTED_DATABASE}; mode=${mode}; proposed updates=0; proposed deletions=0`);
  console.log(`Migration history: repository migrations ${migrationState} applied exactly once.`);
  console.log(`Migration 016: ${migrationState === "001-016" ? "APPLIED" : "NOT APPLIED"}; exception table exists=${exceptionTableExists}.`);
  console.log(`Import readiness: ${readiness.can_apply ? "READY" : "NOT READY"}${readiness.message ? ` — ${readiness.message}` : ""}`);
  console.log(`Source validation: missing required cells=${source.missingRequiredCells}; duplicate primary-key rows=${source.duplicatePrimaryKeyRows}; duplicate constraint rows=${source.duplicateConstraints.length}; other issues=${source.issues.length}`);
  console.log(migrationState === "001-016"
    ? `Provenance exceptions: ${source.provenanceExceptions.length} records are planned as provenance_pending with original verified source values preserved in the dedicated table; this read-only plan has not stored them.`
    : `Provenance exceptions: ${source.provenanceExceptions.length} records await migration 016 and the dedicated table; they are not stored yet.`);
  for (const exception of source.provenanceExceptions) {
    console.log(`  ${exception.file}:${exception.line} evidence=${exception.evidenceId}; field=${exception.fieldName}; planned_status=provenance_pending`);
  }
  for (const issue of [...source.issues, ...source.duplicateConstraints].slice(0, 100)) {
    console.log(`Source issue ${issue.file}:${issue.line}: ${issue.rule}`);
  }
  console.log("Table | source rows | existing rows | identical/no-op | proposed inserts | conflicting");
  const byTable = new Map(assessments.map((entry) => [entry.table, entry]));
  const sourceBlocked = Boolean(source.missingRequiredCells || source.duplicatePrimaryKeyRows ||
    source.duplicateConstraints.length || source.issues.length);
  const conflictsExist = assessments.some((entry) => entry.conflictingRows.length > 0);
  for (const spec of plan) {
    const entry = byTable.get(spec.table)!;
    const proposedInserts = sourceBlocked || conflictsExist
      ? "BLOCKED"
      : String(entry.sourceRows - entry.identicalRows - entry.conflictingRows.length);
    console.log(`${spec.table} | ${entry.sourceRows} | ${entry.existingRows} | ${entry.identicalRows} | ${proposedInserts} | ${entry.conflictingRows.length}`);
  }
  console.log(`Protected/admin data counts (unchanged by importer): ${JSON.stringify({
    admin_users: counts.admin_users ?? 0,
    admin_company_drafts: counts.admin_company_drafts ?? 0,
    admin_company_imports: counts.admin_company_imports ?? 0,
    admin_company_import_rows: counts.admin_company_import_rows ?? 0,
  })}`);
  console.log(`Mapped tables: ${plan.map((spec) => spec.table).join(", ")}.`);
}

function printSourcePlan(plan: TableSpec[], assessment: SourceAssessment): void {
  console.log("Canonical research source plan (offline; database not inspected):");
  for (const spec of plan) console.log(`${spec.table}: source rows=${spec.rows.length}`);
  console.log(`Total mapped source rows=${plan.reduce((sum, spec) => sum + spec.rows.length, 0)}`);
  console.log(`Derived provenance sidecar rows=${assessment.provenanceExceptions.length}; total planned import rows=${plan.reduce((sum, spec) => sum + spec.rows.length, 0) + assessment.provenanceExceptions.length}`);
  console.log(`Source validation: missing required cells=${assessment.missingRequiredCells}; duplicate primary-key rows=${assessment.duplicatePrimaryKeyRows}; duplicate constraint rows=${assessment.duplicateConstraints.length}; other issues=${assessment.issues.length}`);
  console.log(`Explicit provenance exceptions=${assessment.provenanceExceptions.length}`);
  for (const exception of assessment.provenanceExceptions) {
    console.log(`  ${exception.file}:${exception.line} evidence=${exception.evidenceId}; field=${exception.fieldName}; original_status=verified; planned_operational_status=provenance_pending`);
  }
  for (const issue of [...assessment.issues, ...assessment.duplicateConstraints].slice(0, 100)) {
    console.log(`Source issue ${issue.file}:${issue.line}: ${issue.rule}`);
  }
  console.log("Existing staging counts and proposed insert counts: unavailable in source-only mode.");
}

export function insertStatement(spec: TableSpec, rowCount: number): string {
  const columns = Object.keys(spec.columns);
  const parameters = Array.from({ length: rowCount }, (_, rowIndex) =>
    `(${columns.map((column, columnIndex) => `$${rowIndex * columns.length + columnIndex + 1}::${spec.columns[column]}`).join(", ")})`,
  );
  return `INSERT INTO ${spec.table} (${columns.join(", ")}) VALUES ${parameters.join(", ")} ON CONFLICT (${spec.key.join(", ")}) DO NOTHING RETURNING ${spec.key.join(", ")}`;
}

function insertValues(spec: TableSpec, rows: ImportRow[]): Value[] {
  const columns = Object.keys(spec.columns);
  return rows.flatMap((row) => columns.map((column) => row.values[column] ?? null));
}

class ImportRowFailure extends Error {
  constructor(readonly spec: TableSpec, readonly row: ImportRow, readonly cause: DatabaseError) {
    super("A staging import row failed.");
  }
}

async function locateFailedRow(client: PgClient, spec: TableSpec, rows: ImportRow[], target: StagingTarget): Promise<ImportRowFailure | undefined> {
  for (const row of rows) {
    await assertWritePreconditions(client, target);
    await client.query("SAVEPOINT staging_row_probe");
    try {
      await client.query(insertStatement(spec, 1), insertValues(spec, [row]));
      await client.query("ROLLBACK TO SAVEPOINT staging_row_probe");
      await client.query("RELEASE SAVEPOINT staging_row_probe");
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT staging_row_probe").catch(() => undefined);
      await client.query("RELEASE SAVEPOINT staging_row_probe").catch(() => undefined);
      return new ImportRowFailure(spec, row, error as DatabaseError);
    }
  }
  return undefined;
}

async function insertMissingRows(
  client: PgClient,
  plan: TableSpec[],
  assessments: ExistingAssessment[],
  target: StagingTarget,
): Promise<Record<string, number>> {
  const assessmentByTable = new Map(assessments.map((entry) => [entry.table, entry]));
  const inserted: Record<string, number> = {};
  for (const spec of plan) {
    const assessment = assessmentByTable.get(spec.table)!;
    const toInsert = spec.rows.filter((row) => !assessment.identicalKeys.has(rowKey(spec, row.values)));
    let count = 0;
    for (let offset = 0; offset < toInsert.length; offset += BATCH_SIZE) {
      const batch = toInsert.slice(offset, offset + BATCH_SIZE);
      await assertWritePreconditions(client, target);
      await client.query("SAVEPOINT staging_insert_batch");
      try {
        const result = await client.query(insertStatement(spec, batch.length), insertValues(spec, batch));
        count += result.rowCount ?? 0;
        await client.query("RELEASE SAVEPOINT staging_insert_batch");
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT staging_insert_batch").catch(() => undefined);
        await client.query("RELEASE SAVEPOINT staging_insert_batch").catch(() => undefined);
        if ((error as DatabaseError).code === "40001") throw error;
        const failure = await locateFailedRow(client, spec, batch, target);
        if (failure) throw failure;
        throw error;
      }
    }
    inserted[spec.table] = count;
  }
  return inserted;
}

async function run(): Promise<void> {
  const args = process.argv.slice(2);
  const modes = ["--plan", "--apply", "--source-only", "--migrate-provenance-exceptions"];
  if (args.some((arg) => !modes.includes(arg)) || args.length > 1) {
    throw new SafeStagingError(`Usage: npm run db:import:staging --workspace backend -- [${modes.join(" | ")}]`);
  }
  const sourceOnly = args.includes("--source-only");
  const migrateProvenance = args.includes("--migrate-provenance-exceptions");
  const mode = args.includes("--apply") ? "apply" : "plan";
  const exports = await loadResearchExports(RESEARCH_ROOT);
  const canonicalPlan = buildImportPlan(exports);
  const source = assessSourcePlan(canonicalPlan);
  const effectivePlan = addProvenanceExceptionRows(canonicalPlan, source);
  const report = createReport(canonicalPlan, source, null, effectivePlan);
  report.tables = effectivePlan.map((spec) => ({
    table: spec.table,
    source_rows: spec.rows.length,
    existing_rows: null,
    identical_rows: 0,
    proposed_inserts: null,
    inserted_rows: null,
    final_rows: null,
    conflicting_rows: 0,
  }));
  const plannedImportTotal = effectivePlan.reduce((sum, spec) => sum + spec.rows.length, 0);

  if (sourceOnly) {
    printSourcePlan(canonicalPlan, source);
    await saveReport(report);
    console.log(`Machine-readable report: ${REPORT_FILE}`);
    return;
  }

  const env = dotenv.parse(await readFile(ENV_FILE, "utf8"));
  const target = parseStagingTarget(env);
  report.target.hostname = target.hostname;
  report.status = "preflight";
  await saveReport(report);

  const client = new Client({
    connectionString: target.connectionString,
    ssl: { rejectUnauthorized: true, servername: target.hostname },
    connectionTimeoutMillis: 15_000,
  });
  try {
    await client.connect();
    assertClientTls(client, target);
  } catch (error) {
    await client.end().catch(() => undefined);
    const code = typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "connection error";
    report.status = "blocked";
    report.blocker = error instanceof SafeStagingError
      ? error.message
      : `Staging PostgreSQL connection failed (${code}); credentials suppressed.`;
    await saveReport(report);
    throw new SafeStagingError(report.blocker);
  }

  report.database.connected = true;
  let inTransaction = false;
  try {
    if (migrateProvenance) {
      const applied = await applyProvenanceMigration(client, target);
      report.database.identity_verified = true;
      report.database.tls_verified = true;
      report.database.migrations_verified = true;
      report.database.migration_state = "001-016";
      report.database.provenance_exception_table_exists = true;
      report.import_readiness = {
        ...determineImportReadiness(true, true, source.provenanceExceptions.length),
        migration_016_applied: true,
        exception_table_exists: true,
        pending_exception_records: source.provenanceExceptions.length,
      };
      report.status = "schema_migrated";
      await saveReport(report);
      console.log(applied
        ? "Applied additive staging migration 016; migrations 001–015 were independently verified."
        : "Staging schema already includes migration 016; all migrations 001–016 verified exactly once.");
      return;
    }

    await client.query(transactionStartStatement(mode));
    inTransaction = true;
    await assertStagingIdentity(client, target);
    let plan = effectivePlan;
    let migrationState: "001-015" | "001-016" = "001-016";
    if (mode === "plan") {
      const state = await assertReadOnlyPlanMigrationState(client);
      migrationState = state.verifiedRange;
      if (!state.hasProvenanceMigration) plan = canonicalPlan;
    } else {
      await assertMigrations(client);
    }
    report.database.identity_verified = true;
    report.database.tls_verified = true;
    report.database.migrations_verified = true;
    report.database.migration_state = migrationState;
    report.tables = plan.map((spec) => ({
      table: spec.table,
      source_rows: spec.rows.length,
      existing_rows: null,
      identical_rows: 0,
      proposed_inserts: null,
      inserted_rows: null,
      final_rows: null,
      conflicting_rows: 0,
    }));
    const hasProvenanceMigration = migrationState === "001-016";
    const inventory = await tableCounts(client, true);
    const counts = inventory.counts;
    const exceptionTableName = "company_field_evidence_provenance_exceptions";
    const exceptionTableExists = inventory.publicTableNames.includes(exceptionTableName);
    let readiness = determineImportReadiness(
      hasProvenanceMigration,
      exceptionTableExists,
      source.provenanceExceptions.length,
    );
    if (inventory.missingRequiredTables.length) {
      readiness = {
        status: "schema_mismatch",
        can_apply: false,
        message: `Required application table(s) are missing: ${inventory.missingRequiredTables.join(", ")}.`,
      };
    }
    report.database.public_table_count = inventory.publicTableNames.length;
    report.database.provenance_exception_table_exists = exceptionTableExists;
    report.database.counts = counts;
    report.import_readiness = {
      ...readiness,
      migration_016_applied: hasProvenanceMigration,
      exception_table_exists: exceptionTableExists,
      pending_exception_records: source.provenanceExceptions.length,
    };
    if (hasProvenanceMigration && !exceptionTableExists) {
      report.status = "blocked";
      report.blocker = readiness.message;
      await saveReport(report);
      throw new SafeStagingError(readiness.message ?? "Migration 016 exception table is missing.");
    }
    if (inventory.missingRequiredTables.length) {
      report.status = "blocked";
      report.blocker = readiness.message;
      await saveReport(report);
      throw new SafeStagingError(readiness.message ?? "Required staging tables are missing.");
    }
    if (!hasProvenanceMigration) {
      console.log(`Migration 016 required before import; exception table exists=${exceptionTableExists}.`);
    }
    const assessments = await assessExistingRows(client, plan);
    const integrityChecks = await databaseIntegrityChecks(client, hasProvenanceMigration);
    report.database.integrity_checks = integrityChecks;
    report.tables = assessments.map((entry) => ({
      table: entry.table,
      source_rows: entry.sourceRows,
      existing_rows: entry.existingRows,
      identical_rows: entry.identicalRows,
      proposed_inserts: entry.sourceRows - entry.identicalRows - entry.conflictingRows.length,
      inserted_rows: null,
      final_rows: null,
      conflicting_rows: entry.conflictingRows.length,
    }));
    if (!hasProvenanceMigration) {
      report.tables.push({
        table: exceptionTableName,
        source_rows: source.provenanceExceptions.length,
        existing_rows: exceptionTableExists ? counts[exceptionTableName] ?? null : null,
        identical_rows: 0,
        proposed_inserts: null,
        inserted_rows: null,
        final_rows: null,
        conflicting_rows: 0,
      });
    }
    report.conflicts = assessments.flatMap((entry) => entry.conflictingRows.map((conflict) => ({
      table: entry.table,
      file: conflict.row.file,
      line: conflict.row.line,
      columns: conflict.columns,
    })));
    report.status = "preflight";
    report.blocker = readiness.can_apply ? null : readiness.message;
    report.outcome.unattempted = plannedImportTotal;
    await saveReport(report);
    printPreflight(plan, counts, assessments, source, mode, migrationState, readiness, exceptionTableExists);

    const integrityFailures = integrityChecks.filter((check) => check.violations > 0);
    if (integrityFailures.length) {
      report.status = "blocked";
      report.blocker = "Existing staging data failed database integrity checks; no import writes were attempted.";
      await saveReport(report);
      throw new SafeStagingError(`Staging integrity preflight failed (${integrityFailures.length} check(s)); no data was written.`);
    }

    const conflictCount = assessments.reduce((sum, assessment) => sum + assessment.conflictingRows.length, 0);
    if (conflictCount) {
      console.error(`Import refused: ${conflictCount} existing records differ from the approved source. No rows were changed.`);
      for (const assessment of assessments) {
        for (const conflict of assessment.conflictingRows.slice(0, 100)) {
          console.error(`  ${conflict.row.file}:${conflict.row.line} ${assessment.table}: differing fields=${conflict.columns.join(", ")}`);
        }
      }
      report.status = "blocked";
      report.outcome.rejected = conflictCount;
      report.blocker = "Existing primary-key rows differ from the canonical import plan; insert-only policy forbids replacement.";
      await saveReport(report);
      throw new SafeStagingError("Resolve staging conflicts explicitly; this importer never updates or deletes existing records.");
    }
    try {
      assertPlanIsSafe(source);
    } catch (error) {
      const rejected = new Set([...source.issues, ...source.duplicateConstraints].map((issue) => `${issue.file}:${issue.line}`)).size;
      report.status = "blocked";
      report.outcome.rejected = rejected;
      report.outcome.unattempted = Math.max(plannedImportTotal - rejected, 0);
      report.blocker = "Source validation failed; import transaction was not started.";
      await saveReport(report);
      throw error;
    }
    if (mode === "plan") {
      await client.query("ROLLBACK");
      inTransaction = false;
      report.status = "planned";
      report.blocker = readiness.can_apply ? null : readiness.message;
      await saveReport(report);
      console.log(`Machine-readable report: ${REPORT_FILE}`);
      console.log("Plan only: no database writes issued.");
      console.log(readiness.can_apply
        ? "Importer readiness checks passed; this plan does not authorize or execute --apply."
        : `Importer is NOT ready for apply: ${readiness.message}`);
      return;
    }

    const inserted = await insertMissingRows(client, plan, assessments, target);
    const finalAssessment = await assessExistingRows(client, plan);
    const failedVerification = finalAssessment.some((entry) => entry.conflictingRows.length || entry.identicalRows !== entry.sourceRows);
    if (failedVerification) throw new SafeStagingError("Post-import source comparison failed; the transaction will be rolled back.");
    const finalIntegrityChecks = await databaseIntegrityChecks(client);
    const failedIntegrityChecks = finalIntegrityChecks.filter((check) => check.violations > 0);
    if (failedIntegrityChecks.length) {
      throw new SafeStagingError(`Post-import database integrity failed (${failedIntegrityChecks.length} check(s)); the transaction will be rolled back.`);
    }
    await assertWritePreconditions(client, target);
    const finalInventory = await tableCounts(client);
    if (finalInventory.missingRequiredTables.length ||
        !finalInventory.publicTableNames.includes("company_field_evidence_provenance_exceptions")) {
      throw new SafeStagingError("Post-import schema verification failed; a required table is missing and the transaction will be rolled back.");
    }
    const finalCounts = finalInventory.counts;
    await client.query("COMMIT");
    inTransaction = false;

    report.database.counts = finalCounts;
    report.database.integrity_checks = finalIntegrityChecks;
    report.status = "completed";
    report.blocker = null;
    report.tables = plan.map((spec) => {
      const before = assessments.find((entry) => entry.table === spec.table)!;
      const after = finalAssessment.find((entry) => entry.table === spec.table)!;
      return {
        table: spec.table,
        source_rows: spec.rows.length,
        existing_rows: before.existingRows,
        identical_rows: before.identicalRows,
        proposed_inserts: before.sourceRows - before.identicalRows - before.conflictingRows.length,
        inserted_rows: inserted[spec.table] ?? 0,
        final_rows: finalCounts[spec.table] ?? after.identicalRows,
        conflicting_rows: before.conflictingRows.length,
      };
    });
    report.outcome.imported = Object.values(inserted).reduce((sum, count) => sum + count, 0);
    report.outcome.skipped_identical = plan.reduce((sum, spec) => {
      const existing = assessments.find((entry) => entry.table === spec.table)!;
      return sum + existing.identicalRows;
    }, 0);
    report.outcome.unattempted = 0;
    await saveReport(report);

    console.log("Import outcome (transaction committed):");
    for (const spec of plan) {
      const sourceRows = spec.rows.length;
      const created = inserted[spec.table] ?? 0;
      console.log(`${spec.table}: imported=${created}; skipped_identical=${sourceRows - created}; rejected=0; failed=0`);
    }
    console.log(`Final table counts: ${JSON.stringify(finalCounts)}`);
    console.log("Updates=0; deletions=0; administrator accounts/drafts/import history were not written.");
    console.log(`Machine-readable report: ${REPORT_FILE}`);
  } catch (error) {
    if (inTransaction) await client.query("ROLLBACK").catch(() => undefined);
    if (error instanceof ImportRowFailure) {
      console.error(`Import failed and rolled back: ${error.row.file}:${error.row.line}; table=${error.spec.table}; SQLSTATE=${error.cause.code ?? "unknown"}; constraint=${error.cause.constraint ?? "unknown"}. Values and database error details suppressed.`);
      report.outcome.failed = 1;
      report.outcome.unattempted = Math.max(plannedImportTotal - 1, 0);
      report.row_failures.push({
        table: error.spec.table,
        file: error.row.file,
        line: error.row.line,
        sqlstate: error.cause.code ?? "unknown",
        constraint: error.cause.constraint ?? null,
      });
    }
    if (report.status !== "blocked") {
      report.status = "blocked";
      report.blocker = error instanceof ImportRowFailure
        ? "A row failed database constraints; the transaction was rolled back."
        : error instanceof SafeStagingError
          ? error.message
          : "Staging operation failed; credential-bearing and database details suppressed.";
    }
    await saveReport(report);
    throw error;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  run().catch((error: unknown) => {
    if (error instanceof SafeStagingError || error instanceof ImportRowFailure) {
      console.error(error.message);
    } else if (error instanceof Error && "code" in error) {
      console.error(`Staging import stopped (${String((error as { code: unknown }).code)}); database details suppressed.`);
    } else {
      console.error("Staging import failed; error details suppressed.");
    }
    process.exitCode = 1;
  });
}