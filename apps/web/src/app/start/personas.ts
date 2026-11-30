/**
 * Pre-built voter personas — used by the /start wizard as a 10-second
 * alternative to the slider quiz. Each persona seeds the topic state;
 * the user can then tweak any individual slider before saving.
 *
 * Polarity convention: negative stance = left-leaning, positive = right-leaning.
 * Weights are 0.7 by default; raise to 0.9 for issues that define the persona.
 *
 * These are intentionally caricatured — they're starting points, not labels.
 */
export interface PersonaStance { stance: number; weight: number }
export interface Persona {
  id: string;
  name: string;
  blurb: string;
  icon: "sparkles" | "shield" | "bolt" | "checklist";
  stancesBySlug: Record<string, PersonaStance>;
}

export const PERSONAS: Persona[] = [
  {
    id: "progressive",
    name: "Progressive",
    blurb: "Climate action, expanded healthcare, social equity.",
    icon: "sparkles",
    stancesBySlug: {
      healthcare:        { stance: -0.8, weight: 0.9 },
      climate:           { stance: -0.9, weight: 0.9 },
      taxes:             { stance: -0.6, weight: 0.7 },
      immigration:       { stance: -0.6, weight: 0.7 },
      education:         { stance: -0.6, weight: 0.7 },
      "public-safety":   { stance: -0.3, weight: 0.6 },
      abortion:          { stance: -0.8, weight: 0.8 },
      lgbtq:             { stance: -0.8, weight: 0.8 },
      "gun-policy":      { stance: -0.7, weight: 0.7 },
      "religious-freedom": { stance: -0.3, weight: 0.5 },
      "voting-rights":   { stance: -0.7, weight: 0.7 },
      labor:             { stance: -0.7, weight: 0.7 },
    },
  },
  {
    id: "conservative",
    name: "Conservative",
    blurb: "Lower taxes, traditional values, strong borders.",
    icon: "shield",
    stancesBySlug: {
      healthcare:        { stance:  0.5, weight: 0.7 },
      climate:           { stance:  0.3, weight: 0.5 },
      taxes:             { stance:  0.8, weight: 0.9 },
      immigration:       { stance:  0.7, weight: 0.8 },
      education:         { stance:  0.5, weight: 0.6 },
      "public-safety":   { stance:  0.7, weight: 0.8 },
      abortion:          { stance:  0.8, weight: 0.9 },
      lgbtq:             { stance:  0.3, weight: 0.5 },
      "gun-policy":      { stance:  0.8, weight: 0.8 },
      "religious-freedom": { stance:  0.7, weight: 0.8 },
      "voting-rights":   { stance:  0.5, weight: 0.6 },
      labor:             { stance:  0.4, weight: 0.5 },
    },
  },
  {
    id: "libertarian",
    name: "Libertarian",
    blurb: "Free markets, individual liberty, less government.",
    icon: "bolt",
    stancesBySlug: {
      healthcare:        { stance:  0.6, weight: 0.7 },
      climate:           { stance:  0.2, weight: 0.5 },
      taxes:             { stance:  0.9, weight: 0.9 },
      immigration:       { stance: -0.2, weight: 0.6 },
      education:         { stance:  0.5, weight: 0.6 },
      "public-safety":   { stance:  0.0, weight: 0.5 },
      abortion:          { stance: -0.1, weight: 0.4 },
      lgbtq:             { stance: -0.3, weight: 0.5 },
      "gun-policy":      { stance:  0.8, weight: 0.8 },
      "religious-freedom": { stance:  0.4, weight: 0.5 },
      "voting-rights":   { stance:  0.0, weight: 0.4 },
      labor:             { stance:  0.4, weight: 0.5 },
    },
  },
  {
    id: "centrist",
    name: "Pragmatic centrist",
    blurb: "Results over ideology — moderate on most issues.",
    icon: "checklist",
    stancesBySlug: {
      healthcare:        { stance: -0.2, weight: 0.6 },
      climate:           { stance: -0.3, weight: 0.6 },
      taxes:             { stance:  0.0, weight: 0.5 },
      immigration:       { stance:  0.0, weight: 0.5 },
      education:         { stance: -0.1, weight: 0.5 },
      "public-safety":   { stance:  0.1, weight: 0.5 },
      abortion:          { stance: -0.1, weight: 0.5 },
      lgbtq:             { stance: -0.2, weight: 0.5 },
      "gun-policy":      { stance: -0.1, weight: 0.5 },
      "religious-freedom": { stance:  0.0, weight: 0.4 },
      "voting-rights":   { stance: -0.2, weight: 0.5 },
      labor:             { stance: -0.1, weight: 0.5 },
    },
  },
];
