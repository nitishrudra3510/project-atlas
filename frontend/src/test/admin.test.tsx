import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { admin, apiError, filters, location, mockApi, page, place, profile, reference, renderApp, signIn, source, summary } from "./helpers";

const downloadMock = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("../lib/download", () => ({ saveDownload: downloadMock.save }));

const me = { "GET /auth/me": () => ({ body: { data: admin } }) };
const list = { "GET /admin/companies": () => page([summary()]) };
const loginReply = () => ({ body: { data: { token_type: "Bearer", access_token: "fresh-token", expires_at: new Date(Date.now() + 3_600_000).toISOString(), admin } } });
const submitLogin = async (password = "a long password") => {
  await userEvent.type(await screen.findByLabelText("E-mail"), "admin@example.test");
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Sign in to Project Atlas" }));
};

describe("admin authentication", () => {
  it("protects admin pages, then returns to the requested page after signing in", async () => {
    const api = mockApi({ ...list, "POST /auth/login": loginReply });
    renderApp("/admin/companies?q=alpha");
    await screen.findByRole("heading", { name: "Welcome back" });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(api.calls).toHaveLength(0);
    await submitLogin();
    await screen.findByRole("heading", { name: "Manage companies" });
    expect(location()).toBe("/admin/companies?q=alpha");
    expect(document.body.textContent).not.toContain("fresh-token");
  });

  it("returns to account after sign-in and preserves a safe onboarding redirect", async () => {
    mockApi({ ...reference, "POST /auth/login": loginReply });
    const account = renderApp("/account");
    await screen.findByRole("heading", { name: "Welcome back" });
    await submitLogin();
    await screen.findByRole("heading", { name: "Account and preferences" });
    expect(location()).toBe("/account");
    account.unmount();
    sessionStorage.clear();

    mockApi({ "POST /auth/login": loginReply });
    const onboarding = renderApp("/admin/login", { from: "/onboarding" });
    await submitLogin();
    await screen.findByRole("heading", { name: "Welcome to Project Atlas" });
    expect(location()).toBe("/onboarding");
    onboarding.unmount();
    sessionStorage.clear();

    localStorage.setItem("atlas.onboarding.admin-1", "complete");
    mockApi({ ...reference, "POST /auth/login": loginReply });
    const completedOnboarding = renderApp("/admin/login", { from: "/onboarding" });
    await submitLogin();
    await screen.findByRole("heading", { name: "Workspace overview" });
    expect(location()).toBe("/dashboard");
    completedOnboarding.unmount();
    sessionStorage.clear();
    localStorage.removeItem("atlas.onboarding.admin-1");
  });

  it("rejects external and unsafe login return targets", async () => {
    localStorage.setItem("atlas.onboarding.admin-1", "complete");
    for (const from of ["https://attacker.example/admin/companies", "//attacker.example/admin/companies", "/admin/login?next=/admin/companies"]) {
      mockApi({ ...reference, "POST /auth/login": loginReply });
      const view = renderApp("/admin/login", { from });
      await submitLogin();
      await screen.findByRole("heading", { name: "Workspace overview" });
      expect(location()).toBe("/dashboard");
      sessionStorage.clear();
      view.unmount();
    }
    localStorage.removeItem("atlas.onboarding.admin-1");
  });

  it("uses a public workspace breadcrumb for visitors and the dashboard for admins", async () => {
    const publicPage = renderApp("/help");
    expect((await screen.findByRole("link", { name: "Workspace" })).getAttribute("href")).toBe("/companies");
    publicPage.unmount();

    sessionStorage.clear();
    signIn();
    mockApi({ ...me });
    const adminPage = renderApp("/help");
    expect((await screen.findByRole("link", { name: "Workspace" })).getAttribute("href")).toBe("/dashboard");
    adminPage.unmount();
  });

  it("redirects every protected page to sign-in when signed out, without calling admin endpoints", async () => {
    for (const path of ["/dashboard", "/account", "/onboarding", "/admin", "/admin/companies", "/admin/companies/new", "/admin/companies/c-1?section=verification"]) {
      const api = mockApi({});
      const view = renderApp(path);
      await screen.findByRole("heading", { name: "Welcome back" });
      expect(location(), path).toBe("/admin/login");
      expect(api.calls, path).toHaveLength(0);
      view.unmount();
    }
  });

  it("validates input, and shows rejected and rate-limited logins", async () => {
    const replies = [apiError(401, "INVALID_CREDENTIALS", "Invalid e-mail or password"), apiError(429, "TOO_MANY_LOGIN_ATTEMPTS", "Too many failed login attempts; try again later")];
    const api = mockApi({ "POST /auth/login": () => replies.shift()! });
    renderApp("/admin/login");
    await userEvent.click(await screen.findByRole("button", { name: "Sign in to Project Atlas" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Account menu for Test Admin" }));
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeTruthy();
    expect(screen.queryByText(/Your session has ended/)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });
});

describe("admin management", () => {
  const open = (section: string, data = profile(), handlers = {}) => {
    signIn();
    const api = mockApi({ ...reference, ...me, "GET /admin/companies/c-1": () => ({ body: { data } }), ...handlers });
    renderApp(`/admin/companies/c-1?section=${section}`);
    return api;
  };

  it("downloads an individual company report through the authenticated API", async () => {
    const api = open("details", profile(), {
      "GET /admin/companies/c-1/download": () => ({
        body: "pdf-report",
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="alpha-test.pdf"',
        },
      }),
    });
    await screen.findByRole("heading", { name: "Alpha Test" });
    await userEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(downloadMock.save).toHaveBeenCalledOnce());
    expect(api.of("GET", "/admin/companies/c-1/download")[0]?.query.get("format")).toBe("pdf");
    expect(api.of("GET", "/admin/companies/c-1/download")[0]?.headers.Authorization).toBe("Bearer test-token");
    expect(downloadMock.save.mock.calls[0]?.[1]).toBe("alpha-test.pdf");
  });

  it("publishes only the explicitly resumed draft when creating a company", async () => {
    signIn();
    const savedDraft = { draft: { display_name: "Saved draft" }, updated_at: "2026-01-01 00:00:00+00", version: "a".repeat(32) };
    const api = mockApi({
      ...reference, ...me,
      "GET /admin/company-draft": () => ({ body: { data: savedDraft } }),
      "GET /admin/companies/c-1": () => ({ body: { data: profile() } }),
      "POST /admin/companies/duplicate-check": () => ({ body: { data: { matches: [] } } }),
      "POST /admin/companies": () => ({ status: 201, body: { data: profile() } }),
    });
    renderApp("/admin/companies/new");
    await screen.findByRole("heading", { name: "Saved company draft" });
    await userEvent.click(screen.getByRole("button", { name: "Resume saved draft" }));
    await screen.findByRole("heading", { name: "Basic company information" });
    expect(screen.getAllByRole("navigation", { name: "Breadcrumb" })).toHaveLength(1);
    const controls = Array.from(document.querySelector(".company-entry-card")!.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea"));
    expect(controls.length).toBeGreaterThan(5);
    for (const control of controls) {
      expect(control.id, control.outerHTML).not.toBe("");
      expect(control.name, control.outerHTML).not.toBe("");
      expect(control.labels?.length || control.getAttribute("aria-label") || control.getAttribute("aria-labelledby")).toBeTruthy();
    }
    await userEvent.clear(screen.getByRole("textbox", { name: "Public company name" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Public company name" }), "Alpha Test");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Company overview and details" });
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Industry classification" });
    await userEvent.selectOptions(screen.getByLabelText("Primary industry and subcategory"), "Payments");
    await userEvent.click(screen.getByRole("checkbox", { name: "SaaS" }));
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Locations" });
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Offerings and public contacts" });
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Research sources and evidence" });
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Identity and verification" });
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Review and create" });
    await userEvent.click(screen.getByRole("checkbox", { name: "Publish this saved draft and remove it only after successful creation" }));
    await userEvent.click(screen.getByRole("button", { name: "Create company" }));
    const posts = api.of("POST", "/admin/companies");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.headers.Authorization).toBe("Bearer test-token");
    expect(posts[0]!.body).toEqual({
      display_name: "Alpha Test",
      business_types: ["SaaS"],
      classifications: [{ industry_id: "ind-1", subcategory_id: "sub-1", role: "primary" }],
      publish_draft_version: savedDraft.version,
    });
  });

  it("waits for duplicate checking, keeps the warning at step one, and requires acknowledgement", async () => {
    let finishCheck: ((reply: { body: unknown }) => void) | undefined;
    const api = mockApi({
      ...reference, ...me,
      "GET /admin/company-draft": () => ({ body: { data: null } }),
      "POST /admin/companies/duplicate-check": () => new Promise((resolve) => {
        finishCheck = resolve;
      }),
    });
    signIn();
    renderApp("/admin/companies/new");
    await screen.findByRole("heading", { name: "Basic company information" });
    await userEvent.type(screen.getByRole("textbox", { name: "Public company name" }), "Stripe");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(api.of("POST", "/admin/companies/duplicate-check")).toHaveLength(1));
    expect(screen.queryByRole("heading", { name: "Company overview and details" })).toBeNull();
    expect(screen.getByRole("button", { name: "Checking duplicates…" })).toHaveProperty("disabled", true);
    await act(async () => finishCheck?.({ body: { data: { matches: [{
      id: "c-existing", display_name: "Stripe", archived: false, matched_fields: ["public name"],
    }] } } }));
    expect(await screen.findByRole("region", { name: "Possible duplicate companies" })).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", false));
    expect(screen.getByRole("heading", { name: "Basic company information" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "2. Overview" }));
    expect(screen.getByRole("heading", { name: "Basic company information" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Continue as a separate company" }));
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Company overview and details" })).toBeTruthy();
    expect(api.of("POST", "/admin/companies/duplicate-check")).toHaveLength(1);
  });

  it("starts a blank company entry without overwriting an available saved draft", async () => {
    signIn();
    const savedDraft = { draft: { display_name: "Saved draft to keep" }, updated_at: "2026-01-01 00:00:00+00", version: "d".repeat(32) };
    const api = mockApi({
      ...reference, ...me,
      "GET /admin/company-draft": () => ({ body: { data: savedDraft } }),
    });
    renderApp("/admin/companies/new");
    await screen.findByRole("heading", { name: "Saved company draft" });
    await userEvent.click(screen.getByRole("button", { name: "Start a new company and keep this draft" }));
    expect(await screen.findByRole("heading", { name: "Basic company information" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Public company name" })).toHaveProperty("value", "");
    expect(screen.getByRole("button", { name: "Save draft" })).toHaveProperty("disabled", true);
    expect(api.of("PUT", "/admin/company-draft")).toHaveLength(0);
    expect(api.of("DELETE", "/admin/company-draft")).toHaveLength(0);
  });

  it("leaves a resumed saved draft intact when cancelling without unsaved changes", async () => {
    signIn();
    const savedDraft = { draft: { display_name: "Draft to preserve" }, updated_at: "2026-01-01T00:00:00.000Z", version: "e".repeat(32) };
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const api = mockApi({
      ...reference,
      ...me,
      "GET /admin/company-draft": () => ({ body: { data: savedDraft } }),
      "GET /admin/companies": () => page([]),
    });
    renderApp("/admin/companies/new");
    await screen.findByRole("heading", { name: "Saved company draft" });
    await userEvent.click(screen.getByRole("button", { name: "Resume saved draft" }));
    await screen.findByRole("heading", { name: "Basic company information" });
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(location()).toBe("/admin/companies"));
    expect(api.of("DELETE", "/admin/company-draft")).toHaveLength(0);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("marks archived duplicate matches and directs admins to inspect or restore them", async () => {
    signIn();
    mockApi({
      ...reference, ...me,
      "GET /admin/company-draft": () => ({ body: { data: null } }),
      "POST /admin/companies/duplicate-check": () => ({ body: { data: { matches: [{
        id: "c-archived", display_name: "Old Stripe", archived: true, matched_fields: ["website domain"],
      }] } } }),
    });
    renderApp("/admin/companies/new");
    await screen.findByRole("heading", { name: "Basic company information" });
    await userEvent.type(screen.getByRole("textbox", { name: "Public company name" }), "Stripe");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Archived")).toBeTruthy();
    expect(screen.getByText(/Restore it rather than creating a duplicate/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Old Stripe" }).getAttribute("href")).toBe("/admin/companies/c-archived");
    expect(screen.getByRole("heading", { name: "Basic company information" })).toBeTruthy();
  });

  it("shows a clear archived-company empty state", async () => {
    signIn();
    mockApi({ ...me, "GET /admin/companies": () => page([]) });
    renderApp("/admin/companies?archived=archived");
    expect(await screen.findByRole("heading", { name: "No archived companies" })).toBeTruthy();
    expect(screen.getByText("There are no archived records to inspect.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
  });

  it("gives visible discovery controls IDs, names, and associated labels", async () => {
    const manyCountries = Array.from({ length: 12 }, (_, index) => ({ value: `C${String(index).padStart(1, "0")}`, company_count: 0 }));
    mockApi({
      "GET /companies": () => page([]),
      "GET /industries": () => ({ body: { data: reference["GET /industries"]().body.data } }),
      "GET /filters": () => ({ body: { data: { ...filters, countries: manyCountries } } }),
    });
    renderApp("/companies");
    await screen.findByRole("heading", { name: "Company discovery" });
    await screen.findByRole("textbox", { name: "Find in country" });
    const controls = Array.from(document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea"));
    expect(controls.length).toBeGreaterThan(4);
    for (const control of controls) {
      expect(control.id, control.outerHTML).not.toBe("");
      expect(control.name, control.outerHTML).not.toBe("");
      expect(control.labels?.length || control.getAttribute("aria-label") || control.getAttribute("aria-labelledby")).toBeTruthy();
    }
  });

  it("allows archived records to be inspected read-only without restoring", async () => {
    const archive = { archived_at: "2026-12-21T10:00:00.000Z", archived_by: { id: admin.id, display_name: admin.display_name }, reason: "Duplicate of another record" };
    const archivedProfile = profile({
      archive,
      legal_name: "Old Alpha Limited",
      detailed_description: "Archived company description.",
      sources: [{ ...source, evidence: [{ ...source.evidence[0]!, information_supported: "Official identity claim" }] }],
      field_evidence: [{
        id: "e-archived", field_name: "website", field_value: "https://alpha.example", source_id: source.id,
        location_id: null, product_service_id: null, contact_id: null, basis: "official_disclosure", evidence_notes: "Archived evidence note",
        verification_status: "verified", accessed_at: "2026-01-01", verified_at: "2026-01-02",
      }],
      verification_history: [{
        id: "v-archived", status: "verified", source_id: source.id, notes: "Archived verification review",
        verified_at: "2026-01-02", created_at: "2026-01-02", reviewed_by: { id: admin.id, display_name: admin.display_name },
      }],
    });
    const api = open("details", archivedProfile);
    expect(await screen.findByText("Archived company description.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Research sources" })).toBeTruthy();
    expect(screen.getByText("Official identity claim")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Field evidence" })).toBeTruthy();
    expect(screen.getByText("Archived evidence note")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Verification history" })).toBeTruthy();
    expect(screen.getByText("Archived verification review")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Restore company" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save details" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add source" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Record sections" })).toBeNull();
    expect(api.calls.every((call) => call.method === "GET")).toBe(true);
  });

  it("requires a sufficiently long restore reason before making the request", async () => {
    const archive = { archived_at: "2026-12-21T10:00:00.000Z", archived_by: null, reason: "Duplicate of another record" };
    const api = open("details", profile({ archive }));
    await userEvent.click(await screen.findByRole("button", { name: "Restore company" }));
    const dialog = await screen.findByRole("dialog");
    const restore = within(dialog).getByRole("button", { name: "Restore company" });
    expect(restore).toHaveProperty("disabled", true);
    await userEvent.type(within(dialog).getByLabelText(/Reason/), "short");
    expect(restore).toHaveProperty("disabled", true);
    expect(api.of("POST", "/admin/companies/c-1/restore")).toHaveLength(0);
    await userEvent.clear(within(dialog).getByLabelText(/Reason/));
    await userEvent.type(within(dialog).getByLabelText(/Reason/), "Restored after review");
    expect(restore).toHaveProperty("disabled", false);
  });

  it("saves and restores company-entry drafts through the authenticated API", async () => {
    signIn();
    let savedDraft: unknown = null;
    const version = "b".repeat(32);
    const api = mockApi({
      ...reference, ...me,
      "GET /admin/company-draft": () => ({ body: { data: savedDraft } }),
      "PUT /admin/company-draft": ({ body }) => {
        const submission = body as { draft: unknown };
        savedDraft = { draft: submission.draft, updated_at: "2026-01-01 00:00:00+00", version };
        return { body: { data: { saved: true, updated_at: "2026-01-01 00:00:00+00", version } } };
      },
    });

    const first = renderApp("/admin/companies/new");
    const companyName = await screen.findByRole("textbox", { name: "Public company name" });
    await userEvent.type(companyName, "PostgreSQL Draft");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Draft saved to PostgreSQL")).toBeTruthy();
    expect(api.of("PUT", "/admin/company-draft")[0]?.headers.Authorization).toBe("Bearer test-token");
    expect(savedDraft).toMatchObject({ draft: { display_name: "PostgreSQL Draft" } });

    first.unmount();
    renderApp("/admin/companies/new");
    await screen.findByRole("heading", { name: "Saved company draft" });
    await userEvent.click(screen.getByRole("button", { name: "Resume saved draft" }));
    expect(await screen.findByDisplayValue("PostgreSQL Draft")).toBeTruthy();
  });

  it("migrates a legacy browser draft to PostgreSQL and removes it after saving", async () => {
    const key = "project-atlas.manual-company-draft";
    localStorage.setItem(key, JSON.stringify({ display_name: "Legacy Draft" }));
    signIn();
    let savedDraft: unknown = null;
    const api = mockApi({
      ...reference, ...me,
      "GET /admin/company-draft": () => ({ body: { data: savedDraft } }),
      "PUT /admin/company-draft": ({ body }) => {
        const submission = body as { draft: unknown };
        savedDraft = { draft: submission.draft, updated_at: "2026-01-01 00:00:00+00", version: "c".repeat(32) };
        return { body: { data: { saved: true, updated_at: "2026-01-01 00:00:00+00", version: "c".repeat(32) } } };
      },
    });

    renderApp("/admin/companies/new");
    expect(await screen.findByDisplayValue("Legacy Draft")).toBeTruthy();
    expect(api.of("PUT", "/admin/company-draft")[0]?.headers.Authorization).toBe("Bearer test-token");
    expect(savedDraft).toMatchObject({ draft: { display_name: "Legacy Draft" } });
    expect(localStorage.getItem(key)).toBeNull();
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
    expect(api.of("GET", "/admin/companies/c-1").length).toBeGreaterThan(1);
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

  it("archives only with a reason and an explicit confirmation, then shows the record as archived and read-only", async () => {
    let archived = false;
    const archive = { archived_at: "2026-12-21T10:00:00.000Z", archived_by: { id: admin.id, display_name: admin.display_name }, reason: "Duplicate of another record" };
    const api = open("details", profile(), {
      "GET /admin/companies/c-1": () => ({ body: { data: profile({ archive: archived ? archive : null }) } }),
      "POST /admin/companies/c-1/archive": () => { archived = true; return { body: { data: profile({ archive }) } }; },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Archive company" }));
    const dialog = await screen.findByRole("dialog");
    const submit = within(dialog).getByRole("button", { name: "Archive company" });
    expect(submit).toHaveProperty("disabled", true);
    await userEvent.type(within(dialog).getByLabelText(/Reason/), "Duplicate of another record");
    expect(submit).toHaveProperty("disabled", true);
    await userEvent.click(within(dialog).getByRole("checkbox"));
    expect(submit).toHaveProperty("disabled", false);
    await userEvent.click(submit);
    expect(await screen.findByText(/hidden from the public directory and its exports/)).toBeTruthy();
    expect(api.of("POST", "/admin/companies/c-1/archive").map((call) => call.body)).toEqual([{ reason: "Duplicate of another record", confirm: true }]);
    expect(screen.queryByRole("navigation", { name: "Record sections" })).toBeNull();
    expect(screen.getByRole("button", { name: "Restore company" })).toBeTruthy();
  });

  it("restores an archived company with a reason", async () => {
    const archive = { archived_at: "2026-12-21T10:00:00.000Z", archived_by: null, reason: "Duplicate of another record" };
    let restored = false;
    const api = open("details", profile(), {
      "GET /admin/companies/c-1": () => ({ body: { data: profile({ archive: restored ? null : archive }) } }),
      "POST /admin/companies/c-1/restore": () => { restored = true; return { body: { data: profile() } }; },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Restore company" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText(/Reason/), "Archived by mistake");
    await userEvent.click(within(dialog).getByRole("button", { name: "Restore company" }));
    expect(await screen.findByRole("navigation", { name: "Record sections" })).toBeTruthy();
    expect(api.of("POST", "/admin/companies/c-1/restore").map((call) => call.body)).toEqual([{ reason: "Archived by mistake" }]);
  });

  it("lists archived companies on request from the admin endpoint", async () => {
    signIn();
    const api = mockApi({ ...me, "GET /admin/companies": ({ query }) => page(query.get("archived") === "archived" ? [summary({ display_name: "Old Co", archived_at: "2026-12-21T10:00:00.000Z" })] : [summary()]) });
    renderApp("/admin/companies");
    await screen.findByRole("link", { name: "Alpha Test" });
    await userEvent.selectOptions(screen.getByLabelText("Record status"), "archived");
    expect(await screen.findByRole("link", { name: "Old Co" })).toBeTruthy();
    expect(screen.getByText("Archived")).toBeTruthy();
    expect(location()).toBe("/admin/companies?archived=archived");
    expect(api.of("GET", "/admin/companies").at(-1)?.query.get("archived")).toBe("archived");
  });

  it("needs exactly one primary classification", async () => {
    open("classification");
    await userEvent.click(await screen.findByRole("button", { name: "Save classification" }));
    expect(screen.getByText("Add at least one classification.")).toBeTruthy();
  });
});
