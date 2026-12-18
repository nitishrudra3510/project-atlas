import type { AdminUser, LoginResult } from "../api/types";

export interface Session {
  token: string;
  expiresAt: string;
  admin: AdminUser;
}

/**
 * The session lives in sessionStorage: it survives a reload, is limited to one tab, and is removed
 * when the tab closes. It is never written to localStorage, a URL or the console.
 */
const KEY = "atlas.admin.session";

export const isExpired = (session: Session, now = Date.now()) => !(Date.parse(session.expiresAt) > now);

export function readSession(): Session | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<Session> | null;
    if (typeof value?.token === "string" && typeof value.expiresAt === "string" && value.admin) return value as Session;
  } catch {
    // Unreadable storage is treated as signed out.
  }
  return null;
}

export function writeSession(session: Session | null) {
  try {
    if (session) sessionStorage.setItem(KEY, JSON.stringify(session));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked; the session then lasts until the page is reloaded.
  }
}

export const toSession = (result: LoginResult): Session => ({
  token: result.access_token,
  expiresAt: result.expires_at,
  admin: result.admin,
});
