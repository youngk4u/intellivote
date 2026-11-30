import { describe, expect, it } from "vitest";
import { decideOutcome, prefilter } from "./moderation-rule.js";

describe("moderation outcome", () => {
  it("a single approval is enough to publish", () => {
    expect(decideOutcome([{ moderatorId: "m1", lean: "LEFT", verdict: "APPROVE" }])).toBe("APPROVED");
  });

  it("one REJECT alone leaves it pending", () => {
    expect(decideOutcome([{ moderatorId: "m1", lean: "LEFT", verdict: "REJECT" }])).toBe("PENDING");
  });

  it("two REJECTs from the SAME lean are not enough — cross-aisle required", () => {
    expect(
      decideOutcome([
        { moderatorId: "m1", lean: "LEFT", verdict: "REJECT" },
        { moderatorId: "m2", lean: "LEFT", verdict: "REJECT" },
      ]),
    ).toBe("PENDING");
  });

  it("two REJECTs from different leans take it down", () => {
    expect(
      decideOutcome([
        { moderatorId: "m1", lean: "LEFT", verdict: "REJECT" },
        { moderatorId: "m2", lean: "RIGHT", verdict: "REJECT" },
      ]),
    ).toBe("REJECTED");
  });

  it("CENTER + LEFT REJECTs count as cross-aisle", () => {
    expect(
      decideOutcome([
        { moderatorId: "m1", lean: "LEFT", verdict: "REJECT" },
        { moderatorId: "m2", lean: "CENTER", verdict: "REJECT" },
      ]),
    ).toBe("REJECTED");
  });

  it("approval beats rejection — speech-preserving default", () => {
    expect(
      decideOutcome([
        { moderatorId: "m1", lean: "LEFT", verdict: "REJECT" },
        { moderatorId: "m2", lean: "RIGHT", verdict: "REJECT" },
        { moderatorId: "m3", lean: "CENTER", verdict: "APPROVE" },
      ]),
    ).toBe("APPROVED");
  });
});

describe("moderation prefilter", () => {
  it("flags violent language", () => {
    expect(prefilter("you should kill him for that").flagged).toBe(true);
  });
  it("flags SSN-shaped numbers", () => {
    expect(prefilter("they leaked my SSN 123-45-6789 publicly today, see").reasons).toContain("possible_pii");
  });
  it("flags too-short bodies", () => {
    expect(prefilter("nope").reasons).toContain("too_short");
  });
  it("lets normal arguments through", () => {
    const r = prefilter("I disagree with the candidate's stance on transit funding because the projected ridership numbers don't justify the bond size.");
    expect(r.flagged).toBe(false);
  });
});
