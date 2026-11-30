import type { FastifyInstance } from "fastify";
// `@iv/db` re-exports the generated Prisma namespace, so the API never
// depends on @prisma/client directly (keeps pnpm's strict node_modules happy).
import { prisma, type Prisma } from "@iv/db";

/**
 * Build the ancestor OCDID list for an OCDID like
 *   "ocd-division/country:us/state:ca/place:san_francisco"
 *     → ["ocd-division/country:us/state:ca/place:san_francisco",
 *        "ocd-division/country:us/state:ca",
 *        "ocd-division/country:us"]
 */
function ancestorOcdIds(ocdId: string): string[] {
  const parts = ocdId.split("/");
  const out: string[] = [];
  for (let i = parts.length; i >= 1; i--) {
    out.push(parts.slice(0, i).join("/"));
  }
  return out;
}

interface RaceCand {
  id: string;
  fullName: string;
  declared: boolean;
  incumbent?: boolean;
  photoUrl?: string | null;
  currentTitle?: string | null;
  [k: string]: unknown;
}

interface RaceWithCands {
  id: string;
  office: string;
  district: string | null;
  electionId: string;
  candidates: RaceCand[];
  [k: string]: unknown;
}

/** Normalize a candidate name for dedup. Strips middle initials, suffixes,
 * punctuation — so "Malia Cohen", "Malia M. Cohen" and "MALIA M COHEN, JR."
 * all collapse to the same key. */
function candidateNameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, "")
    .replace(/\b[a-z]\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** De-dup candidates within a single race by normalized name. Pick the
 * row with the most data (photo + title), prefer declared=true. */
function dedupCandidates<T extends RaceCand>(cands: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const c of cands) {
    const k = candidateNameKey(c.fullName);
    const g = groups.get(k) ?? [];
    g.push(c);
    groups.set(k, g);
  }
  const out: T[] = [];
  for (const g of groups.values()) {
    if (g.length === 1) { out.push(g[0]!); continue; }
    g.sort((a, b) => {
      const aScore = (a.photoUrl ? 2 : 0) + (a.currentTitle ? 1 : 0);
      const bScore = (b.photoUrl ? 2 : 0) + (b.currentTitle ? 1 : 0);
      if (aScore !== bScore) return bScore - aScore;
      if (a.declared !== b.declared) return a.declared ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
    out.push(g[0]!);
  }
  // Preserve original ordering — sort by declared desc, then name asc.
  out.sort((a, b) => {
    if (a.declared !== b.declared) return a.declared ? -1 : 1;
    return a.fullName.localeCompare(b.fullName);
  });
  return out;
}

/** District strings vary by source ("6" vs "District 6" vs "Sixth"). Reduce
 * to bare digits so duplicates collapse correctly. */
function districtKey(d: string | null): string {
  if (!d) return "__none__"; // sentinel so two district=null rows don't collide
  const digits = d.replace(/\D/g, "");
  return digits || d.toLowerCase().trim();
}

/**
 * Collapse duplicate Race rows. A duplicate is `(office, district, electionId)`
 * — same office in the same district in the same election. Including the
 * election id in the key prevents an unrelated "Governor" row from a future
 * election collapsing into the primary one.
 *
 * Pick the row with the most declared candidates, ties broken by total
 * candidate count, then deterministically by `id` so the chosen winner
 * never flips between identical reads.
 */
function dedupRaces<T extends RaceWithCands>(races: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const r of races) {
    const key = `${r.electionId}|${r.office.toLowerCase()}|${districtKey(r.district)}`;
    const g = groups.get(key) ?? [];
    g.push(r);
    groups.set(key, g);
  }
  const out: T[] = [];
  for (const g of groups.values()) {
    if (g.length === 1) { out.push(g[0]!); continue; }
    g.sort((a, b) => {
      const aDeclared = a.candidates.filter((c) => c.declared !== false).length;
      const bDeclared = b.candidates.filter((c) => c.declared !== false).length;
      if (aDeclared !== bDeclared) return bDeclared - aDeclared;
      if (a.candidates.length !== b.candidates.length) return b.candidates.length - a.candidates.length;
      // Final tiebreaker: id, so the winner is stable across reads.
      return a.id.localeCompare(b.id);
    });
    out.push(g[0]!);
  }
  // Stable display order: office asc, district number asc.
  out.sort((a, b) => {
    if (a.office !== b.office) return a.office.localeCompare(b.office);
    const aD = parseInt((a.district ?? "").replace(/\D/g, ""), 10) || 0;
    const bD = parseInt((b.district ?? "").replace(/\D/g, ""), 10) || 0;
    return aD - bD;
  });
  return out;
}

/** Midnight UTC today — an election dated today is still "upcoming" until the day is over. */
function startOfToday(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export async function racesRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { jurisdiction?: string; all?: string; cd?: string; sldl?: string; sldu?: string; includePast?: string } }>("/races", async (req, reply) => {
    // Build the WHERE clause. Each "branch" below is one way a race can
    // qualify; they OR together.
    const branches: Prisma.RaceWhereInput[] = [];

    if (req.query.jurisdiction && !req.query.all) {
      // Build the basic ancestor set (state, country, place).
      const ancestors = [...ancestorOcdIds(req.query.jurisdiction)];
      const stateMatch = req.query.jurisdiction.match(/state:([a-z]{2})/i);
      const state = stateMatch?.[1]?.toLowerCase();

      // For each district kind: if the user picked one, match the SPECIFIC
      // district OCDID. If they HAVEN'T picked one, match ALL races whose
      // OCDID starts with the district-kind prefix — otherwise the entire
      // chamber's race set silently vanishes for any user who hasn't filled
      // in that district number. (Audit bug #3.)
      const districtKinds: Array<["cd" | "sldl" | "sldu", string | undefined]> = [
        ["cd", req.query.cd],
        ["sldl", req.query.sldl],
        ["sldu", req.query.sldu],
      ];
      if (state) {
        for (const [kind, picked] of districtKinds) {
          const prefix = `ocd-division/country:us/state:${state}/${kind}:`;
          if (picked) {
            // Exact match for the user's chosen district.
            const n = parseInt(picked, 10);
            if (Number.isFinite(n)) ancestors.push(`${prefix}${n}`);
          } else {
            // No district picked — keep showing every race of this kind so
            // the user can still see the chamber, browse, and decide.
            branches.push({ jurisdictionOcdId: { startsWith: prefix } });
          }
        }
      }

      branches.push({ jurisdictionOcdId: { in: ancestors } });
      // Races with no race-level OCDID fall through to the election OCDID
      // (covers older statewide rows).
      branches.push({
        AND: [
          { jurisdictionOcdId: null },
          { election: { jurisdictionOcdId: { in: ancestors } } },
        ],
      });
    }

    // Hide elections that have already happened (e.g. the June primary once
    // the November general is what's next). Pass ?includePast=1 to see
    // everything — the admin data page does.
    const dateFilter: Prisma.RaceWhereInput | null = req.query.includePast
      ? null
      : { election: { date: { gte: startOfToday() } } };
    const scope: Prisma.RaceWhereInput = branches.length ? { OR: branches } : {};
    const where: Prisma.RaceWhereInput = dateFilter ? { AND: [scope, dateFilter] } : scope;

    const races = await prisma.race.findMany({
      where: req.query.jurisdiction && !req.query.all
        ? { AND: [where, { NOT: [{ electionId: { startsWith: "fec:" } }, { electionId: { startsWith: "demo-" } }] }] }
        : where,
      include: {
        election: { select: { name: true, date: true, jurisdictionOcdId: true } },
        candidates: {
          select: { id: true, fullName: true, party: true, incumbent: true, declared: true, photoUrl: true, currentTitle: true },
          orderBy: [{ declared: "desc" }, { fullName: "asc" }],
        },
      },
      orderBy: { office: "asc" },
    });
    const deduped = dedupRaces(races);
    // Per-race candidate dedup: if multiple sync sources both created a row
    // for the same person in the same race (Mahan in calmatters:* AND
    // ca-sos:* prefixes, for example), collapse to one to keep the UI clean
    // even before the offline merge script runs.
    for (const r of deduped) {
      r.candidates = dedupCandidates(r.candidates);
    }
    // Response is user-specific (varies by jurisdiction + districts), so it
    // must not be cached by any shared layer.
    reply.header("cache-control", "private, no-store");
    return deduped;
  });

  app.get<{ Params: { id: string } }>("/races/:id/comparison", async (req, reply) => {
    const race = await prisma.race.findUnique({
      where: { id: req.params.id },
      select: {
        office: true, district: true, election: { select: { name: true } },
        candidates: {
          where: { declared: true },
          orderBy: [{ fullName: "asc" }, { id: "asc" }],
          select: {
            id: true, fullName: true, photoUrl: true, party: true, currentTitle: true,
            stances: {
              where: { citations: { some: {} } },
              select: { topicId: true, summary: true, topic: { select: { title: true } },
                        citations: { select: { url: true, sourceLabel: true } } },
            },
          },
        },
      },
    });
    if (!race) return reply.code(404).send({ error: "not_found" });
    return race;
  });

  // Single race by id.
  app.get<{ Params: { id: string } }>("/races/:id", async (req, reply) => {
    const race = await prisma.race.findUnique({
      where: { id: req.params.id },
      include: {
        election: { select: { name: true, date: true, jurisdictionOcdId: true } },
        adSlots: { where: { active: true, surface: "race" }, select: { id: true }, orderBy: { id: "asc" }, take: 1 },
        candidates: {
          select: { id: true, fullName: true, party: true, incumbent: true, declared: true, photoUrl: true, currentTitle: true },
          orderBy: [{ declared: "desc" }, { fullName: "asc" }],
        },
      },
    });
    if (!race) return reply.code(404).send({ error: "not_found" });
    race.candidates = dedupCandidates(race.candidates as RaceCand[]) as typeof race.candidates;
    reply.header("cache-control", "private, no-store");
    return race;
  });
}
