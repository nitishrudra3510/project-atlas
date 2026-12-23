import { describe, expect, it } from "vitest";
import { buildApiUrl, normalizeApiBaseUrl } from "../api/client";

const productionOrigin = "https://project-atlas-backend-62g3.onrender.com";

describe("API base URL resolution", () => {
  it("adds the API prefix to a production origin-only configuration", () => {
    expect(normalizeApiBaseUrl(productionOrigin)).toBe(`${productionOrigin}/api`);
  });

  it("normalizes bases that already include one or repeated API prefixes", () => {
    expect(normalizeApiBaseUrl(`${productionOrigin}/api/`)).toBe(`${productionOrigin}/api`);
    expect(normalizeApiBaseUrl(`${productionOrigin}/api/api/`)).toBe(`${productionOrigin}/api`);
  });

  it("preserves company query parameters and routes filters through the API prefix", () => {
    const base = normalizeApiBaseUrl(productionOrigin);
    expect(buildApiUrl(base, "/companies?q=atlas&page=2&industry=finance"))
      .toBe(`${productionOrigin}/api/companies?q=atlas&page=2&industry=finance`);
    expect(buildApiUrl(base, "/filters")).toBe(`${productionOrigin}/api/filters`);
  });

  it("prevents a resource path from duplicating the API prefix", () => {
    expect(buildApiUrl(productionOrigin, "/api/companies"))
      .toBe(`${productionOrigin}/api/companies`);
  });

  it("keeps the same-origin API default and rejects malformed external bases", () => {
    expect(normalizeApiBaseUrl()).toBe("/api");
    expect(() => normalizeApiBaseUrl("not-a-url")).toThrow(/HTTP\(S\) URL/);
    expect(() => normalizeApiBaseUrl("ftp://api.example.test")).toThrow(/HTTP\(S\) URL/);
  });
});
