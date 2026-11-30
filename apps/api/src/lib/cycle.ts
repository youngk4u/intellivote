/**
 * Election-cycle awareness for the 2026 California cycle.
 *
 * Every sync job used to hard-code "June 2026 Primary". Once the primary
 * passed, the app kept showing the primary ballot. This module is the single
 * place that knows which phase of the cycle we're in, so every adapter and
 * job labels its Election rows correctly and can apply phase-specific rules
 * (e.g. only the top-two advance to the November ballot).
 *
 * Override for testing / re-syncing an old phase:
 *   IV_ELECTION_PHASE=primary pnpm sync:wiki:ca-house
 */

export type Phase = "primary" | "general";

export interface PhaseElection {
  phase: Phase;
  /** ISO date of Election Day for this phase. */
  date: string;
  /** Human-readable label suffix, e.g. "June 2, 2026 Primary". */
  label: string;
}

export const CA_2026: Record<Phase, PhaseElection> = {
  primary: { phase: "primary", date: "2026-06-02", label: "June 2, 2026 Primary" },
  general: { phase: "general", date: "2026-11-03", label: "November 3, 2026 General Election" },
};

/**
 * Which phase are we in? The general phase starts the day after the primary
 * (results take weeks to certify, but the *ballot* people need to prepare
 * for is already the November one).
 */
export function currentPhase(today: Date = new Date()): Phase {
  const forced = process.env.IV_ELECTION_PHASE;
  if (forced === "primary" || forced === "general") return forced;
  const todayIso = today.toISOString().slice(0, 10);
  return todayIso > CA_2026.primary.date ? "general" : "primary";
}

export function currentElection(today: Date = new Date()): PhaseElection {
  return CA_2026[currentPhase(today)];
}

/** "California U.S. House — November 3, 2026 General Election" */
export function electionName(prefix: string, phase: Phase = currentPhase()): string {
  return `${prefix} — ${CA_2026[phase].label}`;
}

export function electionDate(phase: Phase = currentPhase()): Date {
  return new Date(CA_2026[phase].date);
}

/**
 * Normalize a candidate name for roster matching: lowercase, strip
 * accents, punctuation, middle initials and suffixes.
 *   "Barri Worth Girvan" / "Barri W. Girvan" / "BARRI GIRVAN" → "barri girvan"
 */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w\s]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, "")
    .replace(/\b[a-z]\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when `name` matches any entry in `roster` (by normalized key, tolerant of middle names). */
export function inRoster(name: string, roster: string[]): boolean {
  const k = nameKey(name);
  return roster.some((r) => {
    const rk = nameKey(r);
    if (rk === k) return true;
    // Tolerate an extra middle name on either side: compare first+last tokens.
    const a = k.split(" "), b = rk.split(" ");
    return a.length >= 2 && b.length >= 2 && a[0] === b[0] && a.at(-1) === b.at(-1);
  });
}
