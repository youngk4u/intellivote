/**
 * "What might surprise you" detector.
 *
 * Given a candidate's stance vector and a party-baseline lookup, returns
 * the topics where the candidate notably deviates from the typical
 * position of their party. Designed to break party-line assumptions:
 * "this Republican is actually pro-choice", "this Democrat opposes new
 * gun laws", etc.
 *
 * Pure function — no I/O. Same shape contract as @iv/recommend/score so
 * it composes with the rest of the engine.
 */

export interface CandidateStanceLite {
  topicId: string;
  topicTitle: string;
  stanceScore: number;          // −1..+1
}

export interface PartyBaseline {
  // Map of topicSlug -> expected stance (−1..+1).
  byTopicSlug: Record<string, number>;
}

export interface SurpriseFinding {
  topicId: string;
  topicTitle: string;
  candidateStance: number;
  baselineStance: number;
  deviation: number;             // absolute gap
  direction: "more-left" | "more-right";
  /** Severity tier — useful for surfacing only the most notable. */
  severity: "notable" | "strong";
}

export interface DetectSurprisesInput {
  candidateStances: (CandidateStanceLite & { topicSlug: string })[];
  baseline: PartyBaseline | null;
  /** Minimum absolute gap to count as "notable". Default 0.4. */
  minDeviation?: number;
  /** Minimum absolute gap to count as "strong". Default 0.7. */
  strongDeviation?: number;
}

export function detectSurprises(input: DetectSurprisesInput): SurpriseFinding[] {
  const { candidateStances, baseline } = input;
  if (!baseline) return [];
  const minDev = input.minDeviation ?? 0.4;
  const strongDev = input.strongDeviation ?? 0.7;

  const findings: SurpriseFinding[] = [];
  // Floating-point tolerance: -0.2 − (−0.6) yields 0.39999… in JS, which
  // would spuriously filter out an exactly-on-threshold case.
  const EPS = 1e-9;
  for (const s of candidateStances) {
    const expected = baseline.byTopicSlug[s.topicSlug];
    if (typeof expected !== "number") continue;
    const deviation = s.stanceScore - expected;
    const abs = Math.abs(deviation);
    if (abs + EPS < minDev) continue;
    findings.push({
      topicId: s.topicId,
      topicTitle: s.topicTitle,
      candidateStance: s.stanceScore,
      baselineStance: expected,
      deviation: abs,
      direction: deviation < 0 ? "more-left" : "more-right",
      severity: abs >= strongDev ? "strong" : "notable",
    });
  }
  // Strongest deviations first.
  findings.sort((a, b) => b.deviation - a.deviation);
  return findings;
}
