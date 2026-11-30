/**
 * "Typical party stance" lookup used by the surprises detector.
 *
 * Source: synthesized from major-party national platforms (DNC 2024,
 * RNC 2024) and recent congressional voting patterns. Approximate by
 * design — the point is to detect candidates who deviate noticeably
 * from their party's average, not to encode a precise score.
 *
 * Values are −1..+1 on the same axis as PolicyTopic.leftAnchor → rightAnchor.
 * Independents intentionally have no baseline (no party expectation to deviate from).
 */

export const PARTY_BASELINES: Record<string, Record<string, number>> = {
  DEMOCRATIC: {
    "healthcare":         -0.6,
    "climate":            -0.7,
    "taxes":              -0.4,
    "immigration":        -0.5,
    "education":          -0.5,
    "public-safety":      -0.3,
    "abortion":           -0.8,
    "lgbtq":              -0.7,
    "gun-policy":         -0.6,
    "religious-freedom":  -0.4,
    "voting-rights":      -0.7,
    "labor":              -0.7,
  },
  REPUBLICAN: {
    "healthcare":         +0.5,
    "climate":            +0.4,
    "taxes":              +0.6,
    "immigration":        +0.6,
    "education":          +0.5,
    "public-safety":      +0.6,
    "abortion":           +0.7,
    "lgbtq":              +0.3,
    "gun-policy":         +0.7,
    "religious-freedom":  +0.6,
    "voting-rights":      +0.5,
    "labor":              +0.4,
  },
  LIBERTARIAN: {
    "healthcare":         +0.6,
    "climate":            +0.2,
    "taxes":              +0.8,
    "immigration":        -0.2,
    "education":          +0.6,
    "public-safety":      +0.1,
    "abortion":           +0.0,
    "lgbtq":              -0.4,
    "gun-policy":         +0.8,
    "religious-freedom":  +0.4,
    "voting-rights":      +0.0,
    "labor":              +0.6,
  },
  GREEN: {
    "healthcare":         -0.8,
    "climate":            -0.9,
    "taxes":              -0.6,
    "immigration":        -0.7,
    "education":          -0.7,
    "public-safety":      -0.6,
    "abortion":           -0.8,
    "lgbtq":              -0.8,
    "gun-policy":         -0.7,
    "religious-freedom":  -0.5,
    "voting-rights":      -0.8,
    "labor":              -0.8,
  },
};

export function getPartyBaseline(party: string): { byTopicSlug: Record<string, number> } | null {
  const base = PARTY_BASELINES[party];
  if (!base) return null;
  return { byTopicSlug: base };
}
