import type { CompanyLocation } from "../api/types";

export const NOT_AVAILABLE = "Not publicly available";

const regionNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });

/** Full English country name, or the code itself when it is not a known region. */
export function countryName(code: string): string {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export const isCountryCode = (code: string) => /^[A-Z]{2}$/.test(code) && countryName(code) !== code;

/** Returns the URL only when it is an absolute http(s) address, so stored data can never become a script link. */
export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function hostName(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

/** Formats a date. Calendar dates ("2026-12-17") keep their day in every time zone. */
export function formatDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  // Other text is shown as stored; parsing it loosely would invent an exact date.
  const date = new Date(/^\d{4}-\d{2}-\d{2}/.test(value) ? value : NaN);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: dateOnly ? "UTC" : undefined }).format(date);
}

/** "founded_year" → "Founded year" */
export function humanize(value: string): string {
  const text = value.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en")} ${count === 1 ? one : many}`;

/** City, region and country without repeating equal parts (for example "Singapore, Singapore"). */
export function placeLabel(place: { locality: string | null; region: string | null; country_code: string }): string {
  return [...new Set([place.locality, place.region, countryName(place.country_code)].filter(Boolean))].join(", ");
}

export const streetLabel = (location: CompanyLocation) =>
  [location.address_line_1, location.address_line_2, location.postal_code].filter(Boolean).join(", ") || null;
