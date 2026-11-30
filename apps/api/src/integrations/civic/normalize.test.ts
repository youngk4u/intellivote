import { describe, expect, it } from "vitest";
import fixture from "./fixtures/voterinfo.json" with { type: "json" };
import { normalizeCandidates, normalizeElection, mergeKey, normalizeParty } from "./normalize.js";

describe("Civic normalizer", () => {
  it("normalizes the election", () => {
    const e = normalizeElection(fixture as never);
    expect(e.source).toBe("google-civic");
    expect(e.name).toBe("2026 Demo General Election");
    expect(e.jurisdictionOcdId).toBe("ocd-division/country:us/state:ca/place:demo_city");
  });

  it("normalizes all candidates from all contests", () => {
    const cands = normalizeCandidates(fixture as never);
    expect(cands).toHaveLength(5);
    const rivera = cands.find((c) => c.fullName === "Alex Rivera");
    expect(rivera?.party).toBe("DEMOCRATIC");
    expect(rivera?.raceKey.office).toBe("Mayor");
  });

  it("produces deterministic merge keys (re-run-safe)", () => {
    const a = normalizeCandidates(fixture as never);
    const b = normalizeCandidates(fixture as never);
    expect(a.map((c) => c.externalId)).toEqual(b.map((c) => c.externalId));
  });

  it("collapses similar party labels", () => {
    expect(normalizeParty("Democratic")).toBe("DEMOCRATIC");
    expect(normalizeParty("Democrat")).toBe("DEMOCRATIC");
    expect(normalizeParty("Working Families")).toBe("OTHER");
    expect(normalizeParty(undefined)).toBe("UNAFFILIATED");
  });

  it("merge keys are stable across whitespace/case differences", () => {
    const a = mergeKey({ office: "Mayor", district: "Demo City", name: "Alex Rivera", electionId: "9999" });
    const b = mergeKey({ office: "  mayor ", district: "demo  city", name: "ALEX  RIVERA", electionId: "9999" });
    expect(a).toBe(b);
  });
});
