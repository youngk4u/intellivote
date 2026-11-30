/**
 * Resolve a user's ZIP code → OCDID.
 *
 * Provider chain (first hit wins):
 *   1. Zippopotam.us — free, no key, returns state + city for any US ZIP.
 *      We construct the OCDID from that. Reliable and widely used.
 *   2. Google Civic Information API — was supposed to be primary, but
 *      Google deprecated `representatives` in 2024. Kept here for the
 *      day they replace it with something useful.
 *   3. Bundled fixture map — last-ditch fallback for demos.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "@iv/db";
import { requireUser } from "../lib/auth.js";
import { lookupDistrictsForZip } from "../lib/district-lookup.js";

const Body = z.object({ zip: z.string().regex(/^\d{5}$/, "Use a 5-digit US ZIP code") });

const FIXTURE_ZIP_TO_OCDID: Record<string, string> = {
  "94102": "ocd-division/country:us/state:ca/place:san_francisco",
  "94110": "ocd-division/country:us/state:ca/place:san_francisco",
  "10001": "ocd-division/country:us/state:ny/place:new_york",
  "60601": "ocd-division/country:us/state:il/place:chicago",
  "78701": "ocd-division/country:us/state:tx/place:austin",
};

interface LookupResult { ocdid: string | null; reason: string }

async function lookupViaZippopotam(zip: string): Promise<LookupResult> {
  let res: Response;
  try {
    res = await fetch(`https://api.zippopotam.us/us/${zip}`);
  } catch (e) {
    return { ocdid: null, reason: `Zippopotam fetch failed: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!res.ok) return { ocdid: null, reason: `Zippopotam HTTP ${res.status}` };

  const data = (await res.json()) as {
    places?: Array<{ "place name"?: string; "state abbreviation"?: string }>;
  };
  const place = data.places?.[0];
  if (!place?.["state abbreviation"]) return { ocdid: null, reason: "Zippopotam returned no place data" };

  const stateCode = place["state abbreviation"].toLowerCase();
  const placeSlug = place["place name"]
    ? place["place name"].toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
    : null;
  const ocdid = placeSlug
    ? `ocd-division/country:us/state:${stateCode}/place:${placeSlug}`
    : `ocd-division/country:us/state:${stateCode}`;
  console.log(`[location] Zippopotam: ${zip} → ${ocdid}`);
  return { ocdid, reason: `ok (${place["place name"]}, ${place["state abbreviation"]})` };
}

async function lookupViaCivic(zip: string): Promise<LookupResult> {
  const key = process.env.GOOGLE_CIVIC_API_KEY;
  if (!key) return { ocdid: null, reason: "GOOGLE_CIVIC_API_KEY not set" };
  const url = `https://www.googleapis.com/civicinfo/v2/representatives?address=${encodeURIComponent(zip)}&key=${key}`;
  let res: Response;
  try {
    res = await fetch(url);
  } catch (e) {
    return { ocdid: null, reason: `Civic fetch failed: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!res.ok) return { ocdid: null, reason: `Civic API HTTP ${res.status} (Google may have deprecated this endpoint)` };
  const data = (await res.json()) as { divisions?: Record<string, unknown> };
  const keys = Object.keys(data.divisions ?? {});
  if (keys.length === 0) return { ocdid: null, reason: "Civic returned no divisions" };
  keys.sort((a, b) => b.length - a.length);
  return { ocdid: keys[0]!, reason: "ok" };
}

export async function locationRoutes(app: FastifyInstance) {
  app.post("/location/from-zip", async (req, reply) => {
    const user = await requireUser(req);
    const parsed = Body.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { zip } = parsed.data;

    // 1) Zippopotam — free, no key, very reliable.
    let result: LookupResult = await lookupViaZippopotam(zip);
    let source: "zippopotam" | "civic" | "fixture" = "zippopotam";

    // 2) Civic — try if Zippopotam failed (kept for future revival of the endpoint).
    if (!result.ocdid && process.env.GOOGLE_CIVIC_API_KEY) {
      const civic = await lookupViaCivic(zip);
      if (civic.ocdid) { result = civic; source = "civic"; }
      else result = { ocdid: null, reason: `${result.reason}; civic: ${civic.reason}` };
    }

    // 3) Bundled fixture — last resort.
    let ocdid: string;
    let reason = result.reason;
    if (result.ocdid) {
      ocdid = result.ocdid;
    } else {
      const known = FIXTURE_ZIP_TO_OCDID[zip];
      if (!known) return reply.code(503).send({ error: "location_unavailable" });
      ocdid = known;
      source = "fixture";
    }

    // Best-effort: auto-resolve districts from ZIP. Failures here are
    // non-fatal — the user can always set them manually via /me/districts.
    // We only overwrite fields that come back non-null, so a previously
    // manually-set district isn't clobbered when the lookup returns null.
    const districts = await lookupDistrictsForZip(zip).catch((e) => {
      console.warn(`[location] district lookup failed for ${zip}:`, e instanceof Error ? e.message : e);
      return { assemblyDistrict: null, senateDistrict: null, congressionalDistrict: null, sources: {} };
    });

    const districtPatch: {
      assemblyDistrict?: number | null;
      senateDistrict?: number | null;
      congressionalDistrict?: number | null;
    } = user.zipCode === zip ? {} : { assemblyDistrict: null, senateDistrict: null, congressionalDistrict: null };
    if (districts.assemblyDistrict != null) districtPatch.assemblyDistrict = districts.assemblyDistrict;
    if (districts.senateDistrict != null) districtPatch.senateDistrict = districts.senateDistrict;
    if (districts.congressionalDistrict != null) districtPatch.congressionalDistrict = districts.congressionalDistrict;

    await prisma.user.update({
      where: { id: user.id },
      data: { zipCode: zip, jurisdictionOcdId: ocdid, ...districtPatch },
    });
    return { zip, ocdid, source, reason, districts };
  });
}
