import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { admin, apiError, type Reply } from "./helpers";
import { location, mockApi, renderApp } from "./helpers";

const me = { "GET /auth/me": () => ({ body: { data: admin } }) };
const history = { data: [], pagination: { page: 1, page_size: 25, total: 0 } };

function signInAsAdmin() {
  sessionStorage.setItem("atlas.admin.session", JSON.stringify({
    token: "test-token",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    admin,
  }));
}

function importRun(overrides: Record<string, unknown> = {}) {
  return {
    id: "import-1",
    original_filename: "companies.csv",
    file_format: "csv",
    status: "uploaded",
    headers: ["Company name", "Website"],
    mapping: { "Company name": "display_name", Website: "website" },
    total_rows: 1,
    valid_rows: 0,
    invalid_rows: 0,
    duplicate_rows: 0,
    possible_duplicate_rows: 0,
    created_count: 0,
    skipped_count: 0,
    failed_count: 0,
    unmapped_columns: [],
    duration_ms: null,
    created_at: "2026-02-01T10:00:00.000Z",
    updated_at: "2026-02-01T10:00:00.000Z",
    completed_at: null,
    progress: { total: 1, uploaded: 1, valid: 0, invalid: 0, confirmed_duplicates: 0, possible_duplicates: 0, created: 0, skipped: 0, failed: 0 },
    ...overrides,
  };
}

describe("admin company import center", () => {
  it("shows loading before an empty history response, then renders the successful empty state", async () => {
    let resolveHistory!: (reply: Reply) => void;
    const pendingHistory = new Promise<Reply>((resolve) => { resolveHistory = resolve; });
    mockApi({
      ...me,
      "GET /admin/imports": () => pendingHistory,
    });
    signInAsAdmin();
    renderApp("/admin/imports");

    expect(await screen.findByText("Loading import history…")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "No import history yet" })).toBeNull();
    resolveHistory({ body: history });
    expect(await screen.findByRole("heading", { name: "No import history yet" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders populated import history records", async () => {
    mockApi({
      ...me,
      "GET /admin/imports": () => ({
        body: {
          data: [{ ...importRun({ status: "completed", created_count: 1 }), administrator_name: "Test Admin" }],
          pagination: { page: 1, page_size: 25, total: 1 },
        },
      }),
    });
    signInAsAdmin();
    renderApp("/admin/imports");

    expect(await screen.findByText("companies.csv")).toBeTruthy();
    expect(screen.getAllByText("Test Admin").length).toBeGreaterThan(0);
    expect(screen.getByText("Completed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "No import history yet" })).toBeNull();
  });

  it("shows API failures instead of the empty state and retries successfully", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    mockApi({
      ...me,
      "GET /admin/imports": () => {
        attempts += 1;
        return attempts === 1
          ? apiError(503, "IMPORT_SCHEMA_UNAVAILABLE", "Import Center is temporarily unavailable because its database schema is not ready. Contact your system administrator.")
          : { body: history };
      },
    });
    signInAsAdmin();
    renderApp("/admin/imports");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("database schema is not ready");
    expect(screen.queryByRole("heading", { name: "No import history yet" })).toBeNull();
    const refresh = screen.getByRole("button", { name: "Refresh" });
    expect(refresh).toBeTruthy();
    await user.click(refresh);

    expect(await screen.findByRole("heading", { name: "No import history yet" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(attempts).toBe(2);
  });

  it("uploads, maps, validates, confirms, and reports a CSV import", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      ...me,
      "GET /admin/imports": () => ({ body: history }),
      "POST /admin/imports": ({ body }) => {
        expect(body).toBeInstanceOf(FormData);
        expect((body as FormData).get("file")).toBeInstanceOf(File);
        return { body: { data: { ...importRun(), preview_rows: [{ row_number: 1, source_data: { "Company name": "New Research Ltd", Website: "https://new.example" } }] } } };
      },
      "POST /admin/imports/import-1/validate": ({ body }) => {
        expect(body).toEqual({ mapping: { "Company name": "display_name", Website: "website" } });
        return { body: { data: importRun({ status: "validated", valid_rows: 1 }) } };
      },
      "GET /admin/imports/import-1/rows": () => ({
        body: {
          data: [{
            row_number: 1,
            source_data: { "Company name": "New Research Ltd", Website: "https://new.example" },
            normalized_payload: { display_name: "New Research Ltd", website: "https://new.example" },
            status: "valid",
            match_type: null,
            matched_company_id: null,
            created_company_id: null,
            issues: [],
            outcome_message: null,
          }],
          pagination: { page: 1, page_size: 10, total: 1 },
        },
      }),
      "POST /admin/imports/import-1/execute": ({ body }) => {
        expect(body).toEqual({ confirm: true, acknowledge_unmapped: false, include_possible_duplicate_rows: [] });
        return { body: { data: importRun({
          status: "completed",
          valid_rows: 1,
          created_count: 1,
          duration_ms: 420,
          progress: { total: 1, uploaded: 0, valid: 0, invalid: 0, confirmed_duplicates: 0, possible_duplicates: 0, created: 1, skipped: 0, failed: 0 },
          result: { status: "completed", created: 1, skipped: 0, invalid: 0, failed: 0, pending: 0, duration_ms: 420 },
        }) } };
      },
    });

    sessionStorage.setItem("atlas.admin.session", JSON.stringify({
      token: "test-token",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      admin,
    }));
    renderApp("/admin/imports");
    const input = await screen.findByLabelText("Choose company import file");
    await user.upload(input, new File(["Company name,Website\nNew Research Ltd,https://new.example\n"], "companies.csv", { type: "text/csv" }));
    await user.click(screen.getByRole("button", { name: /Upload and continue/ }));

    expect(await screen.findByRole("heading", { name: "Map your columns" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Validate data/ }));
    expect(await screen.findByRole("heading", { name: "Validation results" })).toBeTruthy();
    expect(screen.getByText("New Research Ltd")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Review confirmation/ }));
    expect(await screen.findByRole("heading", { name: "Confirm company import" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Confirm and import/ }));
    expect(await screen.findByRole("heading", { name: "Import results" })).toBeTruthy();
    expect(screen.getAllByText(/1 companies created/).length).toBeGreaterThan(0);
    expect(api.of("POST", "/admin/imports")).toHaveLength(1);
    expect(api.of("POST", "/admin/imports/import-1/validate")).toHaveLength(1);
    expect(api.of("POST", "/admin/imports/import-1/execute")).toHaveLength(1);
    expect(location()).toBe("/admin/imports");
  });

  it("requires explicit acknowledgment before ignoring unmapped columns", async () => {
    const user = userEvent.setup();
    const uploaded = importRun({
      mapping: { "Company name": "display_name", Website: "website", Notes: "" },
      headers: ["Company name", "Website", "Notes"],
    });
    mockApi({
      ...me,
      "GET /admin/imports": () => ({ body: history }),
      "POST /admin/imports": () => ({
        body: { data: { ...uploaded, preview_rows: [{ row_number: 1, source_data: { "Company name": "New Co", Website: "https://new.example", Notes: "review" } }] } },
      }),
      "POST /admin/imports/import-1/validate": () => ({
        body: { data: importRun({ status: "validated", valid_rows: 1, unmapped_columns: ["Notes"] }) },
      }),
      "GET /admin/imports/import-1/rows": () => ({ body: { data: [], pagination: { page: 1, page_size: 10, total: 1 } } }),
    });
    sessionStorage.setItem("atlas.admin.session", JSON.stringify({
      token: "test-token",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      admin,
    }));
    renderApp("/admin/imports");
    await user.upload(await screen.findByLabelText("Choose company import file"), new File(["x"], "companies.csv", { type: "text/csv" }));
    await user.click(screen.getByRole("button", { name: /Upload and continue/ }));
    await user.click(await screen.findByRole("button", { name: /Validate data/ }));
    await user.click(await screen.findByRole("button", { name: /Review confirmation/ }));
    const confirmButton = screen.getByRole("button", { name: /Confirm and import/ });
    expect(confirmButton).toHaveProperty("disabled", true);
    await user.click(screen.getByRole("checkbox", { name: /I reviewed the unmapped columns/ }));
    expect(confirmButton).toHaveProperty("disabled", false);
  });

  it("keeps a staged import when discard is cancelled", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("confirm", vi.fn(() => false));
    const api = mockApi({
      ...me,
      "GET /admin/imports": () => ({ body: history }),
      "POST /admin/imports": () => ({
        body: { data: { ...importRun(), preview_rows: [{ row_number: 1, source_data: { "Company name": "New Co", Website: "https://new.example" } }] } },
      }),
    });
    sessionStorage.setItem("atlas.admin.session", JSON.stringify({
      token: "test-token",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      admin,
    }));
    renderApp("/admin/imports");
    await user.upload(await screen.findByLabelText("Choose company import file"), new File(["x"], "companies.csv", { type: "text/csv" }));
    await user.click(screen.getByRole("button", { name: /Upload and continue/ }));
    await user.click(await screen.findByRole("button", { name: "Discard staged file" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Map your columns" })).toBeTruthy());
    expect(api.of("DELETE", "/admin/imports/import-1")).toHaveLength(0);
  });
});
