import { Router } from "express";
import { findPendingMigrations, listMigrationFiles } from "../db/migration-status.js";
import { pool } from "../db/pool.js";
import { logger } from "../logger.js";

export const healthRouter = Router();

// The migration files cannot change while the process runs; read them once, and again after a failure.
let expectedMigrations: Promise<string[]> | undefined;
const migrationFiles = () => {
  expectedMigrations ??= listMigrationFiles().catch((error: unknown) => {
    expectedMigrations = undefined;
    throw error;
  });
  return expectedMigrations;
};

healthRouter.get("/", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

/**
 * Ready only when PostgreSQL answers and has recorded every migration shipped with this code.
 * Read-only: it never applies migrations. Pending migration names are logged, not returned.
 */
healthRouter.get("/ready", async (_request, response) => {
  try {
    await pool.query("SELECT 1");
  } catch (error) {
    logger.warn({ err: error }, "Readiness check failed");
    response.status(503).json({
      status: "not_ready",
      database: "unavailable",
    });
    return;
  }

  let pending: string[];
  try {
    pending = await findPendingMigrations(pool, await migrationFiles());
  } catch (error) {
    logger.warn({ err: error }, "Readiness check could not verify the migration history");
    response.status(503).json({ status: "not_ready", database: "connected", migrations: "unverified" });
    return;
  }

  if (pending.length > 0) {
    logger.warn({ pendingMigrations: pending }, "Readiness check found pending database migrations");
    response.status(503).json({ status: "not_ready", database: "connected", migrations: "pending", pending_migrations: pending.length });
    return;
  }
  response.status(200).json({ status: "ready", database: "connected", migrations: "current" });
});
