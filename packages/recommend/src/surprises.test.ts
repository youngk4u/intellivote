import { describe, expect, it } from "vitest";
import { detectSurprises } from "./surprises.js";

const baseline = {
  byTopicSlug: {
    healthcare: -0.6,
    abortion: -0.7,
    "gun-policy": -0.6,
  },
};

const stance = (topicSlug: string, score: number) => ({
  topicId: topicSlug, topicTitle: topicSlug, topicSlug, stanceScore: score,
});

describe("surprises detector", () => {
  it("flags a stance that crosses the party line", () => {
    const out = detectSurprises({
      candidateStances: [stance("abortion", +0.6)], // expected −0.7
      baseline,
    });
    expect(out).toHaveLength(1);
    expect(out[0]!.direction).toBe("more-right");
    expect(out[0]!.severity).toBe("strong"); // deviation 1.3
  });

  it("ignores stances within tolerance", () => {
    const out = detectSurprises({
      candidateStances: [stance("healthcare", -0.5)], // expected −0.6 → 0.1 gap
      baseline,
    });
    expect(out).toEqual([]);
  });

  it("returns empty when baseline is null", () => {
    expect(detectSurprises({ candidateStances: [stance("abortion", 0.9)], baseline: null })).toEqual([]);
  });

  it("sorts findings by deviation desc", () => {
    const out = detectSurprises({
      candidateStances: [
        stance("healthcare", 0.0),   // deviation 0.6
        stance("abortion",  +0.7),   // deviation 1.4
        stance("gun-policy", -0.2),  // deviation 0.4
      ],
      baseline,
    });
    expect(out.map((f) => f.topicId)).toEqual(["abortion", "healthcare", "gun-policy"]);
  });
});
