/**
 * Sync job: pull elections + races + candidates from Google Civic for a
 * given OCDID and upsert into Postgres.
 *
 * Run on demand:
 *   pnpm --filter @iv/api tsx src/jobs/sync-civic.ts <ocdid>
 *
 * Run on schedule: register with BullMQ in apps/api/src/jobs/scheduler.ts
 * (added when we wire workers up). Idempotent — safe to re-run.
 */
import { prisma } from "@iv/db";
import { fetchVoterInfo } from "../integrations/civic/index.js";
import { normalizeCandidates, normalizeElection } from "../integrations/civic/normalize.js";

export async function syncCivicForJurisdiction(ocdid: string) {
  const raw = (await fetchVoterInfo(ocdid)) as Parameters<typeof normalizeCandidates>[0];
  const election = normalizeElection(raw);
  const candidates = normalizeCandidates(raw);

  const electionRow = await prisma.election.upsert({
    where: { id: makeElectionId(election.externalId) },
    create: {
      id: makeElectionId(election.externalId),
      name: election.name,
      date: new Date(election.date),
      level: detectLevel(election.jurisdictionOcdId),
      jurisdictionOcdId: election.jurisdictionOcdId,
    },
    update: { name: election.name, date: new Date(election.date) },
  });

  // Group candidates by (office + district) → race
  type Bucket = { office: string; district?: string; cands: typeof candidates };
  const grouped = new Map<string, Bucket>();
  for (const c of candidates) {
    const key = `${c.raceKey.office}::${c.raceKey.district ?? ""}`;
    const bucket: Bucket =
      grouped.get(key) ?? { office: c.raceKey.office, district: c.raceKey.district, cands: [] };
    bucket.cands.push(c);
    grouped.set(key, bucket);
  }

  let candidateCount = 0;
  for (const { office, district, cands } of grouped.values()) {
    const raceId = `${electionRow.id}:${slug(office)}:${slug(district ?? "")}`;
    const race = await prisma.race.upsert({
      where: { id: raceId },
      create: { id: raceId, electionId: electionRow.id, office, district: district ?? null },
      update: { office, district: district ?? null },
    });
    for (const c of cands) {
      await prisma.candidate.upsert({
        where: { id: `cand:${c.externalId}` },
        create: {
          id: `cand:${c.externalId}`,
          raceId: race.id,
          fullName: c.fullName,
          party: c.party as never,
          photoUrl: c.photoUrl ?? null,
          campaignUrl: c.campaignUrl ?? null,
          googleCivicId: c.externalId,
        },
        update: {
          fullName: c.fullName,
          photoUrl: c.photoUrl ?? null,
          campaignUrl: c.campaignUrl ?? null,
        },
      });
      candidateCount += 1;
    }
  }

  return { electionId: electionRow.id, raceCount: grouped.size, candidateCount };
}

function makeElectionId(externalId: string) {
  return `civic-election:${externalId}`;
}

function detectLevel(ocdid: string): "FEDERAL" | "STATE" | "LOCAL" {
  if (ocdid.includes("country:us") && !ocdid.includes("state:")) return "FEDERAL";
  if (ocdid.includes("state:") && !ocdid.includes("county:") && !ocdid.includes("place:")) return "STATE";
  return "LOCAL";
}

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// CLI entry point
if (process.argv[1] && process.argv[1].endsWith("sync-civic.ts")) {
  const ocdid = process.argv[2];
  if (!ocdid) {
    console.error("Usage: tsx src/jobs/sync-civic.ts <ocdid>");
    process.exit(1);
  }
  syncCivicForJurisdiction(ocdid)
    .then((r) => {
      console.log("Sync result:", r);
      return prisma.$disconnect();
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
