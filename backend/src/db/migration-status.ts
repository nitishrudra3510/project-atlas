import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/** The ordered SQL migrations shipped with this code. The path is the same from src/ and dist/. */
export const MIGRATIONS_DIRECTORY = fileURLToPath(new URL("../../../database/migrations/", import.meta.url));

/** Migration file names, in the order the runner applies them. */
export async function listMigrationFiles(directory = MIGRATIONS_DIRECTORY): Promise<string[]> {
  return (await readdir(directory)).filter((file) => /^\d+_.+\.sql$/.test(file)).sort();
}

interface Queryable {
  query<R extends object>(text: string): Promise<{ rows: R[] }>;
}

const HISTORY_SCHEMAS_QUERY =
  "SELECT schemaname FROM pg_catalog.pg_tables WHERE tablename = 'atlas_migrations' ORDER BY schemaname";
export const MIGRATION_HISTORY_DIAGNOSTICS_QUERY = `
  SELECT current_database() AS database_name,
         current_user AS database_user,
         current_schema() AS current_schema,
         current_setting('search_path') AS search_path,
         to_regclass('atlas_migrations')::text AS resolved_migration_table,
         to_regclass('public.atlas_migrations')::text AS public_migration_table,
         COALESCE((
           SELECT array_agg(schemaname::text ORDER BY schemaname)
             FROM pg_catalog.pg_tables
            WHERE tablename = 'atlas_migrations'
         ), ARRAY[]::text[]) AS schemas
`;

export type MigrationHistoryStatus = "not_found" | "wrong_schema" | "pending" | "current";

export interface MigrationHistoryInspection {
  status: MigrationHistoryStatus;
  schemas: string[];
  pendingMigrations: string[];
  diagnostics: {
    databaseName: string;
    databaseUser: string;
    currentSchema: string | null;
    searchPath: string;
    resolvedMigrationTable: string | null;
    publicMigrationTable: string | null;
  };
}

/** Lists every schema containing a real atlas_migrations table. */
export async function listMigrationHistorySchemas(database: Queryable): Promise<string[]> {
  const { rows } = await database.query<{ schemaname: string }>(HISTORY_SCHEMAS_QUERY);
  return rows.map((row) => row.schemaname);
}

/**
 * The runner may bootstrap a missing history table in public, but must never create
 * a second history table when one already exists outside or alongside public.
 */
export function migrationHistoryTableAction(schemas: string[]): "create" | "use" {
  if (schemas.length === 0) return "create";
  if (schemas.length === 1 && schemas[0] === "public") return "use";
  throw new Error("Refusing migration runner: atlas_migrations exists outside or alongside public; no duplicate history table was created.");
}

/** Read-only migration state. History is accepted only from the public schema. */
export async function inspectMigrationHistory(
  database: Queryable,
  expected: string[],
): Promise<MigrationHistoryInspection> {
  const { rows: diagnosticRows } = await database.query<{
    database_name: string;
    database_user: string;
    current_schema: string | null;
    search_path: string;
    resolved_migration_table: string | null;
    public_migration_table: string | null;
    schemas: string[];
  }>(MIGRATION_HISTORY_DIAGNOSTICS_QUERY);
  const diagnosticRow = diagnosticRows[0];
  if (!diagnosticRow) throw new Error("PostgreSQL returned no migration schema diagnostics.");
  const schemas = diagnosticRow.schemas;
  const diagnostics = {
    databaseName: diagnosticRow.database_name,
    databaseUser: diagnosticRow.database_user,
    currentSchema: diagnosticRow.current_schema,
    searchPath: diagnosticRow.search_path,
    resolvedMigrationTable: diagnosticRow.resolved_migration_table,
    publicMigrationTable: diagnosticRow.public_migration_table,
  };
  if (schemas.length === 0) return { status: "not_found", schemas, pendingMigrations: [], diagnostics };
  if (schemas.length !== 1 || schemas[0] !== "public") {
    return { status: "wrong_schema", schemas, pendingMigrations: [], diagnostics };
  }

  const { rows: historyRows } = await database.query<{ name: string }>("SELECT name FROM public.atlas_migrations");
  const applied = new Set(historyRows.map((row) => row.name));
  const pendingMigrations = expected.filter((name) => !applied.has(name));
  return {
    status: pendingMigrations.length ? "pending" : "current",
    schemas,
    pendingMigrations,
    diagnostics,
  };
}
