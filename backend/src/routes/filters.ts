import { Router } from "express";
import { pool } from "../db/pool.js";
import { BUSINESS_TYPES, DOCUMENTATION_STATUSES, EMPLOYEE_RANGES, IDENTITY_STATUSES, VERIFICATION_STATUSES } from "../domain/vocabulary.js";

export const filtersRouter = Router();

/**
 * Values that can be used with GET /api/companies, with the number of companies matching each.
 * Countries come from stored locations; controlled values include those with zero companies.
 */
filtersRouter.get("/", async (_request, response) => {
  const [countries, businessTypes, employeeRanges, statuses, identity, documentation, founded] = await Promise.all([
    pool.query(
      `SELECT country_code::text AS value, count(DISTINCT company_id)::int AS company_count
         FROM company_locations GROUP BY country_code ORDER BY country_code`,
    ),
    pool.query(
      `SELECT v.value, count(DISTINCT bt.company_id)::int AS company_count
         FROM unnest($1::text[]) WITH ORDINALITY AS v(value, position)
         LEFT JOIN company_business_types bt ON bt.business_type = v.value
        GROUP BY v.value, v.position ORDER BY v.position`,
      [BUSINESS_TYPES],
    ),
    pool.query(
      `SELECT v.value, count(p.company_id)::int AS company_count
         FROM unnest($1::text[]) WITH ORDINALITY AS v(value, position)
         LEFT JOIN company_profiles p ON p.employee_range = v.value
        GROUP BY v.value, v.position ORDER BY v.position`,
      [EMPLOYEE_RANGES],
    ),
    pool.query(
      `SELECT v.value, count(c.id)::int AS company_count
         FROM unnest($1::text[]) WITH ORDINALITY AS v(value, position)
         LEFT JOIN companies c ON c.verification_status = v.value
        GROUP BY v.value, v.position ORDER BY v.position`,
      [VERIFICATION_STATUSES],
    ),
    pool.query(
      `SELECT v.value, count(c.id)::int AS company_count
         FROM unnest($1::text[]) WITH ORDINALITY AS v(value, position)
         LEFT JOIN companies c ON c.identity_status = v.value
        GROUP BY v.value, v.position ORDER BY v.position`,
      [IDENTITY_STATUSES],
    ),
    pool.query(
      `SELECT v.value, count(d.company_id)::int AS company_count
         FROM unnest($1::text[]) WITH ORDINALITY AS v(value, position)
         LEFT JOIN company_profile_documentation d ON d.documentation_status = v.value
        GROUP BY v.value, v.position ORDER BY v.position`,
      [DOCUMENTATION_STATUSES],
    ),
    pool.query(`SELECT min(founded_year)::int AS min, max(founded_year)::int AS max FROM company_profiles`),
  ]);
  response.json({
    data: {
      countries: countries.rows,
      business_types: businessTypes.rows,
      employee_ranges: employeeRanges.rows,
      identity_statuses: identity.rows,
      documentation_statuses: documentation.rows,
      verification_statuses: statuses.rows,
      founded_year: founded.rows[0] ?? { min: null, max: null },
    },
  });
});
