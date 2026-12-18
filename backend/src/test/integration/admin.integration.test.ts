import { randomBytes } from "node:crypto";
import type { Express } from "express";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WRITE_DATABASE, connectExpected, fingerprint } from "./helpers.js";

const url = process.env.ATLAS_IT_WRITE_DATABASE_URL;
const RUN = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const NAME = (suffix: string) => `Atlas API Test ${RUN} ${suffix}`;
const TEST_SOURCE_HOST = `https://atlas-api-test-${RUN}.example`;
const STRIPE = "5c794884-c34e-523b-ae38-0892ab5ac696";

describe.skipIf(!url)(`admin API against ${WRITE_DATABASE} (isolated write database)`, () => {
  let app: Express;
  let sql: pg.Pool;
  let appPool: pg.Pool;
  let before: Record<string, string>;
  let token: string;
  let issueAccessToken: typeof import("../../auth/token.js").issueAccessToken;
  const secret = randomBytes(48).toString("base64url");
  const admin = { email: `admin-${RUN}@example.test`, password: randomBytes(18).toString("base64url"), id: "" };
  const inactive = { email: `inactive-${RUN}@example.test`, password: randomBytes(18).toString("base64url") };
  let ipCounter = 0;
  const nextIp = () => `198.51.100.${(ipCounter += 1)}`;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const login = (body: unknown, ip = nextIp()) => request(app).post("/api/auth/login").set("X-Forwarded-For", ip).send(body as object);

  beforeAll(async () => {
    sql = await connectExpected(url!, WRITE_DATABASE);
    before = await fingerprint(sql);
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_TOKEN_SECRET: secret,
      AUTH_TOKEN_TTL_MINUTES: "30",
      LOGIN_RATE_LIMIT_MAX_FAILURES: "3",
      TRUST_PROXY: "true",
      LOG_LEVEL: "silent",
    });
    ({ app } = await import("../../app.js"));
    ({ pool: appPool } = await import("../../db/pool.js"));
    ({ issueAccessToken } = await import("../../auth/token.js"));
    const { hashPassword } = await import("../../auth/password.js");
    const { rows } = await appPool.query<{ name: string }>("SELECT current_database() AS name");
    expect(rows[0]?.name).toBe(WRITE_DATABASE);
    const created = await sql.query<{ id: string }>(
      "INSERT INTO admin_users (email, password_hash, display_name) VALUES ($1, $2, 'API Test Admin') RETURNING id",
      [admin.email, await hashPassword(admin.password)],
    );
    admin.id = created.rows[0]!.id;
    await sql.query(
      "INSERT INTO admin_users (email, password_hash, display_name, is_active) VALUES ($1, $2, 'Inactive Admin', false)",
      [inactive.email, await hashPassword(inactive.password)],
    );
  });

  afterAll(async () => {
    if (sql) {
      // Remove only this run's records, then prove the database is exactly as before.
      await sql.query("DELETE FROM companies WHERE display_name LIKE $1", [`Atlas API Test ${RUN}%`]);
      await sql.query("DELETE FROM research_sources WHERE url LIKE $1", [`${TEST_SOURCE_HOST}%`]);
      await sql.query("DELETE FROM admin_users WHERE email LIKE $1", [`%-${RUN}@example.test`]);
      expect(await fingerprint(sql)).toEqual(before);
      await sql.end();
    }
    await appPool?.end();
  });

  describe("authentication", () => {
    it("logs in an active admin without exposing the password hash", async () => {
      const response = await login({ email: admin.email.toUpperCase(), password: admin.password });
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body.data).toMatchObject({ token_type: "Bearer", admin: { id: admin.id, email: admin.email } });
      expect(JSON.stringify(response.body)).not.toMatch(/password|scrypt/i);
      token = response.body.data.access_token;
      const me = await request(app).get("/api/auth/me").set(auth());
      expect(me.status).toBe(200);
      expect(me.body.data).toEqual({ id: admin.id, email: admin.email, display_name: "API Test Admin" });
    });

    it("answers wrong passwords, unknown users and inactive users identically", async () => {
      const responses = await Promise.all([
        login({ email: admin.email, password: "wrong-password-123" }),
        login({ email: `nobody-${RUN}@example.test`, password: "wrong-password-123" }),
        login({ email: inactive.email, password: inactive.password }),
      ]);
      for (const response of responses) {
        expect(response.status).toBe(401);
        expect(response.body).toEqual({ error: { code: "INVALID_CREDENTIALS", message: "Invalid e-mail or password" } });
      }
    });

    it("validates login input and request bodies", async () => {
      expect((await login({ email: admin.email })).status).toBe(400);
      expect((await login({ email: "not-an-email", password: "x" })).status).toBe(400);
      expect((await login({ email: admin.email, password: "x", role: "owner" })).status).toBe(400);
      const malformed = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send('{"email":');
      expect(malformed.status).toBe(400);
      expect(malformed.body.error.code).toBe("INVALID_JSON");
      const tooLarge = await request(app).post("/api/auth/login").send({ email: admin.email, password: "x".repeat(200_000) });
      expect(tooLarge.status).toBe(413);
    });

    it("rejects missing, malformed, tampered, foreign and expired tokens", async () => {
      const [header, payload] = token.split(".");
      const tampered = `${header}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload!, "base64url").toString()), sub: STRIPE })).toString("base64url")}.${token.split(".")[2]}`;
      const foreign = issueAccessToken(admin.id, randomBytes(48).toString("base64url"), 30).token;
      const expired = issueAccessToken(admin.id, secret, 5, Date.now() - 10 * 60_000).token;
      for (const headers of [{}, { Authorization: "Bearer" }, { Authorization: `Basic ${token}` }, { Authorization: "Bearer abc.def.ghi" },
        { Authorization: `Bearer ${tampered}` }, { Authorization: `Bearer ${foreign}` }, { Authorization: `Bearer ${expired}` }]) {
        const response = await request(app).get("/api/auth/me").set(headers);
        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe("UNAUTHORIZED");
      }
    });

    it("revokes tokens when an admin is deactivated or its password changes", async () => {
      const created = await sql.query<{ id: string }>(
        "INSERT INTO admin_users (email, password_hash, display_name) VALUES ($1, 'scrypt$1$1$1$AA==$AA==', 'Temporary') RETURNING id",
        [`temporary-${RUN}@example.test`],
      );
      const id = created.rows[0]!.id;
      const old = issueAccessToken(id, secret, 30, Date.now() + 2000).token;
      expect((await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${old}` })).status).toBe(200);
      await sql.query("UPDATE admin_users SET is_active = false WHERE id = $1", [id]);
      expect((await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${old}` })).status).toBe(401);
      await sql.query("UPDATE admin_users SET is_active = true WHERE id = $1", [id]);
      const issuedEarlier = issueAccessToken(id, secret, 30, Date.now() - 5000).token;
      expect((await request(app).get("/api/auth/me").set({ Authorization: `Bearer ${issuedEarlier}` })).status).toBe(401);
    });

    it("requires authentication on every admin route", async () => {
      const company = `/api/admin/companies/${STRIPE}`;
      const routes: [string, string][] = [
        ["post", "/api/admin/companies"], ["patch", company], ["patch", `${company}/profile`], ["put", `${company}/classifications`],
        ["put", `${company}/business-types`], ["post", `${company}/locations`], ["patch", `${company}/locations/${STRIPE}`],
        ["delete", `${company}/locations/${STRIPE}`], ["post", `${company}/products-services`], ["post", `${company}/contacts`],
        ["post", `${company}/sources`], ["post", `${company}/verifications`], ["patch", `${company}/field-evidence/${STRIPE}`],
      ];
      for (const [method, path] of routes) {
        const response = await (request(app) as unknown as Record<string, (path: string) => request.Test>)[method]!(path).send({ display_name: "x" });
        expect(response.status, `${method} ${path}`).toBe(401);
      }
    });

    it("rate-limits repeated failed logins per client and per e-mail", async () => {
      const ip = nextIp();
      const email = `target-${RUN}@example.test`;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        expect((await login({ email, password: "wrong-password-123" }, ip)).status).toBe(401);
      }
      const blocked = await login({ email, password: "wrong-password-123" }, ip);
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe("TOO_MANY_LOGIN_ATTEMPTS");
      expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
      // The same e-mail from another client is also blocked; other accounts from other clients are not.
      expect((await login({ email, password: "wrong-password-123" })).status).toBe(429);
      expect((await login({ email: admin.email, password: admin.password })).status).toBe(200);
    });
  });

  describe("company management", () => {
    let companyId = "";
    let taxonomy: { industry_id: string; subcategory_id: string; other_subcategory_id: string; foreign_subcategory_id: string };
    let sourceId = "";

    beforeAll(async () => {
      const { rows } = await sql.query<{ industry_id: string; ids: string[] }>(
        "SELECT industry_id, array_agg(id ORDER BY slug) AS ids FROM subcategories GROUP BY industry_id HAVING count(*) >= 2 ORDER BY industry_id LIMIT 2",
      );
      taxonomy = {
        industry_id: rows[0]!.industry_id,
        subcategory_id: rows[0]!.ids[0]!,
        other_subcategory_id: rows[0]!.ids[1]!,
        foreign_subcategory_id: rows[1]!.ids[0]!,
      };
    });

    const countCompanies = async (name: string) =>
      (await sql.query<{ n: number }>("SELECT count(*)::int AS n FROM companies WHERE normalized_name = lower(trim($1))", [name])).rows[0]!.n;

    it("creates a company with classification, profile and business types in one transaction", async () => {
      const response = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: NAME("Alpha"),
        website: `https://alpha-${RUN}.example/`,
        description: "Synthetic company created by the API integration tests.",
        classifications: [{ industry_id: taxonomy.industry_id, subcategory_id: taxonomy.subcategory_id, role: "primary" }],
        profile: { founded_year: 2015, founded_year_basis: "Official disclosure", employee_range: "11-50", employee_range_basis: "Third-party: test directory", employee_count_as_stated: "about 30" },
        business_types: ["B2B", "SaaS"],
      });
      expect(response.status).toBe(201);
      companyId = response.body.data.id;
      expect(response.headers.location).toBe(`/api/companies/${companyId}`);
      expect(response.body.data).toMatchObject({
        display_name: NAME("Alpha"), legal_name: null, verification_status: "unverified", founded_year: 2015,
        employee_range: "11-50", business_types: ["B2B", "SaaS"], contacts: [], field_evidence: [], verification_history: [],
      });
      expect(response.body.data.classifications).toEqual([
        expect.objectContaining({ role: "primary", subcategory: expect.objectContaining({ id: taxonomy.subcategory_id }) }),
      ]);
      const listed = await request(app).get(`/api/companies?q=${encodeURIComponent(NAME("Alpha"))}`);
      expect(listed.body.data.map((company: { id: string }) => company.id)).toEqual([companyId]);
    });

    it("prevents duplicate companies by public name and by website host", async () => {
      const sameName = await request(app).post("/api/admin/companies").set(auth()).send({ display_name: `  ${NAME("Alpha").toUpperCase()} ` });
      expect(sameName.status).toBe(409);
      expect(sameName.body.error.code).toBe("DUPLICATE_COMPANY");
      const research = await request(app).post("/api/admin/companies").set(auth()).send({ display_name: "stripe" });
      expect(research.body.error.code).toBe("DUPLICATE_COMPANY");
      const website = await request(app).post("/api/admin/companies").set(auth()).send({ display_name: NAME("Stripe clone"), website: "https://www.stripe.com/pricing" });
      expect(website.status).toBe(409);
      expect(website.body.error.code).toBe("DUPLICATE_COMPANY_WEBSITE");
      expect(await countCompanies(NAME("Alpha"))).toBe(1);
      expect(await countCompanies(NAME("Stripe clone"))).toBe(0);
    });

    it.each([
      [{}, "display_name"],
      [{ display_name: "   " }, "display_name"],
      [{ display_name: NAME("Bad"), website: "ftp://example.com" }, "website"],
      [{ display_name: NAME("Bad"), verification_status: "verified" }, ""],
      [{ display_name: NAME("Bad"), registration_country_code: "GBR" }, "registration_country_code"],
      [{ display_name: NAME("Bad"), business_types: ["B2B", "B2B"] }, "business_types"],
      [{ display_name: NAME("Bad"), profile: { employee_range: "lots" } }, "profile.employee_range"],
    ])("rejects invalid company input %#", async (body, path) => {
      const response = await request(app).post("/api/admin/companies").set(auth()).send(body);
      expect(response.status).toBe(400);
      expect(response.body.error.details.map((detail: { path: string }) => detail.path)).toContain(path);
    });

    it("rejects two primary classifications before writing", async () => {
      const response = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: NAME("Two primaries"),
        classifications: [
          { industry_id: taxonomy.industry_id, subcategory_id: taxonomy.subcategory_id, role: "primary" },
          { industry_id: taxonomy.industry_id, subcategory_id: taxonomy.other_subcategory_id, role: "primary" },
        ],
      });
      expect(response.status).toBe(400);
      expect(await countCompanies(NAME("Two primaries"))).toBe(0);
    });

    it("rolls back the whole create when a database constraint fails", async () => {
      const wrongIndustry = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: NAME("Wrong industry"),
        classifications: [{ industry_id: taxonomy.industry_id, subcategory_id: taxonomy.foreign_subcategory_id, role: "primary" }],
      });
      expect(wrongIndustry.status).toBe(422);
      expect(wrongIndustry.body.error).toMatchObject({ code: "INVALID_REFERENCE", constraint: "company_subcategories_subcategory_belongs_to_industry_fk" });
      expect(await countCompanies(NAME("Wrong industry"))).toBe(0);

      const missingBasis = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: NAME("Missing basis"), profile: { employee_range: "11-50" },
      });
      expect(missingBasis.status).toBe(422);
      expect(missingBasis.body.error).toMatchObject({ code: "CONSTRAINT_VIOLATION", constraint: "company_profiles_employee_range_requires_basis" });
      expect(await countCompanies(NAME("Missing basis"))).toBe(0);
    });

    it("updates company fields and refuses verification changes through the generic update", async () => {
      const updated = await request(app).patch(`/api/admin/companies/${companyId}`).set(auth()).send({ description: "Updated description.", legal_name: "Alpha Test Ltd" });
      expect(updated.status).toBe(200);
      expect(updated.body.data).toMatchObject({ description: "Updated description.", legal_name: "Alpha Test Ltd" });
      expect((await request(app).patch(`/api/admin/companies/${companyId}`).set(auth()).send({ verification_status: "verified" })).status).toBe(400);
      expect((await request(app).patch(`/api/admin/companies/${companyId}`).set(auth()).send({})).status).toBe(400);
      const rename = await request(app).patch(`/api/admin/companies/${companyId}`).set(auth()).send({ display_name: "Stripe" });
      expect(rename.status).toBe(409);
      const missing = await request(app).patch("/api/admin/companies/00000000-0000-4000-8000-000000000000").set(auth()).send({ description: "x" });
      expect(missing.status).toBe(404);
    });

    it("updates profile fields and validates them", async () => {
      const response = await request(app).patch(`/api/admin/companies/${companyId}/profile`).set(auth()).send({
        official_linkedin_url: "https://www.linkedin.com/company/atlas-api-test", public_contact_url: "https://alpha.example/contact", founded_year: 2016,
      });
      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({ linkedin_url: "https://www.linkedin.com/company/atlas-api-test", contact_page_url: "https://alpha.example/contact", founded_year: 2016 });
      for (const body of [{ founded_year: new Date().getUTCFullYear() + 1 }, { official_linkedin_url: "https://linkedin.com/in/person" }, { founded_year_basis: "Guess" }, {}]) {
        expect((await request(app).patch(`/api/admin/companies/${companyId}/profile`).set(auth()).send(body)).status).toBe(400);
      }
      const clearBasis = await request(app).patch(`/api/admin/companies/${companyId}/profile`).set(auth()).send({ founded_year_basis: null });
      expect(clearBasis.status).toBe(422);
    });

    it("adds a research source and rejects a duplicate source URL", async () => {
      const response = await request(app).post(`/api/admin/companies/${companyId}/sources`).set(auth()).send({
        name: "Alpha official about page", source_type: "company_website", url: `${TEST_SOURCE_HOST}/about`, platform: "Official company website",
        accessed_at: "2026-12-17", information_supported: "Headquarters address and contact e-mail", source_quality: "high",
      });
      expect(response.status).toBe(201);
      sourceId = response.body.data.id;
      const { rows } = await sql.query<{ url: string }>("SELECT url FROM research_sources WHERE id = (SELECT source_id FROM company_source_evidence WHERE company_id = $1 LIMIT 1)", [STRIPE]);
      const duplicate = await request(app).post(`/api/admin/companies/${companyId}/sources`).set(auth()).send({
        name: "Copy", source_type: "company_website", url: rows[0]!.url, platform: "Official company website",
        accessed_at: "2026-12-17", information_supported: "Copy", source_quality: "high",
      });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe("DUPLICATE_SOURCE");
    });

    it("manages locations with one primary HQ, additional HQs and evidence-protected deletion", async () => {
      const base = `/api/admin/companies/${companyId}/locations`;
      const hq = await request(app).post(base).set(auth()).send({ location_name: "Headquarters", locality: "London", country_code: "gb", location_type: "headquarters", is_headquarters: true, source_id: sourceId });
      expect(hq.status).toBe(201);
      expect(hq.body.data).toMatchObject({ country_code: "GB", is_primary_headquarters: true });
      const second = await request(app).post(base).set(auth()).send({ location_name: "HQ2", locality: "Dublin", country_code: "IE", location_type: "headquarters", is_headquarters: true });
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe("PRIMARY_HEADQUARTERS_EXISTS");
      const coHq = await request(app).post(base).set(auth()).send({ location_name: "HQ2", locality: "Dublin", country_code: "IE", location_type: "headquarters" });
      expect(coHq.status).toBe(201);
      expect((await request(app).post(base).set(auth()).send({ country_code: "GB", location_type: "registered_office", is_headquarters: true })).status).toBe(400);
      expect((await request(app).post(base).set(auth()).send({ country_code: "GBR", location_type: "operating_office" })).status).toBe(400);
      expect((await request(app).post(base).set(auth()).send({ country_code: "GB", location_type: "branch" })).status).toBe(400);
      const unlinked = await request(app).post(base).set(auth()).send({ country_code: "GB", location_type: "operating_office", source_id: STRIPE });
      expect(unlinked.status).toBe(422);
      expect(unlinked.body.error.code).toBe("SOURCE_NOT_LINKED");

      const office = await request(app).post(base).set(auth()).send({ locality: "Leeds", country_code: "GB", location_type: "operating_office" });
      const patched = await request(app).patch(`${base}/${office.body.data.id}`).set(auth()).send({ locality: "Manchester", postal_code: "M1 1AA" });
      expect(patched.body.data).toMatchObject({ locality: "Manchester", postal_code: "M1 1AA" });
      expect((await request(app).patch(`${base}/${office.body.data.id}`).set(auth()).send({ is_headquarters: true, location_type: "operating_office" })).status).toBe(400);
      const stripeLocation = (await sql.query<{ id: string }>("SELECT id FROM company_locations WHERE company_id = $1 LIMIT 1", [STRIPE])).rows[0]!.id;
      expect((await request(app).patch(`${base}/${stripeLocation}`).set(auth()).send({ locality: "Hijack" })).status).toBe(404);

      const evidence = await sql.query("SELECT field_name, basis, verification_status FROM company_field_evidence WHERE location_id = $1", [hq.body.data.id]);
      expect(evidence.rows).toEqual([{ field_name: "location", basis: "official_disclosure", verification_status: "pending" }]);
      const protectedDelete = await request(app).delete(`${base}/${hq.body.data.id}`).set(auth());
      expect(protectedDelete.status).toBe(409);
      expect(protectedDelete.body.error.code).toBe("RECORD_HAS_EVIDENCE");
      expect((await request(app).delete(`${base}/${office.body.data.id}`).set(auth())).status).toBe(204);
      expect((await request(app).delete(`${base}/${office.body.data.id}`).set(auth())).status).toBe(404);

      const profile = (await request(app).get(`/api/companies/${companyId}`)).body.data;
      expect(profile.locations.headquarters.map((location: { locality: string; is_primary_headquarters: boolean }) => [location.locality, location.is_primary_headquarters]))
        .toEqual([["London", true], ["Dublin", false]]);
      expect(profile.locations.operating_offices).toEqual([]);
    });

    it("manages products and services with duplicate prevention", async () => {
      const base = `/api/admin/companies/${companyId}/products-services`;
      const created = await request(app).post(base).set(auth()).send({ name: "Atlas Widget", offering_type: "product", source_id: sourceId });
      expect(created.status).toBe(201);
      const duplicate = await request(app).post(base).set(auth()).send({ name: "  atlas widget ", offering_type: "product" });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe("DUPLICATE_OFFERING");
      expect((await request(app).post(base).set(auth()).send({ name: "Atlas Widget", offering_type: "service" })).status).toBe(201);
      expect((await request(app).post(base).set(auth()).send({ name: "Thing", offering_type: "bundle" })).status).toBe(400);
      const consulting = await request(app).post(base).set(auth()).send({ name: "Consulting", offering_type: "service" });
      expect((await request(app).patch(`${base}/${consulting.body.data.id}`).set(auth()).send({ description: "Advisory work" })).body.data.description).toBe("Advisory work");
      expect((await request(app).delete(`${base}/${created.body.data.id}`).set(auth())).status).toBe(409);
      expect((await request(app).delete(`${base}/${consulting.body.data.id}`).set(auth())).status).toBe(204);
      const profile = (await request(app).get(`/api/companies/${companyId}`)).body.data;
      expect(profile.products_services.map((offering: { name: string; offering_type: string }) => `${offering.offering_type}:${offering.name}`))
        .toEqual(["product:Atlas Widget", "service:Atlas Widget"]);
    });

    it("manages public business contacts", async () => {
      const base = `/api/admin/companies/${companyId}/contacts`;
      const email = await request(app).post(base).set(auth()).send({ contact_type: "email", value: "info@alpha.example", label: "General enquiries", source_id: sourceId });
      expect(email.status).toBe(201);
      expect((await request(app).post(base).set(auth()).send({ contact_type: "email", value: "INFO@alpha.example", label: "Again" })).status).toBe(409);
      expect((await request(app).post(base).set(auth()).send({ contact_type: "email", value: "not-an-email", label: "Bad" })).status).toBe(400);
      expect((await request(app).post(base).set(auth()).send({ contact_type: "fax", value: "+44 20 7946 0000", label: "Fax" })).status).toBe(400);
      const stripeLocation = (await sql.query<{ id: string }>("SELECT id FROM company_locations WHERE company_id = $1 LIMIT 1", [STRIPE])).rows[0]!.id;
      const foreignLocation = await request(app).post(base).set(auth()).send({ contact_type: "phone", value: "+44 20 7946 0000", label: "Desk", location_id: stripeLocation });
      expect(foreignLocation.status).toBe(422);
      expect(foreignLocation.body.error.code).toBe("INVALID_REFERENCE");
      const phone = await request(app).post(base).set(auth()).send({ contact_type: "phone", value: "+44 20 7946 0000", label: "Switchboard" });
      expect(phone.status).toBe(201);
      expect((await request(app).patch(`${base}/${phone.body.data.id}`).set(auth()).send({ value: "call us" })).status).toBe(422);
      expect((await request(app).delete(`${base}/${email.body.data.id}`).set(auth())).status).toBe(409);
      expect((await request(app).delete(`${base}/${phone.body.data.id}`).set(auth())).status).toBe(204);
    });

    it("replaces business types and classifications, moving the primary role safely", async () => {
      const types = await request(app).put(`/api/admin/companies/${companyId}/business-types`).set(auth()).send({ business_types: ["B2C", "Marketplace"] });
      expect(types.body.data.business_types).toEqual(["B2C", "Marketplace"]);
      expect((await request(app).put(`/api/admin/companies/${companyId}/business-types`).set(auth()).send({ business_types: ["Unicorn"] })).status).toBe(400);

      const swapped = await request(app).put(`/api/admin/companies/${companyId}/classifications`).set(auth()).send({
        classifications: [
          { industry_id: taxonomy.industry_id, subcategory_id: taxonomy.subcategory_id, role: "secondary" },
          { industry_id: taxonomy.industry_id, subcategory_id: taxonomy.other_subcategory_id, role: "primary", evidence_source_id: sourceId },
        ],
      });
      expect(swapped.status).toBe(200);
      expect(swapped.body.data.classifications.map((entry: { role: string; subcategory: { id: string }; evidence_source_id: string | null }) => [entry.role, entry.subcategory.id, entry.evidence_source_id]))
        .toEqual([["primary", taxonomy.other_subcategory_id, sourceId], ["secondary", taxonomy.subcategory_id, null]]);
      const filtered = await request(app).get(`/api/companies?subcategory=${taxonomy.other_subcategory_id}&q=${encodeURIComponent(RUN)}`);
      expect(filtered.body.data.map((company: { id: string }) => company.id)).toEqual([companyId]);
      expect((await request(app).put(`/api/admin/companies/${companyId}/classifications`).set(auth()).send({ classifications: [] })).status).toBe(400);
    });

    it("records verification reviews only with evidence for upgrades", async () => {
      const base = `/api/admin/companies/${companyId}/verifications`;
      const noSource = await request(app).post(base).set(auth()).send({ status: "verified", notes: "Checked against the official site." });
      expect(noSource.status).toBe(422);
      expect(noSource.body.error.code).toBe("VERIFICATION_EVIDENCE_REQUIRED");
      const stripeSource = (await sql.query<{ source_id: string }>("SELECT source_id FROM company_source_evidence WHERE company_id = $1 LIMIT 1", [STRIPE])).rows[0]!.source_id;
      const otherCompanySource = await request(app).post(base).set(auth()).send({ status: "partially_verified", source_id: stripeSource, notes: "Checked against another company's page." });
      expect(otherCompanySource.status).toBe(422);
      expect(otherCompanySource.body.error.code).toBe("SOURCE_NOT_LINKED");
      expect((await request(app).post(base).set(auth()).send({ status: "verified", source_id: sourceId, notes: "short" })).status).toBe(400);
      expect((await request(app).post(base).set(auth()).send({ status: "approved", source_id: sourceId, notes: "Not a status at all." })).status).toBe(400);
      expect((await sql.query("SELECT verification_status FROM companies WHERE id = $1", [companyId])).rows[0]).toEqual({ verification_status: "unverified" });

      const verified = await request(app).post(base).set(auth()).send({ status: "verified", source_id: sourceId, notes: "All core fields match the official about page." });
      expect(verified.status).toBe(201);
      expect(verified.body.data).toMatchObject({ status: "verified", source_id: sourceId, reviewed_by: { id: admin.id }, verified_at: expect.any(String) });
      const rejected = await request(app).post(base).set(auth()).send({ status: "rejected", notes: "Company could not be confirmed after all." });
      expect(rejected.status).toBe(201);
      const profile = (await request(app).get(`/api/companies/${companyId}`)).body.data;
      expect(profile.verification_status).toBe("rejected");
      expect(profile.verification_history.map((entry: { status: string }) => entry.status).sort()).toEqual(["rejected", "verified"]);
      // Company verification never upgrades field evidence.
      expect(profile.field_evidence.every((evidence: { verification_status: string }) => evidence.verification_status === "pending")).toBe(true);
    });

    it("reviews field evidence of the same company only", async () => {
      const evidence = (await sql.query<{ id: string }>("SELECT id FROM company_field_evidence WHERE company_id = $1 ORDER BY field_name LIMIT 1", [companyId])).rows[0]!;
      const reviewed = await request(app).patch(`/api/admin/companies/${companyId}/field-evidence/${evidence.id}`).set(auth()).send({ verification_status: "verified", evidence_notes: "Matches the page." });
      expect(reviewed.status).toBe(200);
      expect(reviewed.body.data).toMatchObject({ verification_status: "verified", evidence_notes: "Matches the page.", verified_at: expect.any(String), accessed_at: "2026-12-17" });
      const stripeEvidence = (await sql.query<{ id: string; verification_status: string }>("SELECT id, verification_status FROM company_field_evidence WHERE company_id = $1 LIMIT 1", [STRIPE])).rows[0]!;
      const crossCompany = await request(app).patch(`/api/admin/companies/${companyId}/field-evidence/${stripeEvidence.id}`).set(auth()).send({ verification_status: "verified" });
      expect(crossCompany.status).toBe(404);
      const unchanged = await sql.query("SELECT verification_status FROM company_field_evidence WHERE id = $1", [stripeEvidence.id]);
      expect(unchanged.rows[0]).toEqual({ verification_status: stripeEvidence.verification_status });
    });

    it("keeps every related record consistent with the company", async () => {
      const { rows } = await sql.query<{ problem: string; n: number }>(
        `SELECT 'evidence without company source' AS problem, count(*)::int AS n FROM company_field_evidence f
          WHERE f.company_id = $1 AND NOT EXISTS (SELECT 1 FROM company_source_evidence e WHERE e.company_id = f.company_id AND e.source_id = f.source_id)
         UNION ALL SELECT 'primary classifications', count(*)::int FROM company_subcategories WHERE company_id = $1 AND classification_role = 'primary'
         UNION ALL SELECT 'primary headquarters', count(*)::int FROM company_locations WHERE company_id = $1 AND is_headquarters
         UNION ALL SELECT 'profiles', count(*)::int FROM company_profiles WHERE company_id = $1`,
        [companyId],
      );
      expect(Object.fromEntries(rows.map((row) => [row.problem, row.n]))).toEqual({
        "evidence without company source": 0, "primary classifications": 1, "primary headquarters": 1, profiles: 1,
      });
    });
  });
});
