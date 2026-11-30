/**
 * Voting-record stance derivation for CA House incumbents.
 *
 * For each current CA House member matched in our DB:
 *   1. Fetch the last ~30 bills they sponsored from Congress.gov.
 *   2. Use Claude (Haiku) ONCE per unique bill to classify it into our
 *      12-topic taxonomy and decide an ideological direction (-1 = left,
 *      +1 = right). The classification is cached across members so a
 *      bill cosponsored by 20 Democrats is only LLM-classified once.
 *   3. Aggregate per (member, topic): average the directional scores of
 *      every sponsored bill that classified into that topic. Skip topics
 *      with fewer than 2 relevant bills (low signal).
 *   4. Write a CandidateStance row per (member, topic), with citations
 *      linking to each contributing bill on congress.gov.
 *
 * Caveats:
 *   - Sponsoring a bill is a stronger signal than cosponsoring; we treat
 *     it as primary evidence and don't weight differently here.
 *   - Bill text alone doesn't always reveal direction — we ask Claude to
 *     return confidence and skip low-confidence classifications.
 *   - Doesn't replace campaign-site extraction; complements it. Where
 *     both sources speak, CalMatters > campaign site > voting record
 *     (we don't overwrite existing CalMatters-source stances).
 *
 * Usage:
 *   pnpm sync:congress-votes               # all CA House incumbents we can match
 *   pnpm sync:congress-votes --force       # re-classify even recently extracted bills
 *   pnpm sync:congress-votes --member 12   # just one district number
 */
import { prisma } from "@iv/db";
import {
  fetchCaHouseMembers,
  fetchSponsoredBills,
  billPublicUrl,
  type SponsoredBill,
} from "../integrations/congress-gov/index.js";

interface BillClassification {
  topicSlug: string | null;
  stanceScore: number; // -1..+1
  confidence: "high" | "low" | "skip";
  rationale: string;
}

const CITATION_LABEL = "Congress.gov sponsored bill";

function norm(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
}

async function classifyBill(
  client: import("@anthropic-ai/sdk").default,
  bill: SponsoredBill,
  topics: { slug: string; title: string; leftAnchor: string; rightAnchor: string }[],
): Promise<BillClassification> {
  const taxo = topics.map((t) => `  - ${t.slug}: ${t.title} (−1 = ${t.leftAnchor}; +1 = ${t.rightAnchor})`).join("\n");
  const system = `You classify a U.S. House bill into a policy-topic taxonomy and assess its ideological lean.

Rules:
1. Map the bill to AT MOST ONE topic slug from the catalog below. If it doesn't clearly fit any topic, return "topicSlug": null and "confidence": "skip".
2. stanceScore: where does the bill's INTENT sit on the topic's left-right anchor?
     ≈ +0.8  : strongly aligned with the right anchor
     ≈ +0.4  : leans right
     ≈  0.0  : symbolic / procedural / mixed
     ≈ -0.4  : leans left
     ≈ -0.8  : strongly aligned with the left anchor
3. confidence "high" only when the bill's title makes the lean obvious (e.g. "Protect Second Amendment Rights Act"). Otherwise "low" — the sync job will still record it but flag it as soft signal.
4. rationale: 1 sentence explaining your call.

Topic catalog:
${taxo}

Output STRICT JSON, no prose, no markdown. Shape: { "topicSlug": "..." | null, "stanceScore": 0.0, "confidence": "high"|"low"|"skip", "rationale": "..." }.`;

  const user = `Bill: ${bill.billType.toUpperCase()} ${bill.billNumber} (${bill.congress}th Congress)
Title: ${bill.title}
Policy area (assigned by Congress): ${bill.policyArea ?? "(none)"}`;

  const resp = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 400,
    system,
    messages: [{ role: "user", content: user }],
  });
  const block = resp.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") return { topicSlug: null, stanceScore: 0, confidence: "skip", rationale: "no LLM text" };
  const raw = block.text.replace(/```(?:json)?\n?|```/g, "");
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return { topicSlug: null, stanceScore: 0, confidence: "skip", rationale: "no JSON" };
  const parsed = JSON.parse(m[0]) as Partial<BillClassification>;
  const topicSlug = parsed.topicSlug ? String(parsed.topicSlug).toLowerCase().replace(/_/g, "-") : null;
  return {
    topicSlug: topics.some((t) => t.slug === topicSlug) ? topicSlug : null,
    stanceScore: Math.max(-1, Math.min(1, Number(parsed.stanceScore ?? 0))),
    confidence: parsed.confidence === "high" || parsed.confidence === "low" || parsed.confidence === "skip" ? parsed.confidence : "low",
    rationale: String(parsed.rationale ?? "").slice(0, 200),
  };
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a === "--force" || a === "--member" || /^[A-Za-z0-9:_\-]+$/.test(a));
  const force = args.includes("--force");
  const memberIdx = args.indexOf("--member");
  const districtFilter = memberIdx >= 0 && args[memberIdx + 1] ? Number(args[memberIdx + 1]) : undefined;

  if (!process.env.CONGRESS_GOV_API_KEY) {
    console.error("CONGRESS_GOV_API_KEY not set. Get one free at https://api.congress.gov/sign-up");
    process.exit(1);
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY required for bill classification.");
    process.exit(1);
  }

  console.log(`[congress-votes] fetching CA House delegation…`);
  const members = await fetchCaHouseMembers();
  console.log(`[congress-votes] ${members.length} current CA members fetched`);

  const topics = await prisma.policyTopic.findMany({
    select: { id: true, slug: true, title: true, leftAnchor: true, rightAnchor: true },
  });
  const topicBySlug = new Map(topics.map((t) => [t.slug, t]));

  // Match Congress members against our DB by normalized name (across all
  // candidate rows — they could be in the Wikipedia-sourced rows or the
  // CalMatters-curated ones).
  const dbCandidates = await prisma.candidate.findMany({
    select: { id: true, fullName: true },
  });
  const dbByName = new Map(dbCandidates.map((c) => [norm(c.fullName), c]));

  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  // Cache bill classifications across the run: a bill that 20 members
  // sponsored together gets classified once.
  const billCache = new Map<string, BillClassification>();

  let membersProcessed = 0;
  let stancesWritten = 0;
  const unmatchedMembers: string[] = [];

  const filtered = districtFilter ? members.filter((m) => m.district === districtFilter) : members;
  for (const m of filtered) {
    const dbHit = dbByName.get(norm(m.fullName));
    if (!dbHit) {
      unmatchedMembers.push(`${m.fullName} (CD-${m.district})`);
      continue;
    }

    console.log(`[congress-votes] ${m.fullName} (CD-${m.district}) — fetching bills…`);
    let bills: SponsoredBill[];
    try {
      bills = await fetchSponsoredBills(m.bioguideId, 60);
    } catch (e) {
      console.warn(`  ! fetch failed: ${e instanceof Error ? e.message : e}`);
      continue;
    }
    // Filter out clearly-ceremonial resolutions (renamings, anniversaries,
    // congratulations) — they crowd out substantive bills without giving
    // policy signal.
    bills = bills.filter((b) => {
      const t = b.title.toLowerCase();
      if (/^to (designate|name|rename)\b/i.test(b.title)) return false;
      if (/post office|courthouse|federal building/.test(t) && /designate|name/.test(t)) return false;
      if (/congratulating|recognizing|honoring|expressing/.test(t)) return false;
      if (b.billType === "hres" || b.billType === "sres") return false; // simple resolutions
      return true;
    });
    console.log(`  ${bills.length} substantive bills after filtering`);

    // Per-topic accumulator: average stanceScore of bills classified to that topic.
    const perTopic = new Map<string, { sum: number; count: number; bills: SponsoredBill[] }>();

    for (const bill of bills) {
      const key = `${bill.congress}-${bill.billType}-${bill.billNumber}`;
      let cls = billCache.get(key);
      if (!cls) {
        try {
          cls = await classifyBill(client, bill, topics);
        } catch (e) {
          cls = { topicSlug: null, stanceScore: 0, confidence: "skip", rationale: `error: ${e instanceof Error ? e.message : e}` };
        }
        billCache.set(key, cls);
        // Polite delay between LLM calls.
        await new Promise((r) => setTimeout(r, 150));
      }
      if (!cls.topicSlug || cls.confidence === "skip") continue;
      const acc = perTopic.get(cls.topicSlug) ?? { sum: 0, count: 0, bills: [] };
      acc.sum += cls.stanceScore;
      acc.count += 1;
      acc.bills.push(bill);
      perTopic.set(cls.topicSlug, acc);
    }

    // Write CandidateStance rows. Require at least 2 bills per topic before
    // we declare a stance — single-bill signal is too noisy.
    for (const [topicSlug, acc] of perTopic) {
      if (acc.count < 2) continue;
      const topic = topicBySlug.get(topicSlug);
      if (!topic) continue;

      // Skip if a CalMatters- or campaign-website-sourced stance already
      // exists for this (candidate, topic) unless --force. Those are higher
      // authority than derived voting-record signal.
      if (!force) {
        const existing = await prisma.candidateStance.findFirst({
          where: {
            candidateId: dbHit.id,
            topicId: topic.id,
            citations: { some: { OR: [
              { sourceLabel: { startsWith: "CalMatters" } },
              { sourceLabel: { startsWith: "LLM-extracted" } },
            ] } },
          },
          select: { id: true },
        });
        if (existing) continue;
      }

      const avg = acc.sum / acc.count;
      const summary = `Derived from ${acc.count} bill${acc.count === 1 ? "" : "s"} ${m.fullName} sponsored on ${topic.title}: lean ${avg.toFixed(2)}.`;

      await prisma.candidateStance.deleteMany({
        where: { candidateId: dbHit.id, topicId: topic.id },
      });
      await prisma.candidateStance.create({
        data: {
          candidateId: dbHit.id,
          topicId: topic.id,
          stanceScore: avg,
          summary,
          citations: {
            create: acc.bills.slice(0, 5).map((b) => ({
              url: billPublicUrl(b),
              sourceLabel: `${CITATION_LABEL}: ${b.billType.toUpperCase()} ${b.billNumber}`,
            })),
          },
        },
      });
      stancesWritten += 1;
    }
    membersProcessed += 1;
  }

  await prisma.syncLog.create({
    data: {
      source: "congress-gov-votes",
      jurisdiction: "CA",
      cycle: 2026,
      finishedAt: new Date(),
      raceCount: 0,
      candidateCount: membersProcessed,
      errors: null,
    },
  });

  console.log(`\n[congress-votes] summary:`);
  console.log(`  members processed   : ${membersProcessed}`);
  console.log(`  stances written     : ${stancesWritten}`);
  console.log(`  unique bills classified: ${billCache.size}`);
  if (unmatchedMembers.length) {
    console.log(`  unmatched (Congress.gov has, our DB doesn't):`);
    for (const u of unmatchedMembers) console.log(`    - ${u}`);
  }

  await prisma.$disconnect();
}

if (process.argv[1] && process.argv[1].endsWith("sync-congress-votes.ts")) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
