import pg from "pg";

/**
 * Integration suites run only when their database URL is set, and only against the expected database:
 *   ATLAS_IT_READ_DATABASE_URL  -> read-only discovery tests (expects project_atlas_import_verify)
 *   ATLAS_IT_WRITE_DATABASE_URL -> admin write tests (expects project_atlas_api_test, a disposable copy)
 */
export const READ_DATABASE = "project_atlas_import_verify";
export const WRITE_DATABASE = "project_atlas_api_test";

export async function connectExpected(url: string, expected: string) {
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const { rows } = await pool.query<{ name: string }>("SELECT current_database() AS name");
  if (rows[0]?.name !== expected) {
    await pool.end();
    throw new Error(`Refusing to run: connected to '${rows[0]?.name}', expected '${expected}'.`);
  }
  return pool;
}

/** Row count and content hash of every research table, to prove a database was not changed. */
export async function fingerprint(pool: pg.Pool, restrictToCompanies?: string[]) {
  const tables = [
    "industries", "subcategories", "companies", "company_subcategories", "company_profiles", "company_business_types",
    "company_locations", "products_services", "company_contacts", "research_sources", "company_source_evidence",
    "company_field_evidence", "company_verifications", "admin_users",
  ];
  const result: Record<string, string> = {};
  for (const table of tables) {
    const scoped = restrictToCompanies && !["industries", "subcategories", "research_sources", "admin_users"].includes(table);
    const where = scoped ? `WHERE ${table === "companies" ? "id" : "company_id"} = ANY($1::uuid[])` : "";
    const { rows } = await pool.query<{ n: number; h: string | null }>(
      `SELECT count(*)::int AS n, md5(string_agg(t::text, '|' ORDER BY t::text)) AS h FROM ${table} t ${where}`,
      scoped ? [restrictToCompanies] : [],
    );
    result[table] = `${rows[0]?.n}:${rows[0]?.h}`;
  }
  return result;
}
