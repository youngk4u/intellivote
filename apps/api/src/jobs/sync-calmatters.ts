/**
 * CalMatters Voter Guide sync.
 *
 * For each office covered by the voter guide:
 *  1. Fetch + parse the page → list of candidates with bio, party, title,
 *     endorsements, related links.
 *  2. Match each parsed candidate to a Candidate row in our DB by
 *     normalized name within the matching office's Race.
 *  3. Enrich the DB row: longBio, currentTitle, endorsements (merged),
 *     photoUrl (only if we don't already have one).
 *  4. Run Claude over the bio paragraph + endorsements to extract
 *     policy stances. Write CandidateStance rows with citations
 *     labeled "CalMatters Voter Guide" pointing to the office URL.
 *
 * Unmatched candidates (e.g. someone CalMatters covers but our DB doesn't)
 * are logged at the end so the curator can decide whether to add them.
 *
 * Usage:
 *   pnpm sync:calmatters                # all offices
 *   pnpm sync:calmatters governor       # one office
 *   pnpm sync:calmatters --force        # re-extract stances even if recent
 */
import { prisma } from "@iv/db";
import {
  OFFICE_TO_DB_NAMES,
  fetchOfficePage,
  type CalMattersCandidate,
  type CalMattersOfficePage,
} from "../integrations/calmatters/index.js";

const CITATION_LABEL_PREFIX = "CalMatters Voter Guide";
const STANCE_AGE_LIMIT_DAYS = 14;

function norm(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
}

interface SyncResult {
  matched: number;
  enriched: number;
  created: { office: string; name: string }[];
  unmatched: { office: string; name: string }[];
  dbOnly: { office: string; name: string }[]; // in our DB but CalMatters didn't list them
  stanceErrors: { name: string; reason: string }[];
}

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * Find the Race rows whose office name matches one of the CalMatters
 * office labels. Multiple may match (e.g. "Governor of California" and a
 * legacy "Governor" record).
 */
async function findRaces(officeNames: string[]) {
  return prisma.race.findMany({
    where: { office: { in: officeNames } },
    select: { id: true, office: true, candidates: { select: { id: true, fullName: true, longBio: true, photoUrl: true, endorsements: true } } },
  });
}

async function llmExtractStances(args: {
  candidateName: string;
  party: string;
  bio: string;
  topics: { slug: string; title: string; description: string; leftAnchor: string; rightAnchor: string }[];
}): Promise<{ topicSlug: string; stanceScore: number; summary: string; evidence: string }[]> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY required");
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const schemaList = args.topics
    .map((t) => `  - ${t.slug}: ${t.title} | −1 = ${t.leftAnchor}; +1 = ${t.rightAnchor}`)
    .join("\n");

  const system = `You convert a SHORT reportorial bio about a political candidate into structured policy stances.

Rules:
1. The source is non-partisan journalism (CalMatters). The bio explicitly names policy positions — extract them literally; do not infer beyond what's stated.
2. Return a stance ONLY where the bio gives clear evidence. Better to return fewer high-confidence stances than guess.
3. stanceScore is -1.0 (strongly left/progressive anchor) to +1.0 (strongly right/conservative anchor), per the topic definition.
4. evidence is a direct quote (10-30 words) lifted from the bio. Without a quote, skip the topic.
5. summary is your own one-sentence description of the candidate's position.

Topic catalog:
${schemaList}

Output STRICT JSON, no prose, no markdown fences. Shape: { "stances": [{ "topicSlug": "...", "stanceScore": 0.0, "summary": "...", "evidence": "..." }] }.`;

  const user = `Candidate: ${args.candidateName} (${args.party})\n\nReportorial bio (CalMatters):\n${args.bio}`;
  const resp = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1500,
    system,
    messages: [{ role: "user", content: user }],
  });
  const block = resp.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") throw new Error("no text in Claude response");
  const raw = block.text.replace(/```(?:json)?\n?|```/g, "");
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("no JSON in response");
  const parsed = JSON.parse(m[0]) as { stances?: { topicSlug: string; stanceScore: number; summary: string; evidence: string }[] };
  const valid = new Map(args.topics.map((t) => [t.slug.toLowerCase().replace(/_/g, "-"), t.slug] as const));
  return (parsed.stances ?? [])
    .map((s) => {
      const canonical = valid.get(String(s.topicSlug ?? "").toLowerCase().replace(/_/g, "-"));
      if (!canonical) return null;
      return {
        topicSlug: canonical,
        stanceScore: Math.max(-1, Math.min(1, Number(s.stanceScore))),
        summary: String(s.summary ?? "").slice(0, 400),
        evidence: String(s.evidence ?? "").slice(0, 400),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

async function enrichCandidate(opts: {
  page: CalMattersOfficePage;
  raceId: string;
  cm: CalMattersCandidate;
  dbCandidate: { id: string; fullName: string; longBio: string | null; photoUrl: string | null; endorsements: string[] };
  topics: { id: string; slug: string; title: string; description: string; leftAnchor: string; rightAnchor: string }[];
  force: boolean;
}): Promise<{ stancesWritten: number; stanceError?: string }> {
  const { page, cm, dbCandidate, topics, force } = opts;

  // Merge endorsements de-duplicated, normalize whitespace.
  const mergedEndorsements = Array.from(
    new Set([...dbCandidate.endorsements, ...cm.endorsements].map((s) => s.trim()).filter(Boolean)),
  );

  // Update the candidate row. We OVERWRITE longBio/currentTitle with the
  // CalMatters version because their copy is the highest-quality source we
  // have. Photo: prefer the freshly-extracted CalMatters photo (which is
  // matched by alt-text to the candidate's name, so we trust it more than
  // whatever might already be on the row — especially since a previous,
  // buggy sync may have written the wrong photo there).
  // Party — overwrite ONLY when CalMatters tells us something definite
  // (not UNAFFILIATED). Without this guard, a parsing failure on the
  // CalMatters side would clobber a good party from another source.
  // With it, a candidate auto-created earlier with UNAFFILIATED (because
  // the old parser missed a structural variant) finally gets corrected.
  const partyPatch =
    cm.party && cm.party !== "UNAFFILIATED" && cm.party !== "OTHER"
      ? { party: cm.party as never }
      : {};

  await prisma.candidate.update({
    where: { id: dbCandidate.id },
    data: {
      longBio: cm.bio,
      bio: cm.bio.slice(0, 280), // short summary
      currentTitle: cm.currentTitle ?? undefined,
      endorsements: { set: mergedEndorsements },
      photoUrl: cm.photoUrl ?? dbCandidate.photoUrl ?? undefined,
      ...partyPatch,
    },
  });

  // Skip stance work if a recent extraction already exists (unless --force).
  if (!force) {
    const recent = await prisma.candidateStance.findFirst({
      where: {
        candidateId: dbCandidate.id,
        citations: { some: { sourceLabel: { startsWith: CITATION_LABEL_PREFIX } } },
        updatedAt: { gte: new Date(Date.now() - STANCE_AGE_LIMIT_DAYS * 24 * 60 * 60 * 1000) },
      },
      select: { id: true },
    });
    if (recent) return { stancesWritten: 0 };
  }

  let extracted: Awaited<ReturnType<typeof llmExtractStances>>;
  try {
    extracted = await llmExtractStances({
      candidateName: cm.name,
      party: cm.party,
      bio: cm.bio + (cm.endorsements.length ? `\n\nKey endorsements: ${cm.endorsements.join(", ")}` : ""),
      topics,
    });
  } catch (e) {
    return { stancesWritten: 0, stanceError: e instanceof Error ? e.message : String(e) };
  }

  // Write stances. Two-step delete+create per (candidate, topic) preserves
  // the @@unique([candidateId, topicId]) constraint and cascades citations.
  const topicBySlug = new Map(topics.map((t) => [t.slug, t]));
  let written = 0;
  for (const s of extracted) {
    const topic = topicBySlug.get(s.topicSlug);
    if (!topic) continue;
    const summary = s.evidence
      ? `${s.summary} (Quoted by CalMatters: "${s.evidence}")`
      : s.summary;
    await prisma.candidateStance.deleteMany({
      where: { candidateId: dbCandidate.id, topicId: topic.id },
    });
    await prisma.candidateStance.create({
      data: {
        candidateId: dbCandidate.id,
        topicId: topic.id,
        stanceScore: s.stanceScore,
        summary,
        citations: { create: [{ url: page.url, sourceLabel: `${CITATION_LABEL_PREFIX} (${page.officeSlug})` }] },
      },
    });
    written += 1;
  }
  return { stancesWritten: written };
}

export async function syncCalMattersForOffice(officeSlug: string, opts: { force?: boolean; pruneDbOnly?: boolean } = {}): Promise<SyncResult> {
  const dbNames = OFFICE_TO_DB_NAMES[officeSlug];
  if (!dbNames) throw new Error(`Unknown office slug: ${officeSlug}`);
  const races = await findRaces(dbNames);
  if (races.length === 0) {
    console.log(`[calmatters] ${officeSlug}: no matching Race in DB — run pnpm sync:ca first.`);
    return { matched: 0, enriched: 0, created: [], unmatched: [], dbOnly: [], stanceErrors: [] };
  }
  console.log(`[calmatters] fetching ${officeSlug}…`);
  const page = await fetchOfficePage(officeSlug);
  console.log(`[calmatters] ${officeSlug}: ${page.candidates.length} candidates parsed`);

  const topics = await prisma.policyTopic.findMany({
    select: { id: true, slug: true, title: true, description: true, leftAnchor: true, rightAnchor: true },
  });

  // Index DB candidates by normalized name across ALL matching races.
  const dbByName = new Map<string, { raceId: string; candidate: typeof races[number]["candidates"][number] }>();
  for (const r of races) {
    for (const c of r.candidates) {
      dbByName.set(norm(c.fullName), { raceId: r.id, candidate: c });
    }
  }
  // Track which DB candidates CalMatters confirmed — anything left over at
  // the end is "DB has but CalMatters doesn't" (may have withdrawn or is
  // just not yet covered).
  const confirmedNames = new Set<string>();

  const result: SyncResult = { matched: 0, enriched: 0, created: [], unmatched: [], dbOnly: [], stanceErrors: [] };
  for (const cm of page.candidates) {
    let hit = dbByName.get(norm(cm.name));

    // CalMatters has someone we don't. Auto-create the candidate row, but
    // only when the office maps unambiguously to a single Race (typical for
    // statewide executive offices). If multiple races match (e.g. US House
    // districts), we can't know which one without more data, so we log it
    // as unmatched for the curator.
    if (!hit) {
      if (races.length === 1) {
        const target = races[0]!;
        const id = `calmatters:${slug(cm.name)}:${slug(target.office)}`;
        const newCandidate = await prisma.candidate.create({
          data: {
            id,
            raceId: target.id,
            fullName: cm.name,
            party: cm.party as never,
            declared: true,
            // OpenStates flag — these are challengers / non-incumbents per CalMatters.
            incumbent: false,
            currentTitle: cm.currentTitle ?? null,
            photoUrl: cm.photoUrl ?? null,
            longBio: cm.bio,
            bio: cm.bio.slice(0, 280),
            endorsements: cm.endorsements,
          },
          select: { id: true, fullName: true, longBio: true, photoUrl: true, endorsements: true },
        });
        hit = { raceId: target.id, candidate: newCandidate };
        dbByName.set(norm(cm.name), hit);
        result.created.push({ office: officeSlug, name: cm.name });
      } else {
        result.unmatched.push({ office: officeSlug, name: cm.name });
        continue;
      }
    }

    confirmedNames.add(norm(hit.candidate.fullName));
    result.matched += 1;
    const r = await enrichCandidate({
      page,
      raceId: hit.raceId,
      cm,
      dbCandidate: hit.candidate,
      topics,
      force: !!opts.force,
    });
    if (r.stancesWritten > 0) result.enriched += 1;
    if (r.stanceError) result.stanceErrors.push({ name: cm.name, reason: r.stanceError });
    console.log(`  ✓ ${cm.name} — ${r.stancesWritten} stance${r.stancesWritten === 1 ? "" : "s"}${r.stanceError ? ` (extraction error: ${r.stanceError})` : ""}`);
  }

  // Anything in the DB that CalMatters didn't list. Logged as a warning.
  // With --prune-dbonly, also demote them to declared=false so they stop
  // appearing in the "running candidates" lists in the UI without losing
  // any historical record. Only fires when the office has a single Race
  // (statewide) — multi-race offices may have legit district candidates
  // CalMatters doesn't cover.
  for (const [k, v] of dbByName) {
    if (!confirmedNames.has(k)) {
      result.dbOnly.push({ office: officeSlug, name: v.candidate.fullName });
      if (opts.pruneDbOnly && races.length === 1) {
        await prisma.candidate.update({
          where: { id: v.candidate.id },
          data: { declared: false },
        });
      }
    }
  }

  return result;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const pruneDbOnly = args.includes("--prune-dbonly");
  const explicit = args.find((a) => !a.startsWith("--"));
  const officeSlugs = explicit ? [explicit] : Object.keys(OFFICE_TO_DB_NAMES)
    // Only sync office pages with per-candidate cards. The legislative pages
    // are race indexes (US House / State Senate / State Assembly); we don't
    // try to parse those yet.
    .filter((s) => !["us-house", "state-senate", "state-assembly"].includes(s));

  const totals: SyncResult = { matched: 0, enriched: 0, created: [], unmatched: [], dbOnly: [], stanceErrors: [] };
  for (const officeSlug of officeSlugs) {
    try {
      const r = await syncCalMattersForOffice(officeSlug, { force, pruneDbOnly });
      totals.matched += r.matched;
      totals.enriched += r.enriched;
      totals.created.push(...r.created);
      totals.unmatched.push(...r.unmatched);
      totals.dbOnly.push(...r.dbOnly);
      totals.stanceErrors.push(...r.stanceErrors);
    } catch (e) {
      console.error(`[calmatters] ${officeSlug} failed:`, e instanceof Error ? e.message : e);
    }
    // Polite delay between offices.
    await new Promise((res) => setTimeout(res, 1000));
  }

  // SyncLog row so DataFreshness UI shows the run timestamp.
  await prisma.syncLog.create({
    data: {
      source: "calmatters",
      jurisdiction: "CA",
      cycle: 2026,
      finishedAt: new Date(),
      raceCount: officeSlugs.length,
      candidateCount: totals.matched,
      errors: totals.stanceErrors.length > 0 ? `${totals.stanceErrors.length} stance extraction errors` : null,
    },
  });

  console.log("\n[calmatters] summary:");
  console.log(`  matched + enriched : ${totals.matched} candidate(s)`);
  console.log(`  stances written for: ${totals.enriched} candidate(s)`);
  if (totals.created.length) {
    console.log(`  ADDED (CalMatters had, our DB didn't):`);
    for (const c of totals.created) console.log(`    + ${c.office}: ${c.name}`);
  }
  if (totals.dbOnly.length) {
    console.log(`  WARN (our DB has, CalMatters doesn't — may have withdrawn or just not covered):`);
    for (const u of totals.dbOnly) console.log(`    ? ${u.office}: ${u.name}`);
  }
  if (totals.unmatched.length) {
    console.log(`  unmatched (multi-race office, couldn't auto-assign):`);
    for (const u of totals.unmatched) console.log(`    - ${u.office}: ${u.name}`);
  }
  if (totals.stanceErrors.length) {
    console.log(`  stance extraction errors:`);
    for (const e of totals.stanceErrors) console.log(`    - ${e.name}: ${e.reason}`);
  }

  await prisma.$disconnect();
}

// Match against the file name, not the full file:// URL: process.argv[1]
// keeps spaces literal while import.meta.url URL-encodes them, which would
// silently skip main() when run from a path containing spaces.
if (process.argv[1] && process.argv[1].endsWith("sync-calmatters.ts")) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
