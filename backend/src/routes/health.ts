import { Router } from "express";
import {
  inspectMigrationHistory,
  listMigrationFiles,
  type MigrationHistoryInspection,
} from "../db/migration-status.js";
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

  let migrationHistory: MigrationHistoryInspection;
  try {
    migrationHistory = await inspectMigrationHistory(pool, await migrationFiles());
  } catch (error) {
    logger.warn({ err: error }, "Readiness check could not verify the migration history");
    response.status(503).json({
      status: "not_ready",
      database: "connected",
      migrations: "unverified",
      migration_history: "unverified",
    });
    return;
  }

  const searchPathMismatch = Boolean(
    migrationHistory.diagnostics.publicMigrationTable &&
      !migrationHistory.diagnostics.resolvedMigrationTable,
  );

  if (migrationHistory.status === "not_found") {
    logger.warn({ migrationHistory: migrationHistory.diagnostics }, "Readiness check could not find public.atlas_migrations");
    response.status(503).json({
      status: "not_ready",
      database: "connected",
      migrations: "unverified",
      migration_history: "not_found",
    });
    return;
  }

  if (migrationHistory.status === "wrong_schema") {
    logger.warn({
      schemas: migrationHistory.schemas,
      migrationHistory: migrationHistory.diagnostics,
    }, "Readiness check found atlas_migrations outside the public schema");
    response.status(503).json({
      status: "not_ready",
      database: "connected",
      migrations: "unverified",
      migration_history: "wrong_schema",
    });
    return;
  }

  if (migrationHistory.status === "pending") {
    logger.warn({ pendingMigrations: migrationHistory.pendingMigrations }, "Readiness check found pending database migrations");
    response.status(503).json({
      status: "not_ready",
      database: "connected",
      migrations: "pending",
      migration_history: "public",
      search_path_mismatch: searchPathMismatch,
      pending_migrations: migrationHistory.pendingMigrations.length,
    });
    return;
  }
  response.status(200).json({
    status: "ready",
    database: "connected",
    migrations: "current",
    migration_history: "public",
    search_path_mismatch: searchPathMismatch,
  });
});
