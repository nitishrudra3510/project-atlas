import { Link } from "react-router";
import { discoveryApi } from "../api/atlas";
import { EmptyState, ErrorState, LoadingState } from "../components/states";
import { PageHeading } from "../components/ui";
import { useApi } from "../hooks/useApi";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { plural } from "../lib/format";

export function IndustriesPage() {
  useDocumentTitle("Industry explorer");
  const { data, error, reload } = useApi("industries", (signal) => discoveryApi.industries(signal));
  return (
    <>
      <PageHeading title="Industry explorer">
        {data ? `${plural(data.length, "industry", "industries")} with ${plural(data.reduce((sum, item) => sum + item.subcategories.length, 0), "subcategory", "subcategories")}. Companies are counted under every industry they are classified in.` : "Browse companies by industry and subcategory."}
      </PageHeading>
      {error ? <ErrorState title="Industries could not be loaded" error={error} onRetry={() => void reload()} />
        : !data ? <LoadingState label="Loading industries" />
        : data.length === 0 ? <EmptyState title="No industries yet">The industry classification has not been imported.</EmptyState>
        : (
          <ul className="industry-grid">
            {data.map((industry) => (
              <li key={industry.id} className="card">
                <h2><Link to={`/industries/${industry.slug}`}>{industry.name}</Link></h2>
                <p>{industry.description}</p>
                <p className="industry-counts">
                  <Link className="link" to={`/companies?industry=${industry.slug}`}>{plural(industry.company_count, "company", "companies")}</Link>
                  <span>{plural(industry.subcategories.length, "subcategory", "subcategories")}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
    </>
  );
}
