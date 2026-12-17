import { Router } from "express";
import { pool } from "../db/pool.js";

export const industriesRouter = Router();

industriesRouter.get("/", async (_request, response) => {
  const result = await pool.query(
    `SELECT i.id, i.name, i.slug, i.description,
            COALESCE(
              json_agg(
                json_build_object('id', s.id, 'name', s.name, 'slug', s.slug)
                ORDER BY s.name
              ) FILTER (WHERE s.id IS NOT NULL),
              '[]'::json
            ) AS subcategories
       FROM industries i
       LEFT JOIN subcategories s ON s.industry_id = i.id
      GROUP BY i.id
      ORDER BY i.name`,
  );
  response.json({ data: result.rows });
});
