import { describe, expect, it } from "vitest";
import { migrationHistoryTableAction } from "./migration-status.js";

describe("migration runner history-table location", () => {
  it("uses the existing public history table", () => {
    expect(migrationHistoryTableAction(["public"])).toBe("use");
  });

  it("creates the history table in public only when no history table exists", () => {
    expect(migrationHistoryTableAction([])).toBe("create");
  });

  it("refuses a history table in another schema instead of creating a second one", () => {
    expect(() => migrationHistoryTableAction(["atlas"])).toThrow(/no duplicate history table was created/);
    expect(() => migrationHistoryTableAction(["atlas", "public"])).toThrow(/no duplicate history table was created/);
  });
});
