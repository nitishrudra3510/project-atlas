import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { authApi } from "../api/atlas";
import { configureAuth } from "../api/client";
import { isExpired, readSession, toSession, writeSession, type Session } from "./session";

type SignOutReason = "expired" | null;

interface AuthValue {
  session: Session | null;
  /** True while a session restored from storage is being confirmed with the API. */
  checking: boolean;
  /** Why the last session ended, so the login page can explain it. */
  endedBecause: SignOutReason;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => {
    const stored = readSession();
    if (stored && isExpired(stored)) {
      writeSession(null);
      return { session: null, ended: "expired" as const };
    }
    return { session: stored, ended: null };
  });
  const [session, setSession] = useState<Session | null>(initial.session);
  const [checking, setChecking] = useState(initial.session !== null);
  const [endedBecause, setEndedBecause] = useState<SignOutReason>(initial.ended);
  const current = useRef<Session | null>(initial.session);

  const replace = useCallback((next: Session | null, reason: SignOutReason) => {
    current.current = next;
    writeSession(next);
    setSession(next);
    setEndedBecause(reason);
  }, []);

  // Assigned during render so that child effects, which run first, already send the token.
  const configured = useRef(false);
  if (!configured.current) {
    configured.current = true;
    configureAuth({
      getToken: () => current.current?.token ?? null,
      onUnauthorized: () => {
        if (current.current) replace(null, "expired");
      },
    });
  }

  // The server may have revoked a stored token. A 401 clears it; other failures keep the session.
  useEffect(() => {
    if (!initial.session) return;
    const controller = new AbortController();
    authApi
      .me(controller.signal)
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [initial]);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => replace(null, "expired"), Math.max(0, Date.parse(session.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session, replace]);

  const value = useMemo<AuthValue>(
    () => ({
      session,
      checking,
      endedBecause,
      login: async (email, password) => replace(toSession(await authApi.login(email, password)), null),
      logout: () => replace(null, null),
    }),
    [session, checking, endedBecause, replace],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
