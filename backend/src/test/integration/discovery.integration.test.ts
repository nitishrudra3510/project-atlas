import type { Express } from "express";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { READ_DATABASE, connectExpected, fingerprint } from "./helpers.js";

const url = process.env.ATLAS_IT_READ_DATABASE_URL;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

describe.skipIf(!url)(`discovery API against ${READ_DATABASE} (read-only)`, () => {
  let app: Express;
  let sql: pg.Pool;
  let appPool: pg.Pool;
  let before: Record<string, string>;
  let companies = 0;

  const count = async (query: string) => (await sql.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${query}`)).rows[0]!.n;

  const ids = async (query: string, params: unknown[] = []) =>
    new Set((await sql.query<{ id: string }>(query, params)).rows.map((row) => row.id));
  const all = async (path: string) => {
    const found: string[] = [];
    for (let page = 1; ; page += 1) {
      const response = await request(app).get(`${path}${path.includes("?") ? "&" : "?"}page_size=100&page=${page}`);
      expect(response.status).toBe(200);
      found.push(...response.body.data.map((company: { id: string }) => company.id));
      if (page >= response.body.pagination.total_pages) return { ids: found, total: response.body.pagination.total };
    }
  };

  beforeAll(async () => {
    sql = await connectExpected(url!, READ_DATABASE);
    before = await fingerprint(sql);
    companies = await count("companies");
    process.env.DATABASE_URL = url;
    process.env.LOG_LEVEL = "silent";
    delete process.env.AUTH_TOKEN_SECRET;
    ({ app } = await import("../../app.js"));
    ({ pool: appPool } = await import("../../db/pool.js"));
    const { rows } = await appPool.query<{ name: string }>("SELECT current_database() AS name");
    expect(rows[0]?.name).toBe(READ_DATABASE);
  });

  afterAll(async () => {
    if (sql) {
      expect(await fingerprint(sql)).toEqual(before);
      await sql.end();
    }
    await appPool?.end();
  });

  describe("company listing and pagination", () => {
    it("returns the first page with accurate totals and summary fields", async () => {
      const response = await request(app).get("/api/companies");
      expect(response.status).toBe(200);
      expect(response.body.pagination).toEqual({ page: 1, page_size: 20, total: companies, total_pages: Math.ceil(companies / 20) });
      expect(response.body.data).toHaveLength(20);
      const first = response.body.data[0];
      expect(Object.keys(first).sort()).toEqual([
        "business_types", "countries", "description", "display_name", "documentation_status", "employee_range", "founded_year", "headquarters",
        "id", "identity_status", "industry", "legal_name", "logo_url", "missing_fields", "subcategory", "verification_status", "website",
      ]);
      const names = response.body.data.map((company: { display_name: string }) => company.display_name.toLowerCase());
      expect(names).toEqual([...names].sort((a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)));
    });

    it("pages through every company exactly once", async () => {
      const { ids: listed, total } = await all("/api/companies");
      expect(total).toBe(companies);
      expect(listed).toHaveLength(companies);
      expect(new Set(listed).size).toBe(companies);
      expect(new Set(listed)).toEqual(await ids("SELECT id FROM companies"));
    });

    it("returns an empty page past the end with the real total", async () => {
      const lastPage = Math.ceil(companies / 20);
      const response = await request(app).get(`/api/companies?page=${lastPage + 1}&page_size=20`);
      expect(response.status).toBe(200);
      expect(response.body.data).toEqual([]);
      expect(response.body.pagination).toMatchObject({ page: lastPage + 1, total: companies, total_pages: lastPage });
    });

    it.each([
      ["page_size=101", "page_size"],
      ["page_size=0", "page_size"],
      ["page=0", "page"],
      ["page=abc", "page"],
      ["limit=10", ""],
    ])("rejects invalid pagination %s", async (query, path) => {
      const response = await request(app).get(`/api/companies?${query}`);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
      expect(response.body.error.details[0].path).toBe(path);
    });

    it("reports a missing primary headquarters as null and lists every location country", async () => {
      const response = await request(app).get("/api/companies?q=stripe");
      const stripe = response.body.data.find((company: { display_name: string }) => company.display_name === "Stripe");
      expect(stripe.headquarters).toBeNull();
      expect(stripe.countries).toEqual(["IE", "US"]);
      expect(stripe.industry).toMatchObject({ slug: expect.any(String) });
    });
  });

  describe("search", () => {
    it("matches public names case-insensitively", async () => {
      const response = await request(app).get("/api/companies?q=STRIPE");
      expect(response.body.data.map((company: { display_name: string }) => company.display_name)).toContain("Stripe");
    });

    it("matches legal names that differ from the public name", async () => {
      const { rows } = await sql.query<{ id: string; legal_name: string }>(
        `SELECT id, legal_name FROM companies
          WHERE legal_name IS NOT NULL AND position(lower(display_name) IN lower(legal_name)) = 0
            AND position(lower(legal_name) IN lower(display_name)) = 0
          ORDER BY id LIMIT 1`,
      );
      const target = rows[0]!;
      const response = await request(app).get(`/api/companies?q=${encodeURIComponent(target.legal_name)}`);
      expect(response.body.data.map((company: { id: string }) => company.id)).toContain(target.id);
    });

    it("matches the same companies as an independent SQL search", async () => {
      const expected = await ids(
        `SELECT c.id FROM companies c WHERE c.display_name ILIKE '%bank%' OR c.legal_name ILIKE '%bank%' OR c.website ILIKE '%bank%'
            OR c.description ILIKE '%bank%' OR EXISTS (SELECT 1 FROM products_services p WHERE p.company_id = c.id AND p.name ILIKE '%bank%')`,
      );
      const { ids: listed } = await all("/api/companies?q=bank");
      expect(new Set(listed)).toEqual(expected);
      expect(expected.size).toBeGreaterThan(0);
    });

    it("treats LIKE wildcards literally", async () => {
      for (const term of ["%", "_", "\\"]) {
        const expected = await ids("SELECT id FROM companies WHERE position($1 IN display_name) > 0 OR position($1 IN coalesce(legal_name, '')) > 0 OR position($1 IN coalesce(website, '')) > 0 OR position($1 IN coalesce(description, '')) > 0 OR EXISTS (SELECT 1 FROM products_services p WHERE p.company_id = companies.id AND position($1 IN p.name) > 0)", [term]);
        const response = await request(app).get(`/api/companies?q=${encodeURIComponent(term)}&page_size=100`);
        expect(response.status).toBe(200);
        expect(response.body.pagination.total).toBe(expected.size);
      }
    });

    it("returns an empty result for a term nothing matches", async () => {
      const response = await request(app).get("/api/companies?q=zzzz-no-such-company-zzzz");
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ data: [], pagination: { total: 0, total_pages: 0 } });
    });
  });

  describe("filters", () => {
    const expectations: [string, string, unknown[]][] = [
      ["industry by slug", "SELECT DISTINCT cs.company_id AS id FROM company_subcategories cs JOIN industries i ON i.id = cs.industry_id WHERE i.slug = $1", []],
      ["subcategory", "SELECT DISTINCT cs.company_id AS id FROM company_subcategories cs JOIN subcategories s ON s.id = cs.subcategory_id WHERE s.slug = $1", []],
    ];

    it("filters by industry slug and by industry id identically", async () => {
      const { rows } = await sql.query<{ id: string; slug: string }>("SELECT id, slug FROM industries ORDER BY slug LIMIT 1 OFFSET 3");
      const industry = rows[0]!;
      const expected = await ids(expectations[0]![1], [industry.slug]);
      expect(new Set((await all(`/api/companies?industry=${industry.slug}`)).ids)).toEqual(expected);
      expect(new Set((await all(`/api/companies?industry=${industry.id}`)).ids)).toEqual(expected);
      expect(expected.size).toBeGreaterThan(0);
    });

    it("filters by subcategory", async () => {
      const { rows } = await sql.query<{ slug: string }>(
        "SELECT s.slug FROM subcategories s JOIN company_subcategories cs ON cs.subcategory_id = s.id GROUP BY s.slug ORDER BY count(*) DESC, s.slug LIMIT 1",
      );
      const slug = rows[0]!.slug;
      expect(new Set((await all(`/api/companies?subcategory=${slug}`)).ids)).toEqual(await ids(expectations[1]![1], [slug]));
    });

    it("filters by country across all location types", async () => {
      const expected = await ids("SELECT DISTINCT company_id AS id FROM company_locations WHERE country_code = 'GB'");
      expect(new Set((await all("/api/companies?country=gb")).ids)).toEqual(expected);
      expect(expected.size).toBeGreaterThan(0);
    });

    it("filters by location text (city, region or country)", async () => {
      const expected = await ids(
        "SELECT DISTINCT company_id AS id FROM company_locations WHERE locality ILIKE '%london%' OR region ILIKE '%london%' OR location_name ILIKE '%london%'",
      );
      expect(new Set((await all("/api/companies?location=London")).ids)).toEqual(expected);
      expect(expected.size).toBeGreaterThan(0);
    });

    it("filters by business type, case-insensitively, with OR inside one filter", async () => {
      const saas = await ids("SELECT company_id AS id FROM company_business_types WHERE business_type = 'SaaS'");
      expect(new Set((await all("/api/companies?business_type=saas")).ids)).toEqual(saas);
      const either = await ids("SELECT DISTINCT company_id AS id FROM company_business_types WHERE business_type IN ('B2C', 'Marketplace')");
      expect(new Set((await all("/api/companies?business_type=B2C&business_type=Marketplace")).ids)).toEqual(either);
      expect(new Set((await all("/api/companies?business_type=B2C,Marketplace")).ids)).toEqual(either);
    });

    it("filters by company size and founded-year range", async () => {
      const large = await ids("SELECT company_id AS id FROM company_profiles WHERE employee_range = '10,001+'");
      expect(new Set((await all(`/api/companies?employee_range=${encodeURIComponent("10,001+")}`)).ids)).toEqual(large);
      expect(new Set((await all("/api/companies?employee_range=10001%2B")).ids)).toEqual(large);
      const two = await ids("SELECT company_id AS id FROM company_profiles WHERE employee_range IN ('1,001-5,000', '10,001+')");
      expect(new Set((await all(`/api/companies?employee_range=${encodeURIComponent("1,001-5,000")}&employee_range=${encodeURIComponent("10,001+")}`)).ids)).toEqual(two);
      const founded = await ids("SELECT company_id AS id FROM company_profiles WHERE founded_year BETWEEN 1990 AND 2010");
      expect(new Set((await all("/api/companies?founded_from=1990&founded_to=2010")).ids)).toEqual(founded);
      expect(large.size).toBeGreaterThan(0);
      expect(founded.size).toBeGreaterThan(0);
    });

    it("filters by verification status", async () => {
      for (const status of ["verified", "partially_verified"]) {
        const response = await request(app).get(`/api/companies?verification_status=${status}`);
        expect(response.body.pagination.total).toBe(await count(`companies WHERE verification_status = '${status}'`));
      }
    });

    it("filters by identity status independently of the research status", async () => {
      const verified = await ids("SELECT id FROM companies WHERE identity_status = 'verified'");
      expect(new Set((await all("/api/companies?identity_status=verified")).ids)).toEqual(verified);
      const partial = await request(app).get("/api/companies?identity_status=verified&verification_status=partially_verified");
      expect(partial.body.pagination.total).toBe(await count("companies WHERE identity_status = 'verified' AND verification_status = 'partially_verified'"));
      expect(partial.body.pagination.total).toBeGreaterThan(0);
      const unverified = await request(app).get("/api/companies?identity_status=unverified");
      expect(unverified.body.pagination.total).toBe(companies - verified.size);
      expect((await request(app).get("/api/companies?identity_status=confirmed")).status).toBe(400);
    });

    it("filters by profile documentation, recomputed here from the stored fields", async () => {
      const missing = `(c.legal_name IS NULL)::int + (c.description IS NULL)::int + (NOT EXISTS (SELECT 1 FROM products_services x WHERE x.company_id = c.id))::int
        + (NOT EXISTS (SELECT 1 FROM company_business_types x WHERE x.company_id = c.id))::int
        + (NOT EXISTS (SELECT 1 FROM company_locations x WHERE x.company_id = c.id AND x.location_type = 'headquarters'))::int
        + (p.founded_year IS NULL)::int + (p.employee_range IS NULL)::int + (p.official_logo_url IS NULL)::int + (p.official_linkedin_url IS NULL)::int + (p.public_contact_url IS NULL)::int
        + (NOT EXISTS (SELECT 1 FROM company_contacts x WHERE x.company_id = c.id AND x.contact_type = 'email'))::int
        + (NOT EXISTS (SELECT 1 FROM company_contacts x WHERE x.company_id = c.id AND x.contact_type = 'phone'))::int`;
      for (const [status, rule] of [["fully_documented", "= 0"], ["partially_documented", "BETWEEN 1 AND 6"], ["limited_information", "> 6"]]) {
        const expected = await ids(`SELECT c.id FROM companies c LEFT JOIN company_profiles p ON p.company_id = c.id WHERE ${missing} ${rule}`);
        expect(new Set((await all(`/api/companies?documentation_status=${status}`)).ids), status).toEqual(expected);
      }
    });

    it("combines filters with AND semantics", async () => {
      const country = await ids("SELECT DISTINCT company_id AS id FROM company_locations WHERE country_code = 'US'");
      const b2b = await ids("SELECT company_id AS id FROM company_business_types WHERE business_type = 'B2B'");
      const verified = await ids("SELECT id FROM companies WHERE verification_status = 'verified'");
      const expected = new Set([...country].filter((id) => b2b.has(id) && verified.has(id)));
      const { ids: listed } = await all("/api/companies?country=US&business_type=B2B&verification_status=verified");
      expect(new Set(listed)).toEqual(expected);
      expect(expected.size).toBeGreaterThan(0);
      expect(expected.size).toBeLessThan(country.size);

      const { rows } = await sql.query<{ slug: string }>(
        `SELECT i.slug FROM industries i JOIN company_subcategories cs ON cs.industry_id = i.id
           JOIN company_locations l ON l.company_id = cs.company_id WHERE l.country_code = 'US'
          GROUP BY i.slug ORDER BY count(DISTINCT cs.company_id) DESC, i.slug LIMIT 1`,
      );
      const industry = await ids(expectations[0]![1], [rows[0]!.slug]);
      const both = new Set([...industry].filter((id) => country.has(id)));
      expect(new Set((await all(`/api/companies?industry=${rows[0]!.slug}&country=US`)).ids)).toEqual(both);
    });

    it("returns an empty result for well-formed values that match nothing", async () => {
      for (const query of ["industry=no-such-industry", "country=AQ", "founded_from=2099", "q=stripe&country=JP"]) {
        const response = await request(app).get(`/api/companies?${query}`);
        expect(response.status).toBe(200);
        expect(response.body.pagination.total).toBe(0);
      }
    });

    it.each([
      ["business_type=Unicorn", "business_type.0"],
      ["employee_range=100-200", "employee_range.0"],
      ["country=GBR", "country.0"],
      ["verification_status=approved", "verification_status.0"],
      ["industry=Bad%20Slug", "industry.0"],
      ["founded_from=2010&founded_to=1990", "founded_from"],
      ["founded_from=nineteen", "founded_from"],
      ["industy=fintech", ""],
    ])("rejects invalid filter %s", async (query, path) => {
      const response = await request(app).get(`/api/companies?${query}`);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
      expect(response.body.error.details.map((detail: { path: string }) => detail.path)).toContain(path);
    });
  });

  describe("sorting", () => {
    const sortKeys = async (query: string, key: string) => {
      const response = await request(app).get(`/api/companies?${query}&page_size=100`);
      expect(response.status).toBe(200);
      return response.body.data.map((company: Record<string, unknown>) => company[key]);
    };
    const ordinal = (values: readonly string[]) => (value: unknown) => (value === null ? Infinity : values.indexOf(value as string));
    const isSorted = (values: number[], descending = false) =>
      values.every((value, index) => index === 0 || (descending ? values[index - 1]! >= value : values[index - 1]! <= value));

    it("sorts by name in both directions", async () => {
      const ascending = await all("/api/companies?sort=name");
      const descending = await all("/api/companies?sort=name&order=desc");
      expect(descending.ids).toEqual([...ascending.ids].reverse());
    });

    it("sorts by founded year with unknown years last", async () => {
      const years: (number | null)[] = await sortKeys("sort=founded_year&order=desc", "founded_year");
      const known = years.filter((year): year is number => year !== null);
      expect(isSorted(known, true)).toBe(true);
      expect(years.slice(known.length).every((year) => year === null)).toBe(true);
      expect(years.slice(0, known.length).every((year) => year !== null)).toBe(true);
    });

    it("sorts by employee range bucket order, not text order", async () => {
      const buckets = ["1-10", "11-50", "51-200", "201-500", "501-1,000", "1,001-5,000", "5,001-10,000", "10,001+"];
      const ranges = (await sortKeys("sort=employee_range", "employee_range")).map(ordinal(buckets));
      const known = ranges.filter((value: number) => value !== Infinity);
      expect(isSorted(known)).toBe(true);
      expect(ranges.slice(known.length).every((value: number) => value === Infinity)).toBe(true);
    });

    it("sorts by verification status strength", async () => {
      const statuses = ["verified", "partially_verified", "pending", "unverified", "rejected"];
      const values = (await sortKeys("sort=verification_status", "verification_status")).map(ordinal(statuses));
      expect(isSorted(values)).toBe(true);
    });

    it("sorts by identity status and by profile documentation", async () => {
      const identity = (await sortKeys("sort=identity_status", "identity_status")).map(ordinal(["verified", "unverified", "rejected"]));
      expect(isSorted(identity)).toBe(true);
      const missing = (await sortKeys("sort=documentation&order=desc", "missing_fields")).map((fields: string[]) => fields.length);
      expect(isSorted(missing)).toBe(true);
      expect(missing[0]).toBe(0);
    });

    it("rejects fields outside the sort allowlist", async () => {
      for (const query of ["sort=description", "sort=name;DROP TABLE companies", "order=sideways"]) {
        const response = await request(app).get(`/api/companies?${query}`);
        expect(response.status).toBe(400);
      }
    });
  });

  describe("company profile", () => {
    it("returns Stripe's two headquarters without a primary and keeps empty values empty", async () => {
      const response = await request(app).get("/api/companies/5c794884-c34e-523b-ae38-0892ab5ac696");
      expect(response.status).toBe(200);
      const stripe = response.body.data;
      expect(stripe).toMatchObject({ display_name: "Stripe", legal_name: null, verification_status: "partially_verified", founded_year: 2009, contacts: [] });
      expect(stripe.locations.headquarters.map((location: { locality: string; is_primary_headquarters: boolean }) => [location.locality, location.is_primary_headquarters]))
        .toEqual(expect.arrayContaining([["San Francisco", false], ["Dublin", false]]));
      expect(stripe.locations.regional_headquarters).toEqual([]);
      expect(stripe.logo.url).toMatch(/^https:/);
      expect(stripe.business_types).toEqual(["B2B", "Product-based"]);
    });

    it("returns Amazon's primary HQ1, additional HQ2 and operating offices", async () => {
      const response = await request(app).get("/api/companies/38cd31c7-e509-54bd-a02a-246f73aa5b6f");
      const amazon = response.body.data;
      expect(amazon.locations.headquarters).toHaveLength(2);
      expect(amazon.locations.headquarters[0]).toMatchObject({ is_primary_headquarters: true, region: "Washington" });
      expect(amazon.locations.headquarters[1]).toMatchObject({ is_primary_headquarters: false, locality: "Arlington" });
      expect(amazon.locations.operating_offices).toHaveLength(2);
      expect(amazon.logo).toBeNull();
      expect(amazon.founded_year).toBe(1994);
      expect(amazon.documentation.missing_fields).toContain("official_logo_url");
    });

    it("returns contacts, legal name and field evidence that keeps its own status", async () => {
      const response = await request(app).get("/api/companies/adea86d1-cfa9-5541-b36e-fa395fd17a9e");
      const seek = response.body.data;
      expect(seek).toMatchObject({ display_name: "SEEK", legal_name: "SEEK LIMITED", verification_status: "verified" });
      expect(seek.contacts.map((contact: { contact_type: string }) => contact.contact_type).sort()).toEqual(["email", "phone"]);
      expect(seek.field_evidence.length).toBeGreaterThan(0);
      expect(seek.field_evidence.every((evidence: { verification_status: string }) => evidence.verification_status === "pending")).toBe(true);
      const sourceIds = new Set(seek.sources.map((source: { id: string }) => source.id));
      expect(seek.field_evidence.every((evidence: { source_id: string }) => sourceIds.has(evidence.source_id))).toBe(true);
      // DATE columns are returned as calendar dates, never shifted by the server's time zone.
      const { rows } = await sql.query<{ accessed_at: string }>(
        "SELECT DISTINCT accessed_at::text AS accessed_at FROM company_field_evidence WHERE company_id = $1",
        ["adea86d1-cfa9-5541-b36e-fa395fd17a9e"],
      );
      const returned = new Set(seek.field_evidence.map((evidence: { accessed_at: string }) => evidence.accessed_at));
      expect([...returned].every((value) => DATE_ONLY.test(String(value)))).toBe(true);
      expect([...returned].sort()).toEqual(rows.map((row) => row.accessed_at).sort());
      for (const source of seek.sources) {
        for (const evidence of source.evidence) expect(evidence.accessed_at).toMatch(DATE_ONLY);
      }
    });

    it("returns the identity conclusion with its basis, and lists what is missing", async () => {
      const response = await request(app).get("/api/companies/5c794884-c34e-523b-ae38-0892ab5ac696");
      const stripe = response.body.data;
      expect(stripe.identity).toMatchObject({ status: "verified", basis: expect.stringContaining("Wikidata"), checked_at: expect.stringMatching(DATE_ONLY) });
      expect(stripe.verification_status).toBe("partially_verified");
      expect(stripe.documentation).toMatchObject({ status: "partially_documented", total_fields: 12 });
      expect(stripe.documentation.documented_fields + stripe.documentation.missing_fields.length).toBe(12);
      expect(stripe.documentation.missing_fields).toEqual(expect.arrayContaining(["legal_name", "public_email", "public_phone"]));
    });

    it("returns every related record exactly once for every company", { timeout: 240_000 }, async () => {
      const totals = { locations: 0, offerings: 0, contacts: 0, business_types: 0, field_evidence: 0, source_links: 0, verifications: 0, classifications: 0 };
      const companyIds = [...(await ids("SELECT id FROM companies"))];
      for (const id of companyIds) {
        const response = await request(app).get(`/api/companies/${id}`);
        expect(response.status).toBe(200);
        const profile = response.body.data;
        const locations = Object.values(profile.locations as Record<string, { id: string }[]>).flat();
        expect(new Set(locations.map((location) => location.id)).size).toBe(locations.length);
        expect(new Set(profile.sources.map((source: { id: string }) => source.id)).size).toBe(profile.sources.length);
        expect(profile.classifications.filter((entry: { role: string }) => entry.role === "primary")).toHaveLength(1);
        totals.locations += locations.length;
        totals.offerings += profile.products_services.length;
        totals.contacts += profile.contacts.length;
        totals.business_types += profile.business_types.length;
        totals.field_evidence += profile.field_evidence.length;
        totals.source_links += profile.sources.reduce((sum: number, source: { evidence: unknown[] }) => sum + source.evidence.length, 0);
        totals.verifications += profile.verification_history.length;
        totals.classifications += profile.classifications.length;
      }
      expect(totals).toEqual({
        locations: await count("company_locations"), offerings: await count("products_services"), contacts: await count("company_contacts"),
        business_types: await count("company_business_types"), field_evidence: await count("company_field_evidence"),
        source_links: await count("company_source_evidence"), verifications: await count("company_verifications"), classifications: await count("company_subcategories"),
      });
    });

    it("returns 404 for an unknown company and 400 for a malformed id", async () => {
      const missing = await request(app).get("/api/companies/00000000-0000-4000-8000-000000000000");
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe("COMPANY_NOT_FOUND");
      const malformed = await request(app).get("/api/companies/not-a-uuid");
      expect(malformed.status).toBe(400);
    });
  });

  describe("industries, subcategories and filter options", () => {
    it("lists all industries with subcategories and company counts from the database", async () => {
      const response = await request(app).get("/api/industries");
      expect(response.status).toBe(200);
      expect(response.body.data).toHaveLength(20);
      const subcategoryTotal = response.body.data.reduce((sum: number, industry: { subcategories: unknown[] }) => sum + industry.subcategories.length, 0);
      expect(subcategoryTotal).toBe(178);
      const { rows } = await sql.query<{ slug: string; n: number }>(
        "SELECT i.slug, count(DISTINCT cs.company_id)::int AS n FROM industries i LEFT JOIN company_subcategories cs ON cs.industry_id = i.id GROUP BY i.slug",
      );
      const expected = Object.fromEntries(rows.map((row) => [row.slug, row.n]));
      expect(Object.fromEntries(response.body.data.map((industry: { slug: string; company_count: number }) => [industry.slug, industry.company_count]))).toEqual(expected);
    });

    it("retrieves one industry by slug or id, and 404/400 otherwise", async () => {
      const { rows } = await sql.query<{ id: string; slug: string }>("SELECT id, slug FROM industries ORDER BY slug LIMIT 1");
      const bySlug = await request(app).get(`/api/industries/${rows[0]!.slug}`);
      const byId = await request(app).get(`/api/industries/${rows[0]!.id}`);
      expect(bySlug.status).toBe(200);
      expect(byId.body).toEqual(bySlug.body);
      expect((await request(app).get("/api/industries/no-such-industry")).status).toBe(404);
      expect((await request(app).get("/api/industries/Not%20Valid")).status).toBe(400);
    });

    it("lists subcategories, optionally for one industry", async () => {
      const allSubcategories = await request(app).get("/api/subcategories");
      expect(allSubcategories.body.data).toHaveLength(178);
      const { rows } = await sql.query<{ slug: string; n: number }>(
        "SELECT i.slug, count(s.id)::int AS n FROM industries i JOIN subcategories s ON s.industry_id = i.id GROUP BY i.slug ORDER BY i.slug LIMIT 1",
      );
      const forIndustry = await request(app).get(`/api/subcategories?industry=${rows[0]!.slug}`);
      expect(forIndustry.body.data).toHaveLength(rows[0]!.n);
      expect((await request(app).get("/api/subcategories?industry=no-such-industry")).status).toBe(404);
      expect((await request(app).get("/api/subcategories?colour=red")).status).toBe(400);
    });

    it("returns filter options whose counts match the data", async () => {
      const response = await request(app).get("/api/filters");
      expect(response.status).toBe(200);
      const { rows } = await sql.query<{ value: string; company_count: number }>(
        "SELECT country_code::text AS value, count(DISTINCT company_id)::int AS company_count FROM company_locations GROUP BY 1 ORDER BY 1",
      );
      expect(response.body.data.countries).toEqual(rows);
      expect(response.body.data.verification_statuses).toEqual(expect.arrayContaining([{ value: "verified", company_count: await count("companies WHERE verification_status = 'verified'") }]));
      expect(response.body.data.identity_statuses).toEqual(expect.arrayContaining([{ value: "verified", company_count: await count("companies WHERE identity_status = 'verified'") }]));
      expect(response.body.data.documentation_statuses.reduce((sum: number, entry: { company_count: number }) => sum + entry.company_count, 0)).toBe(companies);
      expect(response.body.data.employee_ranges).toHaveLength(8);
      expect(response.body.data.business_types).toHaveLength(13);
    });
  });

  it("does not expose admin routes when authentication is not configured", async () => {
    const response = await request(app).post("/api/admin/companies").send({ display_name: "Should not be created" });
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("AUTH_NOT_CONFIGURED");
  });
});
