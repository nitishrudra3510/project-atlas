import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { admin, apiError, location, mockApi, page, place, profile, reference, renderApp, signIn, source, summary } from "./helpers";

const me = { "GET /auth/me": () => ({ body: { data: admin } }) };
const list = { "GET /companies": () => page([summary()]) };
const loginReply = () => ({ body: { data: { token_type: "Bearer", access_token: "fresh-token", expires_at: new Date(Date.now() + 3_600_000).toISOString(), admin } } });
const submitLogin = async (password = "a long password") => {
  await userEvent.type(await screen.findByLabelText("E-mail"), "admin@example.test");
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
};

describe("admin authentication", () => {
  it("protects admin pages, then returns to the requested page after signing in", async () => {
    const api = mockApi({ ...list, "POST /auth/login": loginReply });
    renderApp("/admin/companies?q=alpha");
    await screen.findByRole("heading", { name: "Admin sign in" });
    expect(api.calls).toHaveLength(0);
    await submitLogin();
    await screen.findByRole("heading", { name: "Manage companies" });
    expect(location()).toBe("/admin/companies?q=alpha");
    expect(document.body.textContent).not.toContain("fresh-token");
  });

  it("validates input, and shows rejected and rate-limited logins", async () => {
    const replies = [apiError(401, "INVALID_CREDENTIALS", "Invalid e-mail or password"), apiError(429, "TOO_MANY_LOGIN_ATTEMPTS", "Too many failed login attempts; try again later")];
    const api = mockApi({ "POST /auth/login": () => replies.shift()! });
    renderApp("/admin/login");
    await userEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter a valid e-mail address")).toBeTruthy();
    expect(api.calls).toHaveLength(0);
    await submitLogin();
    expect(await screen.findByText("Invalid e-mail or password")).toBeTruthy();
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
    await userEvent.type(screen.getByLabelText("Password"), "again{Enter}");
    expect(await screen.findByText(/Too many failed login attempts/)).toBeTruthy();
  });

  it("ends the session when the API rejects a stored token", async () => {
    signIn();
    mockApi({ ...list, "GET /auth/me": () => apiError(401, "UNAUTHORIZED", "Authentication required") });
    renderApp("/admin/companies");
    expect(await screen.findByText(/Your session has ended/)).toBeTruthy();
    expect(sessionStorage.length).toBe(0);
  });

  it("ends the session when the token expires, and on sign out", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signIn(60_000);
    mockApi({ ...list, ...me });
    const view = renderApp("/admin/companies");
    await screen.findByRole("heading", { name: "Manage companies" });
    act(() => void vi.advanceTimersByTime(61_000));
    expect(await screen.findByText(/Your session has ended/)).toBeTruthy();
    view.unmount();
    vi.useRealTimers();

    signIn();
    renderApp("/admin/companies");
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Admin sign in" })).toBeTruthy();
    expect(screen.queryByText(/Your session has ended/)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });
});

describe("admin management", () => {
  const open = (section: string, data = profile(), handlers = {}) => {
    signIn();
    const api = mockApi({ ...reference, ...me, "GET /companies/c-1": () => ({ body: { data } }), ...handlers });
    renderApp(`/admin/companies/c-1?section=${section}`);
    return api;
  };

  it("creates a company once, even when confirmed twice, with its classification", async () => {
    signIn();
    let finish = () => undefined as void;
    const api = mockApi({
      ...reference, ...me,
      "GET /companies/c-1": () => ({ body: { data: profile() } }),
      "POST /admin/companies": async () => { await new Promise<void>((resolve) => { finish = resolve; }); return { status: 201, body: { data: profile() } }; },
    });
    renderApp("/admin/companies/new");
    await userEvent.type(await screen.findByLabelText(/Company name/), "Alpha Test");
    await userEvent.selectOptions(screen.getByLabelText("Primary industry and subcategory"), "Payments");
    await userEvent.click(screen.getByRole("checkbox", { name: "SaaS" }));
    await userEvent.click(screen.getByRole("button", { name: "Create company" }));
    await userEvent.dblClick(within(screen.getByRole("dialog")).getByRole("button", { name: "Create company" }));
    finish();
    await waitFor(() => expect(location()).toBe("/admin/companies/c-1"));
    const posts = api.of("POST", "/admin/companies");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.headers.Authorization).toBe("Bearer test-token");
    expect(posts[0]!.body).toEqual({ display_name: "Alpha Test", business_types: ["SaaS"], classifications: [{ industry_id: "ind-1", subcategory_id: "sub-1", role: "primary" }] });
  });

  it("confirms an edit with old and new values, sends only the change and shows API errors on the field", async () => {
    const replies = [apiError(400, "VALIDATION_ERROR", "Invalid request", [{ path: "website", message: "Must be an absolute http(s) URL" }]), { body: { data: profile() } }];
    const api = open("details", profile({ website: "https://old.example/" }), { "PATCH /admin/companies/c-1": () => replies.shift()! });
    const website = await screen.findByLabelText("Website");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(screen.getByText("There are no changes to save.")).toBeTruthy();
    await userEvent.clear(website);
    await userEvent.type(website, "https://new.example/");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("https://old.example/");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save details" }));
    expect(await screen.findByText("Must be an absolute http(s) URL")).toBeTruthy();
    expect(website.getAttribute("aria-invalid")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save details" }));
    expect(await screen.findByText("Company details updated")).toBeTruthy();
    expect(api.of("PATCH", "/admin/companies/c-1").map((call) => call.body)).toEqual([{ website: "https://new.example/" }, { website: "https://new.example/" }]);
    expect(api.of("GET", "/companies/c-1").length).toBeGreaterThan(1);
  });

  it("does not offer deletion of cited records, and reports a refused deletion", async () => {
    const api = open("locations", profile({
      locations: { headquarters: [place(), place({ id: "l-2", is_primary_headquarters: false, locality: "Dublin", country_code: "IE" })], regional_headquarters: [], operating_offices: [], registered_offices: [], other: [] },
      field_evidence: [{ id: "e-1", field_name: "location", field_value: "London", source_id: "s-1", location_id: "l-1", product_service_id: null, contact_id: null, basis: "registry", evidence_notes: null, verification_status: "pending", accessed_at: null, verified_at: null }],
    }), { "DELETE /admin/companies/c-1/locations/l-2": () => apiError(409, "RECORD_IN_USE", "The record is still in use") });
    expect(await screen.findByRole("button", { name: "Edit Headquarters, London, United Kingdom" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete Headquarters, London, United Kingdom" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Delete Headquarters, Dublin, Ireland" }));
    expect(api.of("DELETE", "/admin/companies/c-1/locations/l-2")).toHaveLength(0);
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete location" }));
    expect(await screen.findByText("The record is still in use")).toBeTruthy();
  });

  it("requires a source for a verification upgrade", async () => {
    const api = open("verification", profile({ sources: [source] }), { "POST /admin/companies/c-1/verifications": () => ({ status: 201, body: { data: {} } }) });
    await userEvent.selectOptions(await screen.findByLabelText(/New status/), "verified");
    await userEvent.type(screen.getByLabelText(/Review notes/), "Checked against the about page.");
    await userEvent.click(screen.getByRole("button", { name: "Record review" }));
    expect(screen.getByText("Choose the source that supports this status")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Supporting source"), "About page");
    await userEvent.click(screen.getByRole("button", { name: "Record review" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Record review" }));
    await screen.findByText("Verification review recorded");
    expect(api.of("POST", "/admin/companies/c-1/verifications")[0]!.body).toEqual({ status: "verified", source_id: "s-1", notes: "Checked against the about page." });
  });

  it("records an identity conclusion separately from the research status", async () => {
    const api = open("verification", profile({ sources: [source] }), { "PUT /admin/companies/c-1/identity": () => ({ body: { data: {} } }) });
    await userEvent.selectOptions(await screen.findByLabelText(/^Identity\s*(\*|$|\()/), "verified");
    await userEvent.type(screen.getByLabelText(/Identity basis/), "Website and register agree.");
    await userEvent.click(screen.getByRole("button", { name: "Record identity" }));
    expect(screen.getByText("Choose the source that establishes the identity")).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText(/Identity source/), "About page");
    await userEvent.click(screen.getByRole("button", { name: "Record identity" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Record identity" }));
    await screen.findByText("Company identity recorded");
    expect(api.of("PUT", "/admin/companies/c-1/identity")[0]!.body).toEqual({ status: "verified", source_id: "s-1", basis: "Website and register agree." });
    expect(api.of("POST", "/admin/companies/c-1/verifications")).toHaveLength(0);
  });

  it("applies the database's paired profile rules before sending", async () => {
    const api = open("profile");
    await userEvent.type(await screen.findByLabelText("Founded year"), "2001");
    await userEvent.selectOptions(screen.getByLabelText("Company size"), "11-50");
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    expect(screen.getByText("State the basis for the founded year")).toBeTruthy();
    expect(screen.getByText("Give the headcount as the source states it")).toBeTruthy();
    expect(api.calls.every((call) => call.method === "GET")).toBe(true);
  });

  it("needs exactly one primary classification", async () => {
    open("classification");
    await userEvent.click(await screen.findByRole("button", { name: "Save classification" }));
    expect(screen.getByText("Add at least one classification.")).toBeTruthy();
  });
});
