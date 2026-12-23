import { fileURLToPath } from "node:url";
import { isIP } from "node:net";
import dotenv from "dotenv";
import { z } from "zod";

// The .env file is at the repository root, while npm workspaces run the backend from backend/.
// The path is the same from src/ and dist/. Variables that are already set take precedence.
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const trustedProxyCidrs = z
  .string()
  .default("")
  .transform((value) => value.split(",").map((cidr) => cidr.trim()).filter(Boolean))
  .superRefine((cidrs, context) => {
    for (const cidr of cidrs) {
      const [address, prefix, ...extra] = cidr.split("/");
      const version = isIP(address ?? "");
      const prefixIsValid =
        prefix === undefined ||
        (/^\d+$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : version === 6 ? 128 : 0));
      if (extra.length > 0 || version === 0 || !prefixIsValid || prefix === "0") {
        context.addIssue({ code: "custom", message: `Invalid trusted proxy CIDR: ${cidr}` });
      }
    }
  });

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().url(),
  DATABASE_SSL: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  DATABASE_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(250).max(120_000).default(5_000),
  DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(300_000).default(60_000),
  CORS_ORIGIN: z.string().url().default("http://localhost:5173"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  // HMAC secret for admin access tokens. Without it, admin login and admin routes answer 503.
  AUTH_TOKEN_SECRET: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(32, "AUTH_TOKEN_SECRET must be at least 32 characters").optional(),
  ),
  AUTH_TOKEN_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
  LOGIN_RATE_LIMIT_MAX_FAILURES: z.coerce.number().int().min(1).max(100).default(5),
  LOGIN_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  // Deprecated boolean retained to fail safely for old configurations that trusted every proxy.
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  TRUSTED_PROXY_CIDRS: trustedProxyCidrs,
}).refine((value) => value.NODE_ENV !== "production" || value.AUTH_TOKEN_SECRET !== undefined, {
  message: "AUTH_TOKEN_SECRET is required in production",
  path: ["AUTH_TOKEN_SECRET"],
}).refine((value) => !value.TRUST_PROXY || value.TRUSTED_PROXY_CIDRS.length > 0, {
  message: "TRUST_PROXY=true is unsafe without TRUSTED_PROXY_CIDRS; configure explicit proxy networks",
  path: ["TRUST_PROXY"],
}).transform(({ TRUST_PROXY: _deprecatedTrustProxy, ...value }) => value);

export function parseConfig(environment: NodeJS.ProcessEnv) {
  const result = configSchema.safeParse(environment);
  if (!result.success) {
    const issues = result.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return result.data;
}

export const config = parseConfig(process.env);
