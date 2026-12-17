import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";
import { logger } from "../logger.js";

const migrationsDirectory = fileURLToPath(
  new URL("../../../database/migrations/", import.meta.url),
);

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS atlas_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const files = (await readdir(migrationsDirectory))
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort();

  for (const name of files) {
    const alreadyApplied = await pool.query(
      "SELECT 1 FROM atlas_migrations WHERE name = $1",
      [name],
    );
    if (alreadyApplied.rowCount) continue;

    const sql = await readFile(new URL(`../../../database/migrations/${name}`, import.meta.url), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO atlas_migrations (name) VALUES ($1)", [name]);
      await client.query("COMMIT");
      logger.info({ migration: name }, "Applied database migration");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
} catch (error) {
  logger.error({ err: error }, "Database migrations failed");
  process.exitCode = 1;
} finally {
  await pool.end();
}
