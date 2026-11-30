/**
 * Fair-ads rotation.
 *
 * Core invariant: within a single race's ad slot, every candidate that has
 * an active campaign receives an EQUAL share of impressions. Bids do not
 * influence within-race share — bids only affect how often a candidate's
 * creative wins slots in OTHER races.
 *
 * The function is pure: it takes the current per-candidate impression
 * counts (e.g., loaded from Redis) and returns the candidate that should
 * be served next, plus the updated counts the caller should persist.
 */

export interface AdRotationInput {
  candidateIds: string[]; // active candidates eligible for this slot
  impressionCounts: Record<string, number>; // current count per candidate (defaults to 0)
  // Deterministic tiebreaker — pass the impression timestamp or request id
  // to make tests reproducible. In production this is just `Date.now()`.
  tiebreakerSeed?: number;
}

export interface AdRotationResult {
  servedCandidateId: string;
  newImpressionCounts: Record<string, number>;
  // Per-candidate share over the current window. Always sums to ~1.
  shareSnapshot: Record<string, number>;
}

export function pickNextCandidate(input: AdRotationInput): AdRotationResult {
  if (input.candidateIds.length === 0) {
    throw new Error("pickNextCandidate: no eligible candidates");
  }
  // Find the minimum impression count; serve any candidate at that count.
  // This guarantees that no candidate ever gets more than (min+1) impressions,
  // which means equal share over the long run regardless of arrival order.
  const counts = input.candidateIds.map((id) => ({
    id,
    n: input.impressionCounts[id] ?? 0,
  }));

  const min = Math.min(...counts.map((c) => c.n));
  const eligible = counts.filter((c) => c.n === min).map((c) => c.id);

  // Deterministic tiebreaker: rotate by seed across the eligible set.
  const seed = input.tiebreakerSeed ?? 0;
  const chosen = eligible[seed % eligible.length]!;

  const newCounts = { ...input.impressionCounts, [chosen]: (input.impressionCounts[chosen] ?? 0) + 1 };

  const total = Object.values(newCounts).reduce((s, n) => s + n, 0);
  const shareSnapshot: Record<string, number> = {};
  for (const id of input.candidateIds) {
    shareSnapshot[id] = total === 0 ? 0 : (newCounts[id] ?? 0) / total;
  }

  return { servedCandidateId: chosen, newImpressionCounts: newCounts, shareSnapshot };
}

/**
 * Audit helper: returns true iff every candidate's share is within
 * `tolerance` of the equal-share ideal (1/N). Used by the public
 * /transparency/ads endpoint and by tests.
 */
export function isFairShare(counts: Record<string, number>, tolerance = 0.02): boolean {
  const ids = Object.keys(counts);
  if (ids.length === 0) return true;
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  if (total === 0) return true;
  const ideal = 1 / ids.length;
  return ids.every((id) => Math.abs((counts[id] ?? 0) / total - ideal) <= tolerance);
}
