import type { QueryResult } from "pg";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "./app.js";
import { issueAccessToken } from "./auth/token.js";
import { config } from "./config.js";
import { listMigrationFiles, MIGRATION_HISTORY_DIAGNOSTICS_QUERY } from "./db/migration-status.js";
import { pool } from "./db/pool.js";
import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { companiesRouter } from "./routes/companies.js";
import { filtersRouter } from "./routes/filters.js";
import { healthRouter } from "./routes/health.js";
import { industriesRouter, subcategoriesRouter } from "./routes/industries.js";

vi.mock("./config.js", () => ({
  config: {
    NODE_ENV: "test",
    PORT: 3001,
    DATABASE_URL: "postgresql://localhost/project_atlas_test",
    DATABASE_SSL: false,
    DATABASE_CONNECTION_TIMEOUT_MS: 5000,
    DATABASE_STATEMENT_TIMEOUT_MS: 60000,
    CORS_ORIGIN: "http://localhost:5173",
    LOG_LEVEL: "silent",
    AUTH_TOKEN_SECRET: undefined,
    AUTH_TOKEN_TTL_MINUTES: 60,
    LOGIN_RATE_LIMIT_MAX_FAILURES: 5,
    LOGIN_RATE_LIMIT_WINDOW_MINUTES: 15,
    TRUSTED_PROXY_CIDRS: ["127.0.0.0/8", "::1/128"],
  },
}));

afterAll(async () => {
  await pool.end();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const result = (rows: Record<string, unknown>[]): QueryResult => ({ rows, rowCount: rows.length, command: "SELECT", oid: 0, fields: [] });

const company = {
  id: "b2d4853c-fdb8-58fc-a3ab-dc03af00edd0",
  display_name: "Y Combinator",
  legal_name: null,
  website: "https://www.ycombinator.com/",
  description: "A company research test record.",
  verification_status: "partially_verified",
};

describe("API foundation", () => {
  it("serves liveness without requiring a database connection", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.headers["strict-transport-security"]).toBeUndefined();
  });

  describe("readiness", () => {
    /** Answers the connection, migration-table catalog, and public history queries. */
    const database = (
      history: () => string[],
      schemas: () => string[] = () => ["public"],
      currentSchema: () => string | null = () => "public",
      searchPath: () => string = () => '"$user", public',
    ) => {
      const statements: string[] = [];
      vi.spyOn(pool, "query").mockImplementation((async (text: string) => {
        statements.push(text);
        if (text === "SELECT 1") return result([{ "?column?": 1 }]);
        if (text === MIGRATION_HISTORY_DIAGNOSTICS_QUERY) {
          const foundSchemas = schemas();
          const visibleSchemas = new Set(searchPath().split(",").map((schema) => schema.trim().replaceAll('"', "")));
          const resolvedSchema = foundSchemas.find((schema) => visibleSchemas.has(schema));
          return result([{
            database_name: "atlas_test",
            database_user: "test",
            current_schema: currentSchema(),
            search_path: searchPath(),
            resolved_migration_table: resolvedSchema
              ? resolvedSchema === "public" ? "atlas_migrations" : `${resolvedSchema}.atlas_migrations`
              : null,
            public_migration_table: foundSchemas.includes("public")
              ? visibleSchemas.has("public") ? "atlas_migrations" : "public.atlas_migrations"
              : null,
            schemas: foundSchemas,
          }]);
        }
        if (text === "SELECT name FROM public.atlas_migrations") {
          return result(history().map((name) => ({ name })));
        }
        throw new Error(`Unexpected readiness query: ${text}`);
      }) as never);
      return statements;
    };

    it("is ready when every shipped migration is recorded, and only reads", async () => {
      const shipped = await listMigrationFiles();
      expect(shipped.length).toBeGreaterThan(0);
      const statements = database(() => shipped);
      const response = await request(app).get("/api/health/ready");
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: "ready",
        database: "connected",
        migrations: "current",
        migration_history: "public",
        search_path_mismatch: false,
      });
      expect(statements).toEqual([
        "SELECT 1",
        MIGRATION_HISTORY_DIAGNOSTICS_QUERY,
        "SELECT name FROM public.atlas_migrations",
      ]);
    });

    it("uses public history when the current search_path excludes public", async () => {
      const shipped = await listMigrationFiles();
      database(() => shipped, () => ["public"], () => "tenant", () => "tenant");
      const response = await request(app).get("/api/health/ready");
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: "ready",
        database: "connected",
        migrations: "current",
        migration_history: "public",
        search_path_mismatch: true,
      });
    });

    it("is not ready while a shipped migration is missing from the history", async () => {
      const shipped = await listMigrationFiles();
      database(() => shipped.slice(0, -1));
      const response = await request(app).get("/api/health/ready");
      expect(response.status).toBe(503);
      expect(response.body).toEqual({
        status: "not_ready",
        database: "connected",
        migrations: "pending",
        migration_history: "public",
        search_path_mismatch: false,
        pending_migrations: 1,
      });
      expect(JSON.stringify(response.body)).not.toContain(".sql");
    });

    it("distinguishes a missing migration history table", async () => {
      database(() => [], () => []);
      const response = await request(app).get("/api/health/ready");
      expect(response.status).toBe(503);
      expect(response.body).toEqual({
        status: "not_ready",
        database: "connected",
        migrations: "unverified",
        migration_history: "not_found",
      });
    });

    it("refuses to treat a history table in another schema as applied", async () => {
      const statements = database(() => [], () => ["atlas"]);
      const response = await request(app).get("/api/health/ready");
      expect(response.status).toBe(503);
      expect(response.body).toEqual({
        status: "not_ready",
        database: "connected",
        migrations: "unverified",
        migration_history: "wrong_schema",
      });
      expect(statements).toHaveLength(2);
    });

    it("still reports an unavailable database without checking migrations", async () => {
      const query = vi.spyOn(pool, "query").mockRejectedValue(Object.assign(new Error("connection refused"), { code: "ECONNREFUSED" }));
      const response = await request(app).get("/api/health/ready");
      expect(response.status).toBe(503);
      expect(response.body).toEqual({ status: "not_ready", database: "unavailable" });
      expect(query).toHaveBeenCalledTimes(1);
    });
  });

  it("allows only the configured CORS origin", async () => {
    const allowed = await request(app).options("/api/health").set("Origin", "http://localhost:5173").set("Access-Control-Request-Method", "GET");
    const rejected = await request(app).options("/api/health").set("Origin", "https://untrusted.example").set("Access-Control-Request-Method", "GET");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(rejected.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("sets HSTS only for HTTPS requests in production mode", async () => {
    const { config } = await import("./config.js");
    const trustedProxies = app.get("trust proxy");
    const original = config.NODE_ENV;
    config.NODE_ENV = "production";
    try {
      const insecure = await request(app).get("/api/health");
      const secure = await request(app).get("/api/health").set("X-Forwarded-Proto", "https");
      expect(insecure.headers["strict-transport-security"]).toBeUndefined();
      expect(secure.headers["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
      app.set("trust proxy", false);
      const spoofed = await request(app).get("/api/health").set("X-Forwarded-Proto", "https");
      expect(spoofed.headers["strict-transport-security"]).toBeUndefined();
    } finally {
      app.set("trust proxy", trustedProxies);
      config.NODE_ENV = original;
    }
  });

  it("rejects malformed company pagination before querying the database", async () => {
    const query = vi.spyOn(pool, "query");
    const response = await request(app).get("/api/companies?page_size=invalid");
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(query).not.toHaveBeenCalled();
  });

  it("maps database statement timeouts to a generic response", async () => {
    const query = vi.spyOn(pool, "query").mockRejectedValue(Object.assign(
      new Error("canceling statement due to statement timeout: SELECT secret_sql"),
      { code: "57014", severity: "ERROR" },
    ));
    const response = await request(app).get("/api/companies");
    expect(response.status).toBe(503);
    expect(response.body.error).toEqual({
      code: "DATABASE_TIMEOUT",
      message: "The database operation exceeded its time limit",
    });
    expect(JSON.stringify(response.body)).not.toContain("secret_sql");
    query.mockRestore();
  });

  it("fails closed with a generic response when PostgreSQL is unavailable", async () => {
    const { config } = await import("./config.js");
    const previousSecret = config.AUTH_TOKEN_SECRET;
    config.AUTH_TOKEN_SECRET = "test-auth-secret-that-is-long-enough-123";
    const connect = vi.spyOn(pool, "connect").mockRejectedValue(Object.assign(new Error("connection refused"), { code: "ECONNREFUSED" }));
    try {
      const response = await request(app).post("/api/auth/login").send({ email: "admin@example.com", password: "a valid password" });
      expect(response.status).toBe(503);
      expect(response.body.error).toEqual({
        code: "DATABASE_UNAVAILABLE",
        message: "The database is temporarily unavailable",
      });
    } finally {
      connect.mockRestore();
      config.AUTH_TOKEN_SECRET = previousSecret;
    }
  });

  it("returns public company names separately from optional legal names", async () => {
    const query = vi
      .spyOn(pool, "query")
      .mockResolvedValueOnce(result([{ total: 1 }]) as never)
      .mockResolvedValueOnce(result([{ ...company, logo_url: null, founded_year: null, employee_range: null, industry: null, subcategory: null, headquarters: null, countries: [], business_types: [] }]) as never);

    const response = await request(app).get("/api/companies");

    expect(response.status).toBe(200);
    expect(response.body.data[0]).toMatchObject({ display_name: "Y Combinator", legal_name: null });
    expect(response.body.pagination).toEqual({ page: 1, page_size: 20, total: 1, total_pages: 1 });
    expect(String(query.mock.calls[1]?.[0])).toContain("ORDER BY c.normalized_name ASC");
  });

  it("returns the public company name and empty collections from the detail endpoint", async () => {
    vi.spyOn(pool, "query").mockImplementation((async (text: string) =>
      String(text).includes("company_profile_documentation") ? result([{ ...company }]) : result([])) as never);

    const response = await request(app).get(`/api/companies/${company.id}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      display_name: "Y Combinator",
      legal_name: null,
      logo: null,
      products_services: [],
      business_types: [],
      contacts: [],
      locations: { headquarters: [], regional_headquarters: [], operating_offices: [], registered_offices: [], other: [] },
      sources: [],
      field_evidence: [],
    });
  });

  it("rejects invalid filters and sort fields before querying the database", async () => {
    const query = vi.spyOn(pool, "query");
    for (const path of ["/api/companies?sort=password_hash", "/api/companies?business_type=Unicorn", "/api/companies?country=XYZ", "/api/companies?unknown=1"]) {
      expect((await request(app).get(path)).status).toBe(400);
    }
    expect(query).not.toHaveBeenCalled();
  });

  it("answers 503 for admin login and admin routes when authentication is not configured", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: "admin@example.com", password: "irrelevant-password" });
    expect(login.status).toBe(503);
    expect(login.body.error.code).toBe("AUTH_NOT_CONFIGURED");
    expect((await request(app).post("/api/admin/companies").send({})).status).toBe(503);
  });

  describe("admin import history", () => {
    const secret = "import-history-test-secret-that-is-long-enough";
    const adminId = "8f2b0c7e-1d2a-4c55-9a40-3f6c1e9b7a11";
    const activeAdmin = {
      id: adminId,
      email: "import-admin@example.test",
      display_name: "Import Admin",
      is_active: true,
      updated_epoch: Math.floor(Date.now() / 1000) - 10,
    };

    afterEach(() => {
      (config as { AUTH_TOKEN_SECRET?: string }).AUTH_TOKEN_SECRET = undefined;
    });

    function mockImportHistory(rows: Record<string, unknown>[], total = rows.length) {
      (config as { AUTH_TOKEN_SECRET?: string }).AUTH_TOKEN_SECRET = secret;
      const query = vi.spyOn(pool, "query").mockImplementation((async (text: string) => {
        if (text.includes("FROM admin_users WHERE id = $1")) return result([activeAdmin]);
        if (text.includes("DELETE FROM admin_company_imports")) return result([]);
        if (text.includes("FROM admin_company_imports i")) return result(rows);
        if (text.includes("SELECT count(*)::int AS total FROM admin_company_imports")) return result([{ total }]);
        throw new Error(`Unexpected query: ${text}`);
      }) as never);
      return query;
    }

    it("requires an active authenticated administrator before reading history", async () => {
      (config as { AUTH_TOKEN_SECRET?: string }).AUTH_TOKEN_SECRET = secret;
      const query = vi.spyOn(pool, "query");
      const response = await request(app).get("/api/admin/imports");
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("UNAUTHORIZED");
      expect(query).not.toHaveBeenCalled();
    });

    it("returns an empty history with pagination for an authorized administrator", async () => {
      mockImportHistory([]);
      const token = issueAccessToken(adminId, secret, 5).token;
      const response = await request(app).get("/api/admin/imports").set("Authorization", `Bearer ${token}`);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ data: [], pagination: { page: 1, page_size: 25, total: 0 } });
    });

    it("returns populated history records with pagination", async () => {
      const row = {
        id: "4f6b6fd1-1f54-4d4a-9a0a-5fda2ed635f2",
        original_filename: "companies.csv",
        file_format: "csv",
        status: "completed",
        total_rows: 2,
        valid_rows: 2,
        invalid_rows: 0,
        duplicate_rows: 0,
        possible_duplicate_rows: 0,
        created_count: 2,
        skipped_count: 0,
        failed_count: 0,
        created_at: "2026-12-22T00:00:00.000Z",
        updated_at: "2026-12-22T00:00:00.000Z",
        completed_at: "2026-12-22T00:01:00.000Z",
        duration_ms: 60_000,
        administrator_name: "Import Admin",
        expires_at: "2027-01-21T00:00:00.000Z",
      };
      mockImportHistory([row], 1);
      const token = issueAccessToken(adminId, secret, 5).token;
      const response = await request(app).get("/api/admin/imports?page=1&page_size=25").set("Authorization", `Bearer ${token}`);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ data: [row], pagination: { page: 1, page_size: 25, total: 1 } });
    });

    it("returns an actionable unavailable response when import tables are missing", async () => {
      (config as { AUTH_TOKEN_SECRET?: string }).AUTH_TOKEN_SECRET = secret;
      vi.spyOn(pool, "query").mockImplementation((async (text: string) => {
        if (text.includes("FROM admin_users WHERE id = $1")) return result([activeAdmin]);
        throw Object.assign(new Error('relation "admin_company_imports" does not exist'), { code: "42P01", severity: "ERROR" });
      }) as never);
      const token = issueAccessToken(adminId, secret, 5).token;
      const response = await request(app).get("/api/admin/imports").set("Authorization", `Bearer ${token}`);
      expect(response.status).toBe(503);
      expect(response.body.error).toEqual({
        code: "IMPORT_SCHEMA_UNAVAILABLE",
        message: "Import Center is temporarily unavailable because its database schema is not ready. Contact your system administrator.",
      });
    });
  });

  describe("access control on every route (read from the routers, so new routes are covered too)", () => {
    const secret = "s".repeat(48);
    const adminId = "8f2b0c7e-1d2a-4c55-9a40-3f6c1e9b7a11";
    const withPath = (path: string) => path.replace(/:[A-Za-z]+/g, adminId);
    const routes = (router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] }) =>
      router.stack.flatMap((layer) => (layer.route ? Object.keys(layer.route.methods).map((method) => [method, layer.route!.path] as const) : []));
    const adminRoutes = routes(adminRouter).map(([method, path]) => [method, `/api/admin${withPath(path)}`] as const);

    afterEach(() => {
      (config as { AUTH_TOKEN_SECRET?: string }).AUTH_TOKEN_SECRET = undefined;
    });

    it("finds every admin route", () => {
      expect(adminRoutes.length).toBe(40);
      expect(adminRoutes).not.toContainEqual(["post", `/api/admin/companies/${adminId}/research-csv-sync`]);
      expect(adminRoutes).toEqual(expect.arrayContaining([
        ["post", "/api/admin/exports/preview"],
        ["post", "/api/admin/exports"],
        ["get", `/api/admin/companies/${adminId}/download`],
        ["post", "/api/admin/imports"],
        ["get", "/api/admin/imports"],
        ["get", `/api/admin/imports/${adminId}`],
        ["delete", `/api/admin/imports/${adminId}`],
        ["get", `/api/admin/imports/${adminId}/rows`],
        ["post", `/api/admin/imports/${adminId}/validate`],
        ["post", `/api/admin/imports/${adminId}/execute`],
        ["get", `/api/admin/imports/${adminId}/errors.csv`],
        ["get", `/api/admin/imports/${adminId}/summary.csv`],
        ["get", "/api/admin/imports/templates/basic.csv"],
        ["get", "/api/admin/imports/templates/complete.json"],
      ]));
    });

    it("rejects every admin route and /auth/me without a valid token, before any database query", async () => {
      (config as { AUTH_TOKEN_SECRET?: string }).AUTH_TOKEN_SECRET = secret;
      const query = vi.spyOn(pool, "query");
      const valid = issueAccessToken(adminId, secret, 5).token;
      const [header, payload, signature] = valid.split(".");
      const tokens: Record<string, string | undefined> = {
        missing: undefined,
        "wrong scheme": `Basic ${Buffer.from("admin:password").toString("base64")}`,
        malformed: "Bearer not-a-token",
        "other secret": `Bearer ${issueAccessToken(adminId, "x".repeat(48), 5).token}`,
        tampered: `Bearer ${header}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload!, "base64url").toString()), exp: 4102444800 })).toString("base64url")}.${signature}`,
        expired: `Bearer ${issueAccessToken(adminId, secret, 5, Date.now() - 10 * 60_000).token}`,
        "unsigned (alg none)": `Bearer ${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${payload}.`,
      };
      for (const [method, path] of [...adminRoutes, ["get", "/api/auth/me"] as const]) {
        for (const [kind, authorization] of Object.entries(tokens)) {
          const call = (request(app) as unknown as Record<string, (path: string) => request.Test>)[method]!(path);
          const response = await (authorization ? call.set("Authorization", authorization) : call).send({});
          expect(response.status, `${method.toUpperCase()} ${path} with ${kind} token`).toBe(401);
          expect(response.body.error.code).toBe("UNAUTHORIZED");
        }
      }
      expect(query).not.toHaveBeenCalled();
    });

    it("rejects a correctly signed token for an admin that does not exist", async () => {
      (config as { AUTH_TOKEN_SECRET?: string }).AUTH_TOKEN_SECRET = secret;
      vi.spyOn(pool, "query").mockResolvedValue(result([]));
      const response = await request(app).post("/api/admin/companies").set("Authorization", `Bearer ${issueAccessToken(adminId, secret, 5).token}`).send({});
      expect(response.status).toBe(401);
    });

    it("exposes only GET on the public routers, so no change is possible without the admin router", () => {
      for (const router of [companiesRouter, industriesRouter, subcategoriesRouter, filtersRouter, healthRouter]) {
        expect(routes(router).every(([method]) => method === "get")).toBe(true);
      }
      expect(routes(authRouter)).toEqual([["post", "/login"], ["get", "/me"]]);
    });
  });

  it("returns a structured 404 for unknown API routes", async () => {
    const response = await request(app).get("/api/not-a-route");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
