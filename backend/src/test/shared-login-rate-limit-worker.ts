import { pool } from "../db/pool.js";
import { runWithSharedLoginRateLimit } from "../services/shared-login-rate-limiter.js";

const key = process.env.ATLAS_TEST_RATE_LIMIT_KEY;
const secret = process.env.ATLAS_TEST_RATE_LIMIT_SECRET;

if (!key || !secret) {
  process.stderr.write("Shared rate-limit worker configuration is incomplete\n");
  process.exitCode = 1;
} else {
  try {
    const result = await runWithSharedLoginRateLimit(
      [`ip:${key}`, `email:${key}@example.test`],
      2,
      60_000,
      secret,
      async () => null,
    );
    process.stdout.write(`${JSON.stringify({ allowed: result.allowed, retryAfterSeconds: result.retryAfterSeconds })}\n`);
  } catch {
    process.stderr.write("Shared rate-limit worker failed\n");
    process.exitCode = 1;
  }
}

await pool.end();
