import type { Pool, PoolClient } from "pg";
import { pool } from "./pool.js";
import { logger } from "../logger.js";

/** Runs `work` in one transaction; any error rolls everything back and is rethrown. */
export async function withTransaction<T>(
  work: (client: PoolClient) => Promise<T>,
  database: Pool = pool,
): Promise<T> {
  const client = await database.connect();
  let discardClient = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      discardClient = true;
      logger.error({ err: rollbackError }, "PostgreSQL rollback failed; discarding the connection");
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}
