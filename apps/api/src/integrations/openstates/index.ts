/**
 * OpenStates v3 adapter — real HTTP calls.
 *
 * Docs: https://docs.openstates.org/api-v3/
 *
 * What we pull:
 *   - GET /people?jurisdiction=ca&org_classification=lower    → CA Assembly
 *   - GET /people?jurisdiction=ca&org_classification=upper    → CA State Senate
 *
 * OpenStates is people-centric: each "person" has a current role with a
 * district. We convert each (jurisdiction, chamber, district) tuple into
 * a Race, and each person into a Candidate within that Race.
 *
 * Falls back to a stub when OPENSTATES_API_KEY is unset so dev doesn't break.
 */
import type { DataSourceAdapter, ExternalCandidate, ExternalElection } from "../types.js";

const BASE = "https://v3.openstates.org";

interface OpenStatesPerson {
  id: string;
  name: string;
  party?: string | null;
  image?: string | null;
  current_role?: {
    title?: string;       // e.g., "Assembly Member"
    org_classification?: "lower" | "upper" | "executive";
    district?: number | string;
    division_id?: string; // OCDID for the district
  } | null;
  jurisdiction?: {
    classification?: string;
    name?: string;
  } | null;
  links?: { url: string }[];
}

interface PeopleResponse {
  results: OpenStatesPerson[];
  pagination?: { max_page: number; per_page: number; page: number; total_items: number };
}

async function fetchPeople(state: string, chamber: "lower" | "upper", page: number): Promise<PeopleResponse> {
  const key = process.env.OPENSTATES_API_KEY;
  if (!key) throw new Error("OPENSTATES_API_KEY not set");
  const url = `${BASE}/people?jurisdiction=${encodeURIComponent(state.toLowerCase())}&org_classification=${chamber}&page=${page}&per_page=50`;
  const res = await fetch(url, { headers: { "x-api-key": key } });
  if (!res.ok) throw new Error(`OpenStates ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<PeopleResponse>;
}

const PARTY_NORMALIZE: Record<string, string> = {
  "Democratic": "DEMOCRATIC",
  "Democrat":   "DEMOCRATIC",
  "Republican": "REPUBLICAN",
  "Independent":"INDEPENDENT",
  "Libertarian":"LIBERTARIAN",
  "Green":      "GREEN",
};

function normalizeParty(p?: string | null): string {
  if (!p) return "UNAFFILIATED";
  return PARTY_NORMALIZE[p] ?? "OTHER";
}

function chamberOffice(chamber: "lower" | "upper", stateName: string | null | undefined): string {
  if (chamber === "lower") {
    // CA uses "Assembly Member"; most states use "State Representative".
    return stateName === "California" ? "California State Assembly" : `${stateName ?? "State"} House`;
  }
  return stateName === "California" ? "California State Senate" : `${stateName ?? "State"} Senate`;
}

function personToExternalCandidate(p: OpenStatesPerson): ExternalCandidate | null {
  const role = p.current_role;
  if (!role || !role.org_classification || role.org_classification === "executive") return null;
  const chamber = role.org_classification;
  const stateName = p.jurisdiction?.name ?? null;
  const district = role.district != null ? String(role.district) : "";
  return {
    externalId: p.id,
    source: "openstates",
    fullName: p.name,
    party: normalizeParty(p.party),
    incumbent: true, // OpenStates lists current officeholders, so they're incumbents
    photoUrl: p.image ?? undefined,
    campaignUrl: p.links?.[0]?.url,
    raceKey: {
      office: chamberOffice(chamber, stateName),
      district,
      jurisdictionOcdId: role.division_id ?? `ocd-division/country:us/state:${(stateName ?? "").toLowerCase().slice(0, 2)}`,
    },
  };
}

/**
 * Public sync function — pull every legislator from the two chambers
 * of a given state, return the normalized list. Paginates fully.
 */
export async function fetchAllLegislators(state: string): Promise<ExternalCandidate[]> {
  const out: ExternalCandidate[] = [];
  for (const chamber of ["lower", "upper"] as const) {
    let page = 1;
    while (true) {
      const resp = await fetchPeople(state, chamber, page);
      for (const p of resp.results) {
        const c = personToExternalCandidate(p);
        if (c) out.push(c);
      }
      const pagination = resp.pagination;
      if (!pagination || page >= pagination.max_page) break;
      page += 1;
    }
  }
  return out;
}

export const openStatesAdapter: DataSourceAdapter = {
  name: "openstates",
  async listElections(): Promise<ExternalElection[]> {
    // OpenStates is people-centric — no election entity. The election
    // record is constructed by the sync orchestrator.
    return [];
  },
  async listCandidatesForRace(externalRaceId: string): Promise<ExternalCandidate[]> {
    // externalRaceId convention: "<state>::<chamber>::<district>"
    const [state, chamber, district] = externalRaceId.split("::");
    if (!state || !chamber || !district) return [];
    const all = await fetchAllLegislators(state);
    return all.filter((c) => c.raceKey.office.includes(chamber === "lower" ? "Assembly" : "Senate") && c.raceKey.district === district);
  },
  async getCandidate(externalId: string): Promise<ExternalCandidate | null> {
    const key = process.env.OPENSTATES_API_KEY;
    if (!key) return null;
    const url = `${BASE}/people/${encodeURIComponent(externalId)}`;
    const res = await fetch(url, { headers: { "x-api-key": key } });
    if (!res.ok) return null;
    const p = (await res.json()) as OpenStatesPerson;
    return personToExternalCandidate(p);
  },
};
