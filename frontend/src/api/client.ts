export interface ApiErrorDetail {
  path: string;
  message: string;
}

/** Every failed request becomes an ApiError. `status` is 0 when no response was received. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetail[];

  constructor(message: string, status: number, code: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

function appendApiPrefix(path: string): string {
  const basePath = path.replace(/\/+$/, "").replace(/(?:\/api)+$/i, "");
  return `${basePath}/api`;
}

export function normalizeApiBaseUrl(configured?: string): string {
  const value = configured?.trim();
  if (!value) return "/api";
  if (value.startsWith("/") && !value.startsWith("//")) return appendApiPrefix(value);

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("VITE_API_BASE_URL must be an HTTP(S) URL or a root-relative API path.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("VITE_API_BASE_URL must be an HTTP(S) URL or a root-relative API path.");
  }
  return `${url.origin}${appendApiPrefix(url.pathname)}`;
}

export function buildApiUrl(baseUrl: string, path: string): string {
  const base = normalizeApiBaseUrl(baseUrl);
  const resourcePath = path
    .replace(/^\/+/, "")
    .replace(/^api(?=\/|\?|$)/i, "")
    .replace(/^\/+/, "");
  return `${base}${resourcePath ? `/${resourcePath}` : ""}`;
}

interface AuthBridge {
  getToken: () => string | null;
  onUnauthorized: () => void;
}
let auth: AuthBridge = { getToken: () => null, onUnauthorized: () => undefined };

/** Connects the client to the session without the client knowing where the token is kept. */
export function configureAuth(bridge: AuthBridge) {
  auth = bridge;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  /** Sends the admin token. A 401 then means that the session is no longer valid. */
  authenticated?: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function toApiError(status: number, payload: unknown): ApiError {
  const error = isRecord(payload) && isRecord(payload.error) ? payload.error : null;
  if (!error || typeof error.message !== "string") {
    // A proxy or gateway answered instead of the API.
    return new ApiError("The Atlas API is unavailable right now. Try again in a moment.", status, "UNEXPECTED_RESPONSE");
  }
  const details = Array.isArray(error.details)
    ? error.details.filter((item): item is ApiErrorDetail => isRecord(item) && typeof item.path === "string" && typeof item.message === "string")
    : [];
  return new ApiError(error.message, status, typeof error.code === "string" ? error.code : "UNKNOWN", details);
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.authenticated) {
    const token = auth.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(buildApiUrl(API_BASE_URL, path), {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError("The Atlas API could not be reached. Check your connection and try again.", 0, "NETWORK_ERROR");
  }

  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && options.authenticated) auth.onUnauthorized();
    throw toApiError(response.status, payload);
  }
  if (payload === null) throw toApiError(response.status, payload);
  return payload as T;
}

export async function apiDownload(path: string, options: Pick<RequestOptions, "method" | "body"> = {}) {
  const headers: Record<string, string> = { Accept: "*/*" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const token = auth.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(buildApiUrl(API_BASE_URL, path), {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError("The Atlas API could not be reached. Check your connection and try again.", 0, "NETWORK_ERROR");
  }
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    if (response.status === 401) auth.onUnauthorized();
    throw toApiError(response.status, payload);
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = disposition.match(/filename="([^"]+)"/i)?.[1] ?? "project-atlas-export";
  return { blob: await response.blob(), filename };
}

export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = auth.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(buildApiUrl(API_BASE_URL, path), { method: "POST", headers, body: form });
  } catch {
    throw new ApiError("The Atlas API could not be reached. Check your connection and try again.", 0, "NETWORK_ERROR");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) auth.onUnauthorized();
    throw toApiError(response.status, payload);
  }
  if (payload === null) throw toApiError(response.status, payload);
  return payload as T;
}

/** Unwraps the API's `{ data }` envelope. */
export async function apiData<T>(path: string, options?: RequestOptions): Promise<T> {
  const result = await apiRequest<{ data: T } | undefined>(path, options);
  return result?.data as T;
}

export const errorMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : "Something went wrong. Try again.";
