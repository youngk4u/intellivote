/**
 * Wikipedia LA 2026 elections sync — everything except Mayor.
 *
 * Creates Race rows for:
 *   - City Attorney   (at-large)
 *   - City Controller (at-large)
 *   - City Council District 1, 3, 5, 7, 9, 11, 13, 15
 *   - LAUSD Board District 2, 4, 6
 *
 * Each candidate gets:
 *   - party = UNAFFILIATED (LA elections are nonpartisan)
 *   - incumbent = true if the bullet starts with "incumbent"
 *
 * Usage:
 *   pnpm sync:wiki:la-elections
 *   pnpm sync:wiki:la-elections --force
 */
import { prisma } from "@iv/db";
import { fetchLaElections, type LaRace } from "../integrations/wikipedia/la-elections.js";
import { applyLaGeneralPhase } from "./_la-general.js";

const ELECTION_ID = "wiki:la-municipal-2026";
const ELECTION_NAME = "Los Angeles City Primary Nominating Election — June 2026";
const ELECTION_DATE = new Date("2026-06-02");
const LA_OCDID = "ocd-division/country:us/state:ca/place:los_angeles";

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function raceIdFor(race: LaRace): string {
  if (race.kind === "city-attorney") return "wiki:la-2026:city-attorney";
  if (race.kind === "city-controller") return "wiki:la-2026:city-controller";
  if (race.kind === "city-council") return `wiki:la-2026:council:cd${race.district}`;
  return `wiki:la-2026:lausd:bd${race.district}`;
}

async function main() {
  const force = process.argv.includes("--force");

  console.log("[wiki:la-elections] fetching index page…");
  const races = await fetchLaElections();
  console.log(`[wiki:la-elections] parsed ${races.length} race sections`);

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

  let racesCreated = 0;
  let candidatesCreated = 0;
  let candidatesUpdated = 0;
  let withdrawnSkipped = 0;

  for (const race of races) {
    const raceId = raceIdFor(race);
    const before = await prisma.race.findUnique({ where: { id: raceId } });
    const districtLabel = race.district ? `District ${race.district}` : null;
    await prisma.race.upsert({
      where: { id: raceId },
      create: {
        id: raceId,
        electionId: ELECTION_ID,
        office: race.office,
        district: districtLabel,
        jurisdictionOcdId: race.ocdid,
      },
      update: {
        office: race.office,
        district: districtLabel,
        jurisdictionOcdId: race.ocdid,
      },
    });
    if (!before) racesCreated += 1;

    for (const cand of race.candidates) {
      if (cand.withdrawn) { withdrawnSkipped += 1; continue; }
      const id = `${raceId}:${slug(cand.name)}`;
      const existing = await prisma.candidate.findUnique({ where: { id } });
      if (!existing) {
        await prisma.candidate.create({
          data: {
            id,
            raceId,
            fullName: cand.name,
            party: "UNAFFILIATED" as never,
            declared: true,
            incumbent: cand.incumbent,
            currentTitle: cand.currentTitle ?? null,
          },
        });
        candidatesCreated += 1;
      } else if (force) {
        await prisma.candidate.update({
          where: { id },
          data: {
            incumbent: cand.incumbent || existing.incumbent,
            currentTitle: cand.currentTitle ?? existing.currentTitle,
          },
        });
        candidatesUpdated += 1;
      }
    }
    console.log(`  ${race.office}${districtLabel ? ` · ${districtLabel}` : ""}: ${race.candidates.length} candidates`);
  }

  // Post-primary: runoff races move to the November election; races decided
  // in June stay on the (now past) primary election (see _la-general.ts).
  const general = await applyLaGeneralPhase();

  await prisma.syncLog.create({
    data: {
      source: "wikipedia-la-elections",
      jurisdiction: "CA",
      cycle: 2026,
      finishedAt: new Date(),
      raceCount: races.length,
      candidateCount: candidatesCreated + candidatesUpdated,
      errors: null,
    },
  });

  console.log(`\n[wiki:la-elections] summary:`);
  console.log(`  races parsed       : ${races.length}`);
  console.log(`  races created      : ${racesCreated}`);
  console.log(`  candidates created : ${candidatesCreated}`);
  console.log(`  candidates updated : ${candidatesUpdated} ${force ? "" : "(--force to overwrite existing)"}`);
  console.log(`  withdrawn skipped  : ${withdrawnSkipped}`);
  if (general.phase === "general") {
    console.log(`  november runoffs   : ${general.runoffRacesMoved} races (${general.advancing} advancing, ${general.eliminated} eliminated); ${general.decidedInPrimary} races decided in June`);
  }
  await prisma.$disconnect();
}

if (process.argv[1] && process.argv[1].endsWith("sync-wikipedia-la-elections.ts")) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
