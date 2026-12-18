import { isCountryCode, safeUrl } from "./format";

export interface FieldOption {
  value: string;
  label: string;
  group?: string;
}

export interface FieldDef {
  name: string;
  label: string;
  type: "text" | "textarea" | "url" | "email" | "number" | "date" | "country" | "select" | "checkbox" | "checkboxes";
  required?: boolean;
  options?: FieldOption[];
  maxLength?: number;
  min?: number;
  max?: number;
  help?: string;
  placeholder?: string;
  /** Spans the full form width. */
  wide?: boolean;
  validate?: (value: string) => string | null;
}

export type FormValue = string | boolean | string[];
export type FormValues = Record<string, FormValue>;
export type FormErrors = Record<string, string>;
export type Payload = Record<string, unknown>;

export function toFormValues(fields: FieldDef[], source: Payload): FormValues {
  return Object.fromEntries(
    fields.map((field) => {
      const value = source[field.name];
      if (field.type === "checkbox") return [field.name, value === true];
      if (field.type === "checkboxes") return [field.name, Array.isArray(value) ? value.map(String) : []];
      return [field.name, value === null || value === undefined ? "" : String(value)];
    }),
  );
}

/** Converts a form value to its JSON form: blank text is null, numbers are numbers. */
export function toPayloadValue(field: FieldDef, value: FormValue): unknown {
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (text === "") return null;
  if (field.type === "number") return Number(text);
  return field.type === "country" ? text.toUpperCase() : text;
}

/** Mirrors the API's rules so that most mistakes are explained before a request is sent. */
export function validateFields(fields: FieldDef[], values: FormValues): FormErrors {
  const errors: FormErrors = {};
  for (const field of fields) {
    const value = values[field.name];
    if (typeof value !== "string") continue;
    const text = value.trim();
    if (!text) {
      if (field.required) errors[field.name] = field.type === "select" ? `Choose an option for ${field.label.toLowerCase()}` : `${field.label} is required`;
      continue;
    }
    const number = Number(text);
    if (field.maxLength && text.length > field.maxLength) errors[field.name] = `Use at most ${field.maxLength} characters`;
    else if (field.type === "url" && !safeUrl(text)) errors[field.name] = "Enter a full address that starts with https:// or http://";
    else if (field.type === "country" && !isCountryCode(text.toUpperCase())) errors[field.name] = "Enter a two-letter country code, for example GB";
    else if (field.type === "number" && !Number.isInteger(number)) errors[field.name] = "Enter a whole number";
    else if (field.type === "number" && ((field.min !== undefined && number < field.min) || (field.max !== undefined && number > field.max))) {
      errors[field.name] = `Enter a number from ${field.min} to ${field.max}`;
    } else {
      const message = field.validate?.(text);
      if (message) errors[field.name] = message;
    }
  }
  return errors;
}

/**
 * - `create`: every filled-in value; blanks are left out.
 * - `edit`: only what changed, with null for a cleared value.
 * - `replace`: every value, including blanks as null.
 */
export type FormMode = "create" | "edit" | "replace";

export function buildPayload(fields: FieldDef[], values: FormValues, initial: FormValues, mode: FormMode): Payload {
  const payload: Payload = {};
  for (const field of fields) {
    const value = toPayloadValue(field, values[field.name]!);
    if (mode === "edit" && JSON.stringify(value) === JSON.stringify(toPayloadValue(field, initial[field.name]!))) continue;
    if (mode === "create" && (value === null || value === false || (Array.isArray(value) && value.length === 0))) continue;
    payload[field.name] = value;
  }
  return payload;
}

export function displayValue(field: FieldDef, value: FormValue): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const label = (item: string) => field.options?.find((option) => option.value === item)?.label ?? item;
  if (Array.isArray(value)) return value.map(label).join(", ") || "None";
  return value.trim() ? label(value.trim()) : "Empty";
}
