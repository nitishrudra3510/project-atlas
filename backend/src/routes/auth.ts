import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { pool } from "../db/pool.js";
import { AppError } from "../errors/app-error.js";
import { PASSWORD_MAX_LENGTH, timingDummyHash, verifyPassword } from "../auth/password.js";
import { issueAccessToken } from "../auth/token.js";
import { authNotConfigured, requireAdmin } from "../middleware/authenticate.js";
import { runWithSharedLoginRateLimit } from "../services/shared-login-rate-limiter.js";

const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(320)),
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  })
  .strict();

const invalidCredentials = () => new AppError("Invalid e-mail or password", 401, "INVALID_CREDENTIALS");

export const authRouter = Router();

authRouter.use((_request, response, next) => {
  response.set("Cache-Control", "no-store");
  next();
});

authRouter.post("/login", async (request, response) => {
  const secret = config.AUTH_TOKEN_SECRET;
  if (!secret) throw authNotConfigured();
  const { email, password } = loginSchema.parse(request.body ?? {});
  const keys = [`ip:${request.ip ?? "unknown"}`, `email:${email}`];
  const attempt = await runWithSharedLoginRateLimit(
    keys,
    config.LOGIN_RATE_LIMIT_MAX_FAILURES,
    config.LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60_000,
    secret,
    async (client) => {
      const result = await client.query<{
        id: string;
        email: string;
        display_name: string;
        password_hash: string;
        is_active: boolean;
      }>(
        "SELECT id, email, display_name, password_hash, is_active FROM admin_users WHERE email = $1",
        [email],
      );
      const admin = result.rows[0];
      const passwordMatches = await verifyPassword(password, admin?.password_hash ?? (await timingDummyHash()));
      return admin && admin.is_active && passwordMatches ? admin : null;
    },
  );
  if (!attempt.allowed) {
    response.set("Retry-After", String(attempt.retryAfterSeconds));
    throw new AppError("Too many failed login attempts; try again later", 429, "TOO_MANY_LOGIN_ATTEMPTS");
  }
  const admin = attempt.value;
  if (!admin) {
    request.log?.warn({ event: "admin_login_failed" }, "Admin login failed");
    throw invalidCredentials();
  }

  const { token, expiresAt } = issueAccessToken(admin.id, secret, config.AUTH_TOKEN_TTL_MINUTES);
  request.log?.info({ event: "admin_login", adminId: admin.id }, "Admin logged in");
  response.json({
    data: {
      token_type: "Bearer",
      access_token: token,
      expires_at: expiresAt.toISOString(),
      admin: { id: admin.id, email: admin.email, display_name: admin.display_name },
    },
  });
});

authRouter.get("/me", requireAdmin, (request, response) => {
  response.json({ data: request.admin });
});
