/**
 * CA-specific sync. Pulls statewide executive races + candidates from the
 * CA SoS adapter (scrape + curated fallback) and upserts into the DB.
 *
 * Usage:
 *   pnpm --filter @iv/api exec tsx src/jobs/sync-ca.ts
 */
import { prisma } from "@iv/db";
import { fetchCaCycle } from "../integrations/ca-sos/index.js";

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export async function syncCa() {
  console.log(`[ca-sos] starting CA Secretary of State sync…`);
  const cycle = await fetchCaCycle();
  console.log(`[ca-sos] phase=${cycle.phase} election="${cycle.election.name}" (${cycle.election.date})`);
  console.log(`[ca-sos] scrape ${cycle.scrapeSucceeded ? "ok" : "fallback"}: ${cycle.scrapeNote ?? ""}`);

  const electionId = `ca-sos:${slug(cycle.election.name)}`;
  const election = await prisma.election.upsert({
    where: { id: electionId },
    create: {
      id: electionId,
      name: cycle.election.name,
      date: new Date(cycle.election.date),
      level: "STATE",
      jurisdictionOcdId: cycle.election.jurisdictionOcdId,
    },
    update: { name: cycle.election.name, date: new Date(cycle.election.date) },
  });

  let raceCount = 0, candidateCount = 0;
  for (const r of cycle.races) {
    // Skip races that contain only editor-placeholder rows
    const realCandidates = r.candidates.filter((c) => c.editorialStatus !== "placeholder");
    if (realCandidates.length === 0) {
      console.log(`[ca-sos] skipping ${r.office} — only placeholder candidates`);
      continue;
    }

    const raceId = `ca-sos:${election.id}:${slug(r.office)}`;
    const race = await prisma.race.upsert({
      where: { id: raceId },
      create: { id: raceId, electionId: election.id, office: r.office, district: null },
      update: { office: r.office },
    });
    raceCount += 1;

    for (const c of realCandidates) {
      // Primary rows keep the legacy id so re-syncs stay idempotent; general-
      // election rows are scoped by race so the November row for a candidate
      // never overwrites their June row (both are kept; the feed hides past elections).
      const id = cycle.phase === "primary"
        ? `ca-sos:${slug(c.name)}:${slug(r.office)}`
        : `${raceId}:${slug(c.name)}`;
      await prisma.candidate.upsert({
        where: { id },
        create: {
          id,
          raceId: race.id,
          fullName: c.name,
          party: c.party as never,
          incumbent: c.incumbent ?? false,
          declared: true, // CA SoS entries = filed for this race
          currentTitle: c.currentTitle ?? null,
        },
        update: {
          fullName: c.name,
          party: c.party as never,
          incumbent: c.incumbent ?? false,
          declared: true,
          currentTitle: c.currentTitle ?? null,
        },
      });
      candidateCount += 1;
    }
  }

  return {
    state: "CA",
    phase: cycle.phase,
    electionId,
    raceCount,
    candidateCount,
    scrapeSucceeded: cycle.scrapeSucceeded,
    scrapeNote: cycle.scrapeNote,
  };
}

if (process.argv[1] && process.argv[1].endsWith("sync-ca.ts")) {
  syncCa()
    .then((r) => { console.log("Sync complete:", r); return prisma.$disconnect(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
