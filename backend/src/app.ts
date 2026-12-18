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
app.set("trust proxy", config.TRUST_PROXY);
app.use(pinoHttp({ logger }));
app.use((_request, response, next) => {
  response.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" });
  next();
});
app.use(cors({ origin: config.CORS_ORIGIN, allowedHeaders: ["Content-Type", "Authorization"] }));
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
