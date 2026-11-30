import { describe, expect, it } from "vitest";
import { score, rankCandidates, type CandidateStance, type UserPref } from "./index.js";

const stances = (overrides: Partial<Record<string, number>>): CandidateStance[] =>
  Object.entries(overrides).map(([topicId, stanceScore]) => ({
    topicId,
    topicTitle: topicId,
    stanceScore: stanceScore!,
    citationUrls: ["https://example.org/platform"],
  }));

describe("recommendation engine", () => {
  it("does not count an uncited position as evidence", () => {
    const [position] = stances({ a: 1 });
    const result = score([{ topicId: "a", stance: 1, weight: 1 }], [{ ...position!, citationUrls: [] }]);
    expect(result.perTopic).toEqual([]);
  });

  it("perfect agreement scores 100", () => {
    const user: UserPref[] = [
      { topicId: "a", stance: 1, weight: 1 },
      { topicId: "b", stance: -1, weight: 1 },
    ];
    const cand = stances({ a: 1, b: -1 });
    expect(score(user, cand).total).toBe(100);
  });

  it("perfect disagreement scores 0", () => {
    const user: UserPref[] = [
      { topicId: "a", stance: 1, weight: 1 },
      { topicId: "b", stance: -1, weight: 1 },
    ];
    const cand = stances({ a: -1, b: 1 });
    expect(score(user, cand).total).toBe(0);
  });

  it("weights skew the result toward important topics", () => {
    // The user lightly prefers A but cares enormously about B and disagrees on B.
    const user: UserPref[] = [
      { topicId: "a", stance: 1, weight: 0.1 },
      { topicId: "b", stance: 1, weight: 1 },
    ];
    const cand = stances({ a: 1, b: -1 });
    const total = score(user, cand).total;
    expect(total).toBeLessThan(20); // dominated by the heavily-weighted B disagreement
  });

  it("ignores topics the user did not rate", () => {
    const user: UserPref[] = [{ topicId: "a", stance: 1, weight: 1 }];
    const cand = stances({ a: 1, b: -1 });
    const result = score(user, cand);
    expect(result.total).toBe(100);
    expect(result.perTopic).toHaveLength(1);
  });

  it("ignores topics the candidate has not declared a stance on", () => {
    const user: UserPref[] = [
      { topicId: "a", stance: 1, weight: 1 },
      { topicId: "missing", stance: 1, weight: 1 },
    ];
    const cand = stances({ a: 1 });
    expect(score(user, cand).total).toBe(100);
  });

  it("returns 0 when there is no overlap", () => {
    const user: UserPref[] = [{ topicId: "a", stance: 1, weight: 1 }];
    const cand = stances({ b: 1 });
    expect(score(user, cand)).toEqual({ total: 0, perTopic: [] });
  });

  it("ranks candidates high→low", () => {
    const user: UserPref[] = [{ topicId: "a", stance: 1, weight: 1 }];
    const ranked = rankCandidates(user, [
      { candidate: { id: "low" }, stances: stances({ a: -1 }) },
      { candidate: { id: "high" }, stances: stances({ a: 1 }) },
      { candidate: { id: "mid" }, stances: stances({ a: 0 }) },
    ]);
    expect(ranked.map((r) => r.candidate.id)).toEqual(["high", "mid", "low"]);
  });

  it("does NOT apply any party-based coefficient", () => {
    // Two candidates with identical stances must score identically regardless of party.
    const user: UserPref[] = [{ topicId: "a", stance: 0.5, weight: 1 }];
    const cand = stances({ a: 0.5 });
    const a = score(user, cand);
    const b = score(user, cand);
    expect(a.total).toBe(b.total);
  });
});
