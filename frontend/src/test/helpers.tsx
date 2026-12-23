import { render } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { vi } from "vitest";
import App from "../App";
import type { CompanyProfile, CompanySummary, FilterOptions, Industry } from "../api/types";

export interface Call { method: string; path: string; query: URLSearchParams; body: unknown; headers: Record<string, string> }
export type Reply = { status?: number; body?: unknown; headers?: Record<string, string> } | Error;
type Handler = (call: Call) => Reply | Promise<Reply>;

/** Replaces fetch with handlers keyed by "METHOD /path". Unexpected requests fail the test. */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, "http://localhost");
    const call: Call = {
      method: init.method ?? "GET",
      path: url.pathname.replace(/^\/api/, ""),
      query: url.searchParams,
      body: init.body && !(typeof FormData !== "undefined" && init.body instanceof FormData)
        ? JSON.parse(String(init.body))
        : init.body,
      headers: init.headers as Record<string, string>,
    };
    calls.push(call);
    const handler = handlers[`${call.method} ${call.path}`];
    if (!handler) throw new Error(`Unexpected request: ${call.method} ${call.path}`);
    const reply = await handler(call);
    if (reply instanceof Error) throw reply;
    const status = reply.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(reply.body), { status, headers: reply.headers });
  });
  return { calls, of: (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path) };
}

export const apiError = (status: number, code: string, message: string, details?: unknown): Reply => ({ status, body: { error: { code, message, details } } });

let currentUrl = "";
export const location = () => currentUrl;
function LocationProbe() {
  const { pathname, search } = useLocation();
  currentUrl = `${pathname}${search}`;
  return null;
}

export const renderApp = (path: string, state?: unknown) => render(
  <MemoryRouter useTransitions={false} initialEntries={[state === undefined ? path : { pathname: path, state }]}>
    <App /><LocationProbe />
  </MemoryRouter>,
);

export const signIn = (expiresInMs = 3_600_000) =>
  sessionStorage.setItem("atlas.admin.session", JSON.stringify({ token: "test-token", expiresAt: new Date(Date.now() + expiresInMs).toISOString(), admin: admin }));

export const admin = { id: "admin-1", email: "admin@example.test", display_name: "Test Admin" };

// Synthetic records: the tests never use research data.
export const industries: Industry[] = [
  { id: "ind-1", name: "Finance", slug: "finance", description: "Money.", company_count: 2, subcategories: [{ id: "sub-1", name: "Payments", slug: "payments", description: null, company_count: 2 }, { id: "sub-2", name: "Lending", slug: "lending", description: null, company_count: 0 }] },
  { id: "ind-2", name: "Education", slug: "education", description: "Learning.", company_count: 1, subcategories: [{ id: "sub-3", name: "Schools", slug: "schools", description: null, company_count: 1 }] },
];
export const filters: FilterOptions = {
  countries: [{ value: "GB", company_count: 2 }, { value: "IE", company_count: 1 }],
  business_types: [{ value: "B2B", company_count: 2 }, { value: "SaaS", company_count: 1 }],
  employee_ranges: [{ value: "11-50", company_count: 1 }, { value: "1,001-5,000", company_count: 1 }],
  identity_statuses: [{ value: "verified", company_count: 2 }, { value: "unverified", company_count: 1 }, { value: "rejected", company_count: 0 }],
  documentation_statuses: [{ value: "fully_documented", company_count: 0 }, { value: "partially_documented", company_count: 2 }, { value: "limited_information", company_count: 1 }],
  verification_statuses: [{ value: "verified", company_count: 1 }, { value: "pending", company_count: 0 }, { value: "unverified", company_count: 2 }],
  founded_year: { min: 1990, max: 2020 },
};
export const summary = (overrides: Partial<CompanySummary> = {}): CompanySummary => ({
  id: "c-1", display_name: "Alpha Test", legal_name: null, website: "https://www.alpha.example/", description: "Makes test data.", logo_url: null,
  identity_status: "verified", documentation_status: "partially_documented", missing_fields: ["legal_name", "public_email"],
  verification_status: "partially_verified", founded_year: 2001, employee_range: "11-50", industry: { id: "ind-1", name: "Finance", slug: "finance" },
  subcategory: { id: "sub-1", name: "Payments", slug: "payments" }, headquarters: { location_name: null, locality: "London", region: null, country_code: "GB" },
  countries: ["GB"], business_types: ["B2B"], ...overrides,
});
export const page = (data: CompanySummary[], total = data.length, pageNumber = 1, size = 20): Reply => ({ body: { data, pagination: { page: pageNumber, page_size: size, total, total_pages: Math.ceil(total / size) } } });

export const profile = (overrides: Partial<CompanyProfile> = {}): CompanyProfile => ({
  id: "c-1", display_name: "Alpha Test", legal_name: null, alternative_names: [], website: null, description: null, detailed_description: null,
  mission_vision: null, main_business_activities: [], target_customers: [], specializations: [], ownership_type: null,
  careers_page_url: null, product_website_url: null, official_social_profiles: {}, parent_company: null,
  registration_number: null, registration_country_code: null,
  logo: null, linkedin_url: null, contact_page_url: null, founded_year: null, founded_year_basis: null, employee_range: null, employee_range_basis: null,
  employee_count_as_stated: null, identity: { status: "unverified", basis: null, checked_at: null },
  documentation: { status: "limited_information", documented_fields: 1, total_fields: 12, missing_fields: ["founded_year", "public_email"] },
  verification_status: "unverified", archive: null, research_limitations: null, classifications: [], products_services: [], business_types: [],
  contacts: [], locations: { headquarters: [], regional_headquarters: [], operating_offices: [], registered_offices: [], other: [] }, sources: [], field_evidence: [],
  verification_history: [], created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z", ...overrides,
});
export const place = (overrides: Partial<CompanyProfile["locations"]["headquarters"][number]> = {}) => ({
  id: "l-1", location_type: "headquarters" as const, is_primary_headquarters: true, location_name: "Headquarters", address_line_1: "1 Test Street", address_line_2: null,
  locality: "London", region: null, postal_code: "N1", country_code: "GB", ...overrides,
});
export const source = { id: "s-1", name: "About page", source_type: "company_website" as const, platform: "Official company website", url: "https://alpha.example/about", publisher: null, published_at: null, accessed_at: "2026-01-01T00:00:00.000Z", evidence: [{ information_supported: "Name", source_quality: "high" as const, access_status: "accessed", accessed_at: "2026-01-01" }] };
export const reference = { "GET /industries": () => ({ body: { data: industries } }), "GET /filters": () => ({ body: { data: filters } }) };
