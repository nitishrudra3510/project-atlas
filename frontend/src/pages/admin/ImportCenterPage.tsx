import { ArrowLeft, ArrowRight, Check, Download, FileJson, FileSpreadsheet, FileText, LoaderCircle, RotateCcw, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { adminApi, type CompanyImportRow, type CompanyImportRun } from "../../api/atlas";
import { errorMessage } from "../../api/client";
import { EmptyState, LoadingState } from "../../components/states";
import { useToast } from "../../components/Toast";
import { Notice, PageHeading } from "../../components/ui";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
import { saveDownload } from "../../lib/download";

type ImportStep = 1 | 2 | 3 | 4 | 5;
type ImportHistoryItem = CompanyImportRun & { administrator_name: string };
type ImportFieldTarget = {
  key: string;
  label: string;
  required?: boolean;
};

const targets: ImportFieldTarget[] = [
  { key: "display_name", label: "Company name", required: true },
  { key: "legal_name", label: "Legal name" },
  { key: "website", label: "Website" },
  { key: "description", label: "Description" },
  { key: "registration_number", label: "Registration number" },
  { key: "registration_country_code", label: "Registration country code" },
  { key: "alternative_names", label: "Alternative names" },
  { key: "parent_company_id", label: "Parent company ID" },
  { key: "industry", label: "Industry name, slug, or ID" },
  { key: "subcategory", label: "Subcategory name, slug, or ID" },
  { key: "country_code", label: "Headquarters country code" },
  { key: "profile", label: "Company profile (JSON)" },
  { key: "business_types", label: "Business types" },
  { key: "locations", label: "Locations (JSON)" },
  { key: "offerings", label: "Products and services (JSON)" },
  { key: "contacts", label: "Public contacts (JSON)" },
  { key: "sources", label: "Research sources and evidence (JSON)" },
  { key: "classifications", label: "Classifications (JSON)" },
  { key: "identity", label: "Identity review (JSON)" },
  { key: "verification", label: "Verification review (JSON)" },
];

const steps = ["Upload file", "Map columns", "Validate data", "Confirm import", "Results"];
const statusLabels: Record<string, string> = {
  uploaded: "Uploaded",
  valid: "Valid",
  invalid: "Invalid",
  confirmed_duplicate: "Confirmed duplicate",
  possible_duplicate: "Needs review",
  created: "Created",
  skipped_duplicate: "Skipped duplicate",
  failed: "Import failed",
  validated: "Ready to confirm",
  processing: "Importing",
  completed: "Completed",
  completed_with_errors: "Completed with errors",
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Not yet run";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function recordValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function mappedPreview(row: CompanyImportRow) {
  const source = row.normalized_payload ?? row.source_data;
  const profile = source.profile && typeof source.profile === "object" ? source.profile as Record<string, unknown> : {};
  const locations = Array.isArray(source.locations) ? source.locations as Record<string, unknown>[] : [];
  const headquarters = locations.find((location) => location.is_headquarters === true);
  const classifications = Array.isArray(source.classifications) ? source.classifications as Record<string, unknown>[] : [];
  const primaryClassification = classifications.find((item) => item.role === "primary") ?? classifications[0];
  return {
    name: row.created_company_name ?? source.display_name ?? source.company_name ?? source["Company Name"] ?? source.name,
    website: source.website ?? source.website_url ?? source.Website,
    industry: source.industry ?? source.industry_name ?? primaryClassification?.industry_id,
    subcategory: source.subcategory ?? source.subcategory_name ?? primaryClassification?.subcategory_id,
    country: headquarters?.country_code ?? source.country_code ?? source.Country,
    verification: (source.verification as Record<string, unknown> | undefined)?.status ?? "Unverified by default",
    profile,
  };
}

export function ImportCenterPage() {
  useDocumentTitle("Import Companies");
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [run, setRun] = useState<CompanyImportRun | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<CompanyImportRow[]>([]);
  const [rowPage, setRowPage] = useState(1);
  const [rowTotal, setRowTotal] = useState(0);
  const [history, setHistory] = useState<ImportHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [step, setStep] = useState<ImportStep>(1);
  const [busy, setBusy] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [acknowledgeUnmapped, setAcknowledgeUnmapped] = useState(false);
  const [includePossibleRows, setIncludePossibleRows] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadHistory = useCallback(async (pageNumber = 1) => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const result = await adminApi.importHistory(pageNumber);
      setHistory(result.data);
      setHistoryPage(pageNumber);
      setHistoryTotal(result.pagination.total);
    } catch (reason) {
      setHistory([]);
      setHistoryTotal(0);
      setHistoryError(errorMessage(reason));
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const loadRows = useCallback(async (importId: string, pageNumber: number) => {
    const result = await adminApi.importRows(importId, pageNumber);
    setRows(result.data);
    setRowPage(pageNumber);
    setRowTotal(result.pagination.total);
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if ((!executing && run?.status !== "processing") || !run) return;
    let active = true;
    const timer = window.setInterval(() => {
      void adminApi.importRun(run.id).then((updated) => {
        if (!active) return;
        setRun(updated);
        if (updated.status !== "processing") {
          void loadRows(updated.id, 1);
          void loadHistory();
        }
      }).catch((reason: unknown) => {
        if (active) setError(errorMessage(reason));
      });
    }, 900);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [executing, run?.id, run?.status, loadHistory, loadRows]);

  const acceptFile = (selected: File | undefined) => {
    if (!selected) return;
    const extension = selected.name.split(".").pop()?.toLowerCase();
    if (!["csv", "xlsx", "json"].includes(extension ?? "")) {
      setError("Choose a CSV, XLSX, or JSON file.");
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      setError("The maximum upload size is 5 MB.");
      return;
    }
    setError(null);
    setFile(selected);
  };

  const upload = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await adminApi.uploadCompanyImport(file);
      setRun(created);
      setMapping(created.mapping);
      setRows(created.preview_rows.map((row) => ({
        ...row,
        normalized_payload: null,
        status: "uploaded",
        match_type: null,
        matched_company_id: null,
        created_company_id: null,
        issues: [],
        outcome_message: null,
      })));
      setRowPage(1);
      setRowTotal(created.total_rows);
      setStep(2);
      setFile(null);
      toast(`Uploaded ${created.original_filename}. Review the column mapping before validating.`);
      await loadHistory();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const validate = async () => {
    if (!run || busy) return;
    setBusy(true);
    setError(null);
    try {
      const validated = await adminApi.validateCompanyImport(run.id, mapping);
      setRun(validated);
      setAcknowledgeUnmapped(false);
      setIncludePossibleRows([]);
      setStep(3);
      await loadRows(run.id, 1);
      await loadHistory();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const execute = async () => {
    if (!run || busy || executing) return;
    setBusy(true);
    setExecuting(true);
    setError(null);
    setRun((current) => current ? { ...current, status: "processing" } : current);
    try {
      const result = await adminApi.executeCompanyImport(run.id, {
        acknowledge_unmapped: acknowledgeUnmapped,
        include_possible_duplicate_rows: includePossibleRows,
      });
      setRun(result);
      setStep(5);
      await loadRows(run.id, 1);
      await loadHistory();
      toast(`Import finished: ${result.created_count} companies created.`);
    } catch (reason) {
      setError(errorMessage(reason));
      const updated = await adminApi.importRun(run.id).catch(() => null);
      if (updated) setRun(updated);
      await loadHistory();
    } finally {
      setBusy(false);
      setExecuting(false);
    }
  };

  const openHistoryItem = async (item: ImportHistoryItem) => {
    setBusy(true);
    setError(null);
    try {
      const saved = await adminApi.importRun(item.id);
      setRun(saved);
      setMapping(saved.mapping ?? {});
      setFile(null);
      setIncludePossibleRows([]);
      setStep(saved.status === "uploaded" ? 2 : saved.status === "validated" ? 3 : 5);
      await loadRows(saved.id, 1);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const discardStagedImport = async () => {
    if (!run || !["uploaded", "validated"].includes(run.status)) return;
    if (!window.confirm(`Discard the staged import for “${run.original_filename}”? No company records have been created.`)) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.deleteCompanyImport(run.id);
      setRun(null);
      setRows([]);
      setMapping({});
      setStep(1);
      setFile(null);
      await loadHistory();
      toast("Staged import discarded.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const replaceStagedImport = async () => {
    if (!run) {
      fileInput.current?.click();
      return;
    }
    const staged = run;
    if (!window.confirm(`Replace the staged import for “${staged.original_filename}”? No company records have been created.`)) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.deleteCompanyImport(staged.id);
      setRun(null);
      setRows([]);
      setMapping({});
      setStep(1);
      setFile(null);
      await loadHistory();
      if (fileInput.current) fileInput.current.value = "";
      fileInput.current?.click();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplateOrReport = async (type: "basic" | "complete" | "errors.csv" | "summary.csv", importId?: string) => {
    setError(null);
    try {
      const result = type === "basic" || type === "complete"
        ? await adminApi.importTemplate(type)
        : await adminApi.downloadImportReport(importId!, type);
      saveDownload(result.blob, result.filename);
    } catch (reason) {
      setError(errorMessage(reason));
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    acceptFile(event.dataTransfer.files[0]);
  };

  const togglePossibleRow = (rowNumber: number) => {
    setIncludePossibleRows((selected) => selected.includes(rowNumber)
      ? selected.filter((item) => item !== rowNumber)
      : [...selected, rowNumber]);
  };

  const changeRowPage = async (pageNumber: number) => {
    if (!run) return;
    setBusy(true);
    try {
      await loadRows(run.id, pageNumber);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const displayRows = rows;
  const totalRowPages = Math.max(1, Math.ceil(rowTotal / 10));

  return (
    <div className="import-center">
      <PageHeading title="Import Companies">
        Upload a prepared company dataset, map its columns, review validation and duplicate results, then explicitly confirm new records.
      </PageHeading>

      <section className="card import-template-card" aria-label="Import templates">
        <div>
          <p className="eyebrow">Start with a template</p>
          <p className="muted">Templates contain clearly marked example content. Replace or delete the example row before importing.</p>
        </div>
        <div className="button-row">
          <button type="button" className="button button-secondary" onClick={() => void downloadTemplateOrReport("basic")}>
            <FileSpreadsheet size={16} /> Basic CSV template
          </button>
          <button type="button" className="button button-secondary" onClick={() => void downloadTemplateOrReport("complete")}>
            <FileJson size={16} /> Complete JSON template
          </button>
        </div>
      </section>

      <section className="card import-wizard" aria-label="Company import workflow">
        <ol className="import-stepper" aria-label="Import steps">
          {steps.map((label, index) => {
            const number = (index + 1) as ImportStep;
            return (
              <li key={label} className={number === step ? "active" : number < step ? "complete" : ""}>
                <span aria-hidden="true">{number < step ? <Check size={14} /> : number}</span>
                <strong aria-current={number === step ? "step" : undefined}>{label}</strong>
              </li>
            );
          })}
        </ol>

        {error && <Notice tone="error">{error}</Notice>}

        {step === 1 && (
          <div className="import-stage">
            <h2>Upload a company data file</h2>
            <p className="muted">CSV, Excel (.xlsx), or JSON · UTF-8 · up to 5 MB and 500 company rows.</p>
            <div
              className={`import-dropzone ${dragging ? "dragging" : ""}`}
              onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <Upload size={27} aria-hidden="true" />
              <strong>Drag and drop your file here</strong>
              <span>or choose a file from your device</span>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.xlsx,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                aria-label="Choose company import file"
                onChange={(event) => acceptFile(event.target.files?.[0])}
              />
              <button type="button" className="button button-secondary" onClick={() => fileInput.current?.click()}>Browse files</button>
            </div>
            {file && (
              <div className="import-selected-file">
                <FileText size={18} />
                <span><strong>{file.name}</strong><small>{formatBytes(file.size)} · {file.name.split(".").pop()?.toUpperCase()} detected from filename</small></span>
                <button type="button" className="icon-button" aria-label="Remove selected file" onClick={() => setFile(null)}>×</button>
              </div>
            )}
            <div className="import-stage-actions">
              <button type="button" className="button button-primary" disabled={!file || busy} onClick={() => void upload()}>
                {busy ? <><LoaderCircle className="spin" size={16} /> Uploading and parsing…</> : <><Upload size={16} /> Upload and continue</>}
              </button>
            </div>
          </div>
        )}

        {step === 2 && run && (
          <div className="import-stage">
            <div className="import-stage-title">
              <div><h2>Map your columns</h2><p className="muted">Choose which Project Atlas field receives each source column. Unmapped data is surfaced and requires acknowledgment before import.</p></div>
              <button type="button" className="button button-secondary" onClick={() => void replaceStagedImport()} disabled={busy}>
                <RotateCcw size={15} /> Replace file
              </button>
            </div>
            <div className="import-file-summary">
              <FileText size={18} /><strong>{run.original_filename}</strong><span>{run.file_format.toUpperCase()}</span><span>{run.total_rows} rows</span>
            </div>
            <div className="import-mapping-list">
              {run.headers.map((header) => {
                const current = mapping[header] ?? "";
                return (
                  <label className="import-mapping-row" key={header}>
                    <span><strong>{header}</strong><small>Source column</small></span>
                    <ArrowRight size={16} aria-hidden="true" />
                    <span>
                      <select
                        aria-label={`Map ${header} to Project Atlas field`}
                        value={current}
                        onChange={(event) => setMapping((previous) => ({ ...previous, [header]: event.target.value }))}
                      >
                        <option value="">Do not import</option>
                        {targets.map((target) => {
                          const usedElsewhere = Object.entries(mapping).some(([column, value]) => column !== header && value === target.key);
                          return <option key={target.key} value={target.key} disabled={usedElsewhere}>{target.label}{target.required ? " (required)" : ""}</option>;
                        })}
                      </select>
                      {current === "display_name" && <small className="import-required-label">Required</small>}
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="import-preview">
              <div className="import-subheading"><div><h3>Data preview</h3><p className="muted">First {Math.min(rows.length, 10)} rows from the uploaded file</p></div></div>
              <ImportRowsTable rows={rows.slice(0, 10)} preview />
            </div>
            <div className="import-stage-actions">
              <button type="button" className="button button-secondary" disabled={busy} onClick={() => void discardStagedImport()}>Discard staged file</button>
              <button type="button" className="button button-primary" disabled={busy} onClick={() => void validate()}>
                {busy ? <><LoaderCircle className="spin" size={16} /> Validating…</> : <>Validate data <ArrowRight size={16} /></>}
              </button>
            </div>
          </div>
        )}

        {step === 3 && run && (
          <div className="import-stage">
            <h2>Validation results</h2>
            <p className="muted">Every row was checked against company creation rules, taxonomy, source structure, and current company identities.</p>
            <div className="import-count-grid">
              <ImportMetric label="Total rows" value={run.total_rows} />
              <ImportMetric label="Valid new rows" value={run.valid_rows} tone="success" />
              <ImportMetric label="Validation failures" value={run.invalid_rows} tone={run.invalid_rows ? "error" : "neutral"} />
              <ImportMetric label="Confirmed duplicates" value={run.duplicate_rows} tone={run.duplicate_rows ? "warning" : "neutral"} />
              <ImportMetric label="Possible duplicates" value={run.possible_duplicate_rows} tone={run.possible_duplicate_rows ? "warning" : "neutral"} />
            </div>
            {run.unmapped_columns.length > 0 && (
              <Notice tone="warning">
                Unmapped columns contain data: {run.unmapped_columns.join(", ")}. These values will not be imported unless you go back and map them. You must acknowledge any remaining unmapped data before confirming.
              </Notice>
            )}
            {run.valid_rows === 0 && run.possible_duplicate_rows === 0 && (
              <Notice tone="warning">No new valid companies are ready to create. You may still continue to record the validation and skip duplicate rows.</Notice>
            )}
            <div className="import-preview">
              <div className="import-subheading"><div><h3>Row-by-row validation</h3><p className="muted">Rows {Math.min((rowPage - 1) * 10 + 1, rowTotal)}–{Math.min(rowPage * 10, rowTotal)} of {rowTotal}</p></div></div>
              <ImportRowsTable rows={displayRows} />
              <ImportPagination page={rowPage} totalPages={totalRowPages} onPage={(value) => void changeRowPage(value)} disabled={busy} />
            </div>
            <div className="import-stage-actions">
              <button type="button" className="button button-secondary" onClick={() => setStep(2)}><ArrowLeft size={16} /> Edit mapping</button>
              <button type="button" className="button button-primary" onClick={() => setStep(4)}>Review confirmation <ArrowRight size={16} /></button>
            </div>
          </div>
        )}

        {step === 4 && run && (
          <div className="import-stage">
            <h2>Confirm company import</h2>
            <p className="muted">This creates new company records only. Existing records are never overwritten or merged.</p>
            <div className="import-count-grid">
              <ImportMetric label="New companies to create" value={run.valid_rows + includePossibleRows.length} tone="success" />
              <ImportMetric label="Confirmed duplicates to skip" value={run.duplicate_rows} tone={run.duplicate_rows ? "warning" : "neutral"} />
              <ImportMetric label="Possible duplicates to skip" value={Math.max(0, run.possible_duplicate_rows - includePossibleRows.length)} tone={run.possible_duplicate_rows ? "warning" : "neutral"} />
              <ImportMetric label="Invalid rows to skip" value={run.invalid_rows} tone={run.invalid_rows ? "error" : "neutral"} />
            </div>
            {run.possible_duplicate_rows > 0 && (
              <section className="import-review-duplicates" aria-label="Possible duplicate review">
                <h3>Possible duplicates — review before importing</h3>
                <p className="muted">Rows are skipped by default. Select a row only when you have reviewed and confirmed it is a distinct company.</p>
                <ImportRowsTable
                  rows={rows.filter((row) => row.status === "possible_duplicate")}
                  selectable
                  selectedRows={includePossibleRows}
                  onToggleRow={togglePossibleRow}
                />
                {rowTotal > 10 && <ImportPagination page={rowPage} totalPages={totalRowPages} onPage={(value) => void changeRowPage(value)} disabled={busy} />}
              </section>
            )}
            {run.unmapped_columns.length > 0 && (
              <label className="import-acknowledge">
                <input type="checkbox" checked={acknowledgeUnmapped} onChange={(event) => setAcknowledgeUnmapped(event.target.checked)} />
                <span>I reviewed the unmapped columns ({run.unmapped_columns.join(", ")}) and understand they will not be imported.</span>
              </label>
            )}
            <Notice tone="info">Importing preserves source-provided verification data only when it passes the same source-backed checks as manual company creation. Otherwise new companies remain unverified.</Notice>
            <div className="import-stage-actions">
              <button type="button" className="button button-secondary" onClick={() => setStep(3)}><ArrowLeft size={16} /> Back to validation</button>
              <button
                type="button"
                className="button button-primary"
                disabled={busy || (run.unmapped_columns.length > 0 && !acknowledgeUnmapped)}
                onClick={() => void execute()}
              >
                {busy ? <><LoaderCircle className="spin" size={16} /> Importing…</> : <><Check size={16} /> Confirm and import</>}
              </button>
            </div>
          </div>
        )}

        {(step === 5 || executing) && run && (
          <div className="import-stage">
            <h2>{executing || run.status === "processing" ? "Import in progress" : "Import results"}</h2>
            <p className="muted">{run.original_filename} · {statusLabels[run.status] ?? run.status}</p>
            {executing || run.status === "processing" ? (
              <div className="import-progress" role="status" aria-live="polite">
                <LoaderCircle className="spin" size={22} />
                <span>Created {run.progress?.created ?? run.created_count} of {run.total_rows} rows. This page will refresh progress automatically.</span>
              </div>
            ) : (
              <>
                <div className="import-count-grid">
                  <ImportMetric label="Total processed" value={run.total_rows} />
                  <ImportMetric label="Successfully created" value={run.created_count} tone="success" />
                  <ImportMetric label="Skipped duplicates" value={run.skipped_count} tone={run.skipped_count ? "warning" : "neutral"} />
                  <ImportMetric label="Validation failures" value={run.invalid_rows} tone={run.invalid_rows ? "error" : "neutral"} />
                  <ImportMetric label="Database failures" value={run.failed_count} tone={run.failed_count ? "error" : "neutral"} />
                  <ImportMetric label="Duration" value={run.duration_ms === null ? "—" : `${(run.duration_ms / 1000).toFixed(1)}s`} />
                </div>
                <Notice tone={run.failed_count || run.invalid_rows ? "warning" : "success"}>
                  {run.created_count} companies created; {run.skipped_count} duplicates skipped; {run.invalid_rows + run.failed_count} rows require attention.
                </Notice>
                <div className="button-row import-report-actions">
                  <button type="button" className="button button-secondary" onClick={() => void downloadTemplateOrReport("errors.csv", run.id)}><Download size={15} /> Download failed rows and validation report</button>
                  <button type="button" className="button button-secondary" onClick={() => void downloadTemplateOrReport("summary.csv", run.id)}><Download size={15} /> Download summary</button>
                </div>
                <div className="import-preview">
                  <div className="import-subheading"><div><h3>Final row results</h3><p className="muted">Rows {Math.min((rowPage - 1) * 10 + 1, rowTotal)}–{Math.min(rowPage * 10, rowTotal)} of {rowTotal}</p></div></div>
                  <ImportRowsTable rows={displayRows} />
                  <ImportPagination page={rowPage} totalPages={totalRowPages} onPage={(value) => void changeRowPage(value)} disabled={busy} />
                </div>
              </>
            )}
            <div className="import-stage-actions">
              <button type="button" className="button button-secondary" disabled={busy || executing} onClick={() => { setRun(null); setRows([]); setMapping({}); setStep(1); }}>
                <Upload size={16} /> Start another import
              </button>
              <button type="button" className="button button-secondary" onClick={() => void loadHistory()}><RotateCcw size={15} /> Refresh history</button>
            </div>
          </div>
        )}
      </section>

      <section className="card import-history" aria-labelledby="import-history-title">
        <div className="import-history-heading">
          <div><p className="eyebrow">Import records</p><h2 id="import-history-title">Import history</h2></div>
          <button type="button" className="button button-secondary" onClick={() => void loadHistory()} disabled={historyLoading}><RotateCcw size={15} /> Refresh</button>
        </div>
        {historyError && <Notice tone="error">{historyError}</Notice>}
        {historyLoading ? <LoadingState label="Loading import history" /> : historyError ? null : history.length === 0 ? (
          <EmptyState title="No import history yet">Uploaded files and their results will appear here. Staged data is retained for up to 30 days.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="import-history-table">
              <thead><tr><th>File</th><th>Imported by</th><th>Date</th><th>Status</th><th>Rows</th><th>Created</th><th>Actions</th></tr></thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.original_filename}</strong><small>{item.file_format.toUpperCase()}</small></td>
                    <td>{item.administrator_name}</td>
                    <td>{formatDate(item.created_at)}</td>
                    <td><span className={`import-status import-status-${item.status}`}>{statusLabels[item.status] ?? item.status}</span></td>
                    <td>{item.total_rows}</td>
                    <td>{item.created_count}</td>
                    <td><button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => void openHistoryItem(item)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!historyLoading && historyTotal > 25 && (
          <ImportPagination
            page={historyPage}
            totalPages={Math.ceil(historyTotal / 25)}
            onPage={(value) => void loadHistory(value)}
            disabled={historyLoading}
          />
        )}
      </section>
    </div>
  );
}

function ImportMetric({ label, value, tone = "neutral" }: { label: string; value: number | string; tone?: "neutral" | "success" | "warning" | "error" }) {
  return <div className={`import-metric import-metric-${tone}`}><span>{label}</span><strong>{value}</strong></div>;
}

function ImportRowsTable({
  rows,
  preview = false,
  selectable = false,
  selectedRows = [],
  onToggleRow,
}: {
  rows: CompanyImportRow[];
  preview?: boolean;
  selectable?: boolean;
  selectedRows?: number[];
  onToggleRow?: (rowNumber: number) => void;
}) {
  if (!rows.length) return <p className="import-empty-rows">No rows to display on this page.</p>;
  return (
    <div className="table-scroll">
      <table className="import-preview-table">
        <thead><tr>
          <th>Row</th><th>Company name</th><th>Website</th><th>Industry / subcategory</th><th>Country</th>
          {!preview && <th>Status and details</th>}
          {selectable && <th>Import decision</th>}
        </tr></thead>
        <tbody>
          {rows.map((row) => {
            const previewData = mappedPreview(row);
            return (
              <tr key={row.row_number}>
                <td>{row.row_number}</td>
                <td>{recordValue(previewData.name)}</td>
                <td>{recordValue(previewData.website)}</td>
                <td>{[previewData.industry, previewData.subcategory].filter(Boolean).map(recordValue).join(" / ") || "—"}</td>
                <td>{recordValue(previewData.country)}</td>
                {!preview && (
                  <td>
                    <span className={`import-status import-status-${row.status}`}>{statusLabels[row.status] ?? row.status}</span>
                    {row.issues?.length > 0 && <ul className="import-row-issues">{row.issues.map((issue, index) => <li key={`${issue.path}-${index}`}><strong>{issue.path}:</strong> {issue.message}</li>)}</ul>}
                    {row.outcome_message && <small className="import-outcome">{row.outcome_message}</small>}
                  </td>
                )}
                {selectable && (
                  <td>
                    {row.status === "possible_duplicate" ? (
                      <label className="import-row-choice">
                        <input type="checkbox" checked={selectedRows.includes(row.row_number)} onChange={() => onToggleRow?.(row.row_number)} />
                        Import as new
                      </label>
                    ) : <span className="muted">Not selectable</span>}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ImportPagination({ page, totalPages, onPage, disabled }: { page: number; totalPages: number; onPage: (page: number) => void; disabled?: boolean }) {
  if (totalPages <= 1) return null;
  return (
    <nav className="import-pagination" aria-label="Import preview pages">
      <button type="button" className="button button-secondary button-small" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}><ArrowLeft size={14} /> Previous</button>
      <span>Page {page} of {totalPages}</span>
      <button type="button" className="button button-secondary button-small" disabled={disabled || page >= totalPages} onClick={() => onPage(page + 1)}>Next <ArrowRight size={14} /></button>
    </nav>
  );
}
