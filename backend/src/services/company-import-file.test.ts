import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { AppError } from "../errors/app-error.js";
import { detectImportMapping, parseImportFile } from "./company-import-file.js";

function xlsx(worksheet: string) {
  return Buffer.from(zipSync({
    "xl/workbook.xml": strToU8(
      '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Import" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    "xl/worksheets/sheet1.xml": strToU8(worksheet),
  }));
}

function expectImportError(work: () => unknown, code: string) {
  try {
    work();
    throw new Error("Expected an import validation error");
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
  }
}

describe("company import file parsing", () => {
  it("parses UTF-8 CSV and maps common headers without losing international names", () => {
    const file = parseImportFile(
      Buffer.from("\uFEFFCompany Name,Website,Country\nMünchen Research,https://example.test,DE\n"),
      "companies.csv",
    );
    expect(file.format).toBe("csv");
    expect(file.rows).toEqual([{ "Company Name": "München Research", Website: "https://example.test", Country: "DE" }]);
    expect(detectImportMapping(file.headers)).toEqual({
      "Company Name": "display_name",
      Website: "website",
      Country: "country_code",
    });
  });

  it("accepts a JSON array or companies envelope and preserves nested structures", () => {
    const rows = [{ display_name: "Atlas Import", profile: { founded_year: 2001 }, sources: [{ key: "official" }] }];
    expect(parseImportFile(Buffer.from(JSON.stringify({ companies: rows })), "companies.json").rows).toEqual(rows);
  });

  it("parses the first Excel worksheet without evaluating formulas", () => {
    const file = parseImportFile(
      xlsx(
        '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Company Name</t></is></c><c r="B1" t="inlineStr"><is><t>Website</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Élan Research</t></is></c><c r="B2" t="inlineStr"><is><t>https://elan.example</t></is></c></row></sheetData></worksheet>',
      ),
      "companies.xlsx",
    );
    expect(file.format).toBe("xlsx");
    expect(file.rows).toEqual([{ "Company Name": "Élan Research", Website: "https://elan.example" }]);

    expectImportError(
      () => parseImportFile(
        xlsx('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c></row><row r="2"><c r="A2"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>'),
        "formula.xlsx",
      ),
      "IMPORT_FORMULAS_UNSUPPORTED",
    );
  });

  it("rejects malformed, mismatched, oversized, and structurally invalid input", () => {
    expectImportError(() => parseImportFile(Buffer.from("{broken"), "companies.json"), "IMPORT_MALFORMED_JSON");
    expectImportError(() => parseImportFile(Buffer.from('{"display_name":"wrong format"}'), "companies.csv"), "IMPORT_CONTENT_MISMATCH");
    expectImportError(() => parseImportFile(Buffer.alloc(5 * 1024 * 1024 + 1), "large.csv"), "IMPORT_FILE_LIMIT");
    expectImportError(() => parseImportFile(Buffer.from("Name,Name\nOne,Two\n"), "duplicates.csv"), "IMPORT_DUPLICATE_HEADERS");
  });

  it("enforces row limits before staging the import", () => {
    const text = ["Name", ...Array.from({ length: 501 }, (_, index) => `Company ${index}`)].join("\n");
    expectImportError(() => parseImportFile(Buffer.from(text), "too-many.csv"), "IMPORT_ROW_LIMIT");
  });
});
