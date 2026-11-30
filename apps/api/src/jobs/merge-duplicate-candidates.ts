/**
 * One-shot merger for duplicate Candidate rows within the same race.
 *
 * Happens when multiple sync sources (curated CA-SoS JSON, CalMatters
 * auto-create, OpenStates) each create their own Candidate row for the
 * same person in the same race with different id prefixes.
 *
 * For each (raceId, normalized-name) group with >1 row:
 *   - Pick the keeper: highest score on (longBio? + photoUrl? + campaignUrl? + currentTitle?).
 *     Tie-break by candidate id (stable).
 *   - Migrate stances + ballot picks + submissions from losers onto keeper
 *     (upserts so we don't violate unique constraints).
 *   - Delete the losers.
 *
 * Idempotent. Safe to re-run. Dry-run by default.
 *
 * Usage:
 *   pnpm merge:duplicate-candidates            # dry run
 *   pnpm merge:duplicate-candidates --apply    # commit
 */
import { prisma } from "@iv/db";

function norm(s: string): string {
  return s.toLowerCase().normalize("NFKD")
    .replace(/[^\w\s]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, "")
    .replace(/\b[a-z]\b/g, "") // strip standalone middle initials ("N.")
    .replace(/\s+/g, " ")
    .trim();
}

function score(c: { longBio: string | null; photoUrl: string | null; campaignUrl: string | null; currentTitle: string | null }): number {
  let s = 0;
  if (c.longBio && c.longBio.length > 80) s += 4;
  if (c.photoUrl) s += 2;
  if (c.campaignUrl) s += 2;
  if (c.currentTitle && c.currentTitle.length > 4) s += 1;
  return s;
}

async function main() {
  const apply = process.argv.includes("--apply");
  if (!apply) console.log("[merge-cand] DRY RUN — pass --apply to execute.\n");

  // Pull all candidates with the columns we need to score and migrate.
  const candidates = await prisma.candidate.findMany({
    select: {
      id: true,
      raceId: true,
      fullName: true,
      longBio: true,
      photoUrl: true,
      campaignUrl: true,
      currentTitle: true,
      declared: true,
      incumbent: true,
    },
  });

  // Group by (raceId, normName).
  const groups = new Map<string, typeof candidates>();
  for (const c of candidates) {
    const key = `${c.raceId}::${norm(c.fullName)}`;
    const g = groups.get(key) ?? [];
    g.push(c);
    groups.set(key, g);
  }

  let merged = 0, deleted = 0, stancesMoved = 0, picksMoved = 0;
  for (const [key, g] of groups) {
    if (g.length < 2) continue;

    g.sort((a, b) => {
      const ds = score(b) - score(a);
      if (ds !== 0) return ds;
      // Prefer the row marked declared=true over false.
      if (a.declared !== b.declared) return a.declared ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
    const keeper = g[0]!;
    const losers = g.slice(1);

    console.log(`\n[group] ${key}  →  ${g.length} rows`);
    console.log(`  KEEP: ${keeper.id}  score=${score(keeper)} declared=${keeper.declared}`);
    for (const l of losers) console.log(`  DROP: ${l.id}  score=${score(l)} declared=${l.declared}`);

    // Count even on dry-run so the summary is accurate before applying.
    merged += 1;
    deleted += losers.length;
    if (!apply) continue;

    // Inherit "incumbent" flag if any loser had it.
    const inheritIncumbent = losers.some((l) => l.incumbent) && !keeper.incumbent;
    if (inheritIncumbent) {
      await prisma.candidate.update({ where: { id: keeper.id }, data: { incumbent: true } });
    }

    for (const loser of losers) {
      // Migrate stances — for each loser stance, only copy if keeper doesn't
      // have one for that topic yet (keeper's data takes precedence).
      const loserStances = await prisma.candidateStance.findMany({
        where: { candidateId: loser.id },
        select: { id: true, topicId: true, stanceScore: true, summary: true, citations: { select: { url: true, sourceLabel: true } } },
      });
      for (const s of loserStances) {
        const existing = await prisma.candidateStance.findUnique({
          where: { candidateId_topicId: { candidateId: keeper.id, topicId: s.topicId } },
        });
        if (existing) continue;
        await prisma.candidateStance.create({
          data: {
            candidateId: keeper.id,
            topicId: s.topicId,
            stanceScore: s.stanceScore,
            summary: s.summary,
            citations: { create: s.citations.map((c) => ({ url: c.url, sourceLabel: c.sourceLabel })) },
          },
        });
        stancesMoved += 1;
      }

      // Migrate ballot picks. Each pick is unique on (userId, raceId), so
      // if both keeper and loser have a pick for the same user in this race,
      // keeper wins (no double-pick possible).
      const loserPicks = await prisma.ballotPick.findMany({ where: { candidateId: loser.id }, select: { id: true, userId: true, raceId: true } });
      for (const p of loserPicks) {
        const existing = await prisma.ballotPick.findUnique({
          where: { userId_raceId: { userId: p.userId, raceId: p.raceId } },
        });
        if (existing && existing.candidateId !== loser.id) {
          // Keeper already wins — drop the loser pick implicitly via candidate delete cascade.
          continue;
        }
        await prisma.ballotPick.update({ where: { id: p.id }, data: { candidateId: keeper.id } });
        picksMoved += 1;
      }

      // Migrate pro/con submissions.
      await prisma.proConSubmission.updateMany({ where: { candidateId: loser.id }, data: { candidateId: keeper.id } });

      // Delete the loser (cascades any leftovers).
      await prisma.candidate.delete({ where: { id: loser.id } });
      deleted += 1;
    }
    merged += 1;
  }

  console.log(`\n[merge-cand] summary:`);
  console.log(`  duplicate groups : ${merged}`);
  console.log(`  rows deleted     : ${deleted}`);
  console.log(`  stances moved    : ${stancesMoved}`);
  console.log(`  picks moved      : ${picksMoved}`);
  if (!apply) console.log(`  (DRY RUN — re-run with --apply to commit)`);

  await prisma.$disconnect();
}

if (process.argv[1] && process.argv[1].endsWith("merge-duplicate-candidates.ts")) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
