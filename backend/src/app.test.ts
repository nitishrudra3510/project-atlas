import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "./app.js";
import { pool } from "./db/pool.js";

afterAll(async () => {
  await pool.end();
});

describe("API foundation", () => {
  it("serves liveness without requiring a database connection", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("rejects malformed company pagination before querying the database", async () => {
    const response = await request(app).get("/api/companies?limit=invalid");
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns a structured 404 for unknown API routes", async () => {
    const response = await request(app).get("/api/not-a-route");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
