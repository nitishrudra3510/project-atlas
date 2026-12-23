import { readFile } from "node:fs/promises";
import type { PoolClient } from "pg";
import { logger } from "../logger.js";
import { listMigrationFiles, listMigrationHistorySchemas, migrationHistoryTableAction } from "./migration-status.js";
import { pool } from "./pool.js";

const MIGRATION_LOCK_NAMESPACE = 1_666_889_540;
const MIGRATION_LOCK_ID = 1;

let client: PoolClient | undefined;
let lockAcquired = false;
let discardClient = false;

try {
  const migrationArgs = process.argv.slice(2);
  if (migrationArgs.length !== 2 || migrationArgs[0] !== "--database" || !migrationArgs[1]) {
    throw new Error("Usage: npm run db:migrate --workspace backend -- --database <expected-database-name>");
  }
  const expectedDatabase = migrationArgs[1];

  client = await pool.connect();
  const identity = await client.query<{ name: string }>("SELECT current_database() AS name");
  if (identity.rows[0]?.name !== expectedDatabase) {
    throw new Error(
      `Refusing database migrations: connected to '${identity.rows[0]?.name}', expected '${expectedDatabase}'.`,
    );
  }
  await client.query("SELECT pg_advisory_lock($1, $2)", [MIGRATION_LOCK_NAMESPACE, MIGRATION_LOCK_ID]);
  lockAcquired = true;
  await client.query("SET statement_timeout = 0");

  const historyAction = migrationHistoryTableAction(await listMigrationHistorySchemas(client));
  if (historyAction === "create") {
    await client.query(`
      CREATE TABLE public.atlas_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
  }

  const files = await listMigrationFiles();

  for (const name of files) {
    const alreadyApplied = await client.query(
      "SELECT 1 FROM public.atlas_migrations WHERE name = $1",
      [name],
    );
    if (alreadyApplied.rowCount) continue;

    const sql = await readFile(new URL(`../../../database/migrations/${name}`, import.meta.url), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO public.atlas_migrations (name) VALUES ($1)", [name]);
      await client.query("COMMIT");
      logger.info({ migration: name }, "Applied database migration");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
} catch (error) {
  logger.error({ err: error }, "Database migrations failed");
  process.exitCode = 1;
} finally {
  if (client && lockAcquired) {
    try {
      const { rows } = await client.query(
        "SELECT pg_advisory_unlock($1, $2) AS unlocked",
        [MIGRATION_LOCK_NAMESPACE, MIGRATION_LOCK_ID],
      );
      if (!rows[0]?.unlocked) {
        discardClient = true;
        logger.error("Migration advisory lock was not held during release; discarding the connection");
      }
    } catch (error) {
      discardClient = true;
      logger.error({ err: error }, "Migration advisory lock release failed; discarding the connection");
    }
  }
  client?.release(discardClient);
  await pool.end();
}
