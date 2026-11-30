/**
 * Non-biased recommendation engine.
 *
 * Pure functions only — no I/O, no DB, no globals. The caller is
 * responsible for fetching the user's preferences and the candidate's
 * stances and passing them in. This keeps the engine trivially testable
 * and lets us move it to a queued job at scale (see ARCHITECTURE.md §10).
 *
 * Rules:
 *  - Scores are computed only over topics the user has rated. Missing
 *    user ratings do NOT count as zeros — that would tilt results.
 *  - No party, name, or candidate-level coefficient is ever applied.
 *  - The per-topic breakdown returned alongside the score is always
 *    surfaced to the user, so they can see exactly why a candidate scored
 *    the way they did.
 */
import type { TopicScoreBreakdown } from "@iv/types";

export interface UserPref {
  topicId: string;
  stance: number; // -1..+1
  weight: number; //  0..+1
  // When true, a candidate who disagrees significantly on this topic (agreement < 0.5)
  // forces the total score down to "Weak match" (39) regardless of other agreement.
  dealbreaker?: boolean;
}

export interface CandidateStance {
  topicId: string;
  topicTitle: string;
  stanceScore: number; // -1..+1
  citationUrls: string[];
}

export interface ScoreResult {
  total: number; // 0..100
  perTopic: TopicScoreBreakdown[];
}

/**
 * Compute the recommendation score for a single (user, candidate) pair.
 *
 * Algorithm:
 *   For each topic the user has rated AND the candidate has a stance for:
 *     agreement  = 1 - |userStance - candidateStance| / 2     (0..1)
 *     contribution = agreement * userWeight
 *   total = (Σ contribution / Σ userWeight) * 100
 *
 * If the user has rated topics but none overlap with the candidate's
 * stances, total is 0 and perTopic is empty.
 */
export function score(user: UserPref[], stances: CandidateStance[]): ScoreResult {
  const stanceByTopic = new Map<string, CandidateStance>();
  for (const stance of stances) {
    const citationUrls = stance.citationUrls.filter((url) => /^https?:\/\//i.test(url));
    if (citationUrls.length) stanceByTopic.set(stance.topicId, { ...stance, citationUrls });
  }
  const perTopic: TopicScoreBreakdown[] = [];

  let weightedSum = 0;
  let weightTotal = 0;
  let dealbreakerViolated = false;

  for (const pref of user) {
    if (pref.weight <= 0) continue;
    const cand = stanceByTopic.get(pref.topicId);
    if (!cand) continue;

    const agreement = 1 - Math.abs(pref.stance - cand.stanceScore) / 2;
    const contribution = agreement * pref.weight;

    weightedSum += contribution;
    weightTotal += pref.weight;

    // Dealbreaker check — if the user flagged this topic as non-negotiable
    // and the candidate disagrees meaningfully on it, we'll cap the total
    // below regardless of how well they align elsewhere.
    const violated = !!(pref.dealbreaker && agreement < 0.5);
    if (violated) dealbreakerViolated = true;

    perTopic.push({
      topicId: pref.topicId,
      topicTitle: cand.topicTitle,
      userStance: pref.stance,
      userWeight: pref.weight,
      candidateStance: cand.stanceScore,
      agreement,
      contribution,
      citationUrls: cand.citationUrls,
      dealbreakerViolated: violated || undefined,
    });
  }

  let total = weightTotal === 0 ? 0 : (weightedSum / weightTotal) * 100;
  // Cap to 39 ("Weak match" floor) when a dealbreaker disagreement occurred.
  if (dealbreakerViolated && total > 39) total = 39;
  // Sort by absolute contribution magnitude so the most-impactful topics surface first.
  perTopic.sort((a, b) => b.contribution - a.contribution);
  return { total: round1(total), perTopic };
}

/**
 * Convenience: score many candidates at once and return them sorted high→low.
 */
export function rankCandidates<T extends { id: string }>(
  user: UserPref[],
  candidates: { candidate: T; stances: CandidateStance[] }[],
): { candidate: T; result: ScoreResult }[] {
  return candidates
    .map(({ candidate, stances }) => ({ candidate, result: score(user, stances) }))
    .sort((a, b) => b.result.total - a.result.total);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

// Re-export the surprises detector. Use a named re-export (not `export *`)
// because tsx's ESM resolver doesn't always pick up star re-exports
// across files inside the same package.
export { detectSurprises } from "./surprises.js";
export type {
  CandidateStanceLite,
  PartyBaseline,
  SurpriseFinding,
  DetectSurprisesInput,
} from "./surprises.js";
