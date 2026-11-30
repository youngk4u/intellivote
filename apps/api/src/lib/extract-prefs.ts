/**
 * Free-form preference extractor.
 *
 * Maps a user's paragraph ("I'm Catholic, pro-life, support unions…") onto
 * the policy-topic taxonomy and returns { topicId, stance, weight, evidence }.
 *
 * Two backends, behind one interface:
 *   - `claudeExtract` — uses Anthropic Claude. Activated when
 *     ANTHROPIC_API_KEY is set.
 *   - `keywordExtract` — phrase-match fallback. No external call. Used
 *     when the API key is missing so dev still works.
 *
 * The output is ALWAYS surfaced back to the user for review before being
 * written to UserPreference. We never silently persist an inferred stance.
 */

export interface ExtractedPref {
  topicSlug: string;
  stance: number;     // -1..+1
  weight: number;     //  0..+1
  evidence: string;   // short quote from the user's text
}

export interface ExtractorInput {
  text: string;
  topics: { slug: string; title: string; leftAnchor: string; rightAnchor: string }[];
}

export async function extractPreferences(input: ExtractorInput): Promise<{ source: "claude" | "keyword"; prefs: ExtractedPref[] }> {
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const prefs = await claudeExtract(input);
      return { source: "claude", prefs };
    } catch (e) {
      console.warn("[extract-prefs] Claude failed, falling back to keyword:", e instanceof Error ? e.message : e);
    }
  }
  return { source: "keyword", prefs: keywordExtract(input) };
}

// ---- Claude backend --------------------------------------------------------

async function claudeExtract({ text, topics }: ExtractorInput): Promise<ExtractedPref[]> {
  // Lazy import so the API doesn't pull in the SDK when the key is unset.
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const schemaList = topics
    .map((t) => `  - ${t.slug}: ${t.title} (−1 = ${t.leftAnchor}; +1 = ${t.rightAnchor})`)
    .join("\n");

  const system = `You convert a user's free-form self-description into a structured preference vector over a fixed taxonomy of policy topics. Your output is shown to the user for REVIEW and EDIT before being saved — so it is far better to return low-confidence guesses (clearly marked) than to return nothing.

For every topic where the user gives ANY relevant signal (direct stance OR identity/lean cue), include a preference. Tiers:

  HIGH-CONFIDENCE (weight 0.7–1.0):
    - The user explicitly names the topic and states a stance ("I'm pro-life", "I oppose new gun laws").
    - Stance ±0.8 to ±1.0 for emphatic language, ±0.5 to ±0.7 for moderate.
    - Evidence is a direct quote.

  LOW-CONFIDENCE / INFERRED (weight 0.25–0.4):
    - Triggered by identity, party lean, religion, profession, region.
    - You SHOULD apply statistically-typical stances for the user's group. Examples:
        "Christian" / "Catholic" / "Evangelical" → mild +0.3 to +0.5 on abortion, religious-freedom, lgbtq.
        "lean Republican" / "conservative" → mild +0.3 to +0.4 on taxes, gun-policy, immigration, public-safety.
        "lean Democrat" / "progressive" / "liberal" → mild -0.3 to -0.4 on climate, healthcare, lgbtq, voting-rights.
        "union member" / "labor" → mild -0.5 on labor, -0.3 on healthcare.
        "libertarian" → +0.5 on taxes, +0.4 on gun-policy.
    - Stance is MODERATE (±0.3–0.5), never extreme.
    - Evidence MUST begin with "Inferred from:" followed by the quote.

If the user says "I don't like [person]" — that is NOT a policy stance by itself, but if combined with a party lean or values cue, factor it into your reasoning.

ABSOLUTELY return at least one inferred pref for ANY of: religion mentioned, party lean mentioned, "conservative"/"liberal"/"libertarian"/"progressive" mentioned. Empty output is reserved ONLY for cases where the user provided no political/identity content whatsoever.

Available topic slugs (use EXACTLY these strings — no underscores, no variations):
${schemaList}

Output STRICT JSON, no prose, no markdown fences. The shape is exactly: { "prefs": [{ "topicSlug": "...", "stance": 0.0, "weight": 0.0, "evidence": "..." }] }.`;

  const resp = await client.messages.create({
    // Haiku is plenty for structured extraction and keeps cost low; swap
    // to claude-sonnet-4-6 if you want more nuance.
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1024,
    system,
    messages: [{ role: "user", content: text }],
  });

  const block = resp.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") throw new Error("no text in Claude response");
  const raw = stripFences(block.text);
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) {
    console.warn("[extract-prefs] Claude returned no JSON object. Raw:", raw.slice(0, 400));
    throw new Error("no JSON object in Claude response");
  }
  const parsed = JSON.parse(m[0]) as { prefs: ExtractedPref[] };

  // Slug normalization — accept underscores or dashes, lowercase.
  const norm = (s: string) => s.toLowerCase().replace(/_/g, "-");
  const validBySlug = new Map(topics.map((t) => [norm(t.slug), t.slug] as const));
  const out = (parsed.prefs ?? [])
    .map((p) => {
      const canonical = validBySlug.get(norm(p.topicSlug ?? ""));
      if (!canonical) return null;
      return {
        topicSlug: canonical,
        stance: clamp(p.stance, -1, 1),
        weight: clamp(p.weight, 0, 1),
        evidence: (p.evidence ?? "").slice(0, 200),
      };
    })
    .filter((p): p is ExtractedPref => p !== null);

  if (out.length === 0) {
    console.warn("[extract-prefs] Claude returned 0 valid prefs. Raw response:", raw.slice(0, 600));
  } else {
    console.log(`[extract-prefs] Claude returned ${out.length} prefs.`);
  }
  return out;
}

function stripFences(s: string): string {
  return s.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Number(n) || 0));
}

// ---- Keyword backend (no LLM) ----------------------------------------------

interface Rule {
  topicSlug: string;
  positive: RegExp[];   // matches push stance toward +1 (right anchor)
  negative: RegExp[];   // matches push stance toward −1 (left anchor)
  importance: RegExp[]; // matches raise weight
}

// Small, transparent rule set. Production swaps this for the LLM path.
const RULES: Rule[] = [
  {
    topicSlug: "abortion",
    positive: [/pro[-\s]?life/i, /\banti[-\s]?abortion\b/i, /ban abortion/i, /restrict abortion/i],
    negative: [/pro[-\s]?choice/i, /reproductive rights?/i, /abortion access/i],
    importance: [/abortion/i],
  },
  {
    topicSlug: "lgbtq",
    positive: [/anti[-\s]?lgbt/i, /traditional marriage/i, /\bopposed? to (?:gay|trans|lgbt)/i],
    negative: [/pro[-\s]?lgbt/i, /\bsupport (?:gay|trans|lgbt)/i, /trans (?:rights|kids|youth) (?:matter|deserve|need)/i],
    importance: [/lgbt|gay|trans|queer/i],
  },
  {
    topicSlug: "religious-freedom",
    positive: [/religious (?:freedom|liberty|expression)/i, /faith[-\s]based/i, /school prayer/i],
    negative: [/separation of church and state/i, /secular government/i],
    importance: [/religion|faith|catholic|protestant|christian|muslim|jewish|hindu|atheist/i],
  },
  {
    topicSlug: "gun-policy",
    positive: [/second amendment/i, /gun rights?/i, /concealed carry/i, /\boppose gun control/i],
    negative: [/gun control/i, /assault weapons? ban/i, /universal background check/i],
    importance: [/gun|firearm/i],
  },
  {
    topicSlug: "healthcare",
    positive: [/private (?:health|insurance|healthcare)/i, /market[-\s]based healthcare/i],
    negative: [/medicare for all/i, /single[-\s]?payer/i, /public option/i, /universal healthcare/i],
    importance: [/healthcare|insurance|medicare|medicaid/i],
  },
  {
    topicSlug: "climate",
    positive: [/oppose climate (?:mandates|regulations)/i, /\bdrill\b/i, /climate hoax/i],
    negative: [/climate (?:change|crisis|action)/i, /green new deal/i, /clean energy/i, /carbon (?:tax|neutral)/i],
    importance: [/climate|carbon|emissions|environment/i],
  },
  {
    topicSlug: "taxes",
    positive: [/lower taxes?/i, /tax cuts?/i, /smaller government/i],
    negative: [/tax the (?:rich|wealthy)/i, /progressive taxation/i, /higher taxes? on/i],
    importance: [/tax|taxation/i],
  },
  {
    topicSlug: "immigration",
    positive: [/border security/i, /strict immigration/i, /deport/i, /illegal immigrant/i, /end sanctuary/i],
    negative: [/path(?:way)? to citizenship/i, /pro[-\s]?immigrant/i, /sanctuary cit/i, /\bdaca\b/i],
    importance: [/immigration|immigrant|border/i],
  },
  {
    topicSlug: "education",
    positive: [/school choice/i, /vouchers?/i, /charter schools?/i],
    negative: [/public schools?/i, /teacher (?:union|funding)/i, /more (?:school )?funding/i],
    importance: [/school|education|teacher/i],
  },
  {
    topicSlug: "public-safety",
    positive: [/(?:hire|more) police/i, /tough on crime/i, /law and order/i, /broken windows/i],
    negative: [/defund (?:the )?police/i, /police reform/i, /alternative(?:s)? to (?:incarceration|policing)/i],
    importance: [/police|crime|safety/i],
  },
  {
    topicSlug: "voting-rights",
    positive: [/voter id/i, /tighten election/i, /restrict mail/i, /signature match/i],
    negative: [/expand voting/i, /same[-\s]day registration/i, /mail[-\s]in voting/i, /voting rights/i],
    importance: [/voting|election|ballot/i],
  },
  {
    topicSlug: "labor",
    positive: [/right[-\s]to[-\s]work/i, /\boppose unions?\b/i, /flexible labor/i],
    negative: [/\bsupport unions?\b/i, /pro[-\s]?union/i, /collective bargaining/i, /minimum wage/i, /raise the wage/i],
    importance: [/union|wage|labor|worker/i],
  },
];

const STRONG = /\b(strongly|deeply|absolutely|firmly|above all|single[-\s]?issue|most important|always)\b/i;
const WEAK   = /\b(somewhat|mostly|lean|kind of|sort of|a bit|generally)\b/i;

/**
 * Identity-based inferences. Matches broad signals — religion, party
 * lean, profession — and pushes mild stances on adjacent topics. Lower
 * weight than direct stance matches; evidence always prefixed
 * "Inferred from:" so the user sees this is a guess.
 *
 * Stance values are intentionally modest (±0.3 to ±0.5) — these are
 * statistical priors, not the user's own words.
 */
interface IdentityRule {
  match: RegExp;
  label: string;        // short tag for the evidence quote
  inferences: { topicSlug: string; stance: number }[];
}
const IDENTITY_RULES: IdentityRule[] = [
  {
    match: /\b(christian|catholic|protestant|evangelical|baptist|methodist|mormon|lds)\b/i,
    label: "Christian identity",
    inferences: [
      { topicSlug: "abortion",          stance: +0.4 },
      { topicSlug: "religious-freedom", stance: +0.4 },
      { topicSlug: "lgbtq",             stance: +0.2 },
    ],
  },
  {
    match: /\b(lean(?:ing)? republican|lean(?:ing)? right|conservative|gop|right[-\s]?wing)\b/i,
    label: "Republican lean",
    inferences: [
      { topicSlug: "taxes",         stance: +0.4 },
      { topicSlug: "gun-policy",    stance: +0.4 },
      { topicSlug: "immigration",   stance: +0.3 },
      { topicSlug: "public-safety", stance: +0.3 },
    ],
  },
  {
    match: /\b(lean(?:ing)? democrat|lean(?:ing)? left|liberal|progressive|left[-\s]?wing)\b/i,
    label: "Democratic lean",
    inferences: [
      { topicSlug: "climate",      stance: -0.4 },
      { topicSlug: "healthcare",   stance: -0.4 },
      { topicSlug: "lgbtq",        stance: -0.4 },
      { topicSlug: "voting-rights",stance: -0.3 },
    ],
  },
  {
    match: /\b(union (?:member|worker)|labor union|teamster|uaw|seiu)\b/i,
    label: "Union member identity",
    inferences: [
      { topicSlug: "labor",      stance: -0.6 },
      { topicSlug: "healthcare", stance: -0.3 },
    ],
  },
  {
    match: /\b(libertarian|small[-\s]?government)\b/i,
    label: "Libertarian lean",
    inferences: [
      { topicSlug: "taxes",      stance: +0.6 },
      { topicSlug: "gun-policy", stance: +0.5 },
    ],
  },
];

function keywordExtract({ text }: ExtractorInput): ExtractedPref[] {
  const out = new Map<string, ExtractedPref>();
  const sentences = text.split(/(?<=[.!?])\s+|\n+/);

  // 1. Direct stance rules (high-confidence)
  for (const rule of RULES) {
    let stance = 0, weight = 0;
    let evidence = "";
    let hits = 0;
    for (const sent of sentences) {
      const matchesPos = rule.positive.some((re) => re.test(sent));
      const matchesNeg = rule.negative.some((re) => re.test(sent));
      if (!matchesPos && !matchesNeg) continue;
      hits += 1;
      stance += matchesPos ? 0.7 : -0.7;
      if (!evidence) evidence = sent.trim().slice(0, 200);
      if (STRONG.test(sent)) weight += 0.35;
      else if (WEAK.test(sent)) weight += 0.15;
      else weight += 0.25;
    }
    if (hits === 0) continue;
    out.set(rule.topicSlug, {
      topicSlug: rule.topicSlug,
      stance: clamp(stance / hits, -1, 1),
      weight: clamp(weight, 0, 1),
      evidence,
    });
  }

  // 2. Identity inferences (low-confidence) — never overwrite a direct stance.
  for (const id of IDENTITY_RULES) {
    if (!id.match.test(text)) continue;
    const m = text.match(id.match);
    const evidence = `Inferred from: ${id.label}${m ? ` ("${m[0]}")` : ""}`;
    for (const inf of id.inferences) {
      if (out.has(inf.topicSlug)) continue; // direct rule wins
      out.set(inf.topicSlug, {
        topicSlug: inf.topicSlug,
        stance: clamp(inf.stance, -1, 1),
        weight: 0.3,
        evidence,
      });
    }
  }

  return [...out.values()];
}
