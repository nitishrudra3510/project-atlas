import { vi } from "vitest";

// Tests set their own configuration and never read the developer's .env file.
vi.mock("dotenv", () => ({ default: { config: () => ({}) } }));

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "postgresql://atlas:atlas@localhost:5432/project_atlas_test";
