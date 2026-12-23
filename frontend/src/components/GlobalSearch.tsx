import { ArrowRight, Building2, Layers3, LoaderCircle, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { discoveryApi } from "../api/atlas";
import { ApiError, errorMessage } from "../api/client";
import type { CompanySummary, Industry } from "../api/types";

interface Results {
  companies: CompanySummary[];
  industries: Industry[];
}

export function GlobalSearch() {
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const normalized = query.trim();

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  useEffect(() => {
    if (normalized.length < 2) {
      setResults(null);
      setError(null);
      setLoading(false);
      return;
    }
    setResults(null);
    setError(null);
    setLoading(false);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ q: normalized, page_size: "5" });
      Promise.all([
        discoveryApi.companies(params, controller.signal),
        discoveryApi.industries(controller.signal),
      ]).then(([companies, industries]) => {
        if (controller.signal.aborted) return;
        const needle = normalized.toLocaleLowerCase();
        setResults({
          companies: companies.data,
          industries: industries.filter((industry) =>
            industry.name.toLocaleLowerCase().includes(needle) ||
            industry.subcategories.some((subcategory) => subcategory.name.toLocaleLowerCase().includes(needle)),
          ).slice(0, 5),
        });
      }).catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason);
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalized]);

  const subcategoryMatches = useMemo(() => {
    if (!results) return [];
    const needle = normalized.toLocaleLowerCase();
    return results.industries.flatMap((industry) => industry.subcategories
      .filter((subcategory) => subcategory.name.toLocaleLowerCase().includes(needle))
      .map((subcategory) => ({ industry, subcategory }))).slice(0, 5);
  }, [normalized, results]);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!normalized) return;
    setOpen(false);
    navigate(`/companies?q=${encodeURIComponent(normalized)}`);
  };

  const hasResults = Boolean(results && (results.companies.length || results.industries.length || subcategoryMatches.length));

  return (
    <div className="global-search" ref={root}>
      <form className="global-search-form" role="search" onSubmit={submit}>
        <Search size={17} aria-hidden="true" />
        <label className="visually-hidden" htmlFor="global-search-input">Search companies and industries</label>
        <input
          id="global-search-input"
          name="global-search"
          type="search"
          autoComplete="off"
          placeholder="Search companies, industries…"
          value={query}
          aria-expanded={open && normalized.length >= 2}
          aria-controls="global-search-results"
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}
        />
        {loading && <LoaderCircle className="global-search-spinner" size={16} aria-label="Searching" />}
        {query && <button className="icon-button global-search-clear" type="button" aria-label="Clear search" onClick={() => { setQuery(""); setOpen(true); }}><X size={15} /></button>}
        <button className="global-search-submit" type="submit" aria-label="Search all companies"><ArrowRight size={16} /></button>
      </form>
      <div className="global-search-results" id="global-search-results" role="region" aria-label="Search results" hidden={!open || normalized.length < 2}>
        {loading && <p className="global-search-message" role="status">Searching the directory…</p>}
        {error !== null && <p className="global-search-message global-search-error" role="alert">{error instanceof ApiError && error.status === 0 ? errorMessage(error) : "Search is temporarily unavailable."}</p>}
        {!loading && !error && results && !hasResults && <p className="global-search-message">No matching companies or industries.</p>}
        {results?.companies.length ? (
          <section aria-label="Companies">
            <h2><Building2 size={14} /> Companies</h2>
            {results.companies.map((company) => (
              <Link key={company.id} to={`/companies/${company.id}`} onClick={() => setOpen(false)}>
                <span>{company.display_name}</span>
                <small>{company.industry?.name ?? "Industry not classified"}</small>
              </Link>
            ))}
          </section>
        ) : null}
        {results?.industries.map((industry) => (
          <section key={industry.id} aria-label="Industries">
            <h2><Layers3 size={14} /> Industry</h2>
            <Link to={`/industries/${industry.slug}`} onClick={() => setOpen(false)}>
              <span>{industry.name}</span><small>{industry.company_count} companies</small>
            </Link>
          </section>
        ))}
        {subcategoryMatches.length > 0 && (
          <section aria-label="Subcategories">
            <h2><Layers3 size={14} /> Subcategories</h2>
            {subcategoryMatches.map(({ industry, subcategory }) => (
              <Link key={subcategory.id} to={`/industries/${industry.slug}`} onClick={() => setOpen(false)}>
                <span>{subcategory.name}</span><small>{industry.name}</small>
              </Link>
            ))}
          </section>
        )}
        {results && hasResults && (
          <button type="button" className="global-search-all" onClick={() => { setOpen(false); navigate(`/companies?q=${encodeURIComponent(normalized)}`); }}>
            View all company matches <ArrowRight size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
