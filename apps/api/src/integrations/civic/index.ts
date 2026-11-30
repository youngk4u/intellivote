/**
 * Google Civic Information API adapter.
 *
 * Live mode (when GOOGLE_CIVIC_API_KEY is set) hits the real endpoints.
 * Fixture mode (when the key is absent) returns the bundled fixture, so
 * the rest of the pipeline can be exercised without API access.
 */
import type { DataSourceAdapter, ExternalCandidate, ExternalElection } from "../types.js";
import { normalizeCandidates, normalizeElection } from "./normalize.js";
import fixture from "./fixtures/voterinfo.json" with { type: "json" };

const BASE = "https://www.googleapis.com/civicinfo/v2";

export async function fetchVoterInfo(jurisdictionOrAddress: string): Promise<unknown> {
  const key = process.env.GOOGLE_CIVIC_API_KEY;
  if (!key) {
    // Fixture mode — log once so it's obvious in dev logs.
    if (process.env.NODE_ENV !== "test") {
      console.warn("[civic] GOOGLE_CIVIC_API_KEY not set — returning fixture data");
    }
    return fixture;
  }
  const url = `${BASE}/voterinfo?address=${encodeURIComponent(jurisdictionOrAddress)}&key=${key}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Civic API ${res.status}: ${await res.text()}`);
  return res.json();
}

export const civicAdapter: DataSourceAdapter = {
  name: "google-civic",

  async listElections(jurisdictionOcdId: string): Promise<ExternalElection[]> {
    const raw = (await fetchVoterInfo(jurisdictionOcdId)) as Parameters<typeof normalizeElection>[0];
    return [normalizeElection(raw)];
  },

  async listCandidatesForRace(externalRaceId: string): Promise<ExternalCandidate[]> {
    // For Civic we don't have a race-only endpoint — we fetch by OCDID and filter.
    // externalRaceId here is "<ocdid>::<office>" by convention; see sync-civic.ts.
    const [ocdId, office] = externalRaceId.split("::");
    if (!ocdId || !office) return [];
    const raw = (await fetchVoterInfo(ocdId)) as Parameters<typeof normalizeCandidates>[0];
    return normalizeCandidates(raw).filter((c) => c.raceKey.office === office);
  },

  async getCandidate(_externalId: string): Promise<ExternalCandidate | null> {
    // Civic has no candidate-by-id endpoint. Cross-reference via FEC/OpenStates.
    return null;
  },
};
