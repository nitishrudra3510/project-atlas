import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { apiError, industries, location, mockApi, page, place, profile, reference, renderApp, source, summary } from "./helpers";

describe("company discovery", () => {
  it("lists companies from the API and states missing values", async () => {
    mockApi({ ...reference, "GET /companies": () => page([summary(), summary({ id: "c-2", display_name: "Beta Test", founded_year: null, headquarters: null, countries: ["GB", "IE"] })], 45) });
    renderApp("/companies");
    const row = (await screen.findByRole("link", { name: "Beta Test" })).closest("li")!;
    expect(within(row).getByText("Not publicly available")).toBeTruthy();
    expect(within(row).getByText("Locations in United Kingdom, Ireland")).toBeTruthy();
    expect(screen.getByText("1–2 of 45 companies")).toBeTruthy();
    const website = screen.getAllByRole("link", { name: /alpha\.example/ })[0]!;
    expect(website.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("combines search, filters, sorting and paging in one server query and in the URL", async () => {
    const api = mockApi({ ...reference, "GET /companies": ({ query }) => page([summary()], 45, Number(query.get("page") ?? 1)) });
    const user = userEvent.setup();
    renderApp("/companies?page=2");
    await user.click(await screen.findByRole("checkbox", { name: /Finance/ }));
    await user.click(screen.getByRole("checkbox", { name: /Ireland/ }));
    await user.click(screen.getByRole("checkbox", { name: /1,001-5,000/ }));
    await user.type(screen.getByRole("searchbox", { name: "Search companies" }), "alpha{Enter}");
    await user.selectOptions(screen.getByLabelText(/Sort by/), "founded_year:desc");
    await waitFor(() => {
      const last = api.of("GET", "/companies").at(-1)!.query;
      expect(Object.fromEntries(last)).toEqual({ industry: "finance", country: "IE", employee_range: "1,001-5,000", q: "alpha", sort: "founded_year", order: "desc" });
    });
    await user.click(await screen.findByRole("button", { name: "Page 3" }));
    await waitFor(() => expect(location()).toContain("page=3"));

    await user.click(screen.getByRole("button", { name: "Remove filter Country: Ireland" }));
    await waitFor(() => expect(location()).not.toContain("country"));
    expect(location()).not.toContain("page=");
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    await waitFor(() => expect(location()).toBe("/companies?sort=founded_year&order=desc"));
    expect((screen.getByRole("searchbox", { name: "Search companies" }) as HTMLInputElement).value).toBe("");
  });

  it("removes subcategories that a new industry selection excludes", async () => {
    mockApi({ ...reference, "GET /companies": () => page([summary()]) });
    renderApp("/companies?subcategory=schools");
    await userEvent.click(await screen.findByRole("checkbox", { name: /Finance/ }));
    await waitFor(() => expect(location()).toBe("/companies?industry=finance"));
  });

  it("rejects an impossible year range without a request", async () => {
    const api = mockApi({ ...reference, "GET /companies": () => page([summary()]) });
    const user = userEvent.setup();
    renderApp("/companies");
    await user.type(await screen.findByLabelText("Founded from year"), "2010");
    await user.type(screen.getByLabelText("Founded to year"), "2000{Enter}");
    expect(screen.getByText("The first year must not be later than the second")).toBeTruthy();
    expect(api.of("GET", "/companies")).toHaveLength(1);
  });

  it("shows empty results with a way out", async () => {
    mockApi({ ...reference, "GET /companies": ({ query }) => page(query.has("q") ? [] : [summary()]) });
    renderApp("/companies?q=zzz");
    await userEvent.click(await screen.findByRole("button", { name: "Clear search and filters" }));
    expect(await screen.findByRole("link", { name: "Alpha Test" })).toBeTruthy();
  });

  it("explains failures and can retry", async () => {
    let attempts = 0;
    mockApi({ ...reference, "GET /companies": () => ((attempts += 1) === 1 ? new Error("offline") : page([summary()])) });
    renderApp("/companies");
    expect(await screen.findByText(/could not be reached/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Alpha Test" })).toBeTruthy();
  });

  it("never lets a slow old response replace a newer one", async () => {
    let release = () => undefined as void;
    mockApi({
      ...reference,
      "GET /companies": async ({ query }) => {
        if (query.has("country")) return page([summary({ display_name: "Newer" })]);
        await new Promise<void>((resolve) => { release = resolve; });
        return page([summary({ display_name: "Older" })]);
      },
    });
    renderApp("/companies");
    await userEvent.click(await screen.findByRole("checkbox", { name: /Ireland/ }));
    await screen.findByRole("link", { name: "Newer" });
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("link", { name: "Older" })).toBeNull();
  });
});

describe("industries", () => {
  it("links industries and subcategories to their companies", async () => {
    mockApi({ ...reference, "GET /industries/finance": () => ({ body: { data: industries[0] } }) });
    renderApp("/industries");
    expect((await screen.findByRole("link", { name: "2 companies" })).getAttribute("href")).toBe("/companies?industry=finance");
    await userEvent.click(screen.getByRole("link", { name: "Finance" }));
    expect((await screen.findByRole("link", { name: "Payments" })).getAttribute("href")).toBe("/companies?industry=finance&subcategory=payments");
    expect(screen.getByText("No companies yet")).toBeTruthy();
  });
  it("reports an unknown industry", async () => {
    mockApi({ "GET /industries/nope": () => apiError(404, "INDUSTRY_NOT_FOUND", "Industry not found") });
    renderApp("/industries/nope");
    expect(await screen.findByRole("heading", { name: "Industry not found" })).toBeTruthy();
  });
});

describe("company profile", () => {
  it("states every missing fact instead of leaving blanks", async () => {
    mockApi({ "GET /companies/c-1": () => ({ body: { data: profile() } }) });
    renderApp("/companies/c-1");
    await screen.findByRole("heading", { level: 1, name: "Alpha Test" });
    const sectionNav = within(screen.getByRole("navigation", { name: "Company profile sections" }));
    for (const label of ["Overview", "Business information", "Products & services", "Sources", "Evidence", "Verification history"]) {
      const target = sectionNav.getByRole("link", { name: label }).getAttribute("href")!;
      expect(document.querySelector(target), `${label} navigation target`).toBeTruthy();
    }
    for (const label of ["Legal name", "Founded", "Company size", "Business type", "Website", "LinkedIn", "Contact page", "Business e-mail", "Business phone"]) {
      expect(screen.getByText(label).nextElementSibling?.textContent, label).toBe("Not publicly available");
    }
  });
  it("keeps identity apart from completeness and names what is missing", async () => {
    mockApi({ "GET /companies/c-1": () => ({ body: { data: profile({
      verification_status: "partially_verified",
      identity: { status: "verified", basis: "Site and register agree.", checked_at: "2026-01-02" },
      documentation: { status: "partially_documented", documented_fields: 10, total_fields: 12, missing_fields: ["founded_year", "public_email"] },
    }) } }) });
    renderApp("/companies/c-1");
    const header = (await screen.findByRole("heading", { level: 1 })).closest("header")!;
    expect(header.textContent).toContain("Verified Company");
    expect(header.textContent).toContain("Profile information: Partially documented");
    expect(header.textContent).not.toContain("Partially verified");
    expect([...screen.getByRole("list", { name: "Missing information" }).children].map((item) => item.textContent))
      .toEqual(["Founded year: Not publicly confirmed", "Business e-mail: Not publicly confirmed"]);
    expect(screen.getByText(/Site and register agree\./)).toBeTruthy();
    // The original research conclusion stays visible for audit.
    expect(screen.getByText(/Original research status/).textContent).toContain("Partially verified");
  });
  it("labels a company whose identity is not established", async () => {
    mockApi({ "GET /companies/c-1": () => ({ body: { data: profile() } }) });
    renderApp("/companies/c-1");
    const header = (await screen.findByRole("heading", { level: 1 })).closest("header")!;
    expect(header.textContent).toContain("Identity Not Verified");
    expect(screen.getByText("Limited Public Information")).toBeTruthy();
  });
  it("separates location types, shows evidence and neutralises unsafe links", async () => {
    const office = place({ id: "l-2", location_type: "registered_office" as never, is_primary_headquarters: false, locality: "Dublin", country_code: "IE" });
    mockApi({
      "GET /companies/c-1": () => ({ body: { data: profile({
        website: "javascript:alert(1)",
        locations: { headquarters: [place()], regional_headquarters: [], operating_offices: [], registered_offices: [office], other: [] },
        contacts: [{ id: "k-1", contact_type: "email", value: "info@alpha.example", label: "General", location_id: "l-1" }],
        sources: [source],
        field_evidence: [{ id: "e-1", field_name: "location", field_value: "London", source_id: "s-1", location_id: "l-1", product_service_id: null, contact_id: null, basis: "official_disclosure", evidence_notes: null, verification_status: "provenance_pending", accessed_at: "2026-01-01", verified_at: null }],
      }) } }),
    });
    renderApp("/companies/c-1");
    const group = (name: string) => screen.getByRole("heading", { name }).parentElement!;
    await screen.findByRole("heading", { level: 1 });
    expect(group("Headquarters").textContent).toContain("London, United Kingdom");
    expect(group("Registered offices").textContent).toContain("Dublin, Ireland");
    expect(group("Operating offices").textContent).toContain("None recorded");
    expect(screen.getByRole("link", { name: "info@alpha.example" }).getAttribute("href")).toBe("mailto:info@alpha.example");
    expect(screen.queryByRole("link", { name: /Visit website/ })).toBeNull();
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
    expect(screen.getByText(/accessed 1 Jan 2026/)).toBeTruthy();
    expect(screen.getByText("Field-level evidence (1)")).toBeTruthy();
    expect(screen.getByText("Provenance pending — not verified")).toBeTruthy();
  });
  it("reports an unknown company", async () => {
    mockApi({ "GET /companies/x": () => apiError(400, "VALIDATION_ERROR", "Invalid request") });
    renderApp("/companies/x");
    expect(await screen.findByRole("heading", { name: "Company not found" })).toBeTruthy();
  });
});
