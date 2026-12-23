import { parse as parseCsv } from "csv-parse/sync";
import { Unzip, UnzipInflate, UnzipPassThrough } from "fflate";
import { SaxesParser } from "saxes";
import { AppError } from "../errors/app-error.js";

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 500;
export const MAX_IMPORT_COLUMNS = 80;
const MAX_XLSX_ENTRIES = 250;
const MAX_XLSX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024;
const MAX_XLSX_ENTRY_BYTES = 10 * 1024 * 1024;

export type ImportFormat = "csv" | "xlsx" | "json";

export interface ParsedImportFile {
  format: ImportFormat;
  headers: string[];
  rows: Record<string, unknown>[];
}

const FIELD_ALIASES: Record<string, string[]> = {
  display_name: ["display_name", "company_name", "company", "name", "public_name"],
  legal_name: ["legal_name", "registered_name", "canonical_name"],
  website: ["website", "website_url", "url", "domain"],
  description: ["description", "company_description"],
  registration_number: ["registration_number", "company_number"],
  registration_country_code: ["registration_country_code", "registration_country"],
  alternative_names: ["alternative_names", "aliases"],
  parent_company_id: ["parent_company_id"],
  industry: ["industry", "industry_name", "parent_industry"],
  subcategory: ["subcategory", "sub_category", "subcategory_name"],
  country_code: ["country_code", "headquarters_country", "country"],
  profile: ["profile", "company_profile"],
  business_types: ["business_types", "business_type"],
  locations: ["locations", "operating_locations"],
  offerings: ["offerings", "products_services", "products", "services"],
  contacts: ["contacts", "public_contacts"],
  sources: ["sources", "research_sources"],
  classifications: ["classifications"],
  identity: ["identity"],
  verification: ["verification"],
};

const NORMALIZED_FIELD_ALIASES = new Map(
  Object.entries(FIELD_ALIASES).flatMap(([target, aliases]) => aliases.map((alias) => [normalizeHeader(alias), target])),
);

function normalizeHeader(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "");
}

export function sanitizeImportFilename(value: string) {
  const leaf = value.replace(/\\/g, "/").split("/").pop()?.replace(/[\u0000-\u001f\u007f]/g, "").trim() ?? "";
  return leaf.slice(0, 255);
}

export function detectImportMapping(headers: string[]) {
  return Object.fromEntries(
    headers.map((header) => [header, NORMALIZED_FIELD_ALIASES.get(normalizeHeader(header)) ?? ""]),
  );
}

function decodeUtf8(buffer: Buffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^\uFEFF/, "");
  } catch {
    throw new AppError("The file must use valid UTF-8 encoding.", 400, "IMPORT_INVALID_ENCODING");
  }
}

function isBlank(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  return false;
}

function validateHeaders(headers: unknown[]) {
  if (!headers.length || headers.length > MAX_IMPORT_COLUMNS) {
    throw new AppError(`The file must contain between 1 and ${MAX_IMPORT_COLUMNS} columns.`, 400, "IMPORT_INVALID_COLUMNS");
  }
  if (headers.some((value) => typeof value !== "string" || !value.trim())) {
    throw new AppError("Every column must have a non-empty heading.", 400, "IMPORT_INVALID_HEADERS");
  }
  const result = headers.map((value) => (value as string).trim());
  const normalized = result.map(normalizeHeader);
  if (normalized.some((value) => !value) || new Set(normalized).size !== normalized.length) {
    throw new AppError("Column headings must be unique after normalization.", 400, "IMPORT_DUPLICATE_HEADERS");
  }
  return result;
}

function validateRows(headers: string[], rows: Record<string, unknown>[]): ParsedImportFile["rows"] {
  const nonEmptyRows = rows.filter((row) => Object.values(row).some((value) => !isBlank(value)));
  if (nonEmptyRows.length > MAX_IMPORT_ROWS) {
    throw new AppError(`The file exceeds the limit of ${MAX_IMPORT_ROWS} company rows.`, 413, "IMPORT_ROW_LIMIT");
  }
  return nonEmptyRows.map((row) => {
    const output: Record<string, unknown> = {};
    for (const header of headers) {
      if (Object.hasOwn(row, header)) output[header] = row[header];
    }
    return output;
  });
}

function parseTabularRows(records: string[][]): ParsedImportFile {
  if (records.length === 0) throw new AppError("The file is empty.", 400, "IMPORT_EMPTY_FILE");
  const headers = validateHeaders(records[0]!);
  const rows = records.slice(1).map((cells, rowIndex) => {
    if (cells.length > headers.length) {
      throw new AppError(`Data row ${rowIndex + 1} contains more values than the header row.`, 400, "IMPORT_ROW_SHAPE");
    }
    return Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""]));
  });
  return { format: "csv", headers, rows: validateRows(headers, rows) };
}

function parseJsonFile(text: string): ParsedImportFile {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new AppError("The JSON file is malformed.", 400, "IMPORT_MALFORMED_JSON");
  }

  const candidate = Array.isArray(value)
    ? value
    : typeof value === "object" && value !== null && Array.isArray((value as Record<string, unknown>).companies)
      ? (value as { companies: unknown[] }).companies
      : null;
  if (!candidate) {
    throw new AppError("JSON must be an array of company objects or an object with a companies array.", 400, "IMPORT_INVALID_JSON_SHAPE");
  }
  if (candidate.some((row) => typeof row !== "object" || row === null || Array.isArray(row))) {
    throw new AppError("Every JSON company row must be an object.", 400, "IMPORT_INVALID_JSON_ROW");
  }
  const rows = candidate as Record<string, unknown>[];
  const rawHeaders = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  if (rawHeaders.some((header) => header.trim() !== header)) {
    throw new AppError("JSON object keys must not have leading or trailing whitespace.", 400, "IMPORT_INVALID_HEADERS");
  }
  const headers = validateHeaders(rawHeaders);
  return { format: "json", headers, rows: validateRows(headers, rows) };
}

function parseXml(xmlBytes: Uint8Array, onParser: (parser: SaxesParser) => void) {
  const xml = decodeUtf8(Buffer.from(xmlBytes));
  const parser = new SaxesParser({ xmlns: false });
  let parseError: Error | undefined;
  parser.on("doctype", () => {
    parseError = new Error("DOCTYPE declarations are not supported");
  });
  parser.on("error", (error) => {
    parseError = error;
  });
  onParser(parser);
  try {
    parser.write(xml).close();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("The Excel workbook contains malformed XML.", 400, "IMPORT_MALFORMED_XLSX");
  }
  if (parseError) throw new AppError("The Excel workbook contains malformed or unsupported XML.", 400, "IMPORT_MALFORMED_XLSX");
}

function attribute(tag: { attributes: Record<string, unknown> }, name: string) {
  const value = tag.attributes[name];
  return typeof value === "string" ? value : undefined;
}

function firstWorksheetPath(workbook: Uint8Array, relationships: Uint8Array) {
  let relationshipId: string | undefined;
  parseXml(workbook, (parser) => {
    parser.on("opentag", (tag) => {
      if (tag.name === "sheet" && !relationshipId) relationshipId = attribute(tag, "r:id");
    });
  });
  if (!relationshipId) throw new AppError("The Excel workbook has no worksheet.", 400, "IMPORT_INVALID_XLSX");

  let target: string | undefined;
  parseXml(relationships, (parser) => {
    parser.on("opentag", (tag) => {
      if (tag.name === "Relationship" && attribute(tag, "Id") === relationshipId) target = attribute(tag, "Target");
    });
  });
  if (!target || target.includes("\\") || target.split("/").includes("..")) {
    throw new AppError("The Excel workbook has an invalid worksheet reference.", 400, "IMPORT_INVALID_XLSX");
  }
  const normalized = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  if (!/^xl\/worksheets\/[^/]+\.xml$/.test(normalized)) {
    throw new AppError("The Excel worksheet reference is unsupported.", 400, "IMPORT_INVALID_XLSX");
  }
  return normalized;
}

function parseSharedStrings(bytes: Uint8Array | undefined) {
  if (!bytes) return [];
  const values: string[] = [];
  let inItem = false;
  let inText = false;
  let current = "";
  parseXml(bytes, (parser) => {
    parser.on("opentag", (tag) => {
      if (tag.name === "si") {
        inItem = true;
        current = "";
      } else if (tag.name === "t" && inItem) {
        inText = true;
      }
    });
    parser.on("text", (text) => {
      if (inItem && inText) current += text;
    });
    parser.on("closetag", (tag) => {
      if (tag.name === "t") inText = false;
      if (tag.name === "si") {
        values.push(current);
        inItem = false;
      }
    });
  });
  return values;
}

function columnIndex(reference: string) {
  const match = /^([A-Z]+)\d+$/i.exec(reference);
  if (!match) throw new AppError("The Excel workbook contains an invalid cell reference.", 400, "IMPORT_INVALID_XLSX");
  let index = 0;
  for (const character of match[1]!.toUpperCase()) index = index * 26 + character.charCodeAt(0) - 64;
  return index - 1;
}

function parseWorksheet(bytes: Uint8Array, sharedStrings: string[]) {
  const rows: string[][] = [];
  let row: string[] | undefined;
  let currentColumn = -1;
  let currentType = "";
  let currentCellValue = "";
  let inValue = false;
  let inInlineText = false;
  let hasFormula = false;

  parseXml(bytes, (parser) => {
    parser.on("opentag", (tag) => {
      if (tag.name === "row") {
        const rowNumber = Number(attribute(tag, "r") ?? rows.length + 1);
        if (!Number.isSafeInteger(rowNumber) || rowNumber < 1 || rowNumber > MAX_IMPORT_ROWS + 1) {
          throw new AppError(`The Excel worksheet exceeds the limit of ${MAX_IMPORT_ROWS} company rows.`, 413, "IMPORT_ROW_LIMIT");
        }
        row = rows[rowNumber - 1] ?? [];
        rows[rowNumber - 1] = row;
      } else if (tag.name === "c") {
        const reference = attribute(tag, "r");
        if (!reference || !row) throw new AppError("The Excel worksheet contains a cell outside a row.", 400, "IMPORT_INVALID_XLSX");
        currentColumn = columnIndex(reference);
        if (currentColumn >= MAX_IMPORT_COLUMNS) {
          throw new AppError(`The Excel worksheet exceeds the limit of ${MAX_IMPORT_COLUMNS} columns.`, 413, "IMPORT_COLUMN_LIMIT");
        }
        currentType = attribute(tag, "t") ?? "";
        currentCellValue = "";
        hasFormula = false;
      } else if (tag.name === "v") {
        inValue = true;
      } else if (tag.name === "t" && currentType === "inlineStr") {
        inInlineText = true;
      } else if (tag.name === "f") {
        hasFormula = true;
      }
    });
    parser.on("text", (text) => {
      if (inValue || inInlineText) currentCellValue += text;
    });
    parser.on("closetag", (tag) => {
      if (tag.name === "v") inValue = false;
      else if (tag.name === "t") inInlineText = false;
      else if (tag.name === "c") {
        if (hasFormula) {
          throw new AppError("Excel formula cells are not supported. Replace formulas with reviewed values before importing.", 400, "IMPORT_FORMULAS_UNSUPPORTED");
        }
        let value = currentCellValue;
        if (currentType === "s") {
          const index = Number(value);
          if (!Number.isInteger(index) || !sharedStrings[index]) {
            throw new AppError("The Excel workbook references an invalid shared string.", 400, "IMPORT_INVALID_XLSX");
          }
          value = sharedStrings[index]!;
        } else if (currentType === "b") {
          value = value === "1" ? "true" : "false";
        }
        row![currentColumn] = value;
      } else if (tag.name === "row") row = undefined;
    });
  });
  return rows;
}

function parseXlsx(buffer: Buffer): ParsedImportFile {
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new AppError("The file extension is .xlsx, but the file is not an Excel workbook.", 400, "IMPORT_CONTENT_MISMATCH");
  }
  const files = new Map<string, Uint8Array>();
  let entryCount = 0;
  let uncompressedBytes = 0;
  let unzipError: unknown;
  const unzip = new Unzip((file) => {
    entryCount += 1;
    if (entryCount > MAX_XLSX_ENTRIES || file.name.startsWith("/") || file.name.includes("\\") || file.name.split("/").includes("..")) {
      unzipError = new Error("Invalid archive entries");
      file.terminate();
      return;
    }
    const chunks: Uint8Array[] = [];
    let entryBytes = 0;
    file.ondata = (error, data, final) => {
      if (error) {
        unzipError = error;
        return;
      }
      entryBytes += data.length;
      uncompressedBytes += data.length;
      if (entryBytes > MAX_XLSX_ENTRY_BYTES || uncompressedBytes > MAX_XLSX_UNCOMPRESSED_BYTES) {
        unzipError = new Error("Archive expands beyond configured limits");
        file.terminate();
        return;
      }
      if (files.has(file.name)) {
        unzipError = new Error("Duplicate archive entry");
        file.terminate();
        return;
      }
      if ([
        "xl/workbook.xml",
        "xl/_rels/workbook.xml.rels",
        "xl/sharedStrings.xml",
      ].includes(file.name) || /^xl\/worksheets\/[^/]+\.xml$/.test(file.name)) {
        chunks.push(data);
      }
      if (final && chunks.length) files.set(file.name, concatChunks(chunks, entryBytes));
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  unzip.register(UnzipPassThrough);
  try {
    unzip.push(new Uint8Array(buffer), true);
  } catch {
    unzipError ??= new Error("Invalid compressed workbook");
  }
  if (unzipError) {
    throw new AppError("The Excel workbook is malformed or exceeds safe archive limits.", 400, "IMPORT_INVALID_XLSX");
  }

  const workbook = files.get("xl/workbook.xml");
  const relationships = files.get("xl/_rels/workbook.xml.rels");
  if (!workbook || !relationships) {
    throw new AppError("The .xlsx file is missing required workbook metadata.", 400, "IMPORT_INVALID_XLSX");
  }
  const worksheetPath = firstWorksheetPath(workbook, relationships);
  const worksheet = files.get(worksheetPath);
  if (!worksheet) throw new AppError("The first worksheet is missing from the workbook.", 400, "IMPORT_INVALID_XLSX");
  const matrix = parseWorksheet(worksheet, parseSharedStrings(files.get("xl/sharedStrings.xml")));
  if (matrix.length === 0) throw new AppError("The first worksheet is empty.", 400, "IMPORT_EMPTY_FILE");
  if (!Array.isArray(matrix[0])) throw new AppError("The first worksheet row must contain column headings.", 400, "IMPORT_INVALID_HEADERS");
  const headers = validateHeaders(matrix[0]);
  const rows = matrix.slice(1).map((cells, rowIndex) => {
    if ((cells?.length ?? 0) > headers.length) {
      throw new AppError(`Excel data row ${rowIndex + 1} contains more values than the header row.`, 400, "IMPORT_ROW_SHAPE");
    }
    return Object.fromEntries(headers.map((header, index) => [header, cells?.[index] ?? ""]));
  });
  return { format: "xlsx", headers, rows: validateRows(headers, rows) };
}

function concatChunks(chunks: Uint8Array[], size: number) {
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

export function parseImportFile(buffer: Buffer, originalFilename: string): ParsedImportFile {
  if (buffer.length > MAX_IMPORT_FILE_BYTES) {
    throw new AppError(`The file exceeds the ${MAX_IMPORT_FILE_BYTES / (1024 * 1024)} MB upload limit.`, 413, "IMPORT_FILE_LIMIT");
  }
  if (buffer.length === 0) throw new AppError("The uploaded file is empty.", 400, "IMPORT_EMPTY_FILE");
  const filename = sanitizeImportFilename(originalFilename);
  const extension = filename.split(".").pop()?.toLowerCase();
  if (extension !== "csv" && extension !== "xlsx" && extension !== "json") {
    throw new AppError("Choose a .csv, .xlsx, or .json file.", 415, "IMPORT_UNSUPPORTED_FORMAT");
  }
  if (extension === "xlsx") return parseXlsx(buffer);

  const text = decodeUtf8(buffer);
  if (extension === "json") return parseJsonFile(text);
  if (text.trimStart().startsWith("{") || text.trimStart().startsWith("[")) {
    throw new AppError("The file content does not match the .csv extension.", 400, "IMPORT_CONTENT_MISMATCH");
  }
  let records: string[][];
  try {
    records = parseCsv(text, {
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
      max_record_size: 64 * 1024,
      record_delimiter: ["\r\n", "\n", "\r"],
    }) as string[][];
  } catch {
    throw new AppError("The CSV file is malformed or contains an oversized field.", 400, "IMPORT_MALFORMED_CSV");
  }
  return parseTabularRows(records);
}
