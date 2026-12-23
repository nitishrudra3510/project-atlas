import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTransaction } from "../../db/transaction.js";
import {
  WRITE_DATABASE,
  assertSyntheticOnlyDatabase,
  connectExpected,
  requireSyntheticWriteDatabase,
} from "./helpers.js";

const url = process.env.ATLAS_IT_WRITE_DATABASE_URL;

describe.skipIf(!url)(`PostgreSQL timeout behavior against ${WRITE_DATABASE}`, () => {
  let database: pg.Pool;

  beforeAll(async () => {
    const target = requireSyntheticWriteDatabase(url!);
    const guard = await connectExpected(url!, target);
    try {
      await assertSyntheticOnlyDatabase(guard);
    } finally {
      await guard.end();
    }
    database = new pg.Pool({
      connectionString: url,
      max: 1,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 100,
    });
  });

  afterAll(async () => {
    await database?.end();
  });

  it("executes a normal query within its statement timeout", async () => {
    const result = await database.query<{ value: number }>("SELECT 42 AS value");
    expect(result.rows[0]?.value).toBe(42);
  });

  it("rolls back a timed-out transaction and reuses the same connection", async () => {
    const before = await database.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");

    await expect(withTransaction(async (client) => {
      await client.query("CREATE TEMP TABLE atlas_timeout_probe (id integer)");
      await client.query("SELECT pg_sleep(0.3)");
    }, database)).rejects.toMatchObject({ code: "57014" });

    const after = await database.query<{ pid: number; relation: string | null }>(
      "SELECT pg_backend_pid() AS pid, to_regclass('pg_temp.atlas_timeout_probe') AS relation",
    );
    expect(after.rows[0]?.pid).toBe(before.rows[0]?.pid);
    expect(after.rows[0]?.relation).toBeNull();
  });
});
