import { Plus } from "lucide-react";
import { Link } from "react-router";
import type { IdentityStatus } from "../../api/types";
import { Pagination } from "../../components/Pagination";
import { SearchInput } from "../../components/SearchInput";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { IdentityBadge, PageHeading, ProfileDocumentation } from "../../components/ui";
import { useCompanySearch } from "../../hooks/useCompanySearch";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
import { listValues, SORT_OPTIONS, sortValue, withList, withoutFilters, withPage, withSort, withText } from "../../lib/companyQuery";
import { placeLabel, plural } from "../../lib/format";
import { IDENTITY_LABELS, toOptions } from "../../lib/vocabulary";

export function AdminCompaniesPage() {
  useDocumentTitle("Manage companies");
  const { params, update, data, error, loading, reload } = useCompanySearch();
  return (
    <>
      <PageHeading title="Manage companies" actions={<Link className="button button-primary" to="/admin/companies/new"><Plus size={16} aria-hidden="true" /> Add a company</Link>}>
        Find a record to edit it, add evidence or record a verification review.
      </PageHeading>
      <div className="toolbar">
        <SearchInput label="Search companies" placeholder="Search by company, legal name or product" value={params.get("q") ?? ""} maxLength={200} onSearch={(value) => update(withText(params, "q", value), true)} />
        <select aria-label="Company identity" value={listValues(params, "identity_status")[0] ?? ""} onChange={(event) => update(withList(params, "identity_status", event.target.value ? [event.target.value as IdentityStatus] : []))}>
          <option value="">All statuses</option>
          {toOptions(IDENTITY_LABELS).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <select aria-label="Sort by" value={sortValue(params)} onChange={(event) => update(withSort(params, event.target.value))}>
          {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>
      {error ? <ErrorState title="Companies could not be loaded" error={error} onRetry={() => void reload()} />
        : !data ? <LoadingState label="Loading companies" />
        : data.data.length === 0 ? <EmptyState title="No companies match" action={<button type="button" className="button button-primary" onClick={() => update(withoutFilters(params))}>Clear search</button>}>Check the spelling, or add the company if it is missing.</EmptyState>
        : (
          <>
            <p role="status" className="company-meta">{plural(data.pagination.total, "company", "companies")}</p>
            <div className={`table-scroll card card-flush ${loading ? "is-updating" : ""}`} aria-busy={loading}>
              <table>
                <thead><tr><th>Company</th><th>Industry</th><th>Headquarters</th><th>Identity and profile</th></tr></thead>
                <tbody>
                  {data.data.map((company) => (
                    <tr key={company.id}>
                      <td><Link className="link" to={`/admin/companies/${company.id}`}>{company.display_name}</Link></td>
                      <td>{company.industry?.name ?? "Not classified"}</td>
                      <td>{company.headquarters ? placeLabel(company.headquarters) : "No primary headquarters"}</td>
                      <td><IdentityBadge status={company.identity_status} /><small className="basis"><ProfileDocumentation status={company.documentation_status} /></small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination info={data.pagination} onPage={(page) => update(withPage(params, page))} />
          </>
        )}
    </>
  );
}
