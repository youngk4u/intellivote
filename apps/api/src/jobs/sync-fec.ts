/**
 * Sync federal candidates from FEC for a given state + cycle.
 *
 * Usage:
 *   pnpm --filter @iv/api exec tsx src/jobs/sync-fec.ts CA 2026
 */
import type { ExternalCandidate } from "../integrations/types.js";
import { prisma, type Party } from "@iv/db";
import { fetchAllFederalCandidates } from "../integrations/fec/index.js";

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export async function syncFecForState(state: string, cycle: number) {
  console.log(`[fec] syncing federal candidates for ${state.toUpperCase()} cycle ${cycle}…`);
  const candidates = await fetchAllFederalCandidates(state, cycle);
  console.log(`[fec] fetched ${candidates.length} candidates`);

  return saveFederalFilings(state, cycle, candidates);
}

export async function saveFederalFilings(state: string, cycle: number, candidates: ExternalCandidate[]) {
  const electionId = `fec:${cycle}:${state.toUpperCase()}`;
  const stateOcdId = state === "US" ? "ocd-division/country:us" : `ocd-division/country:us/state:${state.toLowerCase()}`;
  const novemberFirst = new Date(Date.UTC(cycle, 10, 1));
  const date = new Date(Date.UTC(cycle, 10, 2 + ((8 - novemberFirst.getUTCDay()) % 7)));
  const name = `${cycle} federal filings · ${state.toUpperCase()}`;
  const election = await prisma.election.upsert({
    where: { id: electionId },
    create: {
      id: electionId,
      name, date,
      level: "FEDERAL",
      jurisdictionOcdId: stateOcdId,
    },
    update: { jurisdictionOcdId: stateOcdId, date, name },
  });

  const byRace = new Map<string, { office: string; district?: string; cands: typeof candidates }>();
  for (const c of candidates) {
    const key = `${c.raceKey.office}::${c.raceKey.district ?? ""}`;
    const b = byRace.get(key) ?? { office: c.raceKey.office, district: c.raceKey.district, cands: [] };
    b.cands.push(c);
    byRace.set(key, b);
  }

  let raceCount = 0, candidateCount = 0;
  for (const { office, district, cands } of byRace.values()) {
    const raceId = `fec:${election.id}:${slug(office)}:${slug(district ?? "")}`;
    const jurisdictionOcdId = cands[0]!.raceKey.jurisdictionOcdId;
    const race = await prisma.race.upsert({
      where: { id: raceId },
      create: { id: raceId, electionId: election.id, office, district: district ?? null, jurisdictionOcdId },
      update: { office, district: district ?? null, jurisdictionOcdId },
    });
    raceCount += 1;

    for (const c of cands) {
      // Keep legacy URLs in their original election. A returning filer needs
      // a distinct candidacy so imports never move old picks or submissions.
      const legacyId = `fec:${c.externalId}`;
      const legacy = await prisma.candidate.findUnique({ where: { id: legacyId }, select: { raceId: true } });
      const id = legacy?.raceId === race.id ? legacyId : `fec:${cycle}:${c.externalId}`;
      await prisma.candidate.upsert({
        where: { id },
        create: {
          id, raceId: race.id,
          fullName: c.fullName,
          party: c.party as Party,
          incumbent: c.incumbent ?? false,
          declared: true, // FEC = they filed paperwork. They're running.
          fecCandidateId: c.externalId,
        },
        update: {
          raceId: race.id, party: c.party as Party,
          fullName: c.fullName,
          incumbent: c.incumbent ?? false,
          declared: true,
        },
      });
      candidateCount += 1;
    }
  }

  return { state: state.toUpperCase(), cycle, electionId, raceCount, candidateCount };
}

if (process.argv[1] && process.argv[1].endsWith("sync-fec.ts")) {
  const state = process.argv[2];
  const cycle = Number(process.argv[3]);
  if (!state || !/^[A-Z]{2}$/i.test(state) || !cycle) {
    console.error("Usage: tsx src/jobs/sync-fec.ts <STATE> <CYCLE>   (e.g., CA 2026)");
    process.exit(1);
  }
  syncFecForState(state, cycle)
    .then((r) => { console.log("Sync complete:", r); return prisma.$disconnect(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
