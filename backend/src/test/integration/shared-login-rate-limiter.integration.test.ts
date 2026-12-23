import { spawn } from "node:child_process";
import pg from "pg";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  hashLoginBucketKey,
  runWithSharedLoginRateLimit,
} from "../../services/shared-login-rate-limiter.js";
import {
  WRITE_DATABASE,
  assertSyntheticOnlyDatabase,
  connectExpected,
  requireSyntheticWriteDatabase,
} from "./helpers.js";

const url = process.env.ATLAS_IT_WRITE_DATABASE_URL;
const secret = randomBytes(48).toString("base64url");
const runId = randomBytes(12).toString("hex");
const cleanupKeys = new Set<string>();

function keys(suffix: string): string[] {
  const result = [`ip:integration-${runId}-${suffix}`, `email:integration-${runId}-${suffix}@example.test`];
  result.forEach((key) => cleanupKeys.add(key));
  return result;
}

describe.skipIf(!url)(`shared login rate limiter against ${WRITE_DATABASE}`, () => {
  let firstInstance: pg.Pool;
  let secondInstance: pg.Pool;
  let cleanup: pg.Pool;

  beforeAll(async () => {
    const target = requireSyntheticWriteDatabase(url!);
    const guard = await connectExpected(url!, target);
    try {
      await assertSyntheticOnlyDatabase(guard);
    } finally {
      await guard.end();
    }
    firstInstance = new pg.Pool({ connectionString: url, max: 1 });
    secondInstance = new pg.Pool({ connectionString: url, max: 1 });
    cleanup = new pg.Pool({ connectionString: url, max: 1 });
  });

  afterAll(async () => {
    if (cleanup) {
      const hashes = [...cleanupKeys].map((key) => hashLoginBucketKey(secret, key));
      if (hashes.length) {
        await cleanup.query(
          "DELETE FROM admin_login_rate_limits WHERE key_hash = ANY($1::char(64)[])",
          [hashes],
        );
      }
      await cleanup.end();
    }
    await firstInstance?.end();
    await secondInstance?.end();
  });

  it("enforces the threshold and lets the window expire", async () => {
    const attemptKeys = keys("threshold");
    const fail = async () => null;
    expect((await runWithSharedLoginRateLimit(attemptKeys, 2, 60_000, secret, fail, firstInstance)).allowed).toBe(true);
    expect((await runWithSharedLoginRateLimit(attemptKeys, 2, 60_000, secret, fail, firstInstance)).allowed).toBe(true);
    const blocked = await runWithSharedLoginRateLimit(attemptKeys, 2, 60_000, secret, fail, firstInstance);
    expect(blocked).toMatchObject({ allowed: false });
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    const expiryKeys = keys("expiry");
    expect((await runWithSharedLoginRateLimit(expiryKeys, 1, 100, secret, fail, firstInstance)).allowed).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const afterExpiry = await runWithSharedLoginRateLimit(expiryKeys, 1, 100, secret, fail, firstInstance);
    expect(afterExpiry).toMatchObject({ allowed: true, value: null });
    await runWithSharedLoginRateLimit(expiryKeys, 1, 100, secret, async () => ({ id: "success" }), firstInstance);
  });

  it("shares failures between independent application pools and clears them after successful login", async () => {
    const attemptKeys = keys("instances");
    const first = await runWithSharedLoginRateLimit(attemptKeys, 2, 60_000, secret, async () => null, firstInstance);
    expect(first.allowed).toBe(true);

    const second = await runWithSharedLoginRateLimit(attemptKeys, 2, 60_000, secret, async () => null, secondInstance);
    expect(second.allowed).toBe(true);

    const blocked = await runWithSharedLoginRateLimit(attemptKeys, 2, 60_000, secret, async () => ({ id: "should-not-run" }), firstInstance);
    expect(blocked).toMatchObject({ allowed: false });

    const successKeys = keys("successful-login");
    await runWithSharedLoginRateLimit(successKeys, 2, 60_000, secret, async () => null, firstInstance);
    const successful = await runWithSharedLoginRateLimit(successKeys, 2, 60_000, secret, async () => ({ id: "admin" }), secondInstance);
    expect(successful).toMatchObject({ allowed: true, value: { id: "admin" } });
    const nextFailure = await runWithSharedLoginRateLimit(successKeys, 2, 60_000, secret, async () => null, firstInstance);
    expect(nextFailure).toMatchObject({ allowed: true, value: null });
    await runWithSharedLoginRateLimit(attemptKeys, 2, 60_000, secret, async () => ({ id: "admin" }), secondInstance);
  });

  it("shares the threshold across separate Node.js application processes", async () => {
    const attemptKeys = keys("cross-process");
    const workerKey = `integration-${runId}-cross-process`;
    const worker = () => new Promise<{ status: number; stdout: string }>((resolve) => {
      const child = spawn(process.execPath, ["--import", "tsx", path.resolve("src/test/shared-login-rate-limit-worker.ts")], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL: url!,
          AUTH_TOKEN_SECRET: secret,
          ATLAS_TEST_RATE_LIMIT_KEY: workerKey,
          ATLAS_TEST_RATE_LIMIT_SECRET: secret,
        },
        stdio: ["ignore", "pipe", "ignore"],
      });
      let stdout = "";
      child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
      child.on("error", () => resolve({ status: -1, stdout }));
      child.on("close", (status) => resolve({ status: status ?? -1, stdout }));
    });

    const results = await Promise.all([worker(), worker(), worker()]);
    expect(results.map((result) => result.status)).toEqual([0, 0, 0]);
    const outcomes = results.map((result) => JSON.parse(result.stdout.trim()) as { allowed: boolean });
    expect(outcomes.filter((result) => result.allowed)).toHaveLength(2);
    expect(outcomes.filter((result) => !result.allowed)).toHaveLength(1);
    expect(attemptKeys).toEqual([
      `ip:integration-${runId}-cross-process`,
      `email:integration-${runId}-cross-process@example.test`,
    ]);
  });

  it("fails closed when the shared database is unavailable", async () => {
    const unavailable = new pg.Pool({
      host: "127.0.0.1",
      port: 1,
      database: "unavailable",
      user: "unavailable",
      connectionTimeoutMillis: 100,
    });
    try {
      await expect(
        runWithSharedLoginRateLimit(keys("database-down"), 2, 1_000, secret, async () => null, unavailable),
      ).rejects.toMatchObject({ code: "ECONNREFUSED" });
    } finally {
      await unavailable.end();
    }
  });
});
