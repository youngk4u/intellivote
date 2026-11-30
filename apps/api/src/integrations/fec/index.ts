/**
 * FEC v1 adapter — real HTTP calls.
 *
 * Docs: https://api.open.fec.gov/developers/
 *
 * What we pull:
 *   - GET /candidates/?cycle=2026&state=CA&office=P|S|H
 *
 * Office codes:
 *   P = President, S = Senate, H = House
 *
 * Returns the authoritative list of candidates who've filed with the
 * Federal Election Commission for the cycle.
 */
import type { DataSourceAdapter, ExternalCandidate, ExternalElection } from "../types.js";

const BASE = "https://api.open.fec.gov/v1";

type FecOffice = "P" | "S" | "H";

interface FecCandidate {
  candidate_id: string;
  name: string;
  party_full?: string;
  party?: string;             // e.g., "DEM", "REP", "IND"
  office_full?: string;       // e.g., "House", "Senate", "President"
  office: FecOffice;
  state?: string;
  district?: string;          // for House
  district_number?: number;
  incumbent_challenge?: "I" | "C" | "O"; // I = incumbent
  cycles?: number[];
  candidate_inactive?: boolean;
}

interface FecResponse {
  api_version: string;
  results: FecCandidate[];
  pagination?: { page: number; pages: number; per_page: number; count: number };
}

const PARTY_MAP: Record<string, string> = {
  "DEM": "DEMOCRATIC", "DEMOCRATIC PARTY": "DEMOCRATIC",
  "REP": "REPUBLICAN", "REPUBLICAN PARTY": "REPUBLICAN",
  "IND": "INDEPENDENT", "INDEPENDENT": "INDEPENDENT",
  "LIB": "LIBERTARIAN", "LIBERTARIAN PARTY": "LIBERTARIAN",
  "GRE": "GREEN", "UN": "UNAFFILIATED", "NPA": "UNAFFILIATED", "GREEN PARTY": "GREEN",
};

function normalizeParty(party?: string, full?: string): string {
  const key = (party ?? full ?? "").toUpperCase().trim();
  return PARTY_MAP[key] ?? (key ? "OTHER" : "UNAFFILIATED");
}

async function fetchCandidates(opts: { cycle: number; state: string; office: FecOffice; page: number }): Promise<FecResponse> {
  const key = process.env.FEC_API_KEY;
  if (!key) throw new Error("FEC_API_KEY not set");
  const params = new URLSearchParams({
    api_key: key,
    election_year: String(opts.cycle),
    state: opts.state.toUpperCase(),
    office: opts.office,
    per_page: "100",
    page: String(opts.page),
    candidate_status: "C", // C = Candidate (active filing); excludes withdrawn
    sort: "name",
  });
  const url = `${BASE}/candidates/?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`FEC ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<FecResponse>;
}

export function candidateToExternal(c: FecCandidate, state: string): ExternalCandidate {
  const officeLabel =
    c.office === "P" ? "U.S. President" :
    c.office === "S" ? `U.S. Senator — ${state.toUpperCase()}` :
                        `U.S. House — ${state.toUpperCase()}-${c.district ?? c.district_number ?? "?"}`;
  const district = c.office === "H" ? `${state.toUpperCase()}-${c.district ?? c.district_number ?? "?"}` : undefined;
  const atLarge = c.office === "H" && Number(c.district ?? c.district_number) === 0;
  const ocdid =
    c.office === "P"
      ? "ocd-division/country:us"
      : c.office === "S" || atLarge
        ? `ocd-division/country:us/state:${state.toLowerCase()}`
        : `ocd-division/country:us/state:${state.toLowerCase()}/cd:${Number(c.district ?? c.district_number)}`;
  return {
    externalId: c.candidate_id,
    source: "fec",
    fullName: c.name,
    party: normalizeParty(c.party, c.party_full),
    incumbent: c.incumbent_challenge === "I",
    raceKey: {
      office: officeLabel,
      district,
      jurisdictionOcdId: ocdid,
    },
  };
}

export async function fetchAllFederalCandidates(state: string, cycle: number): Promise<ExternalCandidate[]> {
  const out: ExternalCandidate[] = [];
  for (const office of ["P", "S", "H"] as const) {
    let page = 1;
    while (true) {
      const resp = await fetchCandidates({ cycle, state, office, page });
      for (const c of resp.results) {
        if (c.candidate_inactive) continue;
        out.push(candidateToExternal(c, state));
      }
      const pagination = resp.pagination;
      if (!pagination || page >= pagination.pages) break;
      page += 1;
    }
  }
  return out;
}

export const fecAdapter: DataSourceAdapter = {
  name: "fec",
  async listElections(): Promise<ExternalElection[]> {
    return [];
  },
  async listCandidatesForRace(_externalRaceId: string): Promise<ExternalCandidate[]> {
    return [];
  },
  async getCandidate(externalId: string): Promise<ExternalCandidate | null> {
    const key = process.env.FEC_API_KEY;
    if (!key) return null;
    const url = `${BASE}/candidate/${encodeURIComponent(externalId)}/?api_key=${key}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: FecCandidate[] };
    const c = data.results?.[0];
    if (!c) return null;
    return candidateToExternal(c, c.state ?? "");
  },
};
