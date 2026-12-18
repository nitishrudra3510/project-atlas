import { createHmac, timingSafeEqual } from "node:crypto";

/** Compact HS256 JWT signed with AUTH_TOKEN_SECRET. */
const ISSUER = "project-atlas";
const AUDIENCE = "project-atlas-admin";
const HEADER = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");

export interface AccessTokenClaims {
  sub: string;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
}

const sign = (input: string, secret: string) => createHmac("sha256", secret).update(input).digest();

export function issueAccessToken(adminId: string, secret: string, ttlMinutes: number, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const claims: AccessTokenClaims = { sub: adminId, iat, exp: iat + ttlMinutes * 60, iss: ISSUER, aud: AUDIENCE };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = sign(`${HEADER}.${payload}`, secret).toString("base64url");
  return { token: `${HEADER}.${payload}.${signature}`, expiresAt: new Date(claims.exp * 1000) };
}

/** Returns the claims of a well-formed, correctly signed, unexpired token; otherwise null. */
export function verifyAccessToken(token: string, secret: string, now = Date.now()): AccessTokenClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts as [string, string, string];
  if (header !== HEADER) return null;
  const expected = sign(`${header}.${payload}`, secret);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  let claims: Partial<AccessTokenClaims>;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<AccessTokenClaims>;
  } catch {
    return null;
  }
  if (
    typeof claims.sub !== "string" ||
    typeof claims.iat !== "number" ||
    typeof claims.exp !== "number" ||
    claims.iss !== ISSUER ||
    claims.aud !== AUDIENCE ||
    claims.exp <= Math.floor(now / 1000)
  ) {
    return null;
  }
  return claims as AccessTokenClaims;
}
