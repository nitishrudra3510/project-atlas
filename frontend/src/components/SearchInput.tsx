import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

interface SearchInputProps {
  label: string;
  placeholder?: string;
  value: string;
  maxLength: number;
  onSearch: (value: string) => void;
}

/** Text filter that searches shortly after typing stops, or at once with Enter. */
export function SearchInput({ label, placeholder, value, maxLength, onSearch }: SearchInputProps) {
  const id = useId();
  const [text, setText] = useState(value);
  const sent = useRef(value);
  const latest = useRef(onSearch);
  latest.current = onSearch;

  // Follow changes made elsewhere (Back button, cleared filters) without disturbing typing.
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setText(value);
  }, [value]);

  const commit = (next: string) => {
    const trimmed = next.trim();
    if (trimmed === sent.current) return;
    sent.current = trimmed;
    latest.current(trimmed);
  };

  useEffect(() => {
    if (text.trim() === sent.current) return;
    const timer = window.setTimeout(() => commit(text), 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <div className="search-input">
      <Search size={17} aria-hidden="true" />
      <label className="visually-hidden" htmlFor={id}>{label}</label>
      <input
        id={id}
        name="search"
        type="search"
        placeholder={placeholder ?? label}
        maxLength={maxLength}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && commit(text)}
      />
    </div>
  );
}
