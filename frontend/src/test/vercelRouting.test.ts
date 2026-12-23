import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const configs = ["../vercel.json", "vercel.json"].map((path) =>
  JSON.parse(readFileSync(resolve(process.cwd(), path), "utf8")) as {
    rewrites: Array<{ source: string; destination: string }>;
  },
);

describe("Vercel client-side routing", () => {
  it("serves the SPA entry point for direct client routes at either Vercel project root", () => {
    for (const config of configs) {
      expect(config.rewrites).toContainEqual({ source: "/(.*)", destination: "/index.html" });
    }
  });
});
