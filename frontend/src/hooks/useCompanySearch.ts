import { useCallback } from "react";
import { useSearchParams } from "react-router";
import { adminApi, discoveryApi } from "../api/atlas";
import { ARCHIVE_PARAM, toApiQuery } from "../lib/companyQuery";
import { useApi } from "./useApi";

/**
 * Company list driven by the page URL. Search, filters, sorting and paging all happen in the API.
 * The admin list reads the admin endpoint, which can also return archived companies.
 */
export function useCompanySearch(source: "public" | "admin" = "public") {
  const [params, setParams] = useSearchParams();
  const query = toApiQuery(params, source === "admin" ? [ARCHIVE_PARAM] : []);
  const result = useApi(`${source}:${query.toString()}`, (signal) => (source === "admin" ? adminApi.companies : discoveryApi.companies)(query, signal), true);
  /** `replace` avoids one history entry per keystroke. */
  const update = useCallback((next: URLSearchParams, replace = false) => setParams(next, { replace }), [setParams]);
  return { params, update, ...result };
}
