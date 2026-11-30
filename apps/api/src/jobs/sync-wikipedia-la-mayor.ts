/**
 * Wikipedia LA Mayor sync.
 *
 * Single-race sync — creates one Race row (jurisdictionOcdId pointed at
 * Los Angeles city) and one Candidate per declared 2026 contender.
 * Incumbent flag set for Karen Bass automatically (her bullet says
 * "incumbent mayor"). Idempotent.
 *
 * Usage:
 *   pnpm sync:wiki:la-mayor
 *   pnpm sync:wiki:la-mayor --force
 */
import { prisma } from "@iv/db";
import { fetchLaMayor } from "../integrations/wikipedia/la-mayor.js";
import { applyLaGeneralPhase } from "./_la-general.js";

const ELECTION_ID = "wiki:la-municipal-2026";
const ELECTION_NAME = "Los Angeles City Primary Nominating Election — June 2026";
const ELECTION_DATE = new Date("2026-06-02");
const LA_OCDID = "ocd-division/country:us/state:ca/place:los_angeles";
const RACE_ID = "wiki:la-mayor-2026";

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

async function main() {
  const force = process.argv.includes("--force");

  console.log("[wiki:la-mayor] fetching Wikipedia page…");
  const page = await fetchLaMayor();
  console.log(`[wiki:la-mayor] parsed ${page.candidates.length} candidates`);

  // Ensure the Election + Race rows.
  await prisma.election.upsert({
    where: { id: ELECTION_ID },
    create: {
      id: ELECTION_ID,
      name: ELECTION_NAME,
      date: ELECTION_DATE,
      level: "LOCAL",
      jurisdictionOcdId: LA_OCDID,
    },
    update: { name: ELECTION_NAME, date: ELECTION_DATE, jurisdictionOcdId: LA_OCDID },
  });
  await prisma.race.upsert({
    where: { id: RACE_ID },
    create: {
      id: RACE_ID,
      electionId: ELECTION_ID,
      office: "Mayor of Los Angeles",
      district: null,
      jurisdictionOcdId: LA_OCDID,
    },
    update: {
      office: "Mayor of Los Angeles",
      jurisdictionOcdId: LA_OCDID,
    },
  });

  let created = 0, updated = 0, skipped = 0;
  for (const cand of page.candidates) {
    if (cand.withdrawn) { skipped += 1; continue; }
    const id = `wiki:la-mayor-2026:${slug(cand.name)}`;
    const existing = await prisma.candidate.findUnique({ where: { id } });
    if (!existing) {
      await prisma.candidate.create({
        data: {
          id,
          raceId: RACE_ID,
          fullName: cand.name,
          party: cand.party as never, // UNAFFILIATED
          declared: true,
          incumbent: cand.incumbent ?? false,
          currentTitle: cand.currentTitle ?? null,
        },
      });
      created += 1;
    } else if (force) {
      await prisma.candidate.update({
        where: { id },
        data: {
          fullName: cand.name,
          party: cand.party as never,
          incumbent: cand.incumbent ?? existing.incumbent,
          currentTitle: cand.currentTitle ?? existing.currentTitle,
        },
      });
      updated += 1;
    }
  }

  // Post-primary: move the race onto the November election and keep only
  // the two runoff candidates on the ballot (see _la-general.ts).
  const general = await applyLaGeneralPhase();

  await prisma.syncLog.create({
    data: {
      source: "wikipedia-la-mayor",
      jurisdiction: "CA",
      cycle: 2026,
      finishedAt: new Date(),
      raceCount: 1,
      candidateCount: created + updated,
      errors: null,
    },
  });

  console.log(`\n[wiki:la-mayor] summary:`);
  console.log(`  candidates parsed : ${page.candidates.length}`);
  console.log(`  created           : ${created}`);
  console.log(`  updated (force)   : ${updated}`);
  console.log(`  withdrawn skipped : ${skipped}`);
  if (general.phase === "general") {
    console.log(`  november runoff   : ${general.advancing} advancing, ${general.eliminated} eliminated`);
  }
  await prisma.$disconnect();
}

if (process.argv[1] && process.argv[1].endsWith("sync-wikipedia-la-mayor.ts")) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
