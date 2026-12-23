/**
 * Imports the research exports in research/ into PostgreSQL and verifies the result.
 *
 *   DATABASE_URL=... npm run db:import -- --database <expected database name> [--verify-only] [--allow-overwrite] [--research-dir <path>]
 *
 * The target must already be migrated (001-006). The import runs in one transaction with
 * idempotent upserts; any failure rolls everything back and reports the file, line, field
 * and constraint. Nothing is deleted.
 */
import { fileURLToPath } from "node:url";
import type { DatabaseError, PoolClient } from "pg";
import { pool } from "./pool.js";
import {
  assertImportConflictsAllowed,
  ExportError,
  FIELD_EVIDENCE_REVIEW_CHECK,
  ImportConflictError,
  belongsToArchived,
  type ArchivedRecords,
  buildImportPlan,
  findImportConflicts,
  loadResearchExports,
  rowKey,
  upsertStatement,
  verifyStatement,
  type ImportConflict,
  type ImportRow,
  type TableSpec,
} from "./research-import.js";

const defaultResearchRoot = fileURLToPath(new URL("../../../research/", import.meta.url));
const REQUIRED_MIGRATIONS = [
  "001_initial_schema.sql",
  "002_company_public_name.sql",
  "003_status_classification_location_types.sql",
  "004_company_profiles_and_contacts.sql",
  "005_source_and_field_evidence.sql",
  "006_identity_and_profile_documentation.sql",
];

const out = (line = "") => process.stdout.write(`${line}\n`);

function parseArguments(argv: string[]) {
  const databaseIndex = argv.indexOf("--database");
  const database = databaseIndex >= 0 ? argv[databaseIndex + 1] : undefined;
  if (!database || database.startsWith("--")) {
    throw new Error("Pass --database <name>: the import runs only when it matches current_database().");
  }
  const researchIndex = argv.indexOf("--research-dir");
  const researchRoot = researchIndex >= 0 ? argv[researchIndex + 1] : defaultResearchRoot;
  if (!researchRoot || researchRoot.startsWith("--")) throw new Error("--research-dir needs a path.");
  return {
    database,
    verifyOnly: argv.includes("--verify-only"),
    allowOverwrite: argv.includes("--allow-overwrite"),
    researchRoot,
  };
}

async function assertTarget(client: PoolClient, expected: string) {
  const { rows } = await client.query<{ name: string }>("SELECT current_database() AS name");
  const actual = rows[0]?.name;
  if (actual !== expected) {
    throw new Error(`Connected to database '${actual}', expected '${expected}'. Nothing was changed.`);
  }
  const applied = await client.query<{ name: string }>(
    "SELECT name FROM public.atlas_migrations WHERE name = ANY($1::text[])",
    [REQUIRED_MIGRATIONS],
  ).catch(() => ({ rows: [] as { name: string }[] }));
  const missing = REQUIRED_MIGRATIONS.filter((name) => !applied.rows.some((row) => row.name === name));
  if (missing.length) throw new Error(`Database '${actual}' is missing migrations: ${missing.join(", ")}. Run db:migrate first.`);
  out(`Target database: ${actual} (migrations 001-006 recorded)`);
}

class RowImportError extends Error {
  constructor(
    readonly spec: TableSpec,
    readonly row: ImportRow,
    readonly cause: DatabaseError,
  ) {
    super(cause.message);
  }
}

async function describeFailure(error: RowImportError): Promise<string> {
  const { spec, row, cause } = error;
  let fields = cause.column ? [cause.column] : [];
  if (!fields.length && cause.constraint) {
    const result = await pool.query<{ attname: string }>(
      `SELECT a.attname FROM pg_constraint c
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.conname = $1`,
      [cause.constraint],
    ).catch(() => ({ rows: [] as { attname: string }[] }));
    fields = result.rows.map((r) => r.attname);
    if (!fields.length) {
      const index = await pool.query<{ definition: string }>("SELECT pg_get_indexdef(indexrelid) AS definition FROM pg_index WHERE indexrelid::regclass::text = $1", [cause.constraint])
        .catch(() => ({ rows: [] as { definition: string }[] }));
      if (index.rows[0]) fields = [index.rows[0].definition];
    }
  }
  return [
    `Import failed; the transaction was rolled back and no rows were written.`,
    `  file:       ${row.file} (relative to the research exports directory)`,
    `  line:       ${row.line}`,
    `  table:      ${spec.table}`,
    `  record key: ${rowKey(spec, row.values)}`,
    `  field(s):   ${fields.join(", ") || "(not reported)"}`,
    `  constraint: ${cause.constraint ?? "(none)"} [SQLSTATE ${cause.code}]`,
    `  error:      ${cause.message}${cause.detail ? `\n  detail:     ${cause.detail}` : ""}`,
    `  values:     ${JSON.stringify(row.values)}`,
  ].join("\n");
}

async function findConflicts(client: PoolClient, plan: TableSpec[]) {
  const conflicts: ImportConflict[] = [];
  for (const spec of plan) {
    const { rows } = await client.query<Record<string, string>>(verifyStatement(spec));
    conflicts.push(...findImportConflicts(spec, rows));
  }
  return conflicts;
}

/** Archived companies and their sources (empty before migration 013). */
async function archivedRecords(client: PoolClient): Promise<ArchivedRecords> {
  const hasArchive = await client.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'companies' AND column_name = 'archived_at'");
  if (!hasArchive.rowCount) return { companies: new Set(), sources: new Set() };
  const companies = await client.query<{ id: string }>("SELECT id FROM companies WHERE archived_at IS NOT NULL");
  const sources = await client.query<{ id: string }>(
    "SELECT DISTINCT e.source_id AS id FROM company_source_evidence e JOIN companies c ON c.id = e.company_id WHERE c.archived_at IS NOT NULL",
  );
  return { companies: new Set(companies.rows.map((row) => row.id)), sources: new Set(sources.rows.map((row) => row.id)) };
}

async function importPlan(client: PoolClient, plan: TableSpec[], allowOverwrite: boolean) {
  await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
  try {
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    // Rows of archived companies must not overwrite, recreate or unarchive them.
    const archived = await archivedRecords(client);
    const archivedRows = plan.flatMap((spec) => spec.rows.filter((row) => belongsToArchived(spec.table, row.values, archived)).map((row) => `${row.file}:${row.line}`));
    if (archivedRows.length) {
      throw new Error(`The exports contain ${archivedRows.length} row(s) of archived companies (first: ${archivedRows[0]}). Restore the company through the admin API or remove the rows; nothing was imported.`);
    }
    const conflicts = await findConflicts(client, plan);
    assertImportConflictsAllowed(conflicts, allowOverwrite);

    out("\nImport (one serializable transaction, upsert by primary key)");
    for (const spec of plan) {
      const statement = upsertStatement(spec);
      const columns = Object.keys(spec.columns);
      let written = 0;
      for (const row of spec.rows) {
        await client.query("SAVEPOINT import_row");
        try {
          const result = await client.query(statement, columns.map((column) => row.values[column]));
          written += result.rowCount ?? 0;
        } catch (error) {
          await client.query("ROLLBACK TO SAVEPOINT import_row");
          throw new RowImportError(spec, row, error as DatabaseError);
        }
        await client.query("RELEASE SAVEPOINT import_row");
      }
      out(`  ${spec.table.padEnd(26)} ${String(spec.rows.length).padStart(5)} rows from ${spec.files.join(" + ")} (${written} inserted or changed, ${spec.rows.length - written} already identical)`);
    }

    const results = [...(await compareWithExports(client, plan)), ...(await integrityChecks(client))];
    const failed = results.filter((result) => !result.ok);
    if (failed.length) {
      throw new Error(`Import verification failed; the transaction was rolled back:\n${failed.map((result) => `  ${result.name}: ${result.detail}`).join("\n")}`);
    }
    await client.query("COMMIT");
    return results;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

/** Compares every imported table with its exports: counts, keys and every column value. */
async function compareWithExports(client: PoolClient, plan: TableSpec[]): Promise<CheckResult[]> {
  await client.query("SET TIME ZONE 'UTC'");
  const results: CheckResult[] = [];
  const archived = await archivedRecords(client);
  for (const spec of plan) {
    // Archived companies are compared with research/archive/, not with the active exports.
    const rows = (await client.query<Record<string, string>>(verifyStatement(spec))).rows.filter((row) => !belongsToArchived(spec.table, row, archived));
    const actual = new Map(rows.map((row) => [rowKey(spec, row), row]));
    const expected = new Map(spec.rows.map((row) => [rowKey(spec, row.values), row]));
    const missing = [...expected.keys()].filter((key) => !actual.has(key));
    const extra = [...actual.keys()].filter((key) => !expected.has(key));
    const mismatches: string[] = [];
    for (const [key, row] of expected) {
      const stored = actual.get(key);
      if (!stored) continue;
      for (const column of Object.keys(spec.columns)) {
        if ((row.values[column] ?? "") !== stored[column]) {
          mismatches.push(`${row.file}:${row.line} ${column}: export '${row.values[column] ?? ""}' vs database '${stored[column]}'`);
        }
      }
    }
    const duplicateExportKeys = spec.rows.length - expected.size;
    results.push({
      name: `${spec.table} matches ${spec.files[0]}`,
      ok: !missing.length && !extra.length && !mismatches.length && !duplicateExportKeys,
      detail: `export ${spec.rows.length}, database ${rows.length}, missing ${missing.length}, extra ${extra.length}, value mismatches ${mismatches.length}, duplicate export keys ${duplicateExportKeys}${mismatches.length ? `; first: ${mismatches[0]}` : ""}`,
    });
  }
  return results;
}

/** Relationship, cardinality and status rules, each expressed as "rows that violate it". */
const INTEGRITY_CHECKS: { name: string; sql: string }[] = [
  { name: "every company has a profile row", sql: "SELECT c.id FROM companies c LEFT JOIN company_profiles p ON p.company_id = c.id WHERE p.company_id IS NULL" },
  { name: "every company has exactly one primary classification", sql: "SELECT c.id FROM companies c LEFT JOIN company_subcategories s ON s.company_id = c.id AND s.classification_role = 'primary' GROUP BY c.id HAVING count(s.subcategory_id) <> 1" },
  { name: "classification subcategory belongs to its industry", sql: "SELECT cs.company_id FROM company_subcategories cs JOIN subcategories s ON s.id = cs.subcategory_id WHERE s.industry_id <> cs.industry_id" },
  { name: "at most one primary headquarters per company", sql: "SELECT company_id FROM company_locations WHERE is_headquarters GROUP BY company_id HAVING count(*) > 1" },
  { name: "primary headquarters typed headquarters", sql: "SELECT id FROM company_locations WHERE is_headquarters AND location_type <> 'headquarters'" },
  { name: "no registered office flagged as headquarters", sql: "SELECT id FROM company_locations WHERE location_type = 'registered_office' AND is_headquarters" },
  { name: "every location has source evidence from its own company", sql: "SELECT l.id FROM company_locations l WHERE NOT EXISTS (SELECT 1 FROM company_field_evidence e WHERE e.location_id = l.id AND e.company_id = l.company_id)" },
  { name: "every offering has source evidence from its own company", sql: "SELECT p.id FROM products_services p WHERE NOT EXISTS (SELECT 1 FROM company_field_evidence e WHERE e.product_service_id = p.id AND e.company_id = p.company_id)" },
  { name: "every contact has source evidence", sql: "SELECT k.id FROM company_contacts k WHERE NOT EXISTS (SELECT 1 FROM company_field_evidence e WHERE e.contact_id = k.id AND e.company_id = k.company_id)" },
  FIELD_EVIDENCE_REVIEW_CHECK,
  { name: "company status matches research mapping", sql: "SELECT id FROM companies WHERE verification_status NOT IN ('verified', 'partially_verified', 'unverified', 'rejected')" },
  { name: "every source is linked to exactly one company through evidence", sql: "SELECT s.id FROM research_sources s LEFT JOIN company_source_evidence e ON e.source_id = s.id GROUP BY s.id HAVING count(DISTINCT e.company_id) <> 1" },
  { name: "field-evidence sources are evidenced for the same company", sql: "SELECT f.id FROM company_field_evidence f WHERE NOT EXISTS (SELECT 1 FROM company_source_evidence e WHERE e.company_id = f.company_id AND e.source_id = f.source_id)" },
  { name: "classification evidence source is evidenced for the same company", sql: "SELECT cs.company_id FROM company_subcategories cs WHERE cs.evidence_source_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM company_source_evidence e WHERE e.company_id = cs.company_id AND e.source_id = cs.evidence_source_id)" },
  { name: "verification history source is evidenced for the same company", sql: "SELECT v.id FROM company_verifications v WHERE v.source_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM company_source_evidence e WHERE e.company_id = v.company_id AND e.source_id = v.source_id)" },
  { name: "verified history rows have verified_at", sql: "SELECT id FROM company_verifications WHERE status = 'verified' AND verified_at IS NULL" },
  { name: "each verified company has a verified official-source review", sql: "SELECT c.id FROM companies c WHERE c.verification_status = 'verified' AND NOT EXISTS (SELECT 1 FROM company_verifications v WHERE v.company_id = c.id AND v.status = 'verified')" },
  { name: "verified identity rests on an accessed source of the company", sql: "SELECT c.id FROM companies c WHERE c.identity_status = 'verified' AND NOT EXISTS (SELECT 1 FROM company_source_evidence e WHERE e.company_id = c.id AND e.access_status = 'accessed')" },
  { name: "no rejected identity in the imported dataset", sql: "SELECT id FROM companies WHERE identity_status = 'rejected'" },
  { name: "no duplicate website hosts", sql: "SELECT 1 FROM companies WHERE website IS NOT NULL GROUP BY lower(regexp_replace(substring(website FROM '^[a-zA-Z]+://([^/:?#]+)'), '^www[.]', '')) HAVING count(*) > 1" },
  { name: "no duplicate public names", sql: "SELECT normalized_name FROM companies GROUP BY normalized_name, registration_country_code HAVING count(*) > 1" },
  { name: "no duplicate source URLs", sql: "SELECT url FROM research_sources WHERE url IS NOT NULL GROUP BY url HAVING count(*) > 1" },
  { name: "all constraints validated", sql: "SELECT conname FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND NOT convalidated" },
];

async function integrityChecks(client: PoolClient): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const check of INTEGRITY_CHECKS) {
    const { rows } = await client.query(check.sql);
    results.push({ name: check.name, ok: rows.length === 0, detail: rows.length ? `${rows.length} violating row(s), e.g. ${JSON.stringify(rows[0])}` : "0 violations" });
  }
  return results;
}

async function summary(client: PoolClient) {
  const queries: [string, string][] = [
    ["Identity statuses", "SELECT identity_status AS k, count(*)::int AS n FROM companies GROUP BY 1 ORDER BY 1"],
    ["Profile documentation", "SELECT documentation_status AS k, count(*)::int AS n FROM company_profile_documentation GROUP BY 1 ORDER BY 1"],
    ["Original research statuses", "SELECT verification_status AS k, count(*)::int AS n FROM companies GROUP BY 1 ORDER BY 1"],
    ["Review statuses", "SELECT status AS k, count(*)::int AS n FROM company_verifications GROUP BY 1 ORDER BY 1"],
    ["Location types", "SELECT location_type || CASE WHEN is_headquarters THEN ' (primary)' ELSE '' END AS k, count(*)::int AS n FROM company_locations GROUP BY 1 ORDER BY 1"],
    ["Companies with a primary HQ", "SELECT 'companies' AS k, count(DISTINCT company_id)::int AS n FROM company_locations WHERE is_headquarters"],
    ["Additional headquarters", "SELECT c.display_name || ': ' || l.location_name AS k, 1 AS n FROM company_locations l JOIN companies c ON c.id = l.company_id WHERE l.location_type = 'headquarters' AND NOT l.is_headquarters ORDER BY 1"],
    ["Field evidence by field", "SELECT field_name AS k, count(*)::int AS n FROM company_field_evidence GROUP BY 1 ORDER BY 1"],
    ["Field evidence by basis", "SELECT basis AS k, count(*)::int AS n FROM company_field_evidence GROUP BY 1 ORDER BY 1"],
    ["Field evidence by status", "SELECT verification_status AS k, count(*)::int AS n FROM company_field_evidence GROUP BY 1 ORDER BY 1"],
    ["Sources by platform", "SELECT platform AS k, count(*)::int AS n FROM research_sources GROUP BY 1 ORDER BY 1"],
  ];
  out("\nSummary");
  for (const [label, sql] of queries) {
    const { rows } = await client.query<{ k: string; n: number }>(sql);
    out(`  ${label}: ${rows.map((row) => (row.n === 1 && label === "Additional headquarters" ? row.k : `${row.k}=${row.n}`)).join("; ")}`);
  }
}

async function main() {
  const { database, verifyOnly, allowOverwrite, researchRoot } = parseArguments(process.argv.slice(2));
  out(`Research exports: ${researchRoot}`);
  const exports = await loadResearchExports(researchRoot);
  const plan = buildImportPlan(exports);
  const client = await pool.connect();
  try {
    await assertTarget(client, database);
    const results = verifyOnly
      ? [...(await compareWithExports(client, plan)), ...(await integrityChecks(client))]
      : await importPlan(client, plan, allowOverwrite);
    await assertTarget(client, database);
    out("\nVerification");
    for (const result of results) out(`  ${result.ok ? "PASS" : "FAIL"}  ${result.name}: ${result.detail}`);
    await summary(client);
    const failed = results.filter((result) => !result.ok).length;
    out(`\nVerification ${failed ? "FAILED" : "PASSED"}: ${results.length - failed}/${results.length} checks passed.`);
    if (failed) process.exitCode = 1;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

try {
  await main();
} catch (error) {
  if (error instanceof RowImportError) {
    process.stderr.write(`${await describeFailure(error)}\n`);
  } else if (error instanceof ExportError) {
    process.stderr.write(`Export check failed; nothing was imported.\n${error.message}\n`);
  } else {
    process.stderr.write(`${(error as Error).message}\n`);
  }
  process.exitCode = 1;
} finally {
  await pool.end();
}
