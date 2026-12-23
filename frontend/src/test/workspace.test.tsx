import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { apiError, location, mockApi, page, reference, renderApp, signIn, summary, admin } from "./helpers";

const me = { "GET /auth/me": () => ({ body: { data: admin } }) };

describe("public and authenticated workspace", () => {
  it("introduces Project Atlas and explains how administrator access is provisioned", async () => {
    renderApp("/");
    expect(await screen.findByRole("heading", { name: /Discover\. Research\./ })).toBeTruthy();
    expect(screen.getByText(/Self-registration is not currently available/)).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Get started" }).every((link) => link.getAttribute("href") === "/admin/login")).toBe(true);
    expect(screen.getByRole("link", { name: "Browse the directory" }).getAttribute("href")).toBe("/companies");
  });

  it("shows live directory metrics from the existing discovery APIs", async () => {
    signIn();
    mockApi({ ...me, ...reference });
    renderApp("/dashboard");
    expect(await screen.findByText("Companies in directory")).toBeTruthy();
    const metrics = within(screen.getByRole("region", { name: "Directory overview" }));
    expect(metrics.getByText("Companies in directory").parentElement?.textContent).toContain("3");
    expect(metrics.getByText("Industries").parentElement?.textContent).toContain("2");
    expect(metrics.getByText("Countries represented").parentElement?.textContent).toContain("2");
    expect(screen.getByText("Verified research status")).toBeTruthy();
    expect(screen.getByText("Countries represented")).toBeTruthy();
    expect(screen.getByText(/Assigned tasks, team activity and notifications are not available/)).toBeTruthy();
  });

  it("opens pending records from the dashboard with the filter applied, shown and removable", async () => {
    signIn();
    const api = mockApi({
      ...me,
      ...reference,
      "GET /admin/company-draft": () => ({ body: { data: null } }),
      "GET /companies": ({ query }) => page(query.get("verification_status") === "pending" ? [summary({ display_name: "Pending Co" })] : [summary()]),
    });
    renderApp("/dashboard");
    await userEvent.click(await screen.findByRole("link", { name: /Review pending records/ }, { timeout: 5_000 }));
    expect(await screen.findByRole("link", { name: "Pending Co" })).toBeTruthy();
    expect(location()).toBe("/companies?verification_status=pending");
    expect(api.of("GET", "/companies").at(-1)?.query.getAll("verification_status")).toEqual(["pending"]);
    expect(screen.getByRole("button", { name: /Filters \(1\)/ })).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Research status" })).getByRole("checkbox", { name: /Pending review/ })).toHaveProperty("checked", true);
    await userEvent.click(screen.getByRole("button", { name: "Remove filter Research status: Pending review" }));
    expect(await screen.findByRole("link", { name: "Alpha Test" })).toBeTruthy();
    expect(location()).toBe("/companies");
    expect(api.of("GET", "/companies").at(-1)?.query.has("verification_status")).toBe(false);
  });

  it("applies a research-status filter given in the address, as after a reload", async () => {
    const api = mockApi({ ...reference, "GET /companies": () => page([summary()]) });
    renderApp("/companies?verification_status=pending&page=2");
    expect(await screen.findByRole("button", { name: "Remove filter Research status: Pending review" })).toBeTruthy();
    expect(api.of("GET", "/companies")[0]?.query.toString()).toBe("verification_status=pending&page=2");
  });

  it("explains dashboard API failures and retries with fresh data", async () => {
    let attempts = 0;
    mockApi({
      ...me,
      "GET /filters": () => ((attempts += 1) === 1 ? new Error("offline") : reference["GET /filters"]()),
      "GET /industries": reference["GET /industries"],
    });
    signIn();
    renderApp("/dashboard");
    expect(await screen.findByRole("heading", { name: "Workspace overview could not be loaded" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Companies in directory")).toBeTruthy();
  });

  it("shows a saved draft, preserves it when discard is cancelled, and resumes it explicitly", async () => {
    signIn();
    const savedDraft = {
      draft: { display_name: "Saved Atlas draft" },
      updated_at: "2026-01-01T12:00:00.000Z",
      version: "f".repeat(32),
    };
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const api = mockApi({
      ...me,
      ...reference,
      "GET /admin/company-draft": () => ({ body: { data: savedDraft } }),
    });
    renderApp("/dashboard");
    expect(await screen.findByRole("heading", { name: "Draft management" })).toBeTruthy();
    expect(await screen.findByText("Saved Atlas draft")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Discard draft" }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(api.of("DELETE", "/admin/company-draft")).toHaveLength(0);

    await userEvent.click(screen.getByRole("link", { name: "Resume draft" }));
    expect(await screen.findByRole("heading", { name: "Basic company information" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Public company name" })).toHaveProperty("value", "Saved Atlas draft");
    expect(api.of("GET", "/admin/company-draft")).toHaveLength(2);
  });

  it("deletes only the confirmed saved draft version from Dashboard", async () => {
    signIn();
    let savedDraft: unknown = {
      draft: { display_name: "Confirmed draft" },
      updated_at: "2026-01-01T12:00:00.000Z",
      version: "a".repeat(32),
    };
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    const api = mockApi({
      ...me,
      ...reference,
      "GET /admin/company-draft": () => ({ body: { data: savedDraft } }),
      "DELETE /admin/company-draft": ({ body }) => {
        expect(body).toEqual({ version: "a".repeat(32) });
        savedDraft = null;
        return { status: 204 };
      },
    });
    renderApp("/dashboard");
    await screen.findByText("Confirmed draft");
    await userEvent.click(screen.getByRole("button", { name: "Discard draft" }));
    expect(await screen.findByText(/No saved company draft/)).toBeTruthy();
    expect(confirm).toHaveBeenCalledOnce();
    expect(api.of("DELETE", "/admin/company-draft")).toHaveLength(1);
  });

  it("records completion of the administrator introduction and opens the dashboard", async () => {
    signIn();
    mockApi({ ...me, ...reference });
    renderApp("/onboarding");
    await screen.findByRole("heading", { name: "Welcome to Project Atlas" });
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Your administrator account" });
    expect(screen.getByText("Administrator (operator-provisioned)")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "A quick tour" });
    await userEvent.click(screen.getByRole("button", { name: "Finish" }));
    await screen.findByRole("heading", { name: "Workspace overview" });
    expect(localStorage.getItem("atlas.onboarding.admin-1")).toBe("complete");
    expect(location()).toBe("/dashboard");
  });

  it("persists the selected theme as a local display preference", async () => {
    renderApp("/help");
    await userEvent.click(screen.getByRole("button", { name: "Switch to dark theme" }));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"));
    expect(localStorage.getItem("atlas.theme")).toBe("dark");
    expect(screen.getByRole("button", { name: "Switch to light theme" })).toBeTruthy();
  });

  it("searches companies and industries through the existing API", async () => {
    mockApi({
      ...reference,
      "GET /companies": () => page([summary()]),
    });
    const user = userEvent.setup();
    renderApp("/help");
    const search = screen.getByRole("searchbox", { name: "Search companies and industries" });
    await user.type(search, "alpha");
    expect(await screen.findByRole("link", { name: /Alpha Test/ })).toBeTruthy();
    await user.click(screen.getByRole("link", { name: /Alpha Test/ }));
    expect(location()).toBe("/companies/c-1");
  });

  it("announces search loading while the API is still pending", async () => {
    let release!: () => void;
    const pending = new Promise<ReturnType<typeof page>>((resolve) => {
      release = () => resolve(page([summary()]));
    });
    mockApi({
      ...reference,
      "GET /companies": () => pending,
    });
    const user = userEvent.setup();
    renderApp("/help");
    await user.type(screen.getByRole("searchbox", { name: "Search companies and industries" }), "alpha");
    expect(await screen.findByText("Searching the directory…")).toBeTruthy();
    release();
    expect(await screen.findByRole("link", { name: /Alpha Test/ })).toBeTruthy();
  });

  it("announces empty and failed search results", async () => {
    const user = userEvent.setup();
    mockApi({
      ...reference,
      "GET /companies": ({ query }) => query.get("q") === "offline" ? apiError(503, "SERVICE_UNAVAILABLE", "Unavailable") : page([]),
    });
    renderApp("/help");
    await user.type(screen.getByRole("searchbox", { name: "Search companies and industries" }), "unknown");
    expect(await screen.findByText("No matching companies or industries.")).toBeTruthy();

    await user.clear(screen.getByRole("searchbox", { name: "Search companies and industries" }));
    await user.type(screen.getByRole("searchbox", { name: "Search companies and industries" }), "offline");
    expect((await screen.findByRole("alert")).textContent).toBe("Search is temporarily unavailable.");
  });

  it("closes search suggestions after clicking outside the search control", async () => {
    mockApi({ ...reference, "GET /companies": () => page([summary()]) });
    const user = userEvent.setup();
    renderApp("/help");
    await user.type(screen.getByRole("searchbox", { name: "Search companies and industries" }), "alpha");
    expect(await screen.findByRole("link", { name: /Alpha Test/ })).toBeTruthy();
    await user.click(screen.getByRole("heading", { name: "Help and documentation" }));
    expect(screen.queryByRole("region", { name: "Search results" })).toBeNull();
  });
});
