import pg from "pg";

/**
 * Integration suites run only when their database URL is set, and only against the expected database:
 *   ATLAS_IT_READ_DATABASE_URL  -> read-only discovery tests (expects project_atlas_1000_verify)
 *   ATLAS_IT_WRITE_DATABASE_URL + ATLAS_IT_WRITE_DATABASE_NAME -> synthetic-only write tests
 */
export const READ_DATABASE = "project_atlas_1000_verify";
export const WRITE_DATABASE = process.env.ATLAS_IT_WRITE_DATABASE_NAME ?? "(synthetic target not configured)";

export function requireSyntheticWriteDatabase(url: string) {
  const name = process.env.ATLAS_IT_WRITE_DATABASE_NAME;
  if (!name || !/^project_atlas_synthetic_[a-z0-9_]+$/.test(name) || name === READ_DATABASE) {
    throw new Error(
      "Refusing database-writing tests: ATLAS_IT_WRITE_DATABASE_NAME must identify a project_atlas_synthetic_* database.",
    );
  }
  let connection: URL;
  try {
    connection = new URL(url);
  } catch {
    throw new Error("Refusing database-writing tests: the synthetic test database URL is invalid.");
  }
  if (
    !["postgres:", "postgresql:"].includes(connection.protocol)
    || !["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname)
  ) {
    throw new Error("Refusing database-writing tests: the synthetic test database must use local PostgreSQL.");
  }
  return name;
}

export async function connectExpected(url: string, expected: string) {
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const { rows } = await pool.query<{ name: string }>("SELECT current_database() AS name");
  if (rows[0]?.name !== expected) {
    await pool.end();
    throw new Error(`Refusing to run: connected to '${rows[0]?.name}', expected '${expected}'.`);
  }
  return pool;
}

/** Refuses non-synthetic data and requires explicit allowlisting of every pre-existing admin. */
export async function assertSyntheticOnlyDatabase(pool: pg.Pool) {
  const { rows: identity } = await pool.query<{ name: string }>("SELECT current_database() AS name");
  if (identity[0]?.name !== WRITE_DATABASE) {
    throw new Error(`Refusing synthetic write tests: connected to '${identity[0]?.name}', expected '${WRITE_DATABASE}'.`);
  }

  const allowlistedText = process.env.ATLAS_IT_WRITE_ALLOWED_ADMIN_ACCOUNTS;
  let allowedAdmins: Array<{ id: string; email: string }> = [];
  if (allowlistedText) {
    try {
      const parsed: unknown = JSON.parse(allowlistedText);
      if (
        !Array.isArray(parsed)
        || parsed.some((admin) => !admin || typeof admin.id !== "string" || typeof admin.email !== "string")
      ) {
        throw new Error("expected an array of { id, email } values");
      }
      allowedAdmins = parsed;
    } catch {
      throw new Error("Refusing synthetic write tests: ATLAS_IT_WRITE_ALLOWED_ADMIN_ACCOUNTS is invalid.");
    }
  }
  const adminRows = await pool.query<{ id: string; email: string }>(
    "SELECT id::text, email FROM admin_users ORDER BY id",
  );
  const expectedAdmins = [...allowedAdmins].sort((a, b) => a.id.localeCompare(b.id));
  if (JSON.stringify(adminRows.rows) !== JSON.stringify(expectedAdmins)) {
    throw new Error(
      "Refusing synthetic write tests: admin_users does not exactly match the explicitly allowlisted synthetic accounts.",
    );
  }

  const allowedAdminIds = allowedAdmins.map(({ id }) => id);
  const { rows } = await pool.query<{
    nonSyntheticCompanies: number;
    nonSyntheticTaxonomy: number;
    unownedDrafts: number;
    unownedImports: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM companies WHERE display_name NOT ILIKE 'Atlas%') AS "nonSyntheticCompanies",
       ((SELECT count(*) FROM industries WHERE slug NOT LIKE 'atlas-synthetic-%')
         + (SELECT count(*) FROM subcategories WHERE slug NOT LIKE 'atlas-synthetic-%'))::int AS "nonSyntheticTaxonomy",
       (SELECT count(*)::int FROM admin_company_drafts
         WHERE NOT (admin_user_id = ANY($1::uuid[]))) AS "unownedDrafts",
       (SELECT count(*)::int FROM admin_company_imports
         WHERE NOT (admin_user_id = ANY($1::uuid[]))) AS "unownedImports"`,
    [allowedAdminIds],
  );
  const safety = rows[0]!;
  if (safety.nonSyntheticCompanies || safety.nonSyntheticTaxonomy || safety.unownedDrafts || safety.unownedImports) {
    throw new Error(
      "Refusing synthetic write tests: companies/taxonomy are not synthetic or administrator-owned baseline data is not allowlisted.",
    );
  }
}

/** Row count and content hash of tracked tables, to prove an integration suite preserved its target. */
export async function fingerprint(pool: pg.Pool, restrictToCompanies?: string[]) {
  const tables = [
    "industries", "subcategories", "companies", "company_subcategories", "company_profiles", "company_business_types",
    "company_locations", "products_services", "company_contacts", "research_sources", "company_source_evidence",
    "company_field_evidence", "company_verifications", "manual_company_csv_sync", "admin_users", "admin_company_drafts",
    "admin_company_imports", "admin_company_import_rows",
  ];
  const { rows: rateLimitTable } = await pool.query<{ exists: boolean }>(
    "SELECT to_regclass('public.admin_login_rate_limits') IS NOT NULL AS exists",
  );
  if (rateLimitTable[0]?.exists) tables.push("admin_login_rate_limits");
  const result: Record<string, string> = {};
  for (const table of tables) {
    const scoped = restrictToCompanies && !["industries", "subcategories", "research_sources", "admin_users"].includes(table);
    const where = table === "admin_login_rate_limits"
      ? "WHERE t.window_expires_at > now()"
      : scoped
        ? `WHERE ${table === "companies" ? "id" : "company_id"} = ANY($1::uuid[])`
        : "";
    const { rows } = await pool.query<{ n: number; h: string | null }>(
      `SELECT count(*)::int AS n, md5(string_agg(t::text, '|' ORDER BY t::text)) AS h FROM ${table} t ${where}`,
      scoped ? [restrictToCompanies] : [],
    );
    result[table] = `${rows[0]?.n}:${rows[0]?.h}`;
  }
  return result;
}
