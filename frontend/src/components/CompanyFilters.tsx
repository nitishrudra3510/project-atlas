import { X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { FilterOptions, Industry } from "../api/types";
import { LIST_FILTERS, listValues, MAX_VALUES, withList, withText, type ListFilter } from "../lib/companyQuery";
import { countryName } from "../lib/format";
import { DOCUMENTATION_LABELS, IDENTITY_LABELS, STATUS_LABELS } from "../lib/vocabulary";
import { SearchInput } from "./SearchInput";

type Update = (params: URLSearchParams, replace?: boolean) => void;
interface Option { value: string; label: string; count: number }

interface FilterProps {
  params: URLSearchParams;
  update: Update;
  options: FilterOptions | undefined;
  industries: Industry[] | undefined;
}

function optionsFor(key: ListFilter, { params, options, industries }: Pick<FilterProps, "params" | "options" | "industries">): Option[] {
  const selectedIndustries = listValues(params, "industry");
  switch (key) {
    case "industry":
      return (industries ?? []).map((item) => ({ value: item.slug, label: item.name, count: item.company_count }));
    case "subcategory":
      // With industries selected, only their subcategories can match.
      return (industries ?? [])
        .filter((item) => selectedIndustries.length === 0 || selectedIndustries.includes(item.slug) || selectedIndustries.includes(item.id))
        .flatMap((item) => item.subcategories.map((sub) => ({ value: sub.slug, label: sub.name, count: sub.company_count })));
    case "country":
      return (options?.countries ?? [])
        .map((item) => ({ value: item.value, label: countryName(item.value), count: item.company_count }))
        .sort((a, b) => a.label.localeCompare(b.label));
    case "business_type":
      return (options?.business_types ?? []).map((item) => ({ value: item.value, label: item.value, count: item.company_count }));
    case "employee_range":
      return (options?.employee_ranges ?? []).map((item) => ({ value: item.value, label: `${item.value} employees`, count: item.company_count }));
    case "identity_status":
      return (options?.identity_statuses ?? []).map((item) => ({ value: item.value, label: IDENTITY_LABELS[item.value], count: item.company_count }));
    case "documentation_status":
      return (options?.documentation_statuses ?? []).map((item) => ({ value: item.value, label: DOCUMENTATION_LABELS[item.value], count: item.company_count }));
    case "verification_status":
      return (options?.verification_statuses ?? []).map((item) => ({ value: item.value, label: STATUS_LABELS[item.value], count: item.company_count }));
  }
}

const TITLES: Record<ListFilter, string> = {
  industry: "Industry",
  subcategory: "Subcategory",
  country: "Country",
  business_type: "Business type",
  employee_range: "Company size",
  identity_status: "Company identity",
  documentation_status: "Profile information",
  verification_status: "Research status",
};

export function CompanyFilters(props: FilterProps) {
  const { params, update, options, industries } = props;

  const changeList = (key: ListFilter, values: string[]) => {
    let next = withList(params, key, values);
    if (key === "industry" && values.length) {
      // Drop subcategories that the new industry selection excludes.
      const allowed = new Set(optionsFor("subcategory", { params: next, options, industries }).map((option) => option.value));
      next = withList(next, "subcategory", listValues(next, "subcategory").filter((value) => allowed.has(value)));
    }
    update(next);
  };

  return (
    <div className="filters">
      <div className="filter-group">
        <h3>City, region or office</h3>
        <SearchInput label="Filter by location" placeholder="For example London" value={params.get("location") ?? ""} maxLength={100} onSearch={(value) => update(withText(params, "location", value), true)} />
      </div>
      {LIST_FILTERS.slice(0, 5).map((key) => (
        <CheckboxFilter key={key} title={TITLES[key]} options={optionsFor(key, props)} selected={listValues(params, key)} onChange={(values) => changeList(key, values)} startOpen={key === "industry" || key === "country"} />
      ))}
      <YearFilter params={params} update={update} range={options?.founded_year} />
      {LIST_FILTERS.slice(5).map((key) => (
        <CheckboxFilter key={key} title={TITLES[key]} options={optionsFor(key, props)} selected={listValues(params, key)} onChange={(values) => changeList(key, values)} startOpen />
      ))}
      <p className="filter-note">Numbers count companies in the whole directory.</p>
    </div>
  );
}

const LONG_LIST = 10;

function CheckboxFilter({ title, options, selected, onChange, startOpen }: { title: string; options: Option[]; selected: string[]; onChange: (values: string[]) => void; startOpen?: boolean }) {
  const id = useId();
  const [text, setText] = useState("");
  const needle = text.trim().toLowerCase();
  const shown = needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  const full = selected.length >= MAX_VALUES;
  return (
    <details className="filter-group" open={startOpen || selected.length > 0}>
      <summary><h3>{title}</h3>{selected.length > 0 && <span className="filter-count">{selected.length}<span className="visually-hidden"> selected</span></span>}</summary>
      {options.length > LONG_LIST && (
        <>
          <label className="visually-hidden" htmlFor={`${id}-search`}>Find in {title.toLowerCase()}</label>
          <input id={`${id}-search`} name={`${id}-search`} className="option-search" type="text" placeholder="Find…" value={text} onChange={(event) => setText(event.target.value)} />
        </>
      )}
      <div className="option-list" role="group" aria-label={title}>
        {shown.map((option) => {
          const checked = selected.includes(option.value);
          return (
            <label className="check" key={option.value}>
              <input
                id={`${id}-${option.value}`}
                name={`${id}-options`}
                type="checkbox"
                checked={checked}
                disabled={!checked && full}
                onChange={() => onChange(checked ? selected.filter((value) => value !== option.value) : [...selected, option.value])}
              />
              <span>{option.label}</span>
              <span className="option-count">{option.count}</span>
            </label>
          );
        })}
        {shown.length === 0 && <p className="filter-note">No matching options</p>}
      </div>
      {full && <p className="filter-note">At most {MAX_VALUES} values can be selected.</p>}
    </details>
  );
}

function YearFilter({ params, update, range }: { params: URLSearchParams; update: Update; range: FilterOptions["founded_year"] | undefined }) {
  const id = useId();
  const from = params.get("founded_from") ?? "";
  const to = params.get("founded_to") ?? "";
  const [draft, setDraft] = useState({ from, to });
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDraft({ from, to });
    setError(null);
  }, [from, to]);

  const apply = () => {
    if (draft.from === from && draft.to === to) return setError(null);
    const valid = (value: string) => value === "" || (/^\d{4}$/.test(value) && Number(value) >= 1000 && Number(value) <= 2100);
    if (!valid(draft.from) || !valid(draft.to)) return setError("Enter four-digit years from 1000 to 2100");
    if (draft.from && draft.to && Number(draft.from) > Number(draft.to)) return setError("The first year must not be later than the second");
    setError(null);
    update(withText(withText(params, "founded_from", draft.from), "founded_to", draft.to));
  };
  const input = (key: "from" | "to", label: string, hint: number | null | undefined) => (
    <>
      <label className="visually-hidden" htmlFor={`${id}-${key}`}>{label}</label>
      <input
        id={`${id}-${key}`}
        name={key === "from" ? "founded_from" : "founded_to"}
        type="text" inputMode="numeric" maxLength={4} placeholder={hint ? String(hint) : ""} value={draft[key]}
        aria-invalid={error ? true : undefined} aria-describedby={error ? "year-error" : undefined}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value.trim() })}
        onKeyDown={(event) => event.key === "Enter" && apply()}
      />
    </>
  );
  return (
    <div className="filter-group">
      <h3>Founded</h3>
      <div className="year-row">
        {input("from", "Founded from year", range?.min)}
        <span>to</span>
        {input("to", "Founded to year", range?.max)}
        <button type="button" className="button button-secondary" onClick={apply}>Apply</button>
      </div>
      {error && <span className="field-error" id="year-error" role="alert">{error}</span>}
    </div>
  );
}

/** One removable chip per selected value, so the active search is always visible. */
export function ActiveFilters({ params, update, options, industries, onClear }: FilterProps & { onClear: () => void }) {
  const chips: { key: string; label: string; remove: () => void }[] = [];
  const text = (key: "q" | "location" | "founded_from" | "founded_to", label: string) => {
    const value = params.get(key);
    if (value) chips.push({ key, label: `${label}: ${value}`, remove: () => update(withText(params, key, "")) });
  };
  text("q", "Search");
  text("location", "Location");
  for (const key of LIST_FILTERS) {
    const known = key === "subcategory"
      ? (industries ?? []).flatMap((item) => item.subcategories.map((sub) => ({ value: sub.slug, label: sub.name })))
      : optionsFor(key, { params, options, industries });
    const values = listValues(params, key);
    for (const value of values) {
      const label = known.find((option) => option.value === value)?.label ?? value;
      chips.push({ key: `${key}:${value}`, label: `${TITLES[key]}: ${label}`, remove: () => update(withList(params, key, values.filter((item) => item !== value))) });
    }
  }
  text("founded_from", "Founded from");
  text("founded_to", "Founded to");
  if (!chips.length) return null;
  return (
    <div className="chips" role="group" aria-label="Selected filters">
      {chips.map((chip) => (
        <button type="button" key={chip.key} className="chip" aria-label={`Remove filter ${chip.label}`} onClick={chip.remove}>{chip.label}<X size={13} aria-hidden="true" /></button>
      ))}
      <button type="button" className="text-button" onClick={onClear}>Clear all</button>
    </div>
  );
}
