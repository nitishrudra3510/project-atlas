import { describe, expect, it } from "vitest";
import { FailureRateLimiter } from "../middleware/rate-limit.js";
import { buildCompanyFilter, buildOrderBy, companyListQuerySchema, likePattern } from "../services/company-discovery.js";
import { hashPassword, verifyPassword } from "./password.js";
import { issueAccessToken, verifyAccessToken } from "./token.js";

const SECRET = "unit-test-secret-that-is-at-least-32-characters";

describe("password hashing", () => {
  it("hashes with a random salt and verifies only the right password", async () => {
    const first = await hashPassword("correct horse battery staple");
    const second = await hashPassword("correct horse battery staple");
    expect(first).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword("correct horse battery staple", first)).toBe(true);
    expect(await verifyPassword("correct horse battery stapl", first)).toBe(false);
    expect(await verifyPassword("anything", "not-a-hash")).toBe(false);
  });

  it("refuses passwords outside the length policy", async () => {
    await expect(hashPassword("short")).rejects.toThrow(/12-256/);
  });
});

describe("access tokens", () => {
  it("round-trips claims and rejects tampering, other secrets and expiry", () => {
    const now = Date.UTC(2026, 11, 17, 12);
    const { token, expiresAt } = issueAccessToken("6f2c1c1e-8a1f-4d43-9c55-0d6f5f2a8b11", SECRET, 60, now);
    expect(expiresAt.toISOString()).toBe("2026-12-17T13:00:00.000Z");
    expect(verifyAccessToken(token, SECRET, now)?.sub).toBe("6f2c1c1e-8a1f-4d43-9c55-0d6f5f2a8b11");
    expect(verifyAccessToken(token, `${SECRET}x`, now)).toBeNull();
    expect(verifyAccessToken(token, SECRET, now + 60 * 60_000)).toBeNull();
    const [header, , signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: "someone-else", iat: 0, exp: 9_999_999_999, iss: "project-atlas", aud: "project-atlas-admin" })).toString("base64url");
    expect(verifyAccessToken(`${header}.${forged}.${signature}`, SECRET, now)).toBeNull();
    expect(verifyAccessToken("a.b", SECRET, now)).toBeNull();
  });
});

describe("login rate limiter", () => {
  it("blocks a key after the configured failures until the window ends", () => {
    const limiter = new FailureRateLimiter(2, 60_000);
    const keys = ["ip:1", "email:a@example.com"];
    limiter.recordFailure(keys, 0);
    expect(limiter.retryAfterSeconds(keys, 1)).toBe(0);
    limiter.recordFailure(keys, 2);
    expect(limiter.retryAfterSeconds(["ip:1"], 3)).toBe(60);
    expect(limiter.retryAfterSeconds(["ip:2"], 3)).toBe(0);
    expect(limiter.retryAfterSeconds(keys, 60_001)).toBe(0);
    limiter.recordFailure(keys, 60_002);
    limiter.reset(keys);
    expect(limiter.retryAfterSeconds(keys, 60_003)).toBe(0);
  });
});

describe("company list query building", () => {
  it("keeps user input out of the SQL text", () => {
    const query = companyListQuerySchema.parse({ q: "x'; DROP TABLE companies; --", country: "gb", business_type: "saas,b2b", sort: "employee_range", order: "desc" });
    const { where, params } = buildCompanyFilter(query);
    expect(where).not.toContain("DROP TABLE");
    expect(params).toEqual(["%x'; DROP TABLE companies; --%", ["GB"], ["SaaS", "B2B"]]);
    expect(buildOrderBy(query)).toMatch(/^ORDER BY array_position\(.*\) DESC NULLS LAST, c\.normalized_name ASC, c\.id$/);
  });

  it("escapes LIKE wildcards and accepts employee ranges with or without thousands separators", () => {
    expect(likePattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
    expect(companyListQuerySchema.parse({ employee_range: ["10001+", "1,001-5,000"] }).employee_range).toEqual(["10,001+", "1,001-5,000"]);
  });
});
