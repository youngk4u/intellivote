/**
 * Moderation rule engine — pure functions, no I/O.
 *
 * The two pieces:
 *  1. `prefilter` — synchronous classifier that runs at submission time.
 *     Auto-flags PII / slurs / threats. Anything flagged still goes into
 *     PENDING (not auto-rejected) so a human reviews it.
 *  2. `decideOutcome` — given the moderator decisions on a single
 *     submission, returns whether it should be APPROVED, REJECTED, or
 *     remain PENDING. Enforces the bipartisan sign-off rule:
 *
 *        APPROVE: any single APPROVE decision is enough.
 *        REJECT:  requires TWO REJECT decisions from moderators with
 *                 DIFFERENT declared leans (or one LEFT + one RIGHT
 *                 explicitly). This protects against a politically-aligned
 *                 cabal taking content down.
 *
 * The rule is deliberately asymmetric: keeping speech up is the default.
 */

export type Lean = "LEFT" | "CENTER" | "RIGHT";
export type Verdict = "APPROVE" | "REJECT";
export type Outcome = "APPROVED" | "REJECTED" | "PENDING";

export interface Decision {
  moderatorId: string;
  lean: Lean;
  verdict: Verdict;
}

export function decideOutcome(decisions: Decision[]): Outcome {
  if (decisions.some((d) => d.verdict === "APPROVE")) return "APPROVED";

  const rejects = decisions.filter((d) => d.verdict === "REJECT");
  if (rejects.length < 2) return "PENDING";

  // Need two REJECTs with different leans.
  const leans = new Set(rejects.map((r) => r.lean));
  if (leans.size >= 2) return "REJECTED";

  // Fallback: if all rejects share a lean, still PENDING — we want
  // cross-aisle agreement before taking content down.
  return "PENDING";
}

// ---- Pre-filter ------------------------------------------------------------

const SLUR_PATTERNS = [
  // Intentionally vague — production replaces this with a maintained list
  // (Perspective API, OpenAI moderation, Hatebase, etc.). MVP guards a few
  // obvious categories without trying to be exhaustive.
  /\b(kill|murder|shoot)\s+(him|her|them|all)\b/i,
];
const PII_PATTERNS = [
  /\b\d{3}-\d{2}-\d{4}\b/,                 // SSN-shaped
  /\b\d{16}\b/,                             // bare 16-digit credit-card
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i, // email — flag, do not block
];

export interface PrefilterResult {
  flagged: boolean;
  reasons: string[];
}

export function prefilter(body: string): PrefilterResult {
  const reasons: string[] = [];
  if (SLUR_PATTERNS.some((re) => re.test(body))) reasons.push("violent_language");
  if (PII_PATTERNS.some((re) => re.test(body))) reasons.push("possible_pii");
  if (body.length < 20) reasons.push("too_short");
  return { flagged: reasons.length > 0, reasons };
}
