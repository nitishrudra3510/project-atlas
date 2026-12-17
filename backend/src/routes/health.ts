import { Router } from "express";
import { pool } from "../db/pool.js";
import { logger } from "../logger.js";

export const healthRouter = Router();

healthRouter.get("/", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

healthRouter.get("/ready", async (_request, response) => {
  try {
    await pool.query("SELECT 1");
    response.status(200).json({ status: "ready", database: "connected" });
  } catch (error) {
    logger.warn({ err: error }, "Readiness check failed");
    response.status(503).json({
      status: "not_ready",
      database: "unavailable",
    });
  }
});
