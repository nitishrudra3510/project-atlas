import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { adminApi } from "../../api/atlas";
import { ApiError, errorMessage } from "../../api/client";
import type { CompanyProfile, Industry } from "../../api/types";
import { ConfirmDialog } from "../../components/Dialog";
import { Notice } from "../../components/ui";
import { classificationOptions, industryOf, sourceOptions } from "./fields";

interface Row { key: number; subcategoryId: string; primary: boolean; sourceId: string }

interface Props { company: CompanyProfile; industries: Industry[]; onSaved: (message: string) => Promise<void> }

export function ClassificationEditor(props: Props) {
  return <Editor key={JSON.stringify(props.company.classifications)} {...props} />;
}

function Editor({ company, industries, onSaved }: Props) {
  const [rows, setRows] = useState<Row[]>(() => company.classifications.map((item, key) => ({ key, subcategoryId: item.subcategory.id, primary: item.role === "primary", sourceId: item.evidence_source_id ?? "" })));
  const [initial] = useState(() => JSON.stringify(rows));
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const nextKey = useRef(rows.length);
  const options = classificationOptions(industries);
  const groups = industries.map((industry) => ({ name: industry.name, items: options.filter((option) => option.group === industry.name) }));
  const sources = sourceOptions(company);
  const label = (id: string) => `${industryOf(industries, id)?.name ?? ""} / ${options.find((option) => option.value === id)?.label ?? ""}`;
  const edit = (key: number, change: Partial<Row>) => setRows(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const check = () => {
    const ids = rows.map((row) => row.subcategoryId);
    if (!rows.length) return "Add at least one classification.";
    if (ids.some((id) => !id)) return "Choose a subcategory for every row.";
    if (new Set(ids).size !== ids.length) return "Each subcategory can be used only once.";
    if (rows.filter((row) => row.primary).length !== 1) return "Mark exactly one classification as primary.";
    if (JSON.stringify(rows) === initial) return "There are no changes to save.";
    return null;
  };

  const save = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await adminApi.replaceClassifications(company.id, rows.map((row) => ({
        industry_id: industryOf(industries, row.subcategoryId)!.id,
        subcategory_id: row.subcategoryId,
        role: row.primary ? "primary" : "secondary",
        ...(row.sourceId ? { evidence_source_id: row.sourceId } : {}),
      })));
      await onSaved("Classification updated");
    } catch (error) {
      setProblem([errorMessage(error), ...(error instanceof ApiError ? error.details.map((detail) => detail.message) : [])].join(" — "));
    } finally {
      submitting.current = false;
      setBusy(false);
      setConfirming(false);
    }
  };

  const removed = company.classifications.filter((item) => !rows.some((row) => row.subcategoryId === item.subcategory.id));
  return (
    <div className="record-form">
      {problem && <Notice tone="error">{problem}</Notice>}
      <ul className="record-list">
        {rows.map((row, index) => (
          <li key={row.key} className="classification-row">
            <div className="field">
              <label htmlFor={`class-${row.key}`}>Industry and subcategory</label>
              <select id={`class-${row.key}`} value={row.subcategoryId} disabled={busy} onChange={(event) => edit(row.key, { subcategoryId: event.target.value, sourceId: "" })}>
                <option value="">Choose…</option>
                {groups.map((group) => <optgroup key={group.name} label={group.name}>{group.items.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</optgroup>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`class-source-${row.key}`}>Evidence source</label>
              <select id={`class-source-${row.key}`} value={row.sourceId} disabled={busy} onChange={(event) => edit(row.key, { sourceId: event.target.value })}>
                {/* The API keeps a recorded source when none is sent, so an existing one can be changed but not removed. */}
                {(!row.sourceId || !company.classifications.some((item) => item.subcategory.id === row.subcategoryId && item.evidence_source_id)) && <option value="">None</option>}
                {sources.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}
              </select>
            </div>
            <label className="check"><input type="radio" name="primary-classification" checked={row.primary} disabled={busy} onChange={() => setRows(rows.map((item) => ({ ...item, primary: item.key === row.key })))} /> Primary</label>
            <button type="button" className="icon-button" aria-label={`Remove classification ${index + 1}`} disabled={busy} onClick={() => setRows(rows.filter((item) => item.key !== row.key))}><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
      <div className="button-row">
        <button type="button" className="button button-primary" disabled={busy} onClick={() => { const found = check(); setProblem(found); if (!found) setConfirming(true); }}>Save classification</button>
        <button type="button" className="button button-secondary" disabled={busy || rows.length >= 20} onClick={() => setRows([...rows, { key: nextKey.current++, subcategoryId: "", primary: rows.length === 0, sourceId: "" }])}><Plus size={15} aria-hidden="true" /> Add row</button>
      </div>
      {confirming && (
        <ConfirmDialog title="Replace the classification?" confirmLabel="Save classification" busy={busy} onCancel={() => setConfirming(false)} onConfirm={() => void save()}>
          <ul className="change-list">
            {rows.map((row) => <li key={row.key}><strong>{row.primary ? "Primary" : "Secondary"}</strong><span>{label(row.subcategoryId)}</span></li>)}
            {removed.map((item) => <li key={item.subcategory.id}><strong>Removed</strong><del>{item.industry.name} / {item.subcategory.name}</del></li>)}
          </ul>
        </ConfirmDialog>
      )}
    </div>
  );
}
