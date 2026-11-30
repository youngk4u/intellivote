/**
 * One-shot merger for duplicate Race rows.
 *
 * Background: OpenStates and Wikipedia each create a Race row per
 * legislative district (CA State Assembly, CA State Senate). The
 * /races API de-dups in the response, but the underlying duplicate rows
 * still exist and can leak into other surfaces (e.g. direct /race/[id]
 * links, the ballot picks table). This script collapses each (office,
 * district) pair down to a single Race row, preferring the one with more
 * declared candidates as the keeper; the loser's incumbent candidates
 * get copied across as incumbent=true on the keeper, then the loser
 * race is deleted (cascade drops its candidates).
 *
 * Idempotent. Safe to re-run.
 *
 * Usage:
 *   pnpm merge:duplicate-races            # report what would happen
 *   pnpm merge:duplicate-races --apply    # actually merge + delete
 */
import { prisma } from "@iv/db";

function norm(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
}

/** Different sources write district strings differently — "6", "District 6",
 * "Sixth". Reduce to just the digits so groupings collapse correctly. */
function districtKey(d: string | null): string {
  if (!d) return "";
  const digits = d.replace(/\D/g, "");
  return digits || d.toLowerCase().trim();
}

async function main() {
  const apply = process.argv.includes("--apply");
  if (!apply) console.log("[merge] DRY RUN — pass --apply to execute changes.\n");

  // Pull all races with their candidates.
  const races = await prisma.race.findMany({
    include: {
      candidates: { select: { id: true, fullName: true, declared: true, incumbent: true, party: true, currentTitle: true } },
    },
  });

  // Group by (office, district). Use digit-only district key so "6" and
  // "District 6" collapse together.
  const groups = new Map<string, typeof races>();
  for (const r of races) {
    const key = `${r.office.toLowerCase()}|${districtKey(r.district)}`;
    const g = groups.get(key) ?? [];
    g.push(r);
    groups.set(key, g);
  }

  let mergedGroups = 0;
  let copiedIncumbents = 0;
  let deletedRaces = 0;

  for (const [key, group] of groups) {
    if (group.length < 2) continue;

    // Keeper = race with most declared candidates, ties broken by total count.
    group.sort((a, b) => {
      const aDeclared = a.candidates.filter((c) => c.declared !== false).length;
      const bDeclared = b.candidates.filter((c) => c.declared !== false).length;
      if (aDeclared !== bDeclared) return bDeclared - aDeclared;
      return b.candidates.length - a.candidates.length;
    });
    const keeper = group[0]!;
    const losers = group.slice(1);

    console.log(`\n[group] ${key}`);
    console.log(`  KEEP: ${keeper.id}  (${keeper.candidates.length} cand, ${keeper.candidates.filter(c => c.declared !== false).length} declared)`);
    for (const l of losers) console.log(`  DROP: ${l.id}  (${l.candidates.length} cand, ${l.candidates.filter(c => c.declared !== false).length} declared)`);

    // Migrate incumbents from each loser onto the keeper. Look for any
    // candidate on the loser whose name matches a candidate on the keeper;
    // if so, set the keeper candidate's incumbent flag from the loser.
    // If the incumbent appears ONLY on the loser, copy them across as a
    // new candidate row (declared: false unless they're confirmed running).
    const keeperByName = new Map(keeper.candidates.map((c) => [norm(c.fullName), c]));
    for (const loser of losers) {
      for (const lc of loser.candidates) {
        if (!lc.incumbent) continue;
        const match = keeperByName.get(norm(lc.fullName));
        if (match) {
          // Already on the keeper — just flip incumbent flag.
          if (!match.incumbent && apply) {
            await prisma.candidate.update({
              where: { id: match.id },
              data: { incumbent: true },
            });
          }
          copiedIncumbents += 1;
          console.log(`    → flag ${lc.fullName} as incumbent on keeper`);
        } else {
          // Incumbent not in the 2026 field — copy across as a non-declared
          // record so the "Currently held by" card still has data.
          const newId = `${keeper.id}:carryover:${lc.id.split(":").pop()}`;
          if (apply) {
            await prisma.candidate.upsert({
              where: { id: newId },
              create: {
                id: newId,
                raceId: keeper.id,
                fullName: lc.fullName,
                party: lc.party as never,
                declared: false,
                incumbent: true,
                currentTitle: lc.currentTitle ?? null,
              },
              update: {},
            });
          }
          copiedIncumbents += 1;
          console.log(`    → carry over ${lc.fullName} (incumbent, not in 2026 field)`);
        }
      }

      // Delete the loser. Candidates cascade.
      if (apply) {
        await prisma.race.delete({ where: { id: loser.id } });
      }
      deletedRaces += 1;
    }
    mergedGroups += 1;
  }

  console.log(`\n[merge] summary:`);
  console.log(`  duplicate groups          : ${mergedGroups}`);
  console.log(`  incumbents carried/flagged: ${copiedIncumbents}`);
  console.log(`  duplicate races deleted   : ${deletedRaces}`);
  if (!apply) console.log(`  (DRY RUN — re-run with --apply to commit)`);

  await prisma.$disconnect();
}

if (process.argv[1] && process.argv[1].endsWith("merge-duplicate-races.ts")) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
