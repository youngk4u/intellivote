/**
 * Statement bank for the swipe quiz. Each statement is one plain-English
 * sentence the user agrees or disagrees with. The mapping:
 *
 *   - `topicSlug` — which policy topic the statement informs.
 *   - `agreeStance` — the stance score (-1..+1) to apply when the user
 *     swipes AGREE. Disagree applies the opposite. Skip applies nothing.
 *
 * Polarity convention: negative stance = left, positive = right.
 *
 * Two statements per topic where useful — one phrased from each direction
 * — so a user gets multiple signals on the same axis. Their answers are
 * averaged into the final UserPreference.
 */
export interface Statement {
  id: string;
  text: string;
  topicSlug: string;
  agreeStance: number;
}

export const STATEMENTS: Statement[] = [
  // Healthcare
  { id: "h1", topicSlug: "healthcare", text: "The government should guarantee health coverage for everyone, even if it raises taxes.", agreeStance: -0.8 },
  { id: "h2", topicSlug: "healthcare", text: "A free-market healthcare system delivers better outcomes than a government-run one.", agreeStance: 0.7 },

  // Climate
  { id: "c1", topicSlug: "climate", text: "Climate change is an urgent crisis that requires major government action now.", agreeStance: -0.9 },
  { id: "c2", topicSlug: "climate", text: "Environmental regulations cost more jobs than they create.", agreeStance: 0.7 },

  // Taxes
  { id: "t1", topicSlug: "taxes", text: "The wealthy should pay a higher share in taxes than they do today.", agreeStance: -0.8 },
  { id: "t2", topicSlug: "taxes", text: "Lower taxes — especially on businesses — would do more good than higher ones.", agreeStance: 0.8 },

  // Immigration
  { id: "i1", topicSlug: "immigration", text: "We should expand pathways for immigrants to come live and work here legally.", agreeStance: -0.7 },
  { id: "i2", topicSlug: "immigration", text: "Border security must come before any other immigration reform.", agreeStance: 0.7 },

  // Education
  { id: "e1", topicSlug: "education", text: "Public schools need more funding, even if it means raising taxes.", agreeStance: -0.7 },
  { id: "e2", topicSlug: "education", text: "Parents should be able to use public money to send their kids to private or religious schools.", agreeStance: 0.7 },

  // Public safety
  { id: "ps1", topicSlug: "public-safety", text: "Police departments need more accountability, even if it means less aggressive policing.", agreeStance: -0.7 },
  { id: "ps2", topicSlug: "public-safety", text: "Police need stronger backing and tougher sentencing to keep neighborhoods safe.", agreeStance: 0.7 },

  // Abortion
  { id: "a1", topicSlug: "abortion", text: "Abortion should remain a legal choice between a woman and her doctor.", agreeStance: -0.8 },
  { id: "a2", topicSlug: "abortion", text: "Most abortions should be illegal, with limited exceptions.", agreeStance: 0.8 },

  // LGBTQ+
  { id: "l1", topicSlug: "lgbtq", text: "Same-sex couples and transgender people should have the same legal protections as anyone else.", agreeStance: -0.8 },
  { id: "l2", topicSlug: "lgbtq", text: "Some LGBTQ+ policies have gone too far and need to be rolled back.", agreeStance: 0.7 },

  // Gun policy
  { id: "g1", topicSlug: "gun-policy", text: "We need stronger gun-control laws, including limits on certain firearms.", agreeStance: -0.8 },
  { id: "g2", topicSlug: "gun-policy", text: "The right to own firearms is fundamental and shouldn't face new restrictions.", agreeStance: 0.8 },

  // Religious freedom
  { id: "rf1", topicSlug: "religious-freedom", text: "Religion should stay out of laws and public schools.", agreeStance: -0.6 },
  { id: "rf2", topicSlug: "religious-freedom", text: "Religious people and institutions deserve broad legal protections for their beliefs.", agreeStance: 0.7 },

  // Voting rights
  { id: "vr1", topicSlug: "voting-rights", text: "We should make voting easier with same-day registration and expanded mail-in voting.", agreeStance: -0.7 },
  { id: "vr2", topicSlug: "voting-rights", text: "Strict voter-ID laws are necessary to protect election integrity.", agreeStance: 0.7 },

  // Labor
  { id: "lb1", topicSlug: "labor", text: "Workers benefit when unions are strong.", agreeStance: -0.7 },
  { id: "lb2", topicSlug: "labor", text: "States should let workers opt out of joining a union even if their workplace is unionized.", agreeStance: 0.7 },
];
