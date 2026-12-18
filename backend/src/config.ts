import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

// The .env file is at the repository root, while npm workspaces run the backend from backend/.
// The path is the same from src/ and dist/. Variables that are already set take precedence.
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().url(),
  DATABASE_SSL: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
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
  // Set to "true" only behind a trusted reverse proxy, so the client IP comes from X-Forwarded-For.
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
}).refine((value) => value.NODE_ENV !== "production" || value.AUTH_TOKEN_SECRET !== undefined, {
  message: "AUTH_TOKEN_SECRET is required in production",
  path: ["AUTH_TOKEN_SECRET"],
});

const result = configSchema.safeParse(process.env);

if (!result.success) {
  const issues = result.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration: ${issues}`);
}

export const config = result.data;
