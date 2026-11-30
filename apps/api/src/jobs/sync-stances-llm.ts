/**
 * LLM stance extractor.
 *
 * For each declared candidate with a campaignUrl, fetch their site, try
 * common /issues paths, strip to text, send to Claude with the policy
 * topic taxonomy, and upsert CandidateStance rows.
 *
 * Every stance gets a citation pointing at the page we read it from, so
 * the UI can show "Source: candidate.com/issues" alongside the score.
 *
 * Usage:
 *   pnpm --filter @iv/api exec tsx src/jobs/sync-stances-llm.ts            # all declared candidates with a URL
 *   pnpm --filter @iv/api exec tsx src/jobs/sync-stances-llm.ts <id>       # one candidate by id
 *   pnpm --filter @iv/api exec tsx src/jobs/sync-stances-llm.ts --force    # re-extract even if recently done
 *
 * Cost: ~$0.001 per candidate with Claude Haiku. 1000 candidates ≈ $1.
 */
import { prisma } from "@iv/db";
import * as cheerio from "cheerio";

// Candidate-site path candidates, ordered by likelihood. We pick the first
// one that returns a non-trivial amount of policy-like text.
const ISSUE_PATHS = ["/issues", "/priorities", "/platform", "/policy", "/policies", "/where-i-stand", "/agenda", "/about"];

interface CandidateStanceOut {
  topicSlug: string;
  stanceScore: number;   // -1..+1
  summary: string;       // 1-2 sentences
  evidence: string;      // direct quote where possible
  confidence: "high" | "low";
}

function clamp(n: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, n)); }
function stripFences(s: string): string { return s.replace(/```(?:json)?\n?|```/g, ""); }

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": "intelligent-voting-bot/0.1 (contact: admin@example.com)" },
      // Some campaign sites are slow; give them a generous budget but not infinite.
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const $ = cheerio.load(html);
    // Drop nav/footer/script/style noise.
    $("script, style, nav, header, footer, aside, form").remove();
    const text = $("main, [role=main], article, body").first().text();
    return text.replace(/\s+/g, " ").trim();
  } catch {
    return null;
  }
}

async function chooseBestPage(baseUrl: string): Promise<{ url: string; text: string } | null> {
  // Try issue-page candidates, then fall back to home page.
  const tried = new Set<string>();
  for (const path of ISSUE_PATHS) {
    const url = new URL(path, baseUrl).toString();
    if (tried.has(url)) continue;
    tried.add(url);
    const text = await fetchText(url);
    if (text && text.length > 400) return { url, text: text.slice(0, 12_000) };
  }
  const homeText = await fetchText(baseUrl);
  if (homeText && homeText.length > 200) return { url: baseUrl, text: homeText.slice(0, 12_000) };
  return null;
}

async function llmExtractStances(args: {
  candidateName: string;
  pageText: string;
  topics: { slug: string; title: string; description: string; leftAnchor: string; rightAnchor: string }[];
}): Promise<CandidateStanceOut[]> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY required for stance extraction");
  }
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const schemaList = args.topics
    .map((t) => `  - ${t.slug}: ${t.title} | −1 = ${t.leftAnchor}; +1 = ${t.rightAnchor}`)
    .join("\n");

  const system = `You are a non-partisan analyst extracting a candidate's policy stances from text that came from their OWN campaign website.

Rules:
1. Use only what the candidate actually says (or strongly implies). Do not impute party-line positions.
2. Return a stance for a topic ONLY if the text gives clear evidence. If you must reach, mark confidence "low".
3. stanceScore: -1.0 (strongly left/progressive anchor) to +1.0 (strongly right/conservative anchor) per the topic definition.
4. evidence is a direct quote (15-40 words) lifted from the text. If you cannot lift a direct quote, do not include the topic.
5. summary is your own one-sentence description of the candidate's position.
6. confidence "high" only when the candidate names the topic and takes a clear position; otherwise "low".

Topic catalog:
${schemaList}

Output STRICT JSON, no prose, no markdown fences. Shape: { "stances": [{ "topicSlug": "...", "stanceScore": 0.0, "summary": "...", "evidence": "...", "confidence": "high" }] }.`;

  const user = `Candidate: ${args.candidateName}\n\nCampaign site text:\n${args.pageText}`;

  const resp = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 2048,
    system,
    messages: [{ role: "user", content: user }],
  });

  const block = resp.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") throw new Error("no text in Claude response");
  const raw = stripFences(block.text);
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("no JSON object in Claude response");
  const parsed = JSON.parse(m[0]) as { stances?: CandidateStanceOut[] };

  const norm = (s: string) => s.toLowerCase().replace(/_/g, "-");
  const valid = new Map(args.topics.map((t) => [norm(t.slug), t.slug] as const));
  return (parsed.stances ?? [])
    .map((s) => {
      const canonical = valid.get(norm(s.topicSlug ?? ""));
      const quote = String(s.evidence ?? "").trim().replace(/\s+/g, " ");
      if (!canonical || s.confidence !== "high" || !Number.isFinite(s.stanceScore) ||
          !s.summary?.trim() || quote.split(" ").length < 5 || !args.pageText.replace(/\s+/g, " ").includes(quote)) return null;
      return {
        topicSlug: canonical,
        stanceScore: clamp(Number(s.stanceScore), -1, 1),
        summary: String(s.summary ?? "").slice(0, 400),
        evidence: String(s.evidence ?? "").slice(0, 400),
        confidence: s.confidence === "high" ? "high" : "low",
      } as CandidateStanceOut;
    })
    .filter((x): x is CandidateStanceOut => x !== null);
}

export async function syncStancesForCandidate(candidateId: string, opts: { force?: boolean } = {}): Promise<{
  candidateId: string;
  fullName: string;
  status: "ok" | "skipped-no-url" | "skipped-no-text" | "skipped-recent" | "error";
  count?: number;
  reason?: string;
  sourceUrl?: string;
}> {
  const candidate = await prisma.candidate.findUnique({
    where: { id: candidateId },
    include: { stances: { select: { updatedAt: true } } },
  });
  if (!candidate) return { candidateId, fullName: "?", status: "error", reason: "candidate not found" };
  if (!candidate.campaignUrl) {
    return { candidateId, fullName: candidate.fullName, status: "skipped-no-url" };
  }
  // Skip if extracted within the last 14 days unless --force.
  if (!opts.force) {
    const lastUpdate = candidate.stances.reduce(
      (max, s) => (s.updatedAt > max ? s.updatedAt : max),
      new Date(0),
    );
    const ageDays = (Date.now() - lastUpdate.getTime()) / (1000 * 60 * 60 * 24);
    if (candidate.stances.length > 0 && ageDays < 14) {
      return { candidateId, fullName: candidate.fullName, status: "skipped-recent" };
    }
  }

  const topics = await prisma.policyTopic.findMany({
    select: { id: true, slug: true, title: true, description: true, leftAnchor: true, rightAnchor: true },
  });

  const page = await chooseBestPage(candidate.campaignUrl);
  if (!page) {
    return { candidateId, fullName: candidate.fullName, status: "skipped-no-text", reason: `no usable text under ${candidate.campaignUrl}` };
  }

  let extracted: CandidateStanceOut[] = [];
  try {
    extracted = await llmExtractStances({
      candidateName: candidate.fullName,
      pageText: page.text,
      topics,
    });
  } catch (e) {
    return { candidateId, fullName: candidate.fullName, status: "error", reason: e instanceof Error ? e.message : String(e), sourceUrl: page.url };
  }

  // Replace existing stances for these topics. Cascade on StanceCitation
  // means deleting the parent row cleans up its citations automatically.
  const topicBySlug = new Map(topics.map((t) => [t.slug, t]));
  const sourceLabel = `LLM-extracted from ${new URL(page.url).host}`;
  for (const s of extracted) {
    const topic = topicBySlug.get(s.topicSlug);
    if (!topic) continue;
    const summary = s.evidence ? `${s.summary} (Quoted: "${s.evidence}")` : s.summary;
    const citations = { create: [{ url: page.url, sourceLabel }] };
    await prisma.candidateStance.upsert({
      where: { candidateId_topicId: { candidateId: candidate.id, topicId: topic.id } },
      create: { candidateId: candidate.id, topicId: topic.id, stanceScore: s.stanceScore, summary, citations },
      update: { stanceScore: s.stanceScore, summary, citations: { deleteMany: {}, ...citations } },
    });
  }

  return {
    candidateId,
    fullName: candidate.fullName,
    status: "ok",
    count: extracted.length,
    sourceUrl: page.url,
  };
}

async function main() {
  // Filter out garbage args (shell comment leakage like "#" and the words
  // after it, or anything that obviously isn't a candidate id / flag).
  const args = process.argv.slice(2).filter((a) => {
    if (a === "#" || a.startsWith("#")) return false;
    // Real candidate IDs are slug-ish: alphanumerics + `:` + `-`. Words from
    // accidentally-pasted comments ("LLM-extract", "policy", "with") would
    // fail this and get dropped.
    if (a.startsWith("--")) return true;
    return /^[A-Za-z0-9:_\-]+$/.test(a) && a.length >= 6;
  });
  const force = args.includes("--force");
  const explicitId = args.find((a) => !a.startsWith("--"));

  let candidateIds: string[];
  if (explicitId) {
    candidateIds = [explicitId];
  } else {
    const rows = await prisma.candidate.findMany({
      where: { declared: true, campaignUrl: { not: null } },
      select: { id: true },
    });
    candidateIds = rows.map((r) => r.id);
  }
  console.log(`[stances-llm] processing ${candidateIds.length} candidate(s)${force ? " (force)" : ""}`);

  const summary = { ok: 0, "skipped-no-url": 0, "skipped-no-text": 0, "skipped-recent": 0, error: 0 } as Record<string, number>;
  for (const id of candidateIds) {
    const res = await syncStancesForCandidate(id, { force });
    summary[res.status] = (summary[res.status] ?? 0) + 1;
    const tag = res.status === "ok" ? `✓ ${res.count} stances` : res.status;
    console.log(`  ${tag} — ${res.fullName}${res.sourceUrl ? ` (${res.sourceUrl})` : ""}${res.reason ? ` — ${res.reason}` : ""}`);
  }

  // Log a SyncLog row so the data-freshness UI knows when this last ran.
  await prisma.syncLog.create({
    data: {
      source: "stances-llm",
      jurisdiction: explicitId ?? "all-declared",
      cycle: null,
      finishedAt: new Date(),
      raceCount: 0,
      candidateCount: summary.ok ?? 0,
      errors: (summary.error ?? 0) > 0 ? `${summary.error} candidate(s) errored` : null,
    },
  });

  console.log(`[stances-llm] done. summary: ${JSON.stringify(summary)}`);
  await prisma.$disconnect();
}

// Allow this file to be imported (for the sync-all orchestrator) or run directly.
// process.argv[1] keeps spaces literal but import.meta.url URL-encodes them,
// so we compare on the filename suffix instead of the whole URL.
if (process.argv[1] && process.argv[1].endsWith("sync-stances-llm.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
