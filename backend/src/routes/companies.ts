import { Router } from "express";
import { z } from "zod";
import { AppError } from "../errors/app-error.js";
import { validateQuery } from "../middleware/validate.js";
import { companyListQuerySchema, listCompanies, type CompanyListQuery } from "../services/company-discovery.js";
import { getCompanyProfile } from "../services/company-profile.js";

export const companyIdSchema = z.object({ companyId: z.uuid() });

export const companiesRouter = Router();

companiesRouter.get("/", validateQuery(companyListQuerySchema), async (request, response) => {
  response.json(await listCompanies(request.validatedQuery as CompanyListQuery));
});

companiesRouter.get("/:companyId", async (request, response) => {
  const { companyId } = companyIdSchema.parse(request.params);
  const profile = await getCompanyProfile(companyId);
  if (!profile) {
    throw new AppError("Company not found", 404, "COMPANY_NOT_FOUND");
  }
  response.json({ data: profile });
});
