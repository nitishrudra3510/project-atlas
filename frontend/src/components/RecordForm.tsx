import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, errorMessage } from "../api/client";
import { countryName, isCountryCode } from "../lib/format";
import {
  buildPayload, displayValue, toFormValues, validateFields,
  type FieldDef, type FormErrors, type FormMode, type FormValue, type FormValues, type Payload,
} from "../lib/forms";
import { ConfirmDialog } from "./Dialog";

interface RecordFormProps {
  fields: FieldDef[];
  /** Current values by field name. The form starts again when they change. */
  initial?: Payload;
  mode: FormMode;
  submitLabel: string;
  /** Rules that involve more than one field. */
  validate?: (values: FormValues) => FormErrors;
  /** Asks before submitting. In edit mode the dialog also lists every change. */
  confirm?: { title: string; body?: (payload: Payload) => ReactNode };
  /** Saves the payload. A rejection is shown in the form, next to the fields it concerns. */
  onSubmit: (payload: Payload) => Promise<void>;
  onCancel?: () => void;
}

export function RecordForm(props: RecordFormProps) {
  return <FormBody key={JSON.stringify(props.initial ?? null)} {...props} />;
}

function FormBody({ fields, initial: source = {}, mode, submitLabel, validate, confirm, onSubmit, onCancel }: RecordFormProps) {
  const [initial] = useState(() => toFormValues(fields, source));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<Payload | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false); // State updates are asynchronous; the ref also stops a second click in the same tick.
  const formId = useId();
  const inputId = (name: string) => `${formId}-${name}`;

  const set = (name: string, value: FormValue) => {
    setValues((previous) => ({ ...previous, [name]: value }));
    setErrors(({ [name]: _removed, ...rest }) => rest);
  };

  const showErrors = (next: FormErrors) => {
    setErrors(next);
    const first = fields.find((field) => next[field.name]);
    if (first) document.getElementById(inputId(first.name))?.focus();
  };

  const send = async (payload: Payload) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await onSubmit(payload);
      setPending(null);
    } catch (error) {
      setPending(null);
      // Attach the API's messages to their fields; everything else is listed above the form.
      const fieldErrors: FormErrors = {};
      const other: string[] = [];
      for (const detail of error instanceof ApiError ? error.details : []) {
        const name = detail.path.split(".").pop()!;
        if (fields.some((field) => field.name === name)) fieldErrors[name] ??= detail.message;
        else other.push(detail.path ? `${detail.path}: ${detail.message}` : detail.message);
      }
      setProblem([errorMessage(error), ...other].join(" — "));
      showErrors(fieldErrors);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (submitting.current) return;
    setProblem(null);
    const found = { ...validate?.(values), ...validateFields(fields, values) };
    showErrors(found);
    if (Object.keys(found).length) return;
    const payload = buildPayload(fields, values, initial, mode);
    if (mode === "edit" && Object.keys(payload).length === 0) {
      setProblem("There are no changes to save.");
      return;
    }
    if (confirm) setPending(payload);
    else void send(payload);
  };

  return (
    <form className="record-form" onSubmit={submit} noValidate>
      {problem && <div className="notice notice-error" role="alert">{problem}</div>}
      <div className="form-grid">
        {fields.map((field) => (
          <FormField
            key={field.name}
            id={inputId(field.name)}
            field={field}
            value={values[field.name]!}
            error={errors[field.name]}
            disabled={busy}
            onChange={(value) => set(field.name, value)}
          />
        ))}
      </div>
      <div className="button-row">
        <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Saving…" : submitLabel}</button>
        {onCancel && <button type="button" className="button button-secondary" disabled={busy} onClick={onCancel}>Cancel</button>}
      </div>
      {pending && confirm && (
        <ConfirmDialog title={confirm.title} confirmLabel={submitLabel} busy={busy} onCancel={() => setPending(null)} onConfirm={() => void send(pending)}>
          {confirm.body?.(pending)}
          {mode === "edit" && (
            <ul className="change-list">
              {fields.filter((field) => field.name in pending).map((field) => (
                <li key={field.name}>
                  <strong>{field.label}</strong>
                  <span><del>{displayValue(field, initial[field.name]!)}</del> <ins>{displayValue(field, values[field.name]!)}</ins></span>
                </li>
              ))}
            </ul>
          )}
        </ConfirmDialog>
      )}
    </form>
  );
}

interface FormFieldProps {
  id: string;
  field: FieldDef;
  value: FormValue;
  error?: string;
  disabled: boolean;
  onChange: (value: FormValue) => void;
}

function FormField({ id, field, value, error, disabled, onChange }: FormFieldProps) {
  const describedBy = [error && `${id}-error`, field.help && `${id}-help`].filter(Boolean).join(" ") || undefined;
  const help = field.help && <small id={`${id}-help`}>{field.help}</small>;
  const message = error && <span className="field-error" id={`${id}-error`}>{error}</span>;

  if (field.type === "checkbox") {
    return (
      <div className="field field-wide">
        <label className="check"><input id={id} name={field.name} type="checkbox" checked={value === true} disabled={disabled} aria-describedby={describedBy} onChange={(event) => onChange(event.target.checked)} /> {field.label}</label>
        {help}{message}
      </div>
    );
  }
  if (field.type === "checkboxes") {
    const selected = value as string[];
    return (
      <fieldset className="field field-wide" aria-describedby={describedBy}>
        <legend>{field.label}</legend>
        <div className="check-grid">
          {field.options?.map((option, index) => (
            <label className="check" key={option.value}>
              <input
                id={index === 0 ? id : undefined}
                name={field.name}
                type="checkbox"
                disabled={disabled}
                checked={selected.includes(option.value)}
                // Kept in vocabulary order so that selecting and unselecting is not a change.
                onChange={(event) => onChange(field.options!.map((item) => item.value).filter((item) => (item === option.value ? event.target.checked : selected.includes(item))))}
              />
              {option.label}
            </label>
          ))}
        </div>
        {help}{message}
      </fieldset>
    );
  }

  const common = {
    id,
    name: field.name,
    disabled,
    required: field.required,
    value: value as string,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return (
    <div className={`field ${field.wide || field.type === "textarea" ? "field-wide" : ""}`}>
      <label htmlFor={id}>{field.label}{field.required && <span className="required"> (required)</span>}</label>
      {field.type === "textarea"
        ? <textarea {...common} rows={3} maxLength={field.maxLength} placeholder={field.placeholder} />
        : field.type === "select"
          ? <select {...common}><SelectOptions options={field.options ?? []} placeholder={field.required ? "Choose…" : "None"} /></select>
          : (
            <input
              {...common}
              type={field.type === "country" ? "text" : field.type}
              maxLength={field.type === "country" ? 2 : field.maxLength}
              placeholder={field.placeholder}
              autoComplete="off"
            />
          )}
      {field.type === "country" && isCountryCode(code) && <small>{countryName(code)}</small>}
      {help}{message}
    </div>
  );
}

function SelectOptions({ options, placeholder }: { options: NonNullable<FieldDef["options"]>; placeholder: string }) {
  const groups = [...new Set(options.map((option) => option.group))];
  return (
    <>
      <option value="">{placeholder}</option>
      {groups.map((group) => {
        const items = options.filter((option) => option.group === group).map((option) => <option key={option.value} value={option.value}>{option.label}</option>);
        return group ? <optgroup key={group} label={group}>{items}</optgroup> : items;
      })}
    </>
  );
}
