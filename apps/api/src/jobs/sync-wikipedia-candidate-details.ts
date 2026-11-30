/**
 * Wikipedia per-candidate detail sync — across all three CA Wikipedia
 * sources (US House, State Assembly, State Senate).
 *
 * For each Candidate in the DB whose id matches a configured wiki:* prefix
 * AND has a known Wikipedia article URL AND lacks a campaignUrl, fetch
 * their Wikipedia page and pull:
 *   - campaignUrl from the infobox "Website" row
 *   - longBio from the lead paragraph (if our DB has none)
 *   - photoUrl from the infobox image (if our DB has none)
 *
 * Defaults to all three sources. Filter with --source to scope.
 *
 * Etiquette: 800ms between requests, identifies as our bot.
 *
 * Usage:
 *   pnpm sync:wiki:candidates                       # all three: house, assembly, senate
 *   pnpm sync:wiki:candidates --source ca-house     # just one
 *   pnpm sync:wiki:candidates --source ca-assembly
 *   pnpm sync:wiki:candidates --source ca-senate
 *   pnpm sync:wiki:candidates --force               # overwrite even if already set
 *   pnpm sync:wiki:candidates --limit 10            # smoke test
 */
import { prisma } from "@iv/db";
import { fetchCaHouse } from "../integrations/wikipedia/ca-house.js";
import { fetchCaAssembly } from "../integrations/wikipedia/ca-assembly.js";
import { fetchCaSenate } from "../integrations/wikipedia/ca-senate.js";
import { fetchCandidateDetail } from "../integrations/wikipedia/candidate-detail.js";
import type { WikiDistrict } from "../integrations/wikipedia/_shared.js";

function norm(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
}

interface SourceConfig {
  slug: string;
  label: string;
  idPrefix: string;
  fetch: () => Promise<WikiDistrict[]>;
}

const SOURCES: Record<string, SourceConfig> = {
  "ca-house":    { slug: "ca-house",    label: "CA U.S. House",     idPrefix: "wiki:ca-house-2026:",    fetch: fetchCaHouse },
  "ca-assembly": { slug: "ca-assembly", label: "CA State Assembly", idPrefix: "wiki:ca-assembly-2026:", fetch: fetchCaAssembly },
  "ca-senate":   { slug: "ca-senate",   label: "CA State Senate",   idPrefix: "wiki:ca-senate-2026:",   fetch: fetchCaSenate },
};

interface SourceResult {
  source: string;
  matched: number;
  enrichedCampaignUrl: number;
  enrichedBio: number;
  enrichedPhoto: number;
  noWikipediaLink: number;
  noWebsiteOnWikipedia: number;
  errors: { name: string; reason: string }[];
}

export async function syncWikipediaCandidateDetailsFor(cfg: SourceConfig, opts: { force?: boolean; limit?: number } = {}): Promise<SourceResult> {
  const result: SourceResult = {
    source: cfg.slug,
    matched: 0,
    enrichedCampaignUrl: 0,
    enrichedBio: 0,
    enrichedPhoto: 0,
    noWikipediaLink: 0,
    noWebsiteOnWikipedia: 0,
    errors: [],
  };

  console.log(`\n[wiki:candidates:${cfg.slug}] re-parsing ${cfg.label} index to recover article URLs…`);
  const districts = await cfg.fetch();
  const nameToUrl = new Map<string, string>();
  for (const d of districts) {
    for (const c of d.candidates) {
      if (c.wikipediaUrl) nameToUrl.set(norm(c.name), c.wikipediaUrl);
    }
  }
  console.log(`[wiki:candidates:${cfg.slug}] ${nameToUrl.size} candidates have Wikipedia article URLs`);

  const candidates = await prisma.candidate.findMany({
    where: {
      id: { startsWith: cfg.idPrefix },
      ...(opts.force ? {} : { campaignUrl: null }),
    },
    select: { id: true, fullName: true, campaignUrl: true, longBio: true, photoUrl: true },
    orderBy: { fullName: "asc" },
    take: opts.limit,
  });
  console.log(`[wiki:candidates:${cfg.slug}] ${candidates.length} candidate rows queued${opts.force ? " (force)" : " (missing campaignUrl)"}`);

  for (const c of candidates) {
    const url = nameToUrl.get(norm(c.fullName));
    if (!url) { result.noWikipediaLink += 1; continue; }
    result.matched += 1;

    let detail;
    try {
      detail = await fetchCandidateDetail(url);
    } catch (e) {
      result.errors.push({ name: c.fullName, reason: e instanceof Error ? e.message : String(e) });
      console.log(`  ✗ ${c.fullName} — fetch failed: ${e instanceof Error ? e.message : e}`);
      await new Promise((r) => setTimeout(r, 800));
      continue;
    }
    if (!detail.campaignUrl) result.noWebsiteOnWikipedia += 1;

    const patch: { campaignUrl?: string; longBio?: string; photoUrl?: string } = {};
    if (detail.campaignUrl && (!c.campaignUrl || opts.force)) patch.campaignUrl = detail.campaignUrl;
    if (detail.shortBio && (!c.longBio || opts.force)) patch.longBio = detail.shortBio;
    if (detail.imageUrl && (!c.photoUrl || opts.force)) patch.photoUrl = detail.imageUrl;

    if (Object.keys(patch).length === 0) {
      console.log(`  - ${c.fullName} — nothing to update`);
    } else {
      await prisma.candidate.update({ where: { id: c.id }, data: patch });
      if (patch.campaignUrl) result.enrichedCampaignUrl += 1;
      if (patch.longBio) result.enrichedBio += 1;
      if (patch.photoUrl) result.enrichedPhoto += 1;
      const tags = [
        patch.campaignUrl ? `→ campaign URL` : null,
        patch.longBio ? `→ bio` : null,
        patch.photoUrl ? `→ photo` : null,
      ].filter(Boolean).join(", ");
      console.log(`  ✓ ${c.fullName} — ${tags}`);
    }
    await new Promise((r) => setTimeout(r, 800));
  }

  await prisma.syncLog.create({
    data: {
      source: `wikipedia-candidate-details-${cfg.slug}`,
      jurisdiction: "CA",
      cycle: 2026,
      finishedAt: new Date(),
      raceCount: 0,
      candidateCount: result.matched,
      errors: result.errors.length ? `${result.errors.length} fetch errors` : null,
    },
  });
  return result;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const limIdx = args.indexOf("--limit");
  const limit = limIdx >= 0 && args[limIdx + 1] ? Number(args[limIdx + 1]) : undefined;
  const srcIdx = args.indexOf("--source");
  const sourceArg = srcIdx >= 0 && args[srcIdx + 1] ? args[srcIdx + 1] : null;

  const configs = sourceArg
    ? (SOURCES[sourceArg] ? [SOURCES[sourceArg]!] : (() => { console.error(`unknown --source ${sourceArg}; valid: ${Object.keys(SOURCES).join(", ")}`); process.exit(1); })())
    : Object.values(SOURCES);

  const totals = { matched: 0, enrichedCampaignUrl: 0, enrichedBio: 0, enrichedPhoto: 0, noWikipediaLink: 0, noWebsiteOnWikipedia: 0, errors: 0 };
  for (const cfg of configs) {
    const r = await syncWikipediaCandidateDetailsFor(cfg, { force, limit });
    totals.matched += r.matched;
    totals.enrichedCampaignUrl += r.enrichedCampaignUrl;
    totals.enrichedBio += r.enrichedBio;
    totals.enrichedPhoto += r.enrichedPhoto;
    totals.noWikipediaLink += r.noWikipediaLink;
    totals.noWebsiteOnWikipedia += r.noWebsiteOnWikipedia;
    totals.errors += r.errors.length;
  }

  console.log("\n[wiki:candidates] grand total:");
  console.log(`  matched (had a Wikipedia link)   : ${totals.matched}`);
  console.log(`  enriched with campaignUrl        : ${totals.enrichedCampaignUrl}`);
  console.log(`  enriched with bio                : ${totals.enrichedBio}`);
  console.log(`  enriched with photo              : ${totals.enrichedPhoto}`);
  console.log(`  no Wikipedia article             : ${totals.noWikipediaLink}`);
  console.log(`  Wikipedia article had no website : ${totals.noWebsiteOnWikipedia}`);
  console.log(`  errors                           : ${totals.errors}`);

  await prisma.$disconnect();
}

if (process.argv[1] && process.argv[1].endsWith("sync-wikipedia-candidate-details.ts")) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
