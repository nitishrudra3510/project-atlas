import type { RequestHandler } from "express";
import type { ZodType } from "zod";

export const validateQuery = (schema: ZodType): RequestHandler => (request, _response, next) => {
  const result = schema.safeParse(request.query);
  if (!result.success) {
    next(result.error);
    return;
  }
  request.validatedQuery = result.data;
  next();
};

declare global {
  namespace Express {
    interface Request {
      validatedQuery?: unknown;
    }
  }
}
