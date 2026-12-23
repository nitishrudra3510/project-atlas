import { describe, expect, it } from "vitest";
import { pageList } from "../components/Pagination";
import { activeFilterCount, listValues, sortValue, toApiQuery, withList, withoutFilters, withPage, withSort, withText } from "../lib/companyQuery";
import { formatDate, isCountryCode, placeLabel, safeUrl } from "../lib/format";
import { buildPayload, toFormValues, validateFields, type FieldDef } from "../lib/forms";

describe("formatting", () => {
  it("accepts only http(s) links", () => {
    expect(safeUrl("https://a.example/x")).toBe("https://a.example/x");
    for (const value of ["javascript:alert(1)", "data:text/html,x", "/relative", "", null]) expect(safeUrl(value)).toBeNull();
  });
  it("keeps calendar dates on their day and shows unknown text unchanged", () => {
    expect(formatDate("2026-12-17")).toBe("17 Dec 2026");
    expect(formatDate(null)).toBeNull();
    expect(formatDate("circa 1990")).toBe("circa 1990");
  });
  it("names countries and does not repeat equal parts of a place", () => {
    expect(placeLabel({ locality: "Singapore", region: null, country_code: "SG" })).toBe("Singapore");
    expect(isCountryCode("GB")).toBe(true);
    expect(isCountryCode("QX")).toBe(false);
  });
});

describe("company query", () => {
  const params = new URLSearchParams("q=bank&country=GB&country=IE&employee_range=1%2C001-5%2C000&page=3&sort=founded_year&order=desc&page_size=50&utm=x");
  it("sends only known parameters", () => {
    expect(toApiQuery(params).has("utm")).toBe(false);
    expect(toApiQuery(params).getAll("country")).toEqual(["GB", "IE"]);
    expect(toApiQuery(new URLSearchParams("q=+&page=2")).toString()).toBe("page=2");
  });
  it("sends the admin-only archive parameter only when asked to", () => {
    const withArchive = new URLSearchParams("archived=all&q=bank");
    expect(toApiQuery(withArchive).has("archived")).toBe(false);
    expect(toApiQuery(withArchive, ["archived"]).get("archived")).toBe("all");
  });
  it("keeps the research-status filter, counts it and clears it with the other filters", () => {
    const pending = new URLSearchParams("verification_status=pending&sort=name&order=desc");
    expect(toApiQuery(pending).getAll("verification_status")).toEqual(["pending"]);
    expect(activeFilterCount(pending)).toBe(1);
    expect(withoutFilters(pending).toString()).toBe("sort=name&order=desc");
  });
  it("reads comma lists except for company sizes, whose values contain commas", () => {
    expect(listValues(new URLSearchParams("country=GB,IE"), "country")).toEqual(["GB", "IE"]);
    expect(listValues(params, "employee_range")).toEqual(["1,001-5,000"]);
  });
  it("returns to page 1 when filters change, and keeps sorting when they are cleared", () => {
    expect(withList(params, "country", ["FR"]).get("page")).toBeNull();
    expect(withText(params, "q", "").has("q")).toBe(false);
    expect(withoutFilters(params).toString()).toBe("sort=founded_year&order=desc&page_size=50&utm=x");
    expect(withPage(params, 4).get("page")).toBe("4");
    expect(sortValue(withSort(params, "name:asc"))).toBe("name:asc");
  });
  it("lists pages with gaps", () => {
    expect(pageList(1, 3)).toEqual([1, 2, 3]);
    expect(pageList(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageList(4, 5)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("form payloads", () => {
  const fields: FieldDef[] = [
    { name: "name", label: "Name", type: "text", required: true, maxLength: 5 },
    { name: "year", label: "Year", type: "number", min: 1000, max: 2026 },
    { name: "country", label: "Country", type: "country" },
    { name: "primary", label: "Primary", type: "checkbox" },
  ];
  const initial = toFormValues(fields, { name: "Abc", year: 1999, country: null, primary: false });
  it("sends only changes when editing, with null for cleared values", () => {
    expect(buildPayload(fields, { ...initial, name: " Abc " }, initial, "edit")).toEqual({});
    expect(buildPayload(fields, { ...initial, year: "", country: "gb", primary: true }, initial, "edit")).toEqual({ year: null, country: "GB", primary: true });
  });
  it("leaves blanks out when creating and includes them when replacing", () => {
    expect(buildPayload(fields, { ...initial, year: "" }, initial, "create")).toEqual({ name: "Abc" });
    expect(buildPayload(fields, { ...initial, year: "" }, initial, "replace")).toEqual({ name: "Abc", year: null, country: null, primary: false });
  });
  it("explains invalid values", () => {
    expect(Object.keys(validateFields(fields, { name: "", year: "19.5", country: "QX", primary: false }))).toEqual(["name", "year", "country"]);
    expect(validateFields(fields, { name: "Toolong", year: "2030", country: "GB", primary: false })).toMatchObject({ name: "Use at most 5 characters", year: "Enter a number from 1000 to 2026" });
  });
});
