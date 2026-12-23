import { createHmac } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { pool as applicationPool } from "../db/pool.js";
import { logger } from "../logger.js";

export interface LoginRateLimitResult<T> {
  allowed: boolean;
  retryAfterSeconds: number;
  value?: T | null;
}

export function hashLoginBucketKey(secret: string, key: string): string {
  return createHmac("sha256", secret).update(key).digest("hex");
}

function advisoryLockParts(keyHash: string): [number, number] {
  const digest = Buffer.from(keyHash, "hex");
  return [digest.readInt32BE(0), digest.readInt32BE(4)];
}

export async function runWithSharedLoginRateLimit<T>(
  keys: string[],
  maxFailures: number,
  windowMs: number,
  secret: string,
  verify: (client: PoolClient) => Promise<T | null>,
  database: Pool = applicationPool,
): Promise<LoginRateLimitResult<T>> {
  const keyHashes = [...new Set(keys.map((key) => hashLoginBucketKey(secret, key)))].sort();
  const locks = keyHashes.map(advisoryLockParts);
  const client = await database.connect();
  let transactionStarted = false;
  let discardClient = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    for (const [first, second] of locks) {
      await client.query("SELECT pg_advisory_xact_lock($1, $2)", [first, second]);
    }

    await client.query(`
      WITH expired AS (
        SELECT key_hash
        FROM admin_login_rate_limits
        WHERE window_expires_at <= now()
        ORDER BY window_expires_at
        LIMIT 100
        FOR UPDATE SKIP LOCKED
      )
      DELETE FROM admin_login_rate_limits limits
      USING expired
      WHERE limits.key_hash = expired.key_hash
    `);

    const blocked = await client.query<{ retry_after: number }>(
      `SELECT greatest(1, ceil(extract(epoch FROM (window_expires_at - now()))))::int AS retry_after
       FROM admin_login_rate_limits
       WHERE key_hash = ANY($1::char(64)[])
         AND failure_count >= $2
         AND window_expires_at > now()
       ORDER BY retry_after DESC
       LIMIT 1`,
      [keyHashes, maxFailures],
    );
    if (blocked.rowCount) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return { allowed: false, retryAfterSeconds: blocked.rows[0]!.retry_after };
    }

    const value = await verify(client);
    if (value === null) {
      await client.query(
        `INSERT INTO admin_login_rate_limits (key_hash, failure_count, window_started_at, window_expires_at)
         SELECT key_hash, 1, now(), now() + ($2::int * interval '1 millisecond')
         FROM unnest($1::char(64)[]) AS keys(key_hash)
         ON CONFLICT (key_hash) DO UPDATE
         SET failure_count = CASE
               WHEN admin_login_rate_limits.window_expires_at <= now() THEN 1
               ELSE admin_login_rate_limits.failure_count + 1
             END,
             window_started_at = CASE
               WHEN admin_login_rate_limits.window_expires_at <= now() THEN now()
               ELSE admin_login_rate_limits.window_started_at
             END,
             window_expires_at = CASE
               WHEN admin_login_rate_limits.window_expires_at <= now()
                 THEN now() + ($2::int * interval '1 millisecond')
               ELSE admin_login_rate_limits.window_expires_at
             END`,
        [keyHashes, windowMs],
      );
    } else {
      await client.query("DELETE FROM admin_login_rate_limits WHERE key_hash = ANY($1::char(64)[])", [keyHashes]);
    }

    await client.query("COMMIT");
    transactionStarted = false;
    return { allowed: true, retryAfterSeconds: 0, value };
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        discardClient = true;
        logger.error({ err: rollbackError }, "Login rate-limit transaction rollback failed; discarding the connection");
      }
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}
