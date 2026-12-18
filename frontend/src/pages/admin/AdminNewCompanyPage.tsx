import { Link, useNavigate } from "react-router";
import { adminApi, discoveryApi } from "../../api/atlas";
import { RecordForm } from "../../components/RecordForm";
import { ErrorState, LoadingState } from "../../components/states";
import { useToast } from "../../components/Toast";
import { PageHeading } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
import type { FieldDef } from "../../lib/forms";
import { classificationOptions, companyFields, industryOf } from "./fields";

export function AdminNewCompanyPage() {
  useDocumentTitle("Add a company");
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, reload } = useApi("new-company", async (signal) => {
    const [industries, options] = await Promise.all([discoveryApi.industries(signal), discoveryApi.filters(signal)]);
    return { industries, options };
  });
  if (error) return <ErrorState title="The form could not be loaded" error={error} onRetry={() => void reload()} />;
  if (!data) return <LoadingState label="Loading form" />;

  const fields: FieldDef[] = [
    ...companyFields,
    { name: "subcategory_id", label: "Primary industry and subcategory", type: "select", options: classificationOptions(data.industries), wide: true },
    { name: "business_types", label: "Business types", type: "checkboxes", options: data.options.business_types.map(({ value }) => ({ value, label: value })) },
  ];
  return (
    <>
      <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to="/admin/companies">Manage companies</Link><span aria-hidden="true">/</span><span aria-current="page">Add a company</span></nav>
      <PageHeading title="Add a company">New companies start as Unverified. After creating the record you can add locations, offerings, contacts, sources and reviews.</PageHeading>
      <section className="card">
        <RecordForm
          fields={fields}
          mode="create"
          submitLabel="Create company"
          confirm={{ title: "Create this company?", body: (payload) => <p><strong>{String(payload.display_name)}</strong> will appear in the public directory at once. Companies cannot be deleted from this interface.</p> }}
          onSubmit={async ({ subcategory_id: subcategoryId, ...company }) => {
            const industry = industryOf(data.industries, String(subcategoryId ?? ""));
            const created = await adminApi.createCompany({
              ...company,
              ...(industry ? { classifications: [{ industry_id: industry.id, subcategory_id: subcategoryId, role: "primary" }] } : {}),
            });
            toast(`${created.display_name} was created`);
            void navigate(`/admin/companies/${created.id}`);
          }}
        />
      </section>
    </>
  );
}
