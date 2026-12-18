import { apiData, apiRequest } from "./client";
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

export const adminApi = {
  createCompany: (body: WriteBody) => write<CompanyProfile>("POST", "/admin/companies", body),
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
