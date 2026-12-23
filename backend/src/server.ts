import { app } from "./app.js";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { pool } from "./db/pool.js";

const server = app.listen(config.PORT, "0.0.0.0", () => {
  logger.info({ port: config.PORT }, "Project Atlas API listening");
});

const shutdown = (signal: string) => {
  logger.info({ signal }, "Shutting down API");
  server.close((error) => {
    if (error) {
      logger.error({ err: error }, "HTTP server shutdown failed");
      process.exitCode = 1;
    }
    void pool.end();
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
