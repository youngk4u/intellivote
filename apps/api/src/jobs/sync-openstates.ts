/**
 * Sync all state legislators for a given state into the database.
 *
 * Usage:
 *   pnpm --filter @iv/api exec tsx src/jobs/sync-openstates.ts CA
 *
 * Idempotent — uses deterministic IDs so re-running upserts cleanly.
 */
import { prisma } from "@iv/db";
import { fetchAllLegislators } from "../integrations/openstates/index.js";

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export async function syncOpenStatesForState(state: string) {
  console.log(`[openstates] syncing state ${state.toUpperCase()}…`);
  const candidates = await fetchAllLegislators(state);
  console.log(`[openstates] fetched ${candidates.length} legislators`);

  // We don't have an "election" for currently-seated legislators; we
  // create a synthetic "current term" election per state so the data model
  // stays consistent. Real election entries get added by other adapters
  // (FEC, future ballot-data providers).
  const electionId = `openstates-current:${state.toUpperCase()}`;
  const stateOcdId = `ocd-division/country:us/state:${state.toLowerCase()}`;
  const election = await prisma.election.upsert({
    where: { id: electionId },
    create: {
      id: electionId,
      name: `${state.toUpperCase()} — current state legislature`,
      date: new Date("2099-01-01"), // sentinel "current term"
      level: "STATE",
      jurisdictionOcdId: stateOcdId,
    },
    update: { jurisdictionOcdId: stateOcdId },
  });

  // Group by race (office + district).
  const byRace = new Map<string, { office: string; district: string; cands: typeof candidates }>();
  for (const c of candidates) {
    const key = `${c.raceKey.office}::${c.raceKey.district}`;
    const b = byRace.get(key) ?? { office: c.raceKey.office, district: c.raceKey.district ?? "", cands: [] };
    b.cands.push(c);
    byRace.set(key, b);
  }

  let raceCount = 0, candidateCount = 0;
  for (const { office, district, cands } of byRace.values()) {
    const raceId = `openstates:${election.id}:${slug(office)}:${slug(district)}`;
    const race = await prisma.race.upsert({
      where: { id: raceId },
      create: { id: raceId, electionId: election.id, office, district },
      update: { office, district },
    });
    raceCount += 1;

    for (const c of cands) {
      const id = `os:${c.externalId}`;
      await prisma.candidate.upsert({
        where: { id },
        create: {
          id, raceId: race.id,
          fullName: c.fullName,
          party: c.party as never,
          // OpenStates tells us they hold the office now, but NOT whether
          // they've declared for the next race. Mark accordingly.
          incumbent: true,
          declared: false,
          photoUrl: c.photoUrl ?? null,
          campaignUrl: c.campaignUrl ?? null,
          openStatesPersonId: c.externalId,
        },
        update: {
          fullName: c.fullName,
          photoUrl: c.photoUrl ?? null,
          campaignUrl: c.campaignUrl ?? null,
          incumbent: true,
          // OpenStates can't tell us whether they're running. Be honest:
          // mark `declared: false`. Each source has its own ID prefix
          // (os: / fec: / ca-sos:) so there's no collision with sources
          // that DO know.
          declared: false,
        },
      });
      candidateCount += 1;
    }
  }

  return { state: state.toUpperCase(), electionId, raceCount, candidateCount };
}

if (process.argv[1] && process.argv[1].endsWith("sync-openstates.ts")) {
  const state = process.argv[2];
  if (!state || !/^[A-Z]{2}$/i.test(state)) {
    console.error("Usage: tsx src/jobs/sync-openstates.ts <STATE>   (e.g., CA, NY, TX)");
    process.exit(1);
  }
  syncOpenStatesForState(state)
    .then((r) => { console.log("Sync complete:", r); return prisma.$disconnect(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
