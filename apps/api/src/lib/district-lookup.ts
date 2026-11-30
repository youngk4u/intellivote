/**
 * ZIP → district auto-lookup.
 *
 * Combines two free sources:
 *   1. OpenStates `/people.geo` — given lat/lng, returns state legislators.
 *      We extract their current_role.district for the lower (Assembly) and
 *      upper (Senate) chambers. Covers every state OpenStates indexes.
 *      Requires OPENSTATES_API_KEY (already used elsewhere).
 *   2. Census Geocoder — given a ZIP, returns Census geographies including
 *      the 119th Congressional District. Free, unauthenticated, no key.
 *      Less reliable than OpenStates (some ZIPs straddle CD boundaries).
 *
 * Best-effort: any field that can't be resolved is returned as null. The
 * UI surfaces null fields as empty inputs in the manual picker so the user
 * can fill them in themselves.
 */

export interface DistrictLookup {
  assemblyDistrict: number | null;
  senateDistrict: number | null;
  congressionalDistrict: number | null;
  sources: { assembly?: string; senate?: string; cd?: string };
}

interface ZippopotamPlace {
  "place name"?: string;
  "state abbreviation"?: string;
  longitude?: string;
  latitude?: string;
}

async function fetchZippopotamLatLng(zip: string): Promise<{ lat: number; lng: number; state: string } | null> {
  try {
    const res = await fetch(`https://api.zippopotam.us/us/${zip}`, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { places?: ZippopotamPlace[] };
    const p = data.places?.[0];
    if (!p) return null;
    const lat = parseFloat(p.latitude ?? "");
    const lng = parseFloat(p.longitude ?? "");
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng, state: p["state abbreviation"]?.toUpperCase() ?? "" };
  } catch { return null; }
}

interface OpenStatesPerson {
  id: string;
  current_role?: {
    title?: string;
    org_classification?: "lower" | "upper" | "legislature" | string;
    district?: number | string;
  } | null;
}

async function fetchOpenStatesPeopleByLatLng(lat: number, lng: number): Promise<OpenStatesPerson[]> {
  const key = process.env.OPENSTATES_API_KEY;
  if (!key) return [];
  try {
    const url = `https://v3.openstates.org/people.geo?lat=${lat}&lng=${lng}&include=offices`;
    const res = await fetch(url, { headers: { "x-api-key": key }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: OpenStatesPerson[] };
    return data.results ?? [];
  } catch { return []; }
}

interface CensusGeoResult {
  result?: {
    addressMatches?: Array<{
      geographies?: {
        // Census endpoint names vary by vintage — we try both common keys.
        "Congressional Districts"?: Array<{ BASENAME?: string; CD119?: string; CD118?: string; CD?: string }>;
        "119th Congressional Districts"?: Array<{ BASENAME?: string; CD119?: string; CD118?: string; CD?: string }>;
      };
    }>;
  };
}

async function fetchCensusCdByZip(zip: string): Promise<number | null> {
  // Use the Census Geocoder's onelineaddress endpoint with the ZIP. ZIPs
  // alone don't uniquely identify an address, but the geocoder accepts
  // them and returns the ZCTA centroid's CD. May be wrong for boundary ZIPs.
  try {
    const url = `https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress?address=${encodeURIComponent(zip)}&benchmark=Public_AR_Current&vintage=Current_Current&format=json&layers=Congressional+Districts`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const data = (await res.json()) as CensusGeoResult;
    const matches = data.result?.addressMatches ?? [];
    for (const m of matches) {
      const cds = m.geographies?.["119th Congressional Districts"] ?? m.geographies?.["Congressional Districts"];
      if (cds && cds.length > 0) {
        const cd = cds[0]!;
        const num = parseInt(String(cd.BASENAME ?? cd.CD119 ?? cd.CD118 ?? cd.CD ?? ""), 10);
        if (Number.isFinite(num)) return num;
      }
    }
    return null;
  } catch { return null; }
}

export async function lookupDistrictsForZip(zip: string): Promise<DistrictLookup> {
  const out: DistrictLookup = {
    assemblyDistrict: null,
    senateDistrict: null,
    congressionalDistrict: null,
    sources: {},
  };

  // 1) Lat/lng from ZIP.
  const loc = await fetchZippopotamLatLng(zip);

  // 2) OpenStates people.geo for state-leg districts.
  if (loc) {
    const people = await fetchOpenStatesPeopleByLatLng(loc.lat, loc.lng);
    for (const p of people) {
      const r = p.current_role;
      if (!r) continue;
      const district = r.district != null ? parseInt(String(r.district), 10) : NaN;
      if (!Number.isFinite(district)) continue;
      if (r.org_classification === "lower" && out.assemblyDistrict == null) {
        out.assemblyDistrict = district;
        out.sources.assembly = "openstates";
      } else if (r.org_classification === "upper" && out.senateDistrict == null) {
        out.senateDistrict = district;
        out.sources.senate = "openstates";
      }
    }
  }

  // 3) Census Geocoder for US House district.
  const cd = await fetchCensusCdByZip(zip);
  if (cd != null) {
    out.congressionalDistrict = cd;
    out.sources.cd = "census";
  }

  return out;
}
