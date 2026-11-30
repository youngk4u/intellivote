/**
 * Shared post-primary step for the two Los Angeles Wikipedia syncs.
 *
 * LA city races are decided outright in June when someone wins a majority;
 * otherwise the top two meet in a November runoff. The Wikipedia roster
 * parsers collect every June candidate, so once the primary has passed we:
 *
 *   1. Create the November "General Municipal Election" row.
 *   2. Move each runoff race onto it, mark the two runoff candidates as
 *      `declared`, and mark everyone else `declared: false` (eliminated —
 *      they stay in the DB for history but drop out of the ballot UI).
 *   3. Leave races that were decided in June on the June election (which the
 *      feed hides once it's in the past) and record the outcome on the race
 *      description so /admin/data and the race page can explain it.
 *
 * Idempotent; safe to run after every roster sync.
 */
import { prisma } from "@iv/db";
import roster from "../integrations/wikipedia/curated/la-2026-general.json" with { type: "json" };
import { currentPhase, inRoster } from "../lib/cycle.js";

export const LA_GENERAL_ELECTION_ID = "wiki:la-municipal-2026-general";

interface Runoff { office: string; candidates: string[]; primaryPct?: Record<string, number> }

export interface LaGeneralResult {
  phase: "primary" | "general";
  runoffRacesMoved: number;
  advancing: number;
  eliminated: number;
  decidedInPrimary: number;
  missingRaces: string[];
}

export async function applyLaGeneralPhase(log: (s: string) => void = console.log): Promise<LaGeneralResult> {
  const phase = currentPhase();
  const result: LaGeneralResult = {
    phase, runoffRacesMoved: 0, advancing: 0, eliminated: 0, decidedInPrimary: 0, missingRaces: [],
  };
  if (phase !== "general") {
    log("[la-general] primary phase — nothing to do");
    return result;
  }

  await prisma.election.upsert({
    where: { id: LA_GENERAL_ELECTION_ID },
    create: {
      id: LA_GENERAL_ELECTION_ID,
      name: roster.election.name,
      date: new Date(roster.election.date),
      level: "LOCAL",
      jurisdictionOcdId: roster.election.jurisdictionOcdId,
    },
    update: { name: roster.election.name, date: new Date(roster.election.date) },
  });

  const runoffs = roster.runoffs as Record<string, Runoff>;
  for (const [raceId, runoff] of Object.entries(runoffs)) {
    const race = await prisma.race.findUnique({ where: { id: raceId }, include: { candidates: true } });
    if (!race) { result.missingRaces.push(raceId); continue; }

    await prisma.race.update({
      where: { id: raceId },
      data: {
        electionId: LA_GENERAL_ELECTION_ID,
        description: `November runoff — top two from the June 2 primary: ${runoff.candidates.join(" vs ")}.`,
      },
    });
    result.runoffRacesMoved += 1;

    for (const c of race.candidates) {
      const advanced = inRoster(c.fullName, runoff.candidates);
      if (c.declared !== advanced) {
        await prisma.candidate.update({ where: { id: c.id }, data: { declared: advanced } });
      }
      if (advanced) result.advancing += 1; else result.eliminated += 1;
    }

    // Roster names that no DB row matched → create a minimal row so the
    // runoff always shows both candidates even if the Wikipedia parse
    // missed one. (Rare; surfaced in the summary for an editor to enrich.)
    for (const name of runoff.candidates) {
      if (race.candidates.some((c) => inRoster(c.fullName, [name]))) continue;
      const id = `${raceId}:${name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-")}`;
      await prisma.candidate.upsert({
        where: { id },
        create: { id, raceId, fullName: name, party: "UNAFFILIATED", declared: true },
        update: { declared: true },
      });
      log(`[la-general] created missing runoff candidate "${name}" for ${raceId}`);
      result.advancing += 1;
    }
  }

  const decided = roster.decidedInPrimary as Record<string, string>;
  for (const [raceId, outcome] of Object.entries(decided)) {
    const race = await prisma.race.findUnique({ where: { id: raceId } });
    if (!race) continue;
    await prisma.race.update({
      where: { id: raceId },
      data: { description: `Decided in the June 2, 2026 primary — ${outcome} won outright. Not on the November ballot.` },
    });
    result.decidedInPrimary += 1;
  }

  log(`[la-general] ${result.runoffRacesMoved} runoff races on the November ballot; ${result.advancing} advancing, ${result.eliminated} eliminated; ${result.decidedInPrimary} races decided in June`);
  if (result.missingRaces.length) log(`[la-general] races not yet synced: ${result.missingRaces.join(", ")}`);
  return result;
}
