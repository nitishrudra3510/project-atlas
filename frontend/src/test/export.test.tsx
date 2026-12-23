import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { admin, mockApi, page, reference, renderApp, signIn, summary } from "./helpers";

const downloadMock = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("../lib/download", () => ({ saveDownload: downloadMock.save }));

const me = { "GET /auth/me": () => ({ body: { data: admin } }) };

describe("admin export center", () => {
  it("previews the complete filtered selection before generating a download", async () => {
    signIn();
    const api = mockApi({
      ...reference,
      ...me,
      "GET /admin/companies": () => page([summary()], 38, 1, 20),
      "POST /admin/exports/preview": ({ body }) => {
        expect(body).toEqual({ scope: "active", filters: { q: "Alpha" } });
        return { body: { data: { count: 38, export_limit: 5000, can_export: true, selected: false } } };
      },
      "POST /admin/exports": ({ body, headers }) => {
        expect(headers.Authorization).toBe("Bearer test-token");
        expect(body).toMatchObject({ scope: "active", filters: { q: "Alpha" }, format: "csv" });
        return {
          body: "generated-csv",
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="atlas-companies-test.csv"',
          },
        };
      },
    });
    renderApp("/admin/exports");
    expect(await screen.findByRole("heading", { name: "Export & Download Center" })).toBeTruthy();
    await userEvent.type(screen.getByRole("textbox", { name: "Search companies" }), "Alpha");
    await userEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    const generate = screen.getByRole("button", { name: "Generate CSV download" });
    expect(generate).toHaveProperty("disabled", true);
    await userEvent.click(screen.getByRole("button", { name: "Preview selection" }));
    expect(await screen.findByText(/38 companies selected/)).toBeTruthy();
    expect(generate).toHaveProperty("disabled", false);
    await userEvent.click(generate);
    await waitFor(() => expect(downloadMock.save).toHaveBeenCalledOnce());
    expect(api.of("POST", "/admin/exports/preview")).toHaveLength(1);
    expect(api.of("POST", "/admin/exports")).toHaveLength(1);
    expect(downloadMock.save.mock.calls[0]?.[1]).toBe("atlas-companies-test.csv");
  });

  it("keeps selections from multiple pages when exporting selected companies", async () => {
    signIn();
    const api = mockApi({
      ...reference,
      ...me,
      "GET /admin/companies": ({ query }) => {
        const pageNumber = Number(query.get("page") ?? "1");
        return page(
          [summary(pageNumber === 1 ? { id: "company-page-1", display_name: "Page One Company" } : { id: "company-page-2", display_name: "Page Two Company" })],
          2,
          pageNumber,
          1,
        );
      },
      "POST /admin/exports/preview": ({ body }) => {
        expect(body).toEqual({ scope: "active", company_ids: ["company-page-1", "company-page-2"] });
        return { body: { data: { count: 2, export_limit: 5000, can_export: true, selected: true } } };
      },
    });
    renderApp("/admin/exports");
    expect(await screen.findByText("Page One Company")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Select visible companies" }));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page Two Company")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Select visible companies" }));
    await userEvent.click(screen.getByRole("button", { name: "Preview selection" }));
    expect(await screen.findByText(/2 companies selected/)).toBeTruthy();
    expect(api.of("POST", "/admin/exports/preview")).toHaveLength(1);
  });
});
