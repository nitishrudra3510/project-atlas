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

/**
 * Migrations in `expected` that the database has not recorded in `atlas_migrations`.
 * Read-only. Throws when the history cannot be read, for example before the first migration.
 */
export async function findPendingMigrations(database: Queryable, expected: string[]): Promise<string[]> {
  const { rows } = await database.query<{ name: string }>("SELECT name FROM atlas_migrations");
  const applied = new Set(rows.map((row) => row.name));
  return expected.filter((name) => !applied.has(name));
}
