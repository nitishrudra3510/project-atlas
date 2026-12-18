import type { QueryResult } from "pg";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "./app.js";
import { pool } from "./db/pool.js";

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
  });

  it("rejects malformed company pagination before querying the database", async () => {
    const query = vi.spyOn(pool, "query");
    const response = await request(app).get("/api/companies?page_size=invalid");
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(query).not.toHaveBeenCalled();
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
      String(text).includes("FROM companies c LEFT JOIN company_profiles") ? result([{ ...company }]) : result([])) as never);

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

  it("returns a structured 404 for unknown API routes", async () => {
    const response = await request(app).get("/api/not-a-route");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
