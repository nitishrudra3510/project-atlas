import type { RequestHandler } from "express";
import { config } from "../config.js";
import { pool } from "../db/pool.js";
import { AppError } from "../errors/app-error.js";
import { verifyAccessToken } from "../auth/token.js";

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  display_name: string;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AuthenticatedAdmin;
    }
  }
}

export const authNotConfigured = () =>
  new AppError("Admin authentication is not configured on this server", 503, "AUTH_NOT_CONFIGURED");

const unauthorized = () => new AppError("Authentication is required", 401, "UNAUTHORIZED");

/**
 * Requires `Authorization: Bearer <token>` for an active admin. The admin row is re-read on every
 * request, so deactivation, or any change to the row (such as a password reset), revokes older tokens.
 * The schema has no roles: every active admin user may use every admin endpoint.
 */
export const requireAdmin: RequestHandler = async (request, _response, next) => {
  const secret = config.AUTH_TOKEN_SECRET;
  if (!secret) throw authNotConfigured();
  const match = /^Bearer ([A-Za-z0-9_\-.]+)$/.exec(request.get("authorization") ?? "");
  if (!match?.[1]) throw unauthorized();
  const claims = verifyAccessToken(match[1], secret);
  if (!claims || !/^[0-9a-f-]{36}$/i.test(claims.sub)) throw unauthorized();

  const result = await pool.query<AuthenticatedAdmin & { is_active: boolean; updated_epoch: number }>(
    `SELECT id, email, display_name, is_active, floor(extract(epoch FROM updated_at))::bigint AS updated_epoch
       FROM admin_users WHERE id = $1`,
    [claims.sub],
  );
  const admin = result.rows[0];
  if (!admin || !admin.is_active || Number(admin.updated_epoch) > claims.iat) throw unauthorized();
  request.admin = { id: admin.id, email: admin.email, display_name: admin.display_name };
  next();
};
