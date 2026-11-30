import { describe, expect, it } from "vitest";
import { pickNextCandidate, isFairShare } from "./index.js";

describe("fair-ads rotation", () => {
  it("guarantees equal share over many impressions regardless of bid order", () => {
    let counts: Record<string, number> = {};
    const candidateIds = ["a", "b", "c"];
    for (let i = 0; i < 300; i++) {
      const { servedCandidateId, newImpressionCounts } = pickNextCandidate({
        candidateIds,
        impressionCounts: counts,
        tiebreakerSeed: i,
      });
      expect(candidateIds).toContain(servedCandidateId);
      counts = newImpressionCounts;
    }
    expect(counts.a).toBe(100);
    expect(counts.b).toBe(100);
    expect(counts.c).toBe(100);
    expect(isFairShare(counts)).toBe(true);
  });

  it("never lets a candidate exceed (min+1) impressions", () => {
    let counts: Record<string, number> = {};
    const candidateIds = ["a", "b", "c", "d"];
    for (let i = 0; i < 50; i++) {
      const { newImpressionCounts } = pickNextCandidate({
        candidateIds,
        impressionCounts: counts,
        tiebreakerSeed: i,
      });
      counts = newImpressionCounts;
      const min = Math.min(...candidateIds.map((id) => counts[id] ?? 0));
      const max = Math.max(...candidateIds.map((id) => counts[id] ?? 0));
      expect(max - min).toBeLessThanOrEqual(1);
    }
  });

  it("isFairShare flags an unbalanced distribution", () => {
    expect(isFairShare({ a: 90, b: 5, c: 5 })).toBe(false);
  });

  it("throws when called with no eligible candidates", () => {
    expect(() => pickNextCandidate({ candidateIds: [], impressionCounts: {} })).toThrow();
  });
});
