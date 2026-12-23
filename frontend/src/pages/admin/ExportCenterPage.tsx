import { Download, FileArchive, FileSpreadsheet, FileText } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { adminApi, discoveryApi, type ExportSelection } from "../../api/atlas";
import { errorMessage } from "../../api/client";
import type { CompanySummary, VerificationStatus } from "../../api/types";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { useToast } from "../../components/Toast";
import { Notice, PageHeading } from "../../components/ui";
import { useApi } from "../../hooks/useApi";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
import { saveDownload } from "../../lib/download";
import { countryName, placeLabel } from "../../lib/format";
import { Pagination } from "../../components/Pagination";
import { STATUS_LABELS } from "../../lib/vocabulary";

type ExportFormat = "csv" | "xlsx" | "json" | "zip";
type SelectionMode = "filters" | "selected";
type SectionKey = "classifications" | "business_types" | "locations" | "offerings" | "contacts" | "sources" | "evidence" | "verification_history";

const sectionLabels: Record<SectionKey, string> = {
  classifications: "Industry classifications",
  business_types: "Business types",
  locations: "Locations",
  offerings: "Products and services",
  contacts: "Public contacts",
  sources: "Research sources",
  evidence: "Field-level evidence",
  verification_history: "Verification history",
};
const defaultSections = Object.fromEntries(Object.keys(sectionLabels).map((key) => [key, true])) as Record<SectionKey, boolean>;

export function ExportCenterPage() {
  useDocumentTitle("Export and Download Center");
  const [filterDraft, setFilterDraft] = useState({ q: "", industry: "", subcategory: "", country: "", verification_status: "", scope: "active" as ExportSelection["scope"] });
  const [appliedFilters, setAppliedFilters] = useState(filterDraft);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>("filters");
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [sections, setSections] = useState(defaultSections);
  const [includePdfs, setIncludePdfs] = useState(false);
  const [preview, setPreview] = useState<{ count: number; export_limit: number; can_export: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [previewing, setPreviewing] = useState(false);
  const previewInFlight = useRef(false);
  const previewRequestVersion = useRef(0);
  const toast = useToast();
  const industries = useApi("export-industries", (signal) => discoveryApi.industries(signal));
  const filterOptions = useApi("export-filter-options", (signal) => discoveryApi.filters(signal));

  const listQuery = useMemo(() => {
    const query = new URLSearchParams();
    if (appliedFilters.q) query.set("q", appliedFilters.q);
    if (appliedFilters.industry) query.set("industry", appliedFilters.industry);
    if (appliedFilters.subcategory) query.set("subcategory", appliedFilters.subcategory);
    if (appliedFilters.country) query.set("country", appliedFilters.country);
    if (appliedFilters.verification_status) query.set("verification_status", appliedFilters.verification_status);
    if (appliedFilters.scope !== "active") query.set("archived", appliedFilters.scope);
    query.set("page", String(page));
    query.set("page_size", "20");
    return query;
  }, [appliedFilters, page]);
  const companies = useApi(`export-companies:${listQuery.toString()}`, (signal) => adminApi.companies(new URLSearchParams(listQuery), signal));

  const selectedIndustry = industries.data?.find((industry) => industry.id === filterDraft.industry);
  const filtersChanged = JSON.stringify(filterDraft) !== JSON.stringify(appliedFilters);
  const invalidatePreview = () => {
    previewRequestVersion.current += 1;
    previewInFlight.current = false;
    setPreviewing(false);
    setPreview(null);
  };
  const changeFilter = (name: keyof typeof filterDraft, value: string) => {
    setFilterDraft((previous) => ({
      ...previous,
      [name]: value,
      ...(name === "industry" ? { subcategory: "" } : {}),
    }));
    invalidatePreview();
  };
  const applyFilters = () => {
    setAppliedFilters(filterDraft);
    setPage(1);
    invalidatePreview();
    setError(null);
  };
  const currentSelection = (): ExportSelection => selectionMode === "selected"
    ? { scope: appliedFilters.scope, company_ids: selectedIds }
    : {
        scope: appliedFilters.scope,
        filters: {
          ...(appliedFilters.q ? { q: appliedFilters.q } : {}),
          ...(appliedFilters.industry ? { industry: [appliedFilters.industry] } : {}),
          ...(appliedFilters.subcategory ? { subcategory: [appliedFilters.subcategory] } : {}),
          ...(appliedFilters.country ? { country: [appliedFilters.country] } : {}),
          ...(appliedFilters.verification_status ? { verification_status: [appliedFilters.verification_status] } : {}),
        },
      };

  const runPreview = async () => {
    if (previewInFlight.current) return;
    if (selectionMode === "filters" && filtersChanged) {
      setError("Apply your filter changes before previewing the export.");
      return;
    }
    setError(null);
    invalidatePreview();
    const requestVersion = previewRequestVersion.current;
    previewInFlight.current = true;
    setPreviewing(true);
    try {
      const result = await adminApi.previewExport(currentSelection());
      if (requestVersion === previewRequestVersion.current) setPreview(result);
    } catch (reason) {
      if (requestVersion === previewRequestVersion.current) setError(errorMessage(reason));
    } finally {
      if (requestVersion === previewRequestVersion.current) {
        previewInFlight.current = false;
        setPreviewing(false);
      }
    }
  };
  const download = async () => {
    if (inFlight.current) return;
    if (selectionMode === "filters" && filtersChanged) {
      setError("Apply your filter changes before generating the export.");
      return;
    }
    if (!preview) {
      setError("Preview the selection before generating the export.");
      return;
    }
    if (!preview.can_export) {
      setError("This selection exceeds the export limit. Narrow the filters and preview again.");
      return;
    }
    if (selectionMode === "selected" && selectedIds.length === 0) {
      setError("Select at least one company before choosing the selected-companies export.");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await adminApi.exportCompanies({
        ...currentSelection(),
        format,
        sections,
        ...(format === "zip" ? { include_company_pdfs: includePdfs } : {}),
      });
      saveDownload(result.blob, result.filename);
      toast(`Export ready: ${result.filename}`);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const toggleCompany = (companyId: string) => {
    setSelectedIds((previous) => {
      if (previous.includes(companyId)) return previous.filter((id) => id !== companyId);
      if (previous.length >= 1500) {
        setError("You can select up to 1,500 companies at a time. Use the filtered export for larger selections.");
        return previous;
      }
      setError(null);
      return [...previous, companyId];
    });
    invalidatePreview();
  };
  const selectVisible = () => {
    const visible = companies.data?.data.map((company) => company.id) ?? [];
    setSelectedIds((previous) => [...new Set([...previous, ...visible])].slice(0, 1500));
    setSelectionMode("selected");
    invalidatePreview();
    setError(null);
  };

  if (industries.error || filterOptions.error) {
    return <ErrorState title="Export filters could not be loaded" error={industries.error ?? filterOptions.error} onRetry={() => { void industries.reload(); void filterOptions.reload(); }} />;
  }
  if (!industries.data || !filterOptions.data) return <LoadingState label="Loading export options" />;

  const verificationStatuses = filterOptions.data.verification_statuses as { value: VerificationStatus; company_count: number }[];
  return (
    <>
      <PageHeading title="Export & Download Center">
        Download authorized company research data. Exports are generated on the server and include only fields available to administrators.
      </PageHeading>
      {error && <Notice tone="error">{error}</Notice>}
      <section className="card export-scope" aria-labelledby="export-scope-heading">
        <h2 id="export-scope-heading">1. Choose scope and filters</h2>
        <div className="export-filter-grid">
          <label className="export-field export-search">Search companies
            <input value={filterDraft.q} maxLength={200} onChange={(event) => changeFilter("q", event.target.value)} placeholder="Company, legal name, website or product" />
          </label>
          <label className="export-field">Parent industry
            <select value={filterDraft.industry} onChange={(event) => changeFilter("industry", event.target.value)}>
              <option value="">All industries</option>
              {industries.data.map((industry) => <option key={industry.id} value={industry.id}>{industry.name}</option>)}
            </select>
          </label>
          <label className="export-field">Subcategory
            <select value={filterDraft.subcategory} onChange={(event) => changeFilter("subcategory", event.target.value)} disabled={!selectedIndustry}>
              <option value="">All subcategories</option>
              {selectedIndustry?.subcategories.map((subcategory) => <option key={subcategory.id} value={subcategory.id}>{subcategory.name}</option>)}
            </select>
          </label>
          <label className="export-field">Country or location
            <select value={filterDraft.country} onChange={(event) => changeFilter("country", event.target.value)}>
              <option value="">All countries</option>
              {filterOptions.data.countries.map((country) => <option key={country.value} value={country.value}>{countryName(country.value)} ({country.value})</option>)}
            </select>
          </label>
          <label className="export-field">Verification status
            <select value={filterDraft.verification_status} onChange={(event) => changeFilter("verification_status", event.target.value)}>
              <option value="">All verification statuses</option>
              {verificationStatuses.map((status) => <option key={status.value} value={status.value}>{STATUS_LABELS[status.value] ?? status.value}</option>)}
            </select>
          </label>
          <label className="export-field">Company records
            <select value={filterDraft.scope} onChange={(event) => changeFilter("scope", event.target.value)}>
              <option value="active">Active companies</option>
              <option value="archived">Archived companies</option>
              <option value="all">Active and archived</option>
            </select>
          </label>
        </div>
        <div className="button-row export-filter-actions">
          <button type="button" className="button button-primary" onClick={applyFilters}>Apply filters</button>
          <button type="button" className="button button-secondary" onClick={selectVisible} disabled={!companies.data?.data.length}>Select visible companies</button>
          <button type="button" className="button button-secondary" onClick={() => { setSelectedIds([]); invalidatePreview(); }}>Clear selection ({selectedIds.length})</button>
        </div>
        <div className="export-selection-mode" role="group" aria-label="Export selection method">
          <label><input type="radio" name="export-selection-mode" checked={selectionMode === "filters"} onChange={() => { setSelectionMode("filters"); invalidatePreview(); }} /> All matching current filters</label>
          <label><input type="radio" name="export-selection-mode" checked={selectionMode === "selected"} onChange={() => { setSelectionMode("selected"); invalidatePreview(); }} /> Selected companies ({selectedIds.length})</label>
        </div>
        <div className="export-results">
          {companies.error
            ? <ErrorState title="Matching companies could not be loaded" error={companies.error} onRetry={() => void companies.reload()} />
            : !companies.data
              ? <LoadingState label="Loading matching companies" />
              : companies.data.data.length === 0
                ? <EmptyState title="No companies match these filters">Adjust the filters or choose a different company status.</EmptyState>
                : <>
                    <p className="company-meta">{companies.data.pagination.total.toLocaleString()} matching companies · page {companies.data.pagination.page} of {companies.data.pagination.total_pages}</p>
                    <div className="table-scroll card card-flush">
                      <table>
                        <thead><tr><th scope="col">Select</th><th scope="col">Company</th><th scope="col">Industry</th><th scope="col">Headquarters</th><th scope="col">Verification</th></tr></thead>
                        <tbody>{companies.data.data.map((company) => <ExportCompanyRow key={company.id} company={company} checked={selectedIds.includes(company.id)} onToggle={() => toggleCompany(company.id)} />)}</tbody>
                      </table>
                    </div>
                    <Pagination info={companies.data.pagination} onPage={setPage} />
                  </>}
        </div>
      </section>

      <section className="card export-options" aria-labelledby="export-options-heading">
        <h2 id="export-options-heading">2. Choose format and data sections</h2>
        <div className="export-format-options" role="group" aria-label="Export format">
          <FormatChoice format="csv" selected={format} onSelect={setFormat} label="CSV" detail="Spreadsheet-friendly text" icon={<FileText size={18} />} />
          <FormatChoice format="xlsx" selected={format} onSelect={setFormat} label="XLSX" detail="Formatted workbook" icon={<FileSpreadsheet size={18} />} />
          <FormatChoice format="json" selected={format} onSelect={setFormat} label="JSON" detail="Nested structured data" icon={<FileText size={18} />} />
          <FormatChoice format="zip" selected={format} onSelect={setFormat} label="Complete ZIP" detail="Dataset and related CSVs" icon={<FileArchive size={18} />} />
        </div>
        <fieldset className="export-section-options">
          <legend>Optional related data</legend>
          {Object.entries(sectionLabels).map(([key, label]) => (
            <label key={key}><input type="checkbox" checked={sections[key as SectionKey]} onChange={(event) => setSections((previous) => ({ ...previous, [key]: event.target.checked }))} /> {label}</label>
          ))}
        </fieldset>
        {format === "zip" && (
          <label className="export-checkbox"><input type="checkbox" checked={includePdfs} onChange={(event) => setIncludePdfs(event.target.checked)} /> Include individual company PDF reports (maximum 100 records)</label>
        )}
        <div className="export-confirm">
          <div>
            {preview
              ? <p role="status">{preview.count.toLocaleString()} companies selected. {preview.can_export ? `Maximum per export: ${preview.export_limit.toLocaleString()}.` : `This exceeds the ${preview.export_limit.toLocaleString()}-company limit; narrow the filters.`}</p>
              : <p className="muted">Preview the selection before generating the download. Current filters apply across all pages.</p>}
          </div>
          <div className="button-row">
            <button type="button" className="button button-secondary" disabled={busy || previewing} onClick={() => void runPreview()}>{previewing ? "Previewing…" : "Preview selection"}</button>
            <button type="button" className="button button-primary" disabled={busy || previewing || !preview || !preview.can_export || (selectionMode === "selected" && selectedIds.length === 0)} onClick={() => void download()}>
              <Download size={15} aria-hidden="true" />{busy ? "Generating…" : `Generate ${format.toUpperCase()} download`}
            </button>
          </div>
        </div>
        {busy && <p className="company-meta" role="status" aria-busy="true">Generating a secure export. Larger datasets may take a little longer.</p>}
      </section>
    </>
  );
}

function ExportCompanyRow({ company, checked, onToggle }: { company: CompanySummary; checked: boolean; onToggle: () => void }) {
  return (
    <tr>
      <td><input type="checkbox" aria-label={`Select ${company.display_name}`} checked={checked} onChange={onToggle} /></td>
      <td>{company.display_name}</td>
      <td>{company.industry?.name ?? "Not classified"}</td>
      <td>{company.headquarters ? placeLabel(company.headquarters) : "Not recorded"}</td>
      <td>{STATUS_LABELS[company.verification_status] ?? company.verification_status}</td>
    </tr>
  );
}

function FormatChoice({ format, selected, onSelect, label, detail, icon }: {
  format: ExportFormat;
  selected: ExportFormat;
  onSelect: (format: ExportFormat) => void;
  label: string;
  detail: string;
  icon: React.ReactNode;
}) {
  return (
    <label className={`export-format-card ${selected === format ? "selected" : ""}`}>
      <input type="radio" name="export-format" value={format} checked={selected === format} onChange={() => onSelect(format)} />
      {icon}
      <span><strong>{label}</strong><small>{detail}</small></span>
    </label>
  );
}
