import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../errors/app-error.js";
import { logger } from "../logger.js";

/** Unique constraints that represent a meaningful conflict for API clients. */
const UNIQUE_CONFLICTS: Record<string, { code: string; message: string }> = {
  companies_duplicate_prevention_idx: { code: "DUPLICATE_COMPANY", message: "A company with this public name already exists in this registration country" },
  companies_registration_number_unique_idx: { code: "DUPLICATE_COMPANY", message: "A company with this registration number already exists" },
  company_locations_one_headquarters_idx: { code: "PRIMARY_HEADQUARTERS_EXISTS", message: "The company already has a primary headquarters; unset it first" },
  company_subcategories_one_primary_idx: { code: "PRIMARY_CLASSIFICATION_EXISTS", message: "The company already has a primary classification" },
  company_subcategories_pkey: { code: "DUPLICATE_CLASSIFICATION", message: "The company already has this subcategory" },
  products_services_company_name_unique_idx: { code: "DUPLICATE_OFFERING", message: "The company already has an offering with this name and type" },
  research_sources_url_unique_idx: { code: "DUPLICATE_SOURCE", message: "A research source with this URL already exists" },
  company_source_evidence_unique_claim_idx: { code: "DUPLICATE_EVIDENCE", message: "This source already supports the same claim for the company" },
  company_contacts_unique_value_idx: { code: "DUPLICATE_CONTACT", message: "The company already has this contact" },
  company_business_types_pkey: { code: "DUPLICATE_BUSINESS_TYPE", message: "The company already has this business type" },
  company_profiles_pkey: { code: "DUPLICATE_PROFILE", message: "The company already has a profile" },
  admin_users_email_unique: { code: "DUPLICATE_ADMIN", message: "An admin user with this e-mail already exists" },
};

interface PostgresError {
  code: string;
  constraint?: string;
  column?: string;
  detail?: string;
}

const isPostgresError = (error: unknown): error is PostgresError =>
  typeof error === "object" && error !== null && typeof (error as { code?: unknown }).code === "string" &&
  /^[0-9A-Z]{5}$/.test((error as { code: string }).code) && "severity" in error;

function databaseUnavailable(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && (
    /^08[0-9A-Z]{3}$/.test(code) ||
    ["53300", "57P01", "57P02", "57P03", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EHOSTUNREACH", "ENETUNREACH"].includes(code)
  );
}

function postgresResponse(error: PostgresError): { status: number; body: Record<string, unknown> } | null {
  const constraint = error.constraint;
  switch (error.code) {
    case "57014":
      return { status: 503, body: { code: "DATABASE_TIMEOUT", message: "The database operation exceeded its time limit" } };
    case "23505": {
      const known = constraint ? UNIQUE_CONFLICTS[constraint] : undefined;
      return { status: 409, body: { code: known?.code ?? "CONFLICT", message: known?.message ?? "The record conflicts with an existing record", constraint } };
    }
    case "23503":
      return (error.detail ?? "").includes("is still referenced")
        ? { status: 409, body: { code: "RECORD_IN_USE", message: "The record is referenced by other records and cannot be removed", constraint } }
        : { status: 422, body: { code: "INVALID_REFERENCE", message: "A referenced record does not exist or belongs to another company", constraint } };
    case "23514":
      return { status: 422, body: { code: "CONSTRAINT_VIOLATION", message: "The data violates a database rule", constraint } };
    case "23502":
      return { status: 422, body: { code: "MISSING_REQUIRED_FIELD", message: `A required field is missing${error.column ? `: ${error.column}` : ""}` } };
    case "22001":
    case "22003":
    case "22007":
    case "22008":
    case "22P02":
      return { status: 400, body: { code: "INVALID_VALUE", message: "A value has an invalid format or is out of range" } };
    default:
      return null;
  }
}

export const errorHandler: ErrorRequestHandler = (error, request, response, _next) => {
  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof AppError) {
    response.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
    });
    return;
  }

  // express.json() parse and size errors.
  const bodyError = error as { type?: string; status?: number };
  if (bodyError.type === "entity.parse.failed") {
    response.status(400).json({ error: { code: "INVALID_JSON", message: "The request body is not valid JSON" } });
    return;
  }
  if (bodyError.type === "entity.too.large") {
    response.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "The request body is too large" } });
    return;
  }

  if (isPostgresError(error)) {
    if (error.code === "42P01" && request.path.startsWith("/api/admin/imports")) {
      logger.error({ err: error }, "Company import database schema is unavailable");
      response.status(503).json({
        error: {
          code: "IMPORT_SCHEMA_UNAVAILABLE",
          message: "Import Center is temporarily unavailable because its database schema is not ready. Contact your system administrator.",
        },
      });
      return;
    }
    const mapped = postgresResponse(error);
    if (mapped) {
      response.status(mapped.status).json({ error: mapped.body });
      return;
    }
  }

  if (databaseUnavailable(error)) {
    response.status(503).json({
      error: { code: "DATABASE_UNAVAILABLE", message: "The database is temporarily unavailable" },
    });
    return;
  }

  logger.error({ err: error }, "Unhandled request error");
  response.status(500).json({
    error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred" },
  });
};
