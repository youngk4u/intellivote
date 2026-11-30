/**
 * Congress.gov API adapter — Library of Congress official endpoint.
 *
 *   https://api.congress.gov/v3
 *
 * Used for voting-record-based stance derivation: pull each CA House
 * incumbent's recently-sponsored legislation, classify each bill via LLM,
 * aggregate into per-topic stance scores.
 *
 * Auth: requires a free api.congress.gov API key in CONGRESS_GOV_API_KEY.
 * Etiquette: 250ms between requests (well under their 5,000/hr limit).
 */

const BASE = "https://api.congress.gov/v3";

export interface CongressMember {
  bioguideId: string;
  fullName: string;
  party: string;
  state: string;
  district: number;
  url: string;
}

export interface SponsoredBill {
  congress: number;
  billType: string; // "hr", "s", "hjres" etc
  billNumber: number;
  title: string;
  introducedDate: string | null;
  policyArea: string | null;
  url: string;
}

function key(): string {
  const k = process.env.CONGRESS_GOV_API_KEY;
  if (!k) throw new Error("CONGRESS_GOV_API_KEY not set — get one at https://api.congress.gov/sign-up");
  return k;
}

async function fetchJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  url.searchParams.set("api_key", key());
  url.searchParams.set("format", "json");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Congress.gov ${res.status} ${path}: ${text.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

/**
 * Current CA House delegation. The state filter has to live in the PATH
 * (`/member/CA`) — the top-level `/member` endpoint with query params
 * silently returns a globally-paged slice that mostly misses California.
 * The path-based endpoint returns the full state delegation (House + Senate)
 * in one response; we filter to House by requiring a non-null district.
 */
export async function fetchCaHouseMembers(): Promise<CongressMember[]> {
  const data = await fetchJson<{ members?: Array<{
    bioguideId: string;
    name: string;
    partyName?: string;
    state?: string;
    district?: number;
    url: string;
    served?: { House?: { start?: number; end?: number }[]; Senate?: { start?: number; end?: number }[] };
  }> }>("/member/CA", { currentMember: "true", limit: "250" });

  return (data.members ?? [])
    .filter((m) => m.district != null)
    .map((m) => ({
      bioguideId: m.bioguideId,
      fullName: m.name.includes(",") ? m.name.split(",").map((s) => s.trim()).reverse().join(" ") : m.name,
      party: m.partyName ?? "Unknown",
      state: "CA",
      district: m.district!,
      url: m.url,
    }))
    // Sort by district for deterministic ordering.
    .sort((a, b) => a.district - b.district);
}

/**
 * Most recent N bills introduced by this member. Returns title + policy
 * area which is the high-level subject classification Congress assigns.
 */
export async function fetchSponsoredBills(bioguideId: string, limit = 30): Promise<SponsoredBill[]> {
  const data = await fetchJson<{ sponsoredLegislation?: Array<{
    congress: number;
    type: string;
    number: number;
    title: string;
    introducedDate?: string;
    policyArea?: { name?: string };
    url: string;
  }> }>(`/member/${bioguideId}/sponsored-legislation`, { limit: String(limit) });

  return (data.sponsoredLegislation ?? []).map((b) => ({
    congress: b.congress,
    billType: (b.type ?? "").toLowerCase(),
    billNumber: b.number,
    title: b.title ?? "(no title)",
    introducedDate: b.introducedDate ?? null,
    policyArea: b.policyArea?.name ?? null,
    url: b.url,
  }));
}

/**
 * Public-facing URL for a bill (suitable for citations).
 */
export function billPublicUrl(b: { congress: number; billType: string; billNumber: number }): string {
  return `https://www.congress.gov/bill/${b.congress}th-congress/${b.billType === "hr" ? "house-bill" : b.billType === "s" ? "senate-bill" : b.billType}/${b.billNumber}`;
}
