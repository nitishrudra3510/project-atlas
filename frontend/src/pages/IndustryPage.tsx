import { Link, useParams } from "react-router";
import { discoveryApi } from "../api/atlas";
import { ApiError } from "../api/client";
import { ErrorState, LoadingState } from "../components/states";
import { PageHeading } from "../components/ui";
import { useApi } from "../hooks/useApi";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { plural } from "../lib/format";

export function IndustryPage() {
  const slug = useParams().industry!;
  const { data, error, reload } = useApi(`industry:${slug}`, (signal) => discoveryApi.industry(slug, signal));
  useDocumentTitle(data?.name ?? "Industry");
  if (error) {
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return <ErrorState title={missing ? "Industry not found" : "The industry could not be loaded"} error={error} onRetry={missing ? undefined : () => void reload()} action={<Link className="button button-primary" to="/industries">All industries</Link>} />;
  }
  if (!data) return <LoadingState label="Loading industry" />;
  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to="/industries">Industry explorer</Link><span aria-hidden="true">/</span><span aria-current="page">{data.name}</span></nav>
      <PageHeading title={data.name} actions={data.company_count > 0 && <Link className="button button-primary" to={`/companies?industry=${data.slug}`}>View {plural(data.company_count, "company", "companies")}</Link>}>
        {data.description}
      </PageHeading>
      <section className="card">
        <h2>Subcategories</h2>
        <ul className="subcategory-list">
          {data.subcategories.map((sub) => (
            <li key={sub.id}>
              <div>
                <h3>{sub.company_count > 0 ? <Link to={`/companies?industry=${data.slug}&subcategory=${sub.slug}`}>{sub.name}</Link> : sub.name}</h3>
                {sub.description && <p>{sub.description}</p>}
              </div>
              <span>{sub.company_count > 0 ? plural(sub.company_count, "company", "companies") : "No companies yet"}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
