import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { AppError } from "../errors/app-error.js";
import { validateQuery } from "../middleware/validate.js";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const identifierSchema = z.object({
  industry: z.string().refine((value) => z.uuid().safeParse(value).success || SLUG.test(value), "Must be a UUID or a lowercase slug"),
});

/** Company counts are distinct companies classified (primary or secondary) under each industry/subcategory. */
const INDUSTRY_SELECT = `
  SELECT i.id, i.name, i.slug, i.description,
         (SELECT count(DISTINCT cs.company_id)::int FROM company_subcategories cs JOIN companies ac ON ac.id = cs.company_id AND ac.archived_at IS NULL WHERE cs.industry_id = i.id) AS company_count,
         coalesce((
           SELECT json_agg(json_build_object(
                    'id', s.id, 'name', s.name, 'slug', s.slug, 'description', s.description,
                    'company_count', (SELECT count(DISTINCT cs.company_id)::int FROM company_subcategories cs JOIN companies ac ON ac.id = cs.company_id AND ac.archived_at IS NULL WHERE cs.subcategory_id = s.id)
                  ) ORDER BY s.name)
             FROM subcategories s WHERE s.industry_id = i.id
         ), '[]'::json) AS subcategories
    FROM industries i`;

export const industriesRouter = Router();

industriesRouter.get("/", async (_request, response) => {
  const result = await pool.query(`${INDUSTRY_SELECT} ORDER BY i.name`);
  response.json({ data: result.rows });
});

industriesRouter.get("/:industry", async (request, response) => {
  const { industry } = identifierSchema.parse(request.params);
  const result = await pool.query(`${INDUSTRY_SELECT} WHERE i.id::text = $1 OR i.slug = $1`, [industry]);
  if (!result.rows[0]) throw new AppError("Industry not found", 404, "INDUSTRY_NOT_FOUND");
  response.json({ data: result.rows[0] });
});

const subcategoryQuerySchema = z
  .object({
    industry: z.string().refine((value) => z.uuid().safeParse(value).success || SLUG.test(value), "Must be a UUID or a lowercase slug").optional(),
  })
  .strict();

export const subcategoriesRouter = Router();

subcategoriesRouter.get("/", validateQuery(subcategoryQuerySchema), async (request, response) => {
  const { industry } = request.validatedQuery as z.infer<typeof subcategoryQuerySchema>;
  const result = await pool.query(
    `SELECT s.id, s.name, s.slug, s.description,
            json_build_object('id', i.id, 'name', i.name, 'slug', i.slug) AS industry,
            (SELECT count(DISTINCT cs.company_id)::int FROM company_subcategories cs JOIN companies ac ON ac.id = cs.company_id AND ac.archived_at IS NULL WHERE cs.subcategory_id = s.id) AS company_count
       FROM subcategories s JOIN industries i ON i.id = s.industry_id
      WHERE $1::text IS NULL OR i.id::text = $1 OR i.slug = $1
      ORDER BY i.name, s.name`,
    [industry ?? null],
  );
  if (industry && result.rows.length === 0) {
    const exists = await pool.query("SELECT 1 FROM industries WHERE id::text = $1 OR slug = $1", [industry]);
    if (!exists.rowCount) throw new AppError("Industry not found", 404, "INDUSTRY_NOT_FOUND");
  }
  response.json({ data: result.rows });
});
