import cors from "cors";
import express from "express";
import { pinoHttp } from "pino-http";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { errorHandler } from "./middleware/error-handler.js";
import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { companiesRouter } from "./routes/companies.js";
import { filtersRouter } from "./routes/filters.js";
import { healthRouter } from "./routes/health.js";
import { industriesRouter, subcategoriesRouter } from "./routes/industries.js";

export const app = express();

app.disable("x-powered-by");
app.set("trust proxy", config.TRUSTED_PROXY_CIDRS.length ? config.TRUSTED_PROXY_CIDRS : false);
app.use(pinoHttp({ logger }));
app.use((request, response, next) => {
  response.set({
    "Content-Security-Policy": "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
  });
  if (config.NODE_ENV === "production" && request.secure) {
    response.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.use(cors({
  origin: (origin, callback) => callback(null, origin === config.CORS_ORIGIN ? origin : false),
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(express.json({ limit: "100kb" }));

app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/companies", companiesRouter);
app.use("/api/industries", industriesRouter);
app.use("/api/subcategories", subcategoriesRouter);
app.use("/api/filters", filtersRouter);
app.use("/api/admin", adminRouter);

app.use((_request, response) => {
  response.status(404).json({
    error: { code: "NOT_FOUND", message: "The requested resource was not found" },
  });
});

app.use(errorHandler);
