import { apiData, apiDownload, apiRequest, apiUpload } from "./client";
import type { AdminUser, CompanyPage, CompanyProfile, FilterOptions, Industry, LoginResult, WriteBody } from "./types";

const id = encodeURIComponent;

export const discoveryApi = {
  companies: (query: URLSearchParams, signal?: AbortSignal) => {
    const text = query.toString();
    return apiRequest<CompanyPage>(`/companies${text ? `?${text}` : ""}`, { signal });
  },
  company: (companyId: string, signal?: AbortSignal) => apiData<CompanyProfile>(`/companies/${id(companyId)}`, { signal }),
  industries: (signal?: AbortSignal) => apiData<Industry[]>("/industries", { signal }),
  industry: (slug: string, signal?: AbortSignal) => apiData<Industry>(`/industries/${id(slug)}`, { signal }),
  filters: (signal?: AbortSignal) => apiData<FilterOptions>("/filters", { signal }),
};

export const authApi = {
  login: (email: string, password: string) => apiData<LoginResult>("/auth/login", { method: "POST", body: { email, password } }),
  me: (signal?: AbortSignal) => apiData<AdminUser>("/auth/me", { authenticated: true, signal }),
};

const write = <T = unknown>(method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: WriteBody) =>
  apiData<T>(path, { method, body, authenticated: true });

/** Child records that share the create / update / delete pattern. */
export type ChildResource = "locations" | "products-services" | "contacts";
export type SavedCompanyDraft = { draft: WriteBody; updated_at: string; version: string };
export type ExportSelection = {
  scope: "active" | "archived" | "all";
  company_ids?: string[];
  filters?: Record<string, unknown>;
};
export type CompanyImportRow = {
  row_number: number;
  source_data: Record<string, unknown>;
  normalized_payload: Record<string, unknown> | null;
  status: string;
  match_type: string | null;
  matched_company_id: string | null;
  created_company_id: string | null;
  created_company_name?: string | null;
  issues: Array<{ path: string; message: string }>;
  outcome_message: string | null;
};
export type CompanyImportRun = {
  id: string;
  original_filename: string;
  file_format: "csv" | "xlsx" | "json";
  status: "uploaded" | "validated" | "processing" | "completed" | "completed_with_errors";
  headers: string[];
  mapping: Record<string, string>;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  possible_duplicate_rows: number;
  created_count: number;
  skipped_count: number;
  failed_count: number;
  unmapped_columns: string[];
  duration_ms: number | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  progress?: { total: number; uploaded: number; valid: number; invalid: number; confirmed_duplicates: number; possible_duplicates: number; created: number; skipped: number; failed: number };
};
export type CompanyImportPage<T> = { data: T[]; pagination: { page: number; page_size: number; total: number } };

export const adminApi = {
  /** Company list including archived companies (`archived` = active, archived or all). */
  companies: (query: URLSearchParams, signal?: AbortSignal) => {
    const text = query.toString();
    return apiRequest<CompanyPage>(`/admin/companies${text ? `?${text}` : ""}`, { signal, authenticated: true });
  },
  company: (companyId: string, signal?: AbortSignal) => apiData<CompanyProfile>(`/admin/companies/${id(companyId)}`, { signal, authenticated: true }),
  archiveCompany: (companyId: string, reason: string) =>
    write<CompanyProfile>("POST", `/admin/companies/${id(companyId)}/archive`, { reason, confirm: true }),
  restoreCompany: (companyId: string, reason: string) =>
    write<CompanyProfile>("POST", `/admin/companies/${id(companyId)}/restore`, { reason }),
  getCompanyDraft: (signal?: AbortSignal) =>
    apiData<SavedCompanyDraft | null>("/admin/company-draft", { authenticated: true, signal }),
  saveCompanyDraft: (draft: WriteBody, expectedVersion?: string) =>
    write<{ saved: boolean; updated_at: string; version: string }>("PUT", "/admin/company-draft", {
      draft,
      ...(expectedVersion ? { expected_version: expectedVersion } : {}),
    }),
  deleteCompanyDraft: (version: string) => write("DELETE", "/admin/company-draft", { version }),
  previewExport: (selection: ExportSelection) =>
    write<{ count: number; export_limit: number; can_export: boolean; selected: boolean }>("POST", "/admin/exports/preview", selection),
  exportCompanies: (body: ExportSelection & {
    format: "csv" | "xlsx" | "json" | "zip";
    sections: Record<string, boolean>;
    include_company_pdfs?: boolean;
  }) => apiDownload("/admin/exports", { method: "POST", body }),
  importTemplate: (template: "basic" | "complete") =>
    apiDownload(`/admin/imports/templates/${template}.${template === "basic" ? "csv" : "json"}`),
  uploadCompanyImport: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const result = await apiUpload<{ data: CompanyImportRun & { preview_rows: Array<{ row_number: number; source_data: Record<string, unknown> }> } }>("/admin/imports", form);
    return result.data;
  },
  importHistory: (page = 1, signal?: AbortSignal) =>
    apiRequest<CompanyImportPage<CompanyImportRun & { administrator_name: string }>>(
      `/admin/imports?page=${page}&page_size=25`,
      { authenticated: true, signal },
    ),
  importRun: (importId: string, signal?: AbortSignal) =>
    apiData<CompanyImportRun>(`/admin/imports/${id(importId)}`, { authenticated: true, signal }),
  importRows: (importId: string, page = 1, signal?: AbortSignal) =>
    apiRequest<CompanyImportPage<CompanyImportRow>>(
      `/admin/imports/${id(importId)}/rows?page=${page}&page_size=10`,
      { authenticated: true, signal },
    ),
  validateCompanyImport: (importId: string, mapping: Record<string, string>) =>
    write<CompanyImportRun & { validation: { unmapped_columns: string[]; valid: number; invalid: number; duplicates: number; possible: number } }>(
      "POST",
      `/admin/imports/${id(importId)}/validate`,
      { mapping },
    ),
  executeCompanyImport: (
    importId: string,
    options: { acknowledge_unmapped: boolean; include_possible_duplicate_rows: number[] },
  ) => write<CompanyImportRun & { result: { status: string; created: number; skipped: number; invalid: number; failed: number; pending: number; duration_ms: number } }>(
    "POST",
    `/admin/imports/${id(importId)}/execute`,
    { confirm: true, ...options },
  ),
  deleteCompanyImport: (importId: string) => write("DELETE", `/admin/imports/${id(importId)}`),
  downloadImportReport: (importId: string, report: "errors.csv" | "summary.csv") =>
    apiDownload(`/admin/imports/${id(importId)}/${report}`),
  downloadCompany: (companyId: string, format: "pdf" | "csv" | "json") =>
    apiDownload(`/admin/companies/${id(companyId)}/download?format=${format}`),
  createCompany: (body: WriteBody) => write<CompanyProfile>("POST", "/admin/companies", body),
  checkDuplicateCompanies: (body: WriteBody) =>
    write<{ matches: Array<{ id: string; display_name: string; legal_name: string | null; website: string | null; registration_number: string | null; registration_country_code: string | null; archived: boolean; matched_fields: string[] }> }>(
      "POST",
      "/admin/companies/duplicate-check",
      body,
    ),
  updateCompany: (companyId: string, body: WriteBody) => write("PATCH", `/admin/companies/${id(companyId)}`, body),
  updateProfile: (companyId: string, body: WriteBody) => write("PATCH", `/admin/companies/${id(companyId)}/profile`, body),
  replaceClassifications: (companyId: string, classifications: WriteBody[]) =>
    write("PUT", `/admin/companies/${id(companyId)}/classifications`, { classifications }),
  replaceBusinessTypes: (companyId: string, types: string[]) =>
    write("PUT", `/admin/companies/${id(companyId)}/business-types`, { business_types: types }),
  createChild: (companyId: string, resource: ChildResource, body: WriteBody) =>
    write("POST", `/admin/companies/${id(companyId)}/${resource}`, body),
  updateChild: (companyId: string, resource: ChildResource, childId: string, body: WriteBody) =>
    write("PATCH", `/admin/companies/${id(companyId)}/${resource}/${id(childId)}`, body),
  deleteChild: (companyId: string, resource: ChildResource, childId: string) =>
    write("DELETE", `/admin/companies/${id(companyId)}/${resource}/${id(childId)}`),
  addSource: (companyId: string, body: WriteBody) => write("POST", `/admin/companies/${id(companyId)}/sources`, body),
  setIdentity: (companyId: string, body: WriteBody) => write("PUT", `/admin/companies/${id(companyId)}/identity`, body),
  addVerification: (companyId: string, body: WriteBody) => write("POST", `/admin/companies/${id(companyId)}/verifications`, body),
  reviewFieldEvidence: (companyId: string, evidenceId: string, body: WriteBody) =>
    write("PATCH", `/admin/companies/${id(companyId)}/field-evidence/${id(evidenceId)}`, body),
};
