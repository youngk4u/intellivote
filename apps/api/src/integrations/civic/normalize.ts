/**
 * Pure functions that map Google Civic API responses to our internal
 * shapes. Kept pure so we can fixture-test without HTTP.
 *
 * Civic's `voterinfo` response shape we care about:
 *   {
 *     election: { id, name, electionDay, ocdDivisionId },
 *     contests: [{ office, district: { name, scope }, candidates: [{ name, party, candidateUrl, photoUrl }] }]
 *   }
 */
import type { ExternalCandidate, ExternalElection } from "../types.js";

interface CivicVoterInfo {
  election: { id: string; name: string; electionDay: string; ocdDivisionId: string };
  contests: Array<{
    office: string;
    district?: { name?: string; scope?: string; id?: string };
    candidates?: Array<{ name: string; party?: string; candidateUrl?: string; photoUrl?: string }>;
  }>;
}

const PARTY_MAP: Record<string, string> = {
  "Democratic": "DEMOCRATIC",
  "Democrat": "DEMOCRATIC",
  "Republican": "REPUBLICAN",
  "Independent": "INDEPENDENT",
  "Libertarian": "LIBERTARIAN",
  "Green": "GREEN",
  "": "UNAFFILIATED",
};

export function normalizeParty(raw: string | undefined): string {
  if (!raw) return "UNAFFILIATED";
  return PARTY_MAP[raw] ?? "OTHER";
}

export function normalizeElection(input: CivicVoterInfo): ExternalElection {
  return {
    externalId: input.election.id,
    source: "google-civic",
    name: input.election.name,
    date: input.election.electionDay,
    jurisdictionOcdId: input.election.ocdDivisionId,
  };
}

export function normalizeCandidates(input: CivicVoterInfo): ExternalCandidate[] {
  const out: ExternalCandidate[] = [];
  for (const contest of input.contests) {
    if (!contest.candidates) continue;
    for (const c of contest.candidates) {
      out.push({
        // Civic doesn't supply per-candidate stable ids, so we synthesize
        // a deterministic merge key. Re-runs produce the same id, which
        // lets the upserter dedup correctly.
        externalId: mergeKey({
          office: contest.office,
          district: contest.district?.id ?? contest.district?.name ?? "",
          name: c.name,
          electionId: input.election.id,
        }),
        source: "google-civic",
        fullName: c.name,
        party: normalizeParty(c.party),
        campaignUrl: c.candidateUrl,
        photoUrl: c.photoUrl,
        raceKey: {
          office: contest.office,
          district: contest.district?.name,
          jurisdictionOcdId: input.election.ocdDivisionId,
        },
      });
    }
  }
  return out;
}

export function mergeKey(parts: { office: string; district: string; name: string; electionId: string }): string {
  return `civic:${parts.electionId}:${slug(parts.office)}:${slug(parts.district)}:${slug(parts.name)}`;
}

function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
