import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import type { Express } from "express";
import type pg from "pg";
import request from "supertest";
import { strToU8, unzipSync, zipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FIELD_EVIDENCE_REVIEW_CHECK } from "../../db/research-import.js";
import {
  WRITE_DATABASE,
  assertSyntheticOnlyDatabase,
  connectExpected,
  fingerprint,
  requireSyntheticWriteDatabase,
} from "./helpers.js";

const url = process.env.ATLAS_IT_WRITE_DATABASE_URL;
const RUN = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const NAME = (suffix: string) => `Atlas API Test ${RUN} ${suffix}`;
const TEST_SOURCE_HOST = `https://atlas-api-test-${RUN}.example`;
const binaryParser = (response: NodeJS.ReadableStream, callback: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  response.on("data", (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
  response.on("end", () => callback(null, Buffer.concat(chunks)));
};
const SYNTHETIC_TAXONOMY = {
  industries: [
    { id: "11111111-1111-4111-8111-111111111111", name: "Synthetic Industry One", slug: "atlas-synthetic-industry-one" },
    { id: "22222222-2222-4222-8222-222222222222", name: "Synthetic Industry Two", slug: "atlas-synthetic-industry-two" },
  ],
  subcategories: [
    { id: "11111111-1111-4111-8111-111111111121", industry_id: "11111111-1111-4111-8111-111111111111", name: "Synthetic Subcategory A", slug: "atlas-synthetic-subcategory-a" },
    { id: "11111111-1111-4111-8111-111111111122", industry_id: "11111111-1111-4111-8111-111111111111", name: "Synthetic Subcategory B", slug: "atlas-synthetic-subcategory-b" },
    { id: "22222222-2222-4222-8222-222222222221", industry_id: "22222222-2222-4222-8222-222222222222", name: "Synthetic Subcategory C", slug: "atlas-synthetic-subcategory-c" },
    { id: "22222222-2222-4222-8222-222222222224", industry_id: "22222222-2222-4222-8222-222222222222", name: "Synthetic Subcategory D", slug: "atlas-synthetic-subcategory-d" },
  ],
};
describe.skipIf(!url)(`admin API against ${WRITE_DATABASE} (synthetic-only database)`, () => {
  let app: Express;
  let sql: pg.Pool;
  let appPool: pg.Pool;
  let before: Record<string, string>;
  let token: string;
  let targetDatabase = "";
  let syntheticCompanyId = "";
  let syntheticSourceId = "";
  let syntheticLocationId = "";
  let syntheticFieldEvidenceId = "";
  let issueAccessToken: typeof import("../../auth/token.js").issueAccessToken;
  const loginRateLimitKeys: string[] = [];
  const secret = randomBytes(48).toString("base64url");
  const admin = { email: `admin-${RUN}@example.test`, password: randomBytes(18).toString("base64url"), id: "" };
  const secondAdmin = { email: `second-${RUN}@example.test`, password: randomBytes(18).toString("base64url"), id: "" };
  const inactive = { email: `inactive-${RUN}@example.test`, password: randomBytes(18).toString("base64url") };
  let ipCounter = 0;
  const nextIp = () => `198.51.100.${(ipCounter += 1)}`;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const login = (body: unknown, ip = nextIp()) => {
    const requestBody = body as { email?: string };
    loginRateLimitKeys.push(`ip:${ip}`, `email:${requestBody.email?.trim().toLowerCase() ?? ""}`);
    return request(app).post("/api/auth/login").set("X-Forwarded-For", ip).send(body as object);
  };

  beforeAll(async () => {
    targetDatabase = requireSyntheticWriteDatabase(url!);
    const guardedPool = await connectExpected(url!, targetDatabase);
    try {
      await assertSyntheticOnlyDatabase(guardedPool);
    } catch (error) {
      await guardedPool.end();
      throw error;
    }
    sql = guardedPool;
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_TOKEN_SECRET: secret,
      AUTH_TOKEN_TTL_MINUTES: "30",
      LOGIN_RATE_LIMIT_MAX_FAILURES: "3",
      TRUST_PROXY: "true",
      TRUSTED_PROXY_CIDRS: "127.0.0.0/8,::1/128",
      LOG_LEVEL: "silent",
    });
    ({ app } = await import("../../app.js"));
    ({ pool: appPool } = await import("../../db/pool.js"));
    ({ issueAccessToken } = await import("../../auth/token.js"));
    const { hashPassword } = await import("../../auth/password.js");
    const { rows } = await appPool.query<{ name: string }>("SELECT current_database() AS name");
    expect(rows[0]?.name).toBe(targetDatabase);
    const existingTaxonomy = await sql.query<{ id: string; name: string; slug: string }>(
      `SELECT id::text, name, slug FROM industries
       UNION ALL
       SELECT id::text, name, slug FROM subcategories
       ORDER BY id`,
    );
    const expectedTaxonomy = [
      ...SYNTHETIC_TAXONOMY.industries.map(({ id, name, slug }) => ({ id, name, slug })),
      ...SYNTHETIC_TAXONOMY.subcategories.map(({ id, name, slug }) => ({ id, name, slug })),
    ].sort((a, b) => a.id.localeCompare(b.id));
    expect(existingTaxonomy.rows).toEqual(expectedTaxonomy);
    before = await fingerprint(sql);
    const created = await sql.query<{ id: string }>(
      "INSERT INTO admin_users (email, password_hash, display_name) VALUES ($1, $2, 'API Test Admin') RETURNING id",
      [admin.email, await hashPassword(admin.password)],
    );
    admin.id = created.rows[0]!.id;
    const secondCreated = await sql.query<{ id: string }>(
      "INSERT INTO admin_users (email, password_hash, display_name) VALUES ($1, $2, 'Second API Test Admin') RETURNING id",
      [secondAdmin.email, await hashPassword(secondAdmin.password)],
    );
    secondAdmin.id = secondCreated.rows[0]!.id;
    await sql.query(
      "INSERT INTO admin_users (email, password_hash, display_name, is_active) VALUES ($1, $2, 'Inactive Admin', false)",
      [inactive.email, await hashPassword(inactive.password)],
    );
    token = issueAccessToken(admin.id, secret, 30).token;
    const seededCompany = await request(app).post("/api/admin/companies").set(auth()).send({
      display_name: NAME("Existing synthetic"),
      legal_name: `${NAME("Existing synthetic")} Ltd`,
      website: `${TEST_SOURCE_HOST}/existing-company`,
      description: "Synthetic baseline company for cross-company isolation tests.",
      classifications: [{
        industry_id: SYNTHETIC_TAXONOMY.industries[0]!.id,
        subcategory_id: SYNTHETIC_TAXONOMY.subcategories[0]!.id,
        role: "primary",
      }],
      business_types: ["B2B"],
      sources: [{
        key: "existing-source",
        name: "Synthetic baseline source",
        source_type: "company_website",
        url: `${TEST_SOURCE_HOST}/existing-source`,
        platform: "Synthetic test source",
        accessed_at: new Date().toISOString().slice(0, 10),
        information_supported: "Synthetic company identity and location.",
        source_quality: "high",
      }],
      locations: [{
        key: "existing-hq",
        location_name: "Synthetic headquarters",
        location_type: "headquarters",
        country_code: "US",
        locality: "Synthetic City",
        is_headquarters: true,
        source_key: "existing-source",
      }],
    });
    expect(seededCompany.status).toBe(201);
    syntheticCompanyId = seededCompany.body.data.id;
    syntheticSourceId = (await sql.query<{ id: string }>(
      "SELECT id FROM research_sources WHERE url = $1",
      [`${TEST_SOURCE_HOST}/existing-source`],
    )).rows[0]!.id;
    syntheticLocationId = (await sql.query<{ id: string }>(
      "SELECT id FROM company_locations WHERE company_id = $1",
      [syntheticCompanyId],
    )).rows[0]!.id;
    syntheticFieldEvidenceId = (await sql.query<{ id: string }>(
      "SELECT id FROM company_field_evidence WHERE company_id = $1 ORDER BY id LIMIT 1",
      [syntheticCompanyId],
    )).rows[0]!.id;
  });

  afterAll(async () => {
    if (sql) {
      if (before) {
        // Remove only this run's synthetic records, then prove the database is exactly as before.
        const { hashLoginBucketKey } = await import("../../services/shared-login-rate-limiter.js");
        await sql.query(
          "DELETE FROM admin_login_rate_limits WHERE key_hash = ANY($1::char(64)[])",
          [[...new Set(loginRateLimitKeys)].map((key) => hashLoginBucketKey(secret, key))],
        );
        await sql.query("DELETE FROM admin_company_imports WHERE admin_user_id = ANY($1::uuid[])", [[admin.id, secondAdmin.id].filter(Boolean)]);
        // Migration 013 refuses company deletion; this run's own synthetic companies use the explicit override.
        const cleanup = await sql.connect();
        try {
          await cleanup.query("BEGIN");
          await cleanup.query("SET LOCAL project_atlas.allow_company_delete = 'on'");
          await cleanup.query("DELETE FROM companies WHERE display_name LIKE $1", [`Atlas API Test ${RUN}%`]);
          await cleanup.query("COMMIT");
        } catch (error) {
          await cleanup.query("ROLLBACK");
          throw error;
        } finally {
          cleanup.release();
        }
        await sql.query("DELETE FROM research_sources WHERE url LIKE $1", [`${TEST_SOURCE_HOST}%`]);
        await sql.query("DELETE FROM admin_users WHERE email LIKE $1", [`%-${RUN}@example.test`]);
        expect(await fingerprint(sql)).toEqual(before);
      }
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
      const tampered = `${header}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload!, "base64url").toString()), sub: syntheticCompanyId })).toString("base64url")}.${token.split(".")[2]}`;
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
      const company = `/api/admin/companies/${syntheticCompanyId}`;
      const routes: [string, string][] = [
        ["get", "/api/admin/company-draft"], ["put", "/api/admin/company-draft"], ["delete", "/api/admin/company-draft"],
        ["get", "/api/admin/imports"], ["post", "/api/admin/imports"], ["get", "/api/admin/imports/templates/basic.csv"],
        ["post", "/api/admin/exports/preview"], ["post", "/api/admin/exports"],
        ["get", `/api/admin/companies/${syntheticCompanyId}/download?format=json`],
        ["post", "/api/admin/companies"], ["post", "/api/admin/companies/duplicate-check"], ["patch", company], ["patch", `${company}/profile`], ["put", `${company}/classifications`],
        ["put", `${company}/business-types`], ["post", `${company}/locations`], ["patch", `${company}/locations/${syntheticLocationId}`],
        ["delete", `${company}/locations/${syntheticLocationId}`], ["post", `${company}/products-services`], ["post", `${company}/contacts`],
        ["post", `${company}/sources`], ["post", `${company}/verifications`], ["patch", `${company}/field-evidence/${syntheticFieldEvidenceId}`], ["put", `${company}/identity`],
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

  describe("company import center", () => {
    it("validates identity, duplicates and unmapped fields before importing only new companies", async () => {
      const baseline = await sql.query<{ display_name: string; website: string }>(
        "SELECT display_name, website FROM companies WHERE id = $1",
        [syntheticCompanyId],
      );
      const importedName = NAME("Import new company");
      const repeatedName = NAME("Import repeated identity");
      const formulaName = '=HYPERLINK("https://invalid.example","open")';
      const csvRow = (values: string[]) => values.map((value) => `"${value.replace(/"/g, '""')}"`).join(",");
      const csv = [
        "display_name,website,industry,subcategory,notes",
        csvRow([importedName, `https://imported-${RUN}.example`, "Synthetic Industry One", "Synthetic Subcategory A", "Used for a synthetic import test"]),
        csvRow([repeatedName, `https://repeat-${RUN}.example`, "Synthetic Industry One", "Synthetic Subcategory A", "first identity"]),
        csvRow([repeatedName, `https://repeat-${RUN}.example`, "Synthetic Industry One", "Synthetic Subcategory A", "duplicate website"]),
        csvRow([NAME("Existing synthetic"), `https://other-${RUN}.example`, "Synthetic Industry One", "Synthetic Subcategory A", "possible duplicate"]),
        csvRow([NAME("Existing website duplicate"), `${TEST_SOURCE_HOST}/another-path`, "Synthetic Industry One", "Synthetic Subcategory A", "confirmed existing website"]),
        csvRow([formulaName, "not-a-url", "Synthetic Industry One", "Synthetic Subcategory A", "invalid website"]),
        csvRow([NAME("Invalid taxonomy"), `https://taxonomy-${RUN}.example`, "Unknown Industry", "Unknown Subcategory", "invalid classification"]),
      ].join("\r\n");
      const upload = await request(app)
        .post("/api/admin/imports")
        .set(auth())
        .attach("file", Buffer.from(csv), { filename: "import-candidates.csv", contentType: "text/csv" });
      expect(upload.status).toBe(201);
      const importId = upload.body.data.id as string;
      expect(upload.body.data.preview_rows).toHaveLength(7);

      const duplicateUpload = await request(app)
        .post("/api/admin/imports")
        .set(auth())
        .attach("file", Buffer.from(csv), { filename: "import-candidates.csv", contentType: "text/csv" });
      expect(duplicateUpload.status).toBe(409);
      expect(duplicateUpload.body.error.code).toBe("IMPORT_ALREADY_ACTIVE");

      const foreign = await request(app)
        .get(`/api/admin/imports/${importId}`)
        .set({ Authorization: `Bearer ${issueAccessToken(secondAdmin.id, secret, 30).token}` });
      expect(foreign.status).toBe(404);

      const validated = await request(app)
        .post(`/api/admin/imports/${importId}/validate`)
        .set(auth())
        .send({ mapping: upload.body.data.mapping });
      expect(validated.status).toBe(200);
      expect(validated.body.data).toMatchObject({
        status: "validated",
        total_rows: 7,
        valid_rows: 2,
        invalid_rows: 2,
        duplicate_rows: 2,
        possible_duplicate_rows: 1,
        unmapped_columns: ["notes"],
      });

      const rows = await request(app).get(`/api/admin/imports/${importId}/rows?page=1&page_size=100`).set(auth());
      expect(rows.status).toBe(200);
      expect(rows.body.data.map((row: { status: string }) => row.status)).toEqual([
        "valid", "valid", "confirmed_duplicate", "possible_duplicate", "confirmed_duplicate", "invalid", "invalid",
      ]);

      const noAcknowledgment = await request(app)
        .post(`/api/admin/imports/${importId}/execute`)
        .set(auth())
        .send({ confirm: true, acknowledge_unmapped: false });
      expect(noAcknowledgment.status).toBe(422);
      expect(noAcknowledgment.body.error.code).toBe("IMPORT_UNMAPPED_ACK_REQUIRED");

      const executed = await request(app)
        .post(`/api/admin/imports/${importId}/execute`)
        .set(auth())
        .send({ confirm: true, acknowledge_unmapped: true });
      expect(executed.status).toBe(200);
      expect(executed.body.data).toMatchObject({
        status: "completed_with_errors",
        created_count: 2,
        skipped_count: 3,
        invalid_rows: 2,
      });
      const imported = await sql.query<{ verification_status: string }>(
        "SELECT verification_status FROM companies WHERE display_name = $1",
        [importedName],
      );
      expect(imported.rows).toEqual([{ verification_status: "unverified" }]);
      expect((await sql.query<{ display_name: string; website: string }>(
        "SELECT display_name, website FROM companies WHERE id = $1",
        [syntheticCompanyId],
      )).rows).toEqual(baseline.rows);

      const errors = await request(app).get(`/api/admin/imports/${importId}/errors.csv`).set(auth());
      expect(errors.status).toBe(200);
      expect(errors.headers["content-disposition"]).toContain("attachment;");
      expect(errors.text).toContain(`"'=HYPERLINK(""https://invalid.example"",""open"")"`);
      const summary = await request(app).get(`/api/admin/imports/${importId}/summary.csv`).set(auth());
      expect(summary.status).toBe(200);
      expect(summary.text).toContain('"created_companies","2"');

      const retry = await request(app)
        .post(`/api/admin/imports/${importId}/execute`)
        .set(auth())
        .send({ confirm: true, acknowledge_unmapped: true });
      expect(retry.status).toBe(200);
      expect(retry.body.data.created_count).toBe(2);
      expect(await sql.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM companies WHERE display_name = $1",
        [importedName],
      ).then((result) => result.rows[0]!.count)).toBe(1);
      expect((await request(app).get("/api/admin/imports").set(auth())).body.data.some((item: { id: string }) => item.id === importId)).toBe(true);
    });

    it("imports a valid XLSX workbook through validation, execution, history, and idempotent retry", async () => {
      const importedName = NAME("XLSX import");
      const workbook = Buffer.from(zipSync({
        "xl/workbook.xml": strToU8(
          '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Import" sheetId="1" r:id="rId1"/></sheets></workbook>',
        ),
        "xl/_rels/workbook.xml.rels": strToU8(
          '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
        ),
        "xl/worksheets/sheet1.xml": strToU8(
          '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>display_name</t></is></c><c r="B1" t="inlineStr"><is><t>website</t></is></c></row>'
          + `<row r="2"><c r="A2" t="inlineStr"><is><t>${importedName}</t></is></c><c r="B2" t="inlineStr"><is><t>https://xlsx-${RUN}.example</t></is></c></row></sheetData></worksheet>`,
        ),
      }));
      const upload = await request(app)
        .post("/api/admin/imports")
        .set(auth())
        .attach("file", workbook, { filename: "import-candidates.xlsx", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      expect(upload.status).toBe(201);
      expect(upload.body.data.file_format).toBe("xlsx");
      expect(upload.body.data.mapping).toEqual({ display_name: "display_name", website: "website" });

      const importId = upload.body.data.id as string;
      const validated = await request(app)
        .post(`/api/admin/imports/${importId}/validate`)
        .set(auth())
        .send({ mapping: upload.body.data.mapping });
      expect(validated.status).toBe(200);
      expect(validated.body.data).toMatchObject({ valid_rows: 1, invalid_rows: 0, unmapped_columns: [] });

      const executed = await request(app)
        .post(`/api/admin/imports/${importId}/execute`)
        .set(auth())
        .send({ confirm: true });
      expect(executed.status).toBe(200);
      expect(executed.body.data).toMatchObject({ status: "completed", created_count: 1, skipped_count: 0, failed_count: 0 });
      expect(await sql.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM companies WHERE display_name = $1",
        [importedName],
      ).then((result) => result.rows[0]!.count)).toBe(1);

      const history = await request(app).get("/api/admin/imports").set(auth());
      expect(history.status).toBe(200);
      expect(history.body.data.some((item: { id: string }) => item.id === importId)).toBe(true);

      const retry = await request(app)
        .post(`/api/admin/imports/${importId}/execute`)
        .set(auth())
        .send({ confirm: true });
      expect(retry.status).toBe(200);
      expect(retry.body.data.created_count).toBe(1);
      expect(await sql.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM companies WHERE display_name = $1",
        [importedName],
      ).then((result) => result.rows[0]!.count)).toBe(1);
    });

    it("imports JSON with row-level partial-failure handling and reportable errors", async () => {
      const failedName = NAME("Import row transaction failure");
      const successName = NAME("Import after failure");
      const payload = {
        companies: [
          {
            display_name: failedName,
            website: `https://failed-${RUN}.example`,
            offerings: [
              { name: "Duplicate offering", offering_type: "product" },
              { name: "Duplicate offering", offering_type: "product" },
            ],
          },
          { display_name: successName, website: `https://success-${RUN}.example` },
        ],
      };
      const upload = await request(app)
        .post("/api/admin/imports")
        .set(auth())
        .attach("file", Buffer.from(JSON.stringify(payload)), { filename: "partial-import.json", contentType: "application/json" });
      expect(upload.status).toBe(201);
      const importId = upload.body.data.id as string;
      const validated = await request(app)
        .post(`/api/admin/imports/${importId}/validate`)
        .set(auth())
        .send({ mapping: upload.body.data.mapping });
      expect(validated.status).toBe(200);
      expect(validated.body.data.valid_rows).toBe(2);

      const result = await request(app)
        .post(`/api/admin/imports/${importId}/execute`)
        .set(auth())
        .send({ confirm: true });
      expect(result.status).toBe(200);
      expect(result.body.data).toMatchObject({ status: "completed_with_errors", created_count: 1, failed_count: 1 });
      expect(await sql.query("SELECT 1 FROM companies WHERE display_name = $1", [failedName]).then((value) => value.rowCount)).toBe(0);
      expect(await sql.query("SELECT 1 FROM companies WHERE display_name = $1", [successName]).then((value) => value.rowCount)).toBe(1);
      const report = await request(app).get(`/api/admin/imports/${importId}/errors.csv`).set(auth());
      expect(report.status).toBe(200);
      expect(report.text).toContain(failedName);
      expect(report.text).toContain("could not be created");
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

    it("stores, updates and deletes authenticated admin drafts in PostgreSQL, scoped by admin", async () => {
      const draft = { display_name: NAME("Draft"), locations: [{ locality: "Dublin", country_code: "IE" }] };
      const updatedDraft = { display_name: NAME("Updated draft") };
      const draftAdminAuth = {
        Authorization: `Bearer ${issueAccessToken(admin.id, secret, 30).token}`,
      };
      const otherAdminAuth = {
        Authorization: `Bearer ${issueAccessToken(secondAdmin.id, secret, 30).token}`,
      };
      expect((await request(app).get("/api/admin/company-draft").set(draftAdminAuth)).body.data).toBeNull();
      const saved = await request(app).put("/api/admin/company-draft").set(draftAdminAuth).send({ draft });
      expect(saved.status).toBe(200);
      expect(saved.body.data.saved).toBe(true);
      const firstSavedDraft = await request(app).get("/api/admin/company-draft").set(draftAdminAuth);
      expect(firstSavedDraft.body.data.draft).toEqual(draft);
      expect(firstSavedDraft.body.data.version).toMatch(/^[a-f0-9]{32}$/);
      const persisted = await sql.query<{ draft: unknown }>(
        "SELECT draft FROM admin_company_drafts WHERE admin_user_id = $1",
        [admin.id],
      );
      expect(persisted.rows[0]?.draft).toEqual(draft);
      expect((await request(app).put("/api/admin/company-draft").set(draftAdminAuth).send({ draft: updatedDraft })).status).toBe(409);

      const restartedApiScript = `import assert from "node:assert/strict";
        import { app } from "./src/app.ts";
        import { pool } from "./src/db/pool.ts";
        import request from "supertest";
        void (async () => {
          try {
            const response = await request(app)
              .get("/api/admin/company-draft")
              .set("Authorization", \`Bearer \${process.env.ATLAS_TEST_TOKEN}\`);
            assert.equal(response.status, 200);
            assert.deepEqual(response.body.data.draft, JSON.parse(process.env.ATLAS_EXPECTED_DRAFT));
          } finally {
            await pool.end();
          }
        })().catch((error) => {
          console.error(error);
          process.exitCode = 1;
        });`;
      const restartedApi = new Promise<void>((resolve, reject) => {
        const child = spawn(process.execPath, ["../node_modules/.bin/tsx", "-e", restartedApiScript], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            ATLAS_TEST_TOKEN: issueAccessToken(admin.id, secret, 30).token,
            ATLAS_EXPECTED_DRAFT: JSON.stringify(draft),
          },
          stdio: ["ignore", "ignore", "pipe"],
        });
        let errorOutput = "";
        child.stderr.setEncoding("utf8").on("data", (chunk: string) => { errorOutput += chunk; });
        child.once("error", reject);
        child.once("close", (code) => {
          if (code === 0) resolve();
          else reject(new Error(`Restarted draft API exited with ${code}: ${errorOutput}`));
        });
      });
      await restartedApi;

      expect((await request(app).get("/api/admin/company-draft").set(otherAdminAuth)).body.data).toBeNull();
      expect((await request(app).put("/api/admin/company-draft").set(draftAdminAuth).send([])).status).toBe(400);
      expect((await request(app).get("/api/admin/company-draft").set(draftAdminAuth)).body.data.draft).toEqual(draft);
      const updated = await request(app).put("/api/admin/company-draft").set(draftAdminAuth).send({
        draft: updatedDraft,
        expected_version: firstSavedDraft.body.data.version,
      });
      expect(updated.status).toBe(200);
      expect((await request(app).get("/api/admin/company-draft").set(draftAdminAuth)).body.data.draft).toEqual(updatedDraft);
      expect((await request(app).put("/api/admin/company-draft").set(draftAdminAuth).send({
        draft,
        expected_version: firstSavedDraft.body.data.version,
      })).status).toBe(409);
      expect((await request(app).delete("/api/admin/company-draft").set(draftAdminAuth).send({
        version: firstSavedDraft.body.data.version,
      })).status).toBe(409);
      expect((await request(app).get("/api/admin/company-draft").set(draftAdminAuth)).body.data.draft).toEqual(updatedDraft);

      const otherDraft = { display_name: NAME("Other admin draft") };
      const crossAdminDelete = await request(app).delete("/api/admin/company-draft").set(otherAdminAuth).send({ version: updated.body.data.version });
      expect(crossAdminDelete.status).toBe(409);
      expect((await request(app).get("/api/admin/company-draft").set(draftAdminAuth)).body.data.draft).toEqual(updatedDraft);
      const otherSaved = await request(app).put("/api/admin/company-draft").set(otherAdminAuth).send({ draft: otherDraft });
      expect(otherSaved.status).toBe(200);
      expect((await request(app).get("/api/admin/company-draft").set(draftAdminAuth)).body.data.draft).toEqual(updatedDraft);
      expect((await request(app).get("/api/admin/company-draft").set(otherAdminAuth)).body.data.draft).toEqual(otherDraft);

      expect((await request(app).delete("/api/admin/company-draft").set(draftAdminAuth).send({ version: updated.body.data.version })).status).toBe(204);
      expect((await request(app).get("/api/admin/company-draft").set(draftAdminAuth)).body.data).toBeNull();
      const otherVersion = (await request(app).get("/api/admin/company-draft").set(otherAdminAuth)).body.data.version;
      expect((await request(app).delete("/api/admin/company-draft").set(otherAdminAuth).send({ version: otherVersion })).status).toBe(204);
      expect((await request(app).get("/api/admin/company-draft").set(otherAdminAuth)).body.data).toBeNull();
    });

    it("creates an independent company without changing the saved draft", async () => {
      const savedDraft = { display_name: NAME("Saved draft"), research_note: "Keep this unrelated draft unchanged." };
      await request(app).put("/api/admin/company-draft").set(auth()).send({ draft: savedDraft });
      const beforeDraft = (await sql.query<{ admin_user_id: string; draft_text: string; updated_at: string }>(
        "SELECT admin_user_id::text, draft::text AS draft_text, updated_at::text FROM admin_company_drafts WHERE admin_user_id = $1",
        [admin.id],
      )).rows[0]!;
      const beforeDraftHash = createHash("sha256").update(beforeDraft.draft_text).digest("hex");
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
      const afterDraft = (await sql.query<{ admin_user_id: string; draft_text: string; updated_at: string }>(
        "SELECT admin_user_id::text, draft::text AS draft_text, updated_at::text FROM admin_company_drafts WHERE admin_user_id = $1",
        [admin.id],
      )).rows[0]!;
      expect(afterDraft.admin_user_id).toBe(beforeDraft.admin_user_id);
      expect(createHash("sha256").update(afterDraft.draft_text).digest("hex")).toBe(beforeDraftHash);
      expect(afterDraft.updated_at).toBe(beforeDraft.updated_at);
      expect((await request(app).get("/api/admin/company-draft").set(auth())).body.data.version).toBeTruthy();
      const persistedCompany = await sql.query<{ display_name: string }>(
        "SELECT display_name FROM companies WHERE id = $1",
        [companyId],
      );
      expect(persistedCompany.rows[0]?.display_name).toBe(NAME("Alpha"));
      const legacySyncState = await sql.query(
        "SELECT 1 FROM manual_company_csv_sync WHERE company_id = $1",
        [companyId],
      );
      expect(legacySyncState.rowCount).toBe(0);
      const listed = await request(app).get(`/api/companies?q=${encodeURIComponent(NAME("Alpha"))}`);
      expect(listed.body.data.map((company: { id: string }) => company.id)).toEqual([companyId]);
      const preservedDraft = (await request(app).get("/api/admin/company-draft").set(auth())).body.data;
      expect((await request(app).delete("/api/admin/company-draft").set(auth()).send({ version: preservedDraft.version })).status).toBe(204);
    });

    it("previews full filtered selections and exports selected companies in all supported formats", async () => {
      const createExportCompany = async (suffix: string, description: string) => {
        const response = await request(app).post("/api/admin/companies").set(auth()).send({
          display_name: suffix,
          description,
          classifications: [{ industry_id: taxonomy.industry_id, subcategory_id: taxonomy.subcategory_id, role: "primary" }],
        });
        expect(response.status).toBe(201);
        return response.body.data.id as string;
      };
      const formulaCompanyId = await createExportCompany(NAME("Export formula"), '=HYPERLINK("https://invalid.example","open")');
      await createExportCompany(NAME("Export second"), "Ordinary export fixture.");

      const preview = await request(app).post("/api/admin/exports/preview").set(auth()).send({
        filters: { q: `${NAME("Export")}` },
      });
      expect(preview.status).toBe(200);
      expect(preview.body.data).toMatchObject({ count: 2, can_export: true, selected: false });

      const filteredJson = await request(app).post("/api/admin/exports").set(auth()).send({
        filters: { q: NAME("Export") },
        format: "json",
        sections: {},
      });
      expect(filteredJson.status).toBe(200);
      expect(filteredJson.body.data).toHaveLength(2);
      expect(filteredJson.body.data.map((company: { display_name: string }) => company.display_name)).toEqual([
        NAME("Export formula"),
        NAME("Export second"),
      ]);

      const csv = await request(app).post("/api/admin/exports").set(auth()).send({
        company_ids: [formulaCompanyId],
        format: "csv",
        sections: {},
      });
      expect(csv.status).toBe(200);
      expect(csv.headers["content-disposition"]).toMatch(/attachment; filename="atlas-companies-/);
      expect(csv.text).toContain(`"${NAME("Export formula")}"`);
      expect(csv.text).toContain('"\u0027=HYPERLINK(""https://invalid.example"",""open"")"');

      const json = await request(app).post("/api/admin/exports").set(auth()).send({
        company_ids: [formulaCompanyId],
        format: "json",
        sections: {},
      });
      expect(json.status).toBe(200);
      expect(json.body.data).toHaveLength(1);
      expect(json.body.data[0].display_name).toBe(NAME("Export formula"));
      expect(JSON.stringify(json.body)).not.toMatch(/password_hash|access_token|password/i);

      const xlsx = await request(app).post("/api/admin/exports").set(auth()).buffer(true).parse(binaryParser).send({
        company_ids: [formulaCompanyId],
        format: "xlsx",
        sections: {},
      });
      expect(xlsx.status).toBe(200);
      expect(Buffer.isBuffer(xlsx.body)).toBe(true);
      expect((xlsx.body as Buffer).subarray(0, 2).toString("ascii")).toBe("PK");

      const zip = await request(app).post("/api/admin/exports").set(auth()).buffer(true).parse(binaryParser).send({
        company_ids: [formulaCompanyId],
        format: "zip",
        sections: {},
      });
      expect(zip.status).toBe(200);
      expect(Buffer.isBuffer(zip.body)).toBe(true);
      const zipFiles = unzipSync(new Uint8Array(zip.body as Buffer));
      expect(Object.keys(zipFiles)).toEqual(expect.arrayContaining([
        "companies.csv", "companies.xlsx", "companies.json", "locations.csv", "classifications.csv", "sources.csv", "export-summary.txt",
      ]));
      expect((await request(app).post("/api/admin/exports").set(auth()).send({
        company_ids: [formulaCompanyId],
        format: "invalid",
        sections: {},
      })).status).toBe(400);

      for (const format of ["pdf", "csv", "json"] as const) {
        const downloadRequest = request(app).get(`/api/admin/companies/${formulaCompanyId}/download?format=${format}`).set(auth());
        const downloaded = format === "pdf"
          ? await downloadRequest.buffer(true).parse(binaryParser)
          : await downloadRequest;
        expect(downloaded.status).toBe(200);
        expect(downloaded.headers["content-disposition"]).toContain("attachment;");
        if (format === "pdf") expect((downloaded.body as Buffer).subarray(0, 5).toString("ascii")).toBe("%PDF-");
        if (format === "csv") {
          expect(downloaded.text).toContain(`"${NAME("Export formula")}"`);
          expect(downloaded.text).toContain('"\u0027=HYPERLINK(""https://invalid.example"",""open"")"');
        }
        if (format === "json") expect(downloaded.body.data.display_name).toBe(NAME("Export formula"));
      }

      expect((await request(app).get(`/api/admin/companies/${formulaCompanyId}/download?format=exe`).set(auth())).status).toBe(400);
    });

    it("publishes only the explicitly selected draft version", async () => {
      const draft = { display_name: NAME("Explicitly published draft"), field: "selected" };
      await request(app).put("/api/admin/company-draft").set(auth()).send({ draft });
      const saved = (await request(app).get("/api/admin/company-draft").set(auth())).body.data;
      const name = NAME("Published company");
      const response = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: name,
        website: `https://published-${RUN}.example/`,
        publish_draft_version: saved.version,
      });

      expect(response.status).toBe(201);
      const persisted = await sql.query<{ display_name: string }>("SELECT display_name FROM companies WHERE id = $1", [response.body.data.id]);
      expect(persisted.rows).toEqual([{ display_name: name }]);
      expect((await request(app).get("/api/admin/company-draft").set(auth())).body.data).toBeNull();
    });

    it("keeps a selected draft unchanged when company creation fails validation", async () => {
      const draft = { display_name: NAME("Failed publish draft"), details: "Retain on failed creation." };
      await request(app).put("/api/admin/company-draft").set(auth()).send({ draft });
      const before = (await sql.query<{ draft_text: string; updated_at: string }>(
        "SELECT draft::text AS draft_text, updated_at::text FROM admin_company_drafts WHERE admin_user_id = $1",
        [admin.id],
      )).rows[0]!;
      const version = (await request(app).get("/api/admin/company-draft").set(auth())).body.data.version;
      const name = NAME("Invalid source reference");
      const response = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: name,
        publish_draft_version: version,
        locations: [{ country_code: "US", location_type: "other", source_key: "missing-source" }],
      });

      expect(response.status).toBe(422);
      expect(await countCompanies(name)).toBe(0);
      const after = (await sql.query<{ draft_text: string; updated_at: string }>(
        "SELECT draft::text AS draft_text, updated_at::text FROM admin_company_drafts WHERE admin_user_id = $1",
        [admin.id],
      )).rows[0]!;
      expect(createHash("sha256").update(after.draft_text).digest("hex")).toBe(createHash("sha256").update(before.draft_text).digest("hex"));
      expect(after.updated_at).toBe(before.updated_at);
      const remaining = (await request(app).get("/api/admin/company-draft").set(auth())).body.data;
      expect((await request(app).delete("/api/admin/company-draft").set(auth()).send({ version: remaining.version })).status).toBe(204);
    });

    it("rolls back explicit draft publishing if company creation fails at commit", async () => {
      const draft = { display_name: NAME("Commit rollback draft"), details: "Must remain after rollback." };
      await request(app).put("/api/admin/company-draft").set(auth()).send({ draft });
      const before = (await sql.query<{ draft_text: string; updated_at: string }>(
        "SELECT draft::text AS draft_text, updated_at::text FROM admin_company_drafts WHERE admin_user_id = $1",
        [admin.id],
      )).rows[0]!;
      const version = (await request(app).get("/api/admin/company-draft").set(auth())).body.data.version;
      const name = NAME("Deferred commit rollback");
      const functionName = `atlas_test_commit_failure_${RUN}`;
      const triggerName = `atlas_test_commit_trigger_${RUN}`;
      await sql.query(
        `CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
         BEGIN
           IF NEW.display_name = TG_ARGV[0] THEN RAISE EXCEPTION 'synthetic commit rollback test'; END IF;
           RETURN NEW;
         END $$`,
      );
      await sql.query(
        `CREATE CONSTRAINT TRIGGER ${triggerName}
         AFTER INSERT ON companies DEFERRABLE INITIALLY DEFERRED
         FOR EACH ROW EXECUTE FUNCTION ${functionName}('${name}')`,
      );
      try {
        const response = await request(app).post("/api/admin/companies").set(auth()).send({
          display_name: name,
          publish_draft_version: version,
        });
        expect(response.status).toBe(500);
        expect(await countCompanies(name)).toBe(0);
        const after = (await sql.query<{ draft_text: string; updated_at: string }>(
          "SELECT draft::text AS draft_text, updated_at::text FROM admin_company_drafts WHERE admin_user_id = $1",
          [admin.id],
        )).rows[0]!;
        expect(createHash("sha256").update(after.draft_text).digest("hex")).toBe(createHash("sha256").update(before.draft_text).digest("hex"));
        expect(after.updated_at).toBe(before.updated_at);
      } finally {
        await sql.query(`DROP TRIGGER IF EXISTS ${triggerName} ON companies`);
        await sql.query(`DROP FUNCTION IF EXISTS ${functionName}()`);
      }
      const remaining = (await request(app).get("/api/admin/company-draft").set(auth())).body.data;
      expect((await request(app).delete("/api/admin/company-draft").set(auth()).send({ version: remaining.version })).status).toBe(204);
    });

    it("uses PostgreSQL directly and has no legacy CSV synchronization runtime", async () => {
      const { rows } = await sql.query<{ trigger_count: number }>(
        `SELECT count(*)::int AS trigger_count
           FROM pg_trigger
          WHERE NOT tgisinternal
            AND tgname LIKE '%_enqueue_csv_sync'`,
      );
      expect(rows[0]?.trigger_count).toBe(0);

      const retry = await request(app)
        .post(`/api/admin/companies/${syntheticCompanyId}/research-csv-sync`)
        .set(auth());
      expect(retry.status).toBe(404);

      const updated = await request(app)
        .patch(`/api/admin/companies/${syntheticCompanyId}`)
        .set(auth())
        .send({ description: "Updated only in PostgreSQL." });
      expect(updated.status).toBe(200);
      expect(updated.body.data.description).toBe("Updated only in PostgreSQL.");
      const stored = await sql.query<{ description: string }>(
        "SELECT description FROM companies WHERE id = $1",
        [syntheticCompanyId],
      );
      expect(stored.rows[0]?.description).toBe("Updated only in PostgreSQL.");
      const legacyState = await sql.query(
        "SELECT 1 FROM manual_company_csv_sync WHERE company_id = $1",
        [syntheticCompanyId],
      );
      expect(legacyState.rowCount).toBe(0);
    });

    it("supports the complete manual-entry payload atomically", async () => {
      const name = NAME("Manual complete");
      const sourceUrl = `${TEST_SOURCE_HOST}/manual-about`;
      const response = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: name,
        legal_name: `${name} PUBLIC LIMITED`,
        alternative_names: [`${name} Europe`],
        website: `https://manual-${RUN}.example/`,
        description: "Synthetic company created through the complete manual-entry form.",
        registration_number: `MANUAL-${RUN}`,
        registration_country_code: "GB",
        classifications: [{ industry_id: taxonomy.industry_id, subcategory_id: taxonomy.subcategory_id, role: "primary" }],
        business_types: ["B2B", "SaaS"],
        profile: {
          founded_year: 2021,
          founded_year_basis: "Official disclosure: manual test",
          detailed_description: "A complete synthetic profile used to verify multi-record creation.",
          mission_vision: "Improve reliable synthetic testing.",
          main_business_activities: ["Software testing"],
          target_customers: ["Engineering teams"],
          specializations: ["Integration verification"],
          ownership_type: "Private company",
          careers_page_url: `https://manual-${RUN}.example/careers`,
          product_website_url: `https://manual-${RUN}.example/product`,
          official_social_profiles: { LinkedIn: `https://www.linkedin.com/company/manual-${RUN}` },
        },
        sources: [{
          key: "main-source",
          name: "Synthetic official about page",
          source_type: "company_website",
          url: sourceUrl,
          platform: "Official company website",
          publisher: name,
          published_at: "2026-12-01",
          accessed_at: "2026-12-18",
          information_supported: "Identity, headquarters, offering and public contact.",
          evidence_notes: "Synthetic evidence for integration testing.",
          source_quality: "high",
        }],
        locations: [{
          key: "hq",
          location_name: "Headquarters",
          location_type: "headquarters",
          country_code: "GB",
          locality: "London",
          region: "England",
          address_line_1: "1 Test Street",
          postal_code: "N1 1AA",
          is_headquarters: true,
          source_key: "main-source",
        }],
        offerings: [{
          name: "Synthetic integration platform",
          offering_type: "product",
          description: "Tests complete company creation.",
          source_key: "main-source",
        }],
        contacts: [{
          contact_type: "email",
          value: `hello-${RUN}@example.test`,
          label: "General enquiries",
          location_key: "hq",
          source_key: "main-source",
        }],
        identity: {
          status: "verified",
          source_key: "main-source",
          basis: "The synthetic official source identifies the exact synthetic entity.",
        },
        verification: {
          status: "verified",
          source_key: "main-source",
          notes: "Complete synthetic manual entry verified against the submitted source.",
        },
      });
      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({
        display_name: name,
        alternative_names: [`${name} Europe`],
        identity: { status: "verified" },
        verification_status: "verified",
        mission_vision: "Improve reliable synthetic testing.",
      });
      expect(response.body.data.locations.headquarters).toHaveLength(1);
      expect(response.body.data.products_services).toHaveLength(1);
      expect(response.body.data.contacts).toHaveLength(1);
      expect(response.body.data.sources).toHaveLength(1);
      expect(response.body.data.field_evidence).toHaveLength(3);
      const reviews = await sql.query<{ status: string; reviewed_by: string | null; has_verified_at: boolean }>(
        `SELECT status, reviewed_by::text, verified_at IS NOT NULL AS has_verified_at
           FROM company_verifications
          WHERE company_id = $1`,
        [response.body.data.id],
      );
      expect(reviews.rows).toHaveLength(2);
      expect(reviews.rows).toContainEqual({ status: "pending", reviewed_by: admin.id, has_verified_at: false });
      expect(reviews.rows).toContainEqual({ status: "verified", reviewed_by: admin.id, has_verified_at: true });
    });

    it("persists company data and provenance in normalized PostgreSQL tables", async () => {
      const syntheticName = NAME("PostgreSQL persistence");
      const sourceUrl = `${TEST_SOURCE_HOST}/postgres-persistence`;

      const response = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: syntheticName,
        legal_name: `${syntheticName} Ltd`,
        website: `https://atlas-csv-test-${RUN}.example/csv-company`,
        description: "Synthetic company used to verify PostgreSQL persistence.",
        registration_country_code: "US",
        classifications: [{ industry_id: taxonomy.industry_id, subcategory_id: taxonomy.subcategory_id, role: "primary" }],
        business_types: ["B2B", "SaaS"],
        profile: { founded_year: 2017, founded_year_basis: "Official disclosure: Synthetic test payload" },
        sources: [{
          key: "csv-source",
          name: "Synthetic company source",
          source_type: "company_website",
          url: sourceUrl,
          platform: "Synthetic test source",
          accessed_at: "2026-12-18",
          information_supported: "Synthetic company identity and test information.",
          source_quality: "high",
        }],
        locations: [{
          key: "csv-hq",
          location_name: "Headquarters",
          location_type: "headquarters",
          country_code: "US",
          locality: "Test City",
          region: "Test Region",
          is_headquarters: true,
          source_key: "csv-source",
        }],
        offerings: [{
          name: "Synthetic facilities management platform",
          offering_type: "product",
          description: "Synthetic offering for an isolated integration test.",
          source_key: "csv-source",
        }],
        contacts: [{
          contact_type: "email",
          value: `hello-${RUN}@example.test`,
          label: "General enquiries",
          location_key: "csv-hq",
          source_key: "csv-source",
        }],
        identity: {
          status: "verified",
          source_key: "csv-source",
          basis: "The synthetic source supports the synthetic test company identity.",
        },
        verification: {
          status: "verified",
          source_key: "csv-source",
          notes: "Synthetic manual-entry integration test.",
        },
      });
      expect(response.status).toBe(201);
      const companyId = response.body.data.id;
      const { rows } = await sql.query(
        `SELECT
           (SELECT count(*)::int FROM companies WHERE id = $1 AND display_name = $2) AS company,
           (SELECT count(*)::int FROM company_profiles WHERE company_id = $1) AS profile,
           (SELECT count(*)::int FROM company_subcategories WHERE company_id = $1) AS classifications,
           (SELECT count(*)::int FROM company_business_types WHERE company_id = $1) AS business_types,
           (SELECT count(*)::int FROM company_locations WHERE company_id = $1) AS locations,
           (SELECT count(*)::int FROM products_services WHERE company_id = $1) AS offerings,
           (SELECT count(*)::int FROM company_contacts WHERE company_id = $1) AS contacts,
           (SELECT count(*)::int FROM company_source_evidence WHERE company_id = $1) AS sources,
           (SELECT count(*)::int FROM company_field_evidence WHERE company_id = $1) AS field_evidence,
           (SELECT count(*)::int FROM company_verifications WHERE company_id = $1) AS verifications`,
        [companyId, syntheticName],
      );
      expect(rows[0]).toEqual({
        company: 1,
        profile: 1,
        classifications: 1,
        business_types: 2,
        locations: 1,
        offerings: 1,
        contacts: 1,
        sources: 1,
        field_evidence: expect.any(Number),
        verifications: 2,
      });
      expect(rows[0]!.field_evidence).toBeGreaterThan(0);
      expect(await countCompanies(syntheticName)).toBe(1);
    });

    it("returns possible duplicates and the backend blocks exact duplicates", async () => {
      const check = await request(app).post("/api/admin/companies/duplicate-check").set(auth()).send({
        display_name: NAME("Existing synthetic").toLowerCase(),
        website: `${TEST_SOURCE_HOST}/pricing`,
        registration_number: "NOT-AN-EXACT-ID",
        registration_country_code: "GB",
      });
      expect(check.status).toBe(200);
      expect(check.body.data.matches.length).toBeGreaterThan(0);
      expect(check.body.data.matches[0].matched_fields).toContain("public name");
      expect(check.body.data.matches.some((match: { matched_fields: string[] }) => match.matched_fields.includes("website domain"))).toBe(true);
    });

    it("prevents duplicate companies by public name and by website host", async () => {
      const sameName = await request(app).post("/api/admin/companies").set(auth()).send({ display_name: `  ${NAME("Alpha").toUpperCase()} ` });
      expect(sameName.status).toBe(409);
      expect(sameName.body.error.code).toBe("DUPLICATE_COMPANY");
      const research = await request(app).post("/api/admin/companies").set(auth()).send({ display_name: NAME("Existing synthetic") });
      expect(research.body.error.code).toBe("DUPLICATE_COMPANY");
      const website = await request(app).post("/api/admin/companies").set(auth()).send({ display_name: NAME("Synthetic host clone"), website: `${TEST_SOURCE_HOST}/pricing` });
      expect(website.status).toBe(409);
      expect(website.body.error.code).toBe("DUPLICATE_COMPANY_WEBSITE");
      expect(await countCompanies(NAME("Alpha"))).toBe(1);
      expect(await countCompanies(NAME("Synthetic host clone"))).toBe(0);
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
      const rename = await request(app).patch(`/api/admin/companies/${companyId}`).set(auth()).send({ display_name: NAME("Existing synthetic") });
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
      const { rows } = await sql.query<{ url: string }>("SELECT url FROM research_sources WHERE id = $1", [syntheticSourceId]);
      const duplicate = await request(app).post(`/api/admin/companies/${companyId}/sources`).set(auth()).send({
        name: "Copy", source_type: "company_website", url: rows[0]!.url, platform: "Official company website",
        accessed_at: "2026-12-17", information_supported: "Copy", source_quality: "high",
      });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe("DUPLICATE_SOURCE");
    });

    it("records an identity conclusion only with a linked source, and leaves the research status alone", async () => {
      const path = `/api/admin/companies/${companyId}/identity`;
      const identity = (body: object) => request(app).put(path).set(auth()).send(body);
      expect((await identity({ status: "verified", basis: "Official site and registry agree." })).status).toBe(422);
      expect((await identity({ status: "approved", source_id: sourceId, basis: "A long enough reason." })).status).toBe(400);
      const unlinked = syntheticSourceId;
      expect((await identity({ status: "verified", source_id: unlinked, basis: "Another company's source." })).status).toBe(422);
      const before = await request(app).get(`/api/companies/${companyId}`);
      expect(before.body.data.identity.status).toBe("unverified");
      const saved = await identity({ status: "verified", source_id: sourceId, basis: "Official site and registry agree." });
      expect(saved.status).toBe(200);
      const after = (await request(app).get(`/api/companies/${companyId}`)).body.data;
      expect(after.identity).toMatchObject({ status: "verified", basis: "Official site and registry agree." });
      expect(after.verification_status).toBe(before.body.data.verification_status);
      expect(after.verification_history).toHaveLength(before.body.data.verification_history.length + 1);
      expect(after.verification_history[0].status).toBe("pending");
      await sql.query("DELETE FROM company_verifications WHERE company_id = $1", [companyId]);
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
      const unlinked = await request(app).post(base).set(auth()).send({ country_code: "GB", location_type: "operating_office", source_id: syntheticSourceId });
      expect(unlinked.status).toBe(422);
      expect(unlinked.body.error.code).toBe("SOURCE_NOT_LINKED");

      const office = await request(app).post(base).set(auth()).send({ locality: "Leeds", country_code: "GB", location_type: "operating_office" });
      const patched = await request(app).patch(`${base}/${office.body.data.id}`).set(auth()).send({ locality: "Manchester", postal_code: "M1 1AA" });
      expect(patched.body.data).toMatchObject({ locality: "Manchester", postal_code: "M1 1AA" });
      expect((await request(app).patch(`${base}/${office.body.data.id}`).set(auth()).send({ is_headquarters: true, location_type: "operating_office" })).status).toBe(400);
      expect((await request(app).patch(`${base}/${syntheticLocationId}`).set(auth()).send({ locality: "Hijack" })).status).toBe(404);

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
      const foreignLocation = await request(app).post(base).set(auth()).send({ contact_type: "phone", value: "+44 20 7946 0000", label: "Desk", location_id: syntheticLocationId });
      expect(foreignLocation.status).toBe(422);
      expect(foreignLocation.body.error.code).toBe("INVALID_REFERENCE");
      const phone = await request(app).post(base).set(auth()).send({ contact_type: "phone", value: "+44 20 7946 0000", label: "Switchboard" });
      expect(phone.status).toBe(201);
      expect((await request(app).patch(`${base}/${phone.body.data.id}`).set(auth()).send({ value: "call us" })).status).toBe(422);
      // Regression: an empty update must be refused before any SQL is built, and leave the contact unchanged.
      const empty = await request(app).patch(`${base}/${phone.body.data.id}`).set(auth()).send({});
      expect(empty.status).toBe(400);
      expect(empty.body.error.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(empty.body.error)).toContain("Provide at least one field to update");
      const unchanged = await sql.query("SELECT value, label FROM company_contacts WHERE id = $1", [phone.body.data.id]);
      expect(unchanged.rows[0]).toEqual({ value: "+44 20 7946 0000", label: "Switchboard" });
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
      const otherCompanySource = await request(app).post(base).set(auth()).send({ status: "partially_verified", source_id: syntheticSourceId, notes: "Checked against another synthetic company's page." });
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
      const crossCompany = await request(app).patch(`/api/admin/companies/${companyId}/field-evidence/${syntheticFieldEvidenceId}`).set(auth()).send({ verification_status: "verified" });
      expect(crossCompany.status).toBe(404);
      const unchanged = await sql.query("SELECT verification_status FROM company_field_evidence WHERE id = $1", [syntheticFieldEvidenceId]);
      expect(unchanged.rows[0]).toEqual({ verification_status: "pending" });

      // The importer's integrity rule accepts this administrator review, and still rejects reviewed states without a reviewer.
      const violations = async () => (await sql.query<{ id: string }>(FIELD_EVIDENCE_REVIEW_CHECK.sql)).rows.map((row) => row.id);
      expect(await violations()).not.toContain(evidence.id);
      const pending = (await sql.query<{ id: string }>("SELECT id FROM company_field_evidence WHERE verification_status = 'pending' AND company_id = $1 LIMIT 1", [syntheticCompanyId])).rows[0]!;
      // One connection, so that every change below stays inside one transaction and is rolled back.
      const client = await sql.connect();
      try {
        await client.query("BEGIN");
        await client.query("UPDATE company_field_evidence SET verification_status = 'unverified' WHERE id = $1", [pending.id]);
        expect((await client.query<{ id: string }>(FIELD_EVIDENCE_REVIEW_CHECK.sql)).rows.map((row) => row.id)).toContain(pending.id);
        await client.query("SAVEPOINT reviewed_without_date");
        await expect(client.query("UPDATE company_field_evidence SET verification_status = 'verified', reviewed_by = $2 WHERE id = $1", [pending.id, admin.id]))
          .rejects.toMatchObject({ code: "23514" });
        await client.query("ROLLBACK TO SAVEPOINT reviewed_without_date");
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
      expect((await sql.query("SELECT verification_status FROM company_field_evidence WHERE id = $1", [pending.id])).rows[0]).toEqual({ verification_status: "pending" });
    });

    it("archives and restores a company: hidden from public views and active exports, kept for administrators, nothing lost", async () => {
      const name = NAME("Lifecycle");
      const created = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: name,
        website: `https://atlas-lifecycle-${RUN}.example/`,
        classifications: [{ industry_id: taxonomy.industry_id, subcategory_id: taxonomy.subcategory_id, role: "primary" }],
        business_types: ["B2B"],
      });
      expect(created.status).toBe(201);
      const id: string = created.body.data.id;
      const publicMatches = async () => (await request(app).get(`/api/companies?q=${encodeURIComponent(name)}`)).body.pagination.total;
      const industryCount = async () => (await request(app).get(`/api/industries/${taxonomy.industry_id}`)).body.data.company_count;
      const directoryTotal = async () => (await request(app).get("/api/filters")).body.data.identity_statuses.reduce((sum: number, item: { company_count: number }) => sum + item.company_count, 0);
      const related = async () => (await sql.query(
        `SELECT (SELECT count(*) FROM company_subcategories WHERE company_id = $1)::int AS classifications,
                (SELECT count(*) FROM company_business_types WHERE company_id = $1)::int AS business_types,
                (SELECT count(*) FROM company_profiles WHERE company_id = $1)::int AS profiles,
                (SELECT count(*) FROM company_field_evidence WHERE company_id = $1)::int AS evidence,
                (SELECT count(*) FROM company_source_evidence WHERE company_id = $1)::int AS sources`, [id])).rows[0];
      // Read, then edit.
      expect(await publicMatches()).toBe(1);
      const industryBefore = await industryCount();
      const totalBefore = await directoryTotal();
      expect((await request(app).patch(`/api/admin/companies/${id}`).set(auth()).send({ description: "Lifecycle test description." })).status).toBe(200);
      const relatedBefore = await related();

      // Archive needs an administrator, an explicit confirmation and a reason.
      const reason = "Lifecycle test: archived to check soft deletion.";
      expect((await request(app).post(`/api/admin/companies/${id}/archive`).send({ reason, confirm: true })).status).toBe(401);
      expect((await request(app).post(`/api/admin/companies/${id}/archive`).set(auth()).send({ reason })).status).toBe(400);
      expect((await request(app).post(`/api/admin/companies/${id}/archive`).set(auth()).send({ reason: "short", confirm: true })).status).toBe(400);
      expect((await request(app).get(`/api/companies/${id}`)).status).toBe(200);
      const archived = await request(app).post(`/api/admin/companies/${id}/archive`).set(auth()).send({ reason, confirm: true });
      expect(archived.status).toBe(200);
      expect(archived.body.data).toMatchObject({ id, archive: { reason, archived_by: { id: admin.id }, archived_at: expect.any(String) } });
      const again = await request(app).post(`/api/admin/companies/${id}/archive`).set(auth()).send({ reason, confirm: true });
      expect([again.status, again.body.error.code]).toEqual([409, "COMPANY_ALREADY_ARCHIVED"]);

      // Excluded from public views and counts.
      expect(await publicMatches()).toBe(0);
      expect((await request(app).get(`/api/companies/${id}`)).status).toBe(404);
      expect(await industryCount()).toBe(industryBefore - 1);
      expect(await directoryTotal()).toBe(totalBefore - 1);

      // Kept for administrators, read-only, still blocking duplicates.
      const adminArchived = await request(app).get(`/api/admin/companies?archived=archived&q=${encodeURIComponent(name)}`).set(auth());
      expect(adminArchived.body.pagination.total).toBe(1);
      expect(adminArchived.body.data[0]).toMatchObject({ id, archived_at: expect.any(String) });
      expect((await request(app).get(`/api/admin/companies?q=${encodeURIComponent(name)}`).set(auth())).body.pagination.total).toBe(0);
      expect((await request(app).get(`/api/admin/companies?archived=everything`).set(auth())).status).toBe(400);
      expect((await request(app).get(`/api/admin/companies/${id}`).set(auth())).body.data.archive.reason).toBe(reason);
      const edit = await request(app).patch(`/api/admin/companies/${id}`).set(auth()).send({ description: "Should be refused." });
      expect([edit.status, edit.body.error.code]).toEqual([409, "COMPANY_ARCHIVED"]);
      const duplicate = await request(app).post("/api/admin/companies").set(auth()).send({
        display_name: name, classifications: [{ industry_id: taxonomy.industry_id, subcategory_id: taxonomy.subcategory_id, role: "primary" }],
      });
      expect(duplicate.status).toBe(409);
      const check = await request(app).post("/api/admin/companies/duplicate-check").set(auth()).send({ display_name: name });
      expect(check.body.data.matches).toEqual([expect.objectContaining({ id, archived: true })]);

      // The archive state and its audit history are stored in PostgreSQL.
      const archiveRecord = await sql.query<{ archived_at: Date | null; archive_reason: string | null }>(
        "SELECT archived_at, archive_reason FROM companies WHERE id = $1",
        [id],
      );
      expect(archiveRecord.rows[0]).toMatchObject({ archived_at: expect.any(Date), archive_reason: reason });
      const history = await sql.query<{ notes: string; reviewed_by: string }>("SELECT notes, reviewed_by FROM company_verifications WHERE company_id = $1 AND notes LIKE 'Archived%'", [id]);
      expect(history.rows).toEqual([{ notes: expect.stringContaining(reason), reviewed_by: admin.id }]);

      // Hard deletion is refused by the database.
      await expect(sql.query("DELETE FROM companies WHERE id = $1", [id])).rejects.toMatchObject({ code: "23001" });

      // Restore.
      expect((await request(app).post(`/api/admin/companies/${id}/restore`).set(auth()).send({})).status).toBe(400);
      const restored = await request(app).post(`/api/admin/companies/${id}/restore`).set(auth()).send({ reason: "Lifecycle test: restored again." });
      expect(restored.status).toBe(200);
      expect(restored.body.data).toMatchObject({ id, archive: null });
      const notArchived = await request(app).post(`/api/admin/companies/${id}/restore`).set(auth()).send({ reason: "Lifecycle test: restored again." });
      expect([notArchived.status, notArchived.body.error.code]).toEqual([409, "COMPANY_NOT_ARCHIVED"]);

      // Visible again, same identifier, nothing lost.
      expect(await publicMatches()).toBe(1);
      expect((await request(app).get(`/api/companies/${id}`)).body.data.description).toBe("Lifecycle test description.");
      expect(await industryCount()).toBe(industryBefore);
      expect(await directoryTotal()).toBe(totalBefore);
      expect(await related()).toEqual(relatedBefore);
      expect((await sql.query("SELECT count(*)::int AS n FROM company_verifications WHERE company_id = $1 AND (notes LIKE 'Archived%' OR notes LIKE 'Restored%')", [id])).rows[0]).toEqual({ n: 2 });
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
