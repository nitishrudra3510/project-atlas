import { useCallback } from "react";
import { useSearchParams } from "react-router";
import { discoveryApi } from "../api/atlas";
import { toApiQuery } from "../lib/companyQuery";
import { useApi } from "./useApi";

/** Company list driven by the page URL. Search, filters, sorting and paging all happen in the API. */
export function useCompanySearch() {
  const [params, setParams] = useSearchParams();
  const query = toApiQuery(params);
  const result = useApi(query.toString(), (signal) => discoveryApi.companies(query, signal), true);
  /** `replace` avoids one history entry per keystroke. */
  const update = useCallback((next: URLSearchParams, replace = false) => setParams(next, { replace }), [setParams]);
  return { params, update, ...result };
}
