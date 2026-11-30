/**
 * Wikipedia CA State Assembly sync — all 80 districts. Same pattern as
 * sync-wikipedia-ca-house but with sldl OCDID and a different page URL.
 *
 * Usage:
 *   pnpm sync:wiki:ca-assembly
 *   pnpm sync:wiki:ca-assembly --district 14
 *   pnpm sync:wiki:ca-assembly --force
 */
import { prisma } from "@iv/db";
import { currentPhase, electionName, electionDate } from "../lib/cycle.js";
import { fetchCaAssembly, type WikiCandidate, type WikiDistrict } from "../integrations/wikipedia/ca-assembly.js";

const ELECTION_ID = "wiki:ca-assembly-2026";
const PHASE = currentPhase();
// Labeled by cycle phase: "… — June 2, 2026 Primary" until the primary passes,
// then "… — November 3, 2026 General Election" (see lib/cycle.ts).
const ELECTION_NAME = electionName("California State Assembly", PHASE);
const ELECTION_DATE = electionDate(PHASE);
const STATE_OCDID = "ocd-division/country:us/state:ca";

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

interface SyncResult {
  districtsProcessed: number;
  racesUpserted: number;
  candidatesCreated: number;
  candidatesUpdated: number;
  withdrawnSkipped: number;
}

async function ensureElection() {
  return prisma.election.upsert({
    where: { id: ELECTION_ID },
    create: {
      id: ELECTION_ID,
      name: ELECTION_NAME,
      date: ELECTION_DATE,
      level: "STATE",
      jurisdictionOcdId: STATE_OCDID,
    },
    update: { name: ELECTION_NAME, date: ELECTION_DATE, jurisdictionOcdId: STATE_OCDID },
  });
}

async function ensureRace(districtNum: number): Promise<{ id: string; existing: boolean }> {
  // State legislative lower-chamber OCDID format.
  const sldOcdId = `${STATE_OCDID}/sldl:${districtNum}`;
  const raceId = `wiki:ca-assembly-2026:sldl${districtNum.toString().padStart(2, "0")}`;
  const before = await prisma.race.findUnique({ where: { id: raceId } });
  await prisma.race.upsert({
    where: { id: raceId },
    create: {
      id: raceId,
      electionId: ELECTION_ID,
      office: "California State Assembly",
      district: `District ${districtNum}`,
      jurisdictionOcdId: sldOcdId,
    },
    update: {
      office: "California State Assembly",
      district: `District ${districtNum}`,
      jurisdictionOcdId: sldOcdId,
    },
  });
  return { id: raceId, existing: !!before };
}

async function upsertCandidate(opts: {
  raceId: string; districtNum: number; wiki: WikiCandidate; force: boolean;
  /** null = leave as-is; boolean = set (general phase: did they advance from the primary?). */
  declared: boolean | null;
}): Promise<"created" | "updated" | "unchanged" | "skipped"> {
  if (opts.wiki.withdrawn) return "skipped";
  const id = `wiki:ca-assembly-2026:sldl${opts.districtNum.toString().padStart(2, "0")}:${slug(opts.wiki.name)}`;
  const existing = await prisma.candidate.findUnique({ where: { id } });
  if (!existing) {
    await prisma.candidate.create({
      data: {
        id,
        raceId: opts.raceId,
        fullName: opts.wiki.name,
        party: opts.wiki.party as never,
        declared: opts.declared ?? true,
        incumbent: false,
        currentTitle: opts.wiki.currentTitle ?? null,
      },
    });
    return "created";
  }
  // Phase change (primary → general): always update `declared` when we know it,
  // even without --force — this is what moves eliminated candidates off the ballot.
  if (opts.declared !== null && existing.declared !== opts.declared) {
    await prisma.candidate.update({ where: { id }, data: { declared: opts.declared } });
    if (!opts.force) return "updated";
  }
  if (opts.force) {
    await prisma.candidate.update({
      where: { id },
      data: {
        party: opts.wiki.party as never,
        currentTitle: opts.wiki.currentTitle ?? existing.currentTitle,
      },
    });
    return "updated";
  }
  return "unchanged";
}

export async function syncWikipediaCaAssembly(opts: { districtFilter?: number; force?: boolean } = {}): Promise<SyncResult> {
  const result: SyncResult = { districtsProcessed: 0, racesUpserted: 0, candidatesCreated: 0, candidatesUpdated: 0, withdrawnSkipped: 0 };
  console.log(`[wiki:ca-assembly] fetching ${opts.districtFilter ? `district ${opts.districtFilter}` : "all 80 districts"}…`);
  const districts: WikiDistrict[] = await fetchCaAssembly();
  console.log(`[wiki:ca-assembly] parsed ${districts.length} districts from Wikipedia`);
  await ensureElection();
  const filtered = opts.districtFilter ? districts.filter((d) => d.district === opts.districtFilter) : districts;
  for (const d of filtered) {
    const race = await ensureRace(d.district);
    if (!race.existing) result.racesUpserted += 1;
    result.districtsProcessed += 1;
    // After the primary, Wikipedia\'s per-district election table lists only the
    // candidates who advanced. If we found ≥2 table rows, treat "in table" as
    // "on the November ballot"; otherwise leave `declared` untouched and say so.
    const tableCount = d.candidates.filter((c) => c.fromTable && !c.withdrawn).length;
    const advancedKnown = PHASE === "general" && tableCount >= 2;
    if (PHASE === "general" && !advancedKnown) {
      console.log(`  district ${d.district}: could not detect who advanced (only ${tableCount} table rows) — leaving all candidates as declared`);
    }
    for (const cand of d.candidates) {
      const action = await upsertCandidate({ raceId: race.id, districtNum: d.district, wiki: cand, force: !!opts.force, declared: advancedKnown ? cand.fromTable : null });
      if (action === "created") result.candidatesCreated += 1;
      else if (action === "updated") result.candidatesUpdated += 1;
      else if (action === "skipped") result.withdrawnSkipped += 1;
    }
    console.log(`  AD-${d.district.toString().padStart(2, "0")}: ${d.candidates.length} candidates (${d.candidates.filter((c) => c.withdrawn).length} withdrawn)`);
  }
  await prisma.syncLog.create({
    data: {
      source: "wikipedia-ca-assembly",
      jurisdiction: "CA",
      cycle: 2026,
      finishedAt: new Date(),
      raceCount: result.districtsProcessed,
      candidateCount: result.candidatesCreated + result.candidatesUpdated,
      errors: null,
    },
  });
  return result;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const distIdx = args.indexOf("--district");
  const districtFilter = distIdx >= 0 && args[distIdx + 1] ? Number(args[distIdx + 1]) : undefined;
  const r = await syncWikipediaCaAssembly({ force, districtFilter });
  console.log("\n[wiki:ca-assembly] summary:");
  console.log(`  districts processed : ${r.districtsProcessed}`);
  console.log(`  races created/upserted : ${r.racesUpserted}`);
  console.log(`  candidates created : ${r.candidatesCreated}`);
  console.log(`  candidates updated : ${r.candidatesUpdated} ${force ? "" : "(use --force to update party/title on existing rows)"}`);
  console.log(`  withdrawn skipped  : ${r.withdrawnSkipped}`);
  await prisma.$disconnect();
}

if (process.argv[1] && process.argv[1].endsWith("sync-wikipedia-ca-assembly.ts")) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
