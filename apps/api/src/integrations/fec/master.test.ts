import { describe, expect, it } from "vitest";
import { parseMasterRow } from "./master.js";

const row = "H8VA01233|EXAMPLE, PAT|IND|2028|VA|H|01|C|C|C00000000|||||";
describe("FEC nationwide filing import", () => {
  it("normalizes district numbers for ballot geography", () => {
    expect(parseMasterRow(row, 2028)?.candidate.raceKey.jurisdictionOcdId).toBe("ocd-division/country:us/state:va/cd:1");
  });
  it("excludes prior cycles and nonstatutory entries", () => {
    expect(parseMasterRow(row, 2030)).toBeNull();
    expect(parseMasterRow(row.replace("|C|C|", "|C|N|"), 2028)).toBeNull();
    expect(parseMasterRow(row.replace("|C|C|", "|C|P|"), 2028)).toBeNull();
  });
  it("groups presidential filings nationally", () => {
    expect(parseMasterRow(row.replace("|VA|H|", "|US|P|"), 2028)?.region).toBe("US");
  });
});
