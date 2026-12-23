import pg from "pg";
import { config } from "../config.js";
import { logger } from "../logger.js";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  ssl: config.DATABASE_SSL ? { rejectUnauthorized: true } : false,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: config.DATABASE_CONNECTION_TIMEOUT_MS,
  statement_timeout: config.DATABASE_STATEMENT_TIMEOUT_MS,
});

pool.on("error", (error) => {
  logger.error({ err: error }, "Unexpected idle PostgreSQL client error");
});
