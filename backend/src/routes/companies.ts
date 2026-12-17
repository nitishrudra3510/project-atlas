import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { AppError } from "../errors/app-error.js";
import { validateQuery } from "../middleware/validate.js";

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const companiesRouter = Router();

companiesRouter.get("/", validateQuery(listQuerySchema), async (request, response) => {
  const { limit, offset } = listQuerySchema.parse(request.validatedQuery);
  const result = await pool.query(
    `SELECT c.id, c.legal_name, c.display_name, c.website, c.description,
            c.verification_status, c.created_at, c.updated_at
       FROM companies c
      ORDER BY c.legal_name
      LIMIT $1 OFFSET $2`,
    [limit, offset],
  );
  response.json({ data: result.rows, pagination: { limit, offset } });
});

companiesRouter.get("/:companyId", async (request, response) => {
  const { companyId } = z
    .object({ companyId: z.string().uuid() })
    .parse(request.params);
  const result = await pool.query(
    `SELECT id, legal_name, display_name, website, description,
            verification_status, created_at, updated_at
       FROM companies
      WHERE id = $1`,
    [companyId],
  );
  const company = result.rows[0];
  if (!company) {
    throw new AppError("Company not found", 404, "COMPANY_NOT_FOUND");
  }
  response.json({ data: company });
});
