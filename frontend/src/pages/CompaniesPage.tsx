import { MapPin, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { discoveryApi } from "../api/atlas";
import type { CompanySummary } from "../api/types";
import { ActiveFilters, CompanyFilters } from "../components/CompanyFilters";
import { Pagination } from "../components/Pagination";
import { SearchInput } from "../components/SearchInput";
import { EmptyState, ErrorState, LoadingState } from "../components/states";
import { CompanyLogo, ExternalLink, Fact, IdentityBadge, Missing, PageHeading, ProfileDocumentation } from "../components/ui";
import { useApi } from "../hooks/useApi";
import { useCompanySearch } from "../hooks/useCompanySearch";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { activeFilterCount, PAGE_SIZES, SORT_OPTIONS, sortValue, withoutFilters, withPage, withSort, withText } from "../lib/companyQuery";
import { countryName, hostName, placeLabel, plural } from "../lib/format";

export function CompaniesPage() {
  useDocumentTitle("Company discovery");
  const { params, update, data, error, loading, reload } = useCompanySearch();
  const industries = useApi("industries", (signal) => discoveryApi.industries(signal));
  const options = useApi("filters", (signal) => discoveryApi.filters(signal));
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filterCount = activeFilterCount(params);
  const clear = () => update(withoutFilters(params));
  const shared = { params, update, options: options.data, industries: industries.data };
  const directoryTotal = options.data?.identity_statuses.reduce((sum, item) => sum + item.company_count, 0);
  const goToPage = (page: number) => {
    update(withPage(params, page));
    window.scrollTo(0, 0);
  };

  return (
    <>
      <PageHeading title="Company discovery">
        {options.data && industries.data
          ? `${plural(directoryTotal ?? 0, "researched company", "researched companies")} across ${plural(industries.data.length, "industry", "industries")} and ${plural(options.data.countries.length, "country", "countries")}.`
          : "Search and filter researched companies."}
      </PageHeading>

      <div className="toolbar">
        <SearchInput label="Search companies" placeholder="Search by company, legal name, product or description" value={params.get("q") ?? ""} maxLength={200} onSearch={(value) => update(withText(params, "q", value), true)} />
        <button type="button" className="button button-secondary filter-toggle" aria-expanded={filtersOpen} aria-controls="filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontal size={16} aria-hidden="true" /> Filters{filterCount > 0 && ` (${filterCount})`}
        </button>
      </div>

      <div className="discovery">
        <section id="filter-panel" className={`filter-panel ${filtersOpen ? "filter-panel-open" : ""}`} aria-label="Filters">
          {industries.error || options.error
            ? <ErrorState title="Filters could not be loaded" error={industries.error ?? options.error} onRetry={() => { void industries.reload(); void options.reload(); }} />
            : industries.data && options.data ? <CompanyFilters {...shared} /> : <LoadingState label="Loading filters" />}
        </section>

        <section aria-label="Results" aria-busy={loading} className="results">
          <ActiveFilters {...shared} onClear={clear} />
          <div className="results-bar">
            <p role="status">
              {data && !error && (data.data.length
                ? `${((data.pagination.page - 1) * data.pagination.page_size + 1).toLocaleString("en")}–${((data.pagination.page - 1) * data.pagination.page_size + data.data.length).toLocaleString("en")} of ${plural(data.pagination.total, "company", "companies")}`
                : plural(data.pagination.total, "company", "companies"))}
              {loading && data && <span className="spinner spinner-small" aria-label="Updating" />}
            </p>
            <label htmlFor="company-sort">Sort by{" "}
              <select id="company-sort" name="sort" value={sortValue(params)} onChange={(event) => update(withSort(params, event.target.value))}>
                {!SORT_OPTIONS.some((option) => option.value === sortValue(params)) && <option value={sortValue(params)}>Custom</option>}
                {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label htmlFor="company-page-size">Per page{" "}
              <select id="company-page-size" name="page_size" value={params.get("page_size") ?? "20"} onChange={(event) => update(withText(params, "page_size", event.target.value))}>
                {[...new Set([...PAGE_SIZES.map(String), params.get("page_size") ?? "20"])].map((size) => <option key={size}>{size}</option>)}
              </select>
            </label>
          </div>

          {error
            ? <ErrorState title="Companies could not be loaded" error={error} onRetry={() => void reload()} action={params.size > 0 && <button type="button" className="button button-secondary" onClick={() => update(new URLSearchParams())}>Reset search</button>} />
            : !data
              ? <LoadingState label="Loading companies" />
              : data.data.length === 0
                ? data.pagination.total > 0
                  ? <EmptyState title="This page does not exist" action={<button type="button" className="button button-primary" onClick={() => goToPage(1)}>Go to the first page</button>}>The results have {plural(data.pagination.total_pages, "page")}.</EmptyState>
                  : <EmptyState title="No companies match" action={filterCount > 0 && <button type="button" className="button button-primary" onClick={clear}>Clear search and filters</button>}>{filterCount > 0 ? "Remove a filter or use a broader search." : "No companies have been added yet."}</EmptyState>
                : (
                  <>
                    <ul className={`company-list ${loading ? "is-updating" : ""}`}>
                      {data.data.map((company) => <CompanyRow key={company.id} company={company} />)}
                    </ul>
                    <Pagination info={data.pagination} onPage={goToPage} />
                  </>
                )}
        </section>
      </div>
    </>
  );
}

/** The list returns only a primary headquarters. Without one, name the countries instead of claiming there is none. */
function locationSummary({ headquarters, countries }: CompanySummary): string {
  if (headquarters) return placeLabel(headquarters);
  return countries.length ? `Locations in ${countries.map(countryName).join(", ")}` : "Location not publicly available";
}

function CompanyRow({ company }: { company: CompanySummary }) {
  return (
    <li className="company-row">
      <CompanyLogo name={company.display_name} url={company.logo_url} />
      <div className="company-main">
        <div className="company-title">
          <h2><Link to={`/companies/${company.id}`}>{company.display_name}</Link></h2>
          <IdentityBadge status={company.identity_status} />
        </div>
        <p className="company-meta"><ProfileDocumentation status={company.documentation_status} /></p>
        <p className="company-meta">
          {company.industry ? <Link to={`/industries/${company.industry.slug}`}>{company.industry.name}</Link> : "Industry not classified"}
          {company.subcategory && <> / {company.subcategory.name}</>}
        </p>
        <p>{company.description ?? <Missing />}</p>
        <p className="company-meta company-links">
          <span><MapPin size={14} aria-hidden="true" /> {locationSummary(company)}</span>
          {company.website && <ExternalLink href={company.website}>{hostName(company.website)}</ExternalLink>}
        </p>
      </div>
      <dl className="company-facts">
        <Fact label="Business type">{company.business_types.join(", ")}</Fact>
        <Fact label="Company size">{company.employee_range && `${company.employee_range} employees`}</Fact>
        <Fact label="Founded">{company.founded_year}</Fact>
      </dl>
    </li>
  );
}
