/**
 * The discovery state lives in the page URL, using the API's own parameter names. The same
 * URLSearchParams are therefore shareable, work with Back and Forward, and are sent to the API.
 */
export const LIST_FILTERS = ["industry", "subcategory", "country", "business_type", "employee_range", "identity_status", "documentation_status", "verification_status"] as const;
export const TEXT_FILTERS = ["q", "location", "founded_from", "founded_to"] as const;
export type ListFilter = (typeof LIST_FILTERS)[number];
export type TextFilter = (typeof TEXT_FILTERS)[number];

/** The API accepts at most this many values for one filter. */
export const MAX_VALUES = 20;
export const PAGE_SIZES = [10, 20, 50, 100];

export const SORT_OPTIONS = [
  { value: "name:asc", label: "Name, A to Z" },
  { value: "name:desc", label: "Name, Z to A" },
  { value: "founded_year:asc", label: "Founded, oldest first" },
  { value: "founded_year:desc", label: "Founded, newest first" },
  { value: "employee_range:desc", label: "Company size, largest first" },
  { value: "employee_range:asc", label: "Company size, smallest first" },
  { value: "identity_status:asc", label: "Identity, verified first" },
  { value: "documentation:desc", label: "Profile, most documented first" },
];

const KNOWN = new Set<string>([...LIST_FILTERS, ...TEXT_FILTERS, "sort", "order", "page", "page_size"]);

/** Selected values of a list filter. Like the API, accepts repeated and comma-separated values. */
export function listValues(params: URLSearchParams, key: ListFilter): string[] {
  const values = params.getAll(key);
  // Company sizes contain commas themselves ("1,001-5,000").
  const items = key === "employee_range" ? values : values.flatMap((value) => value.split(","));
  return [...new Set(items.map((value) => value.trim()).filter(Boolean))];
}

/** Query for the API: known, non-empty parameters only. Values are validated by the API itself. */
export function toApiQuery(params: URLSearchParams, extra: readonly string[] = []): URLSearchParams {
  const query = new URLSearchParams();
  for (const [key, value] of params) {
    if ((KNOWN.has(key) || extra.includes(key)) && value.trim() !== "") query.append(key, value.trim());
  }
  return query;
}

/** Admin-only list parameter: which companies to include (`active` by default, `archived` or `all`). */
export const ARCHIVE_PARAM = "archived";

/** Changing what is listed always returns to the first page. */
function change(params: URLSearchParams, edit: (next: URLSearchParams) => void): URLSearchParams {
  const next = new URLSearchParams(params);
  edit(next);
  next.delete("page");
  return next;
}

export const withText = (params: URLSearchParams, key: string, value: string) =>
  change(params, (next) => (value.trim() ? next.set(key, value.trim()) : next.delete(key)));

export const withList = (params: URLSearchParams, key: ListFilter, values: string[]) =>
  change(params, (next) => {
    next.delete(key);
    values.slice(0, MAX_VALUES).forEach((value) => next.append(key, value));
  });

export const withSort = (params: URLSearchParams, value: string) =>
  change(params, (next) => {
    const [sort, order] = value.split(":");
    next.delete("sort");
    next.delete("order");
    if (value !== "name:asc") {
      next.set("sort", sort!);
      next.set("order", order!);
    }
  });

export function withPage(params: URLSearchParams, page: number): URLSearchParams {
  const next = new URLSearchParams(params);
  if (page > 1) next.set("page", String(page));
  else next.delete("page");
  return next;
}

/** Removes the search and every filter; sorting and page size are kept. */
export const withoutFilters = (params: URLSearchParams) =>
  change(params, (next) => [...LIST_FILTERS, ...TEXT_FILTERS].forEach((key) => next.delete(key)));

export const sortValue = (params: URLSearchParams) => `${params.get("sort") ?? "name"}:${params.get("order") ?? "asc"}`;

export const activeFilterCount = (params: URLSearchParams) =>
  LIST_FILTERS.reduce((count, key) => count + listValues(params, key).length, 0) + TEXT_FILTERS.filter((key) => params.get(key)).length;
