import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { adminApi, type ChildResource } from "../../api/atlas";
import { errorMessage } from "../../api/client";
import { ConfirmDialog } from "../../components/Dialog";
import { RecordForm } from "../../components/RecordForm";
import type { FieldDef, FormErrors, FormValues, Payload } from "../../lib/forms";

interface ChildRecordsProps<T extends { id: string }> {
  companyId: string;
  resource: ChildResource;
  /** Singular noun, lower case: "location". */
  noun: string;
  items: T[];
  fields: (creating: boolean) => FieldDef[];
  toInitial?: (item: T) => Payload;
  validate?: (values: FormValues) => FormErrors;
  /** Number of field-evidence rows that cite the record. The API refuses to delete cited records. */
  evidenceCount: (item: T) => number;
  nameOf: (item: T) => string;
  children: (item: T) => ReactNode;
  onSaved: (message: string) => Promise<void>;
}

/** List with add, edit and delete for locations, offerings and contacts. */
export function ChildRecords<T extends { id: string }>({ companyId, resource, noun, items, fields, toInitial, validate, evidenceCount, nameOf, children, onSaved }: ChildRecordsProps<T>) {
  const [editing, setEditing] = useState<string | null>(null); // a record id, or "new"
  const [deleting, setDeleting] = useState<T | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);

  const remove = async (item: T) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setDeleteError(null);
    try {
      await adminApi.deleteChild(companyId, resource, item.id);
      await onSaved(`${Noun} deleted`);
      setDeleting(null);
    } catch (error) {
      setDeleteError(errorMessage(error));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      {items.length === 0 && <p>No {noun}s are recorded.</p>}
      <ul className="record-list">
        {items.map((item) => {
          const cited = evidenceCount(item);
          if (editing === item.id) {
            return (
              <li key={item.id} className="record-editing">
                <RecordForm
                  fields={fields(false)}
                  initial={toInitial ? toInitial(item) : (item as unknown as Payload)}
                  mode="edit"
                  submitLabel="Save changes"
                  validate={validate}
                  confirm={{ title: `Save changes to this ${noun}?`, body: () => cited > 0 && <EvidenceWarning /> }}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (payload) => {
                    await adminApi.updateChild(companyId, resource, item.id, payload);
                    await onSaved(`${Noun} updated`);
                    setEditing(null);
                  }}
                />
              </li>
            );
          }
          return (
            <li key={item.id}>
              <div>{children(item)}{cited > 0 && <small>Cited by evidence, so it cannot be deleted</small>}</div>
              <div className="button-row">
                <button type="button" className="button button-secondary" aria-label={`Edit ${nameOf(item)}`} onClick={() => setEditing(item.id)}><Pencil size={14} aria-hidden="true" /> Edit</button>
                {cited === 0 && <button type="button" className="button button-secondary" aria-label={`Delete ${nameOf(item)}`} onClick={() => { setDeleteError(null); setDeleting(item); }}><Trash2 size={14} aria-hidden="true" /> Delete</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {editing === "new" ? (
        <div className="record-editing">
          <h3>New {noun}</h3>
          <RecordForm
            fields={fields(true)}
            mode="create"
            submitLabel={`Add ${noun}`}
            validate={validate}
            onCancel={() => setEditing(null)}
            onSubmit={async (payload) => {
              await adminApi.createChild(companyId, resource, payload);
              await onSaved(`${Noun} added`);
              setEditing(null);
            }}
          />
        </div>
      ) : (
        <button type="button" className="button button-primary" onClick={() => setEditing("new")}><Plus size={16} aria-hidden="true" /> Add {noun}</button>
      )}
      {deleting && (
        <ConfirmDialog title={`Delete this ${noun}?`} confirmLabel={`Delete ${noun}`} danger busy={busy} error={deleteError} onCancel={() => setDeleting(null)} onConfirm={() => void remove(deleting)}>
          <p><strong>{nameOf(deleting)}</strong> will be removed permanently.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

export const EvidenceWarning = () => (
  <p>Existing evidence keeps the old value. Review it under Field evidence after saving.</p>
);
