/**
 * Wikipedia adapter — 2026 Los Angeles mayoral election.
 *
 * Single-race page (not per-district), so different shape from the
 * Assembly/House parsers. Strategy: collect every <li> in the "Declared
 * candidates" sub-section (between the candidates heading and the next
 * h2/h3), each item is "Name, role/description" with optional Wikipedia
 * link on the name.
 *
 * LA mayoral elections are nonpartisan — all candidates get UNAFFILIATED
 * since party is not listed on the ballot or the Wikipedia page.
 */
import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import { fetchHtml } from "./_shared.js";
import type { WikiCandidate } from "./_shared.js";

export const PAGE_URL = "https://en.wikipedia.org/wiki/2026_Los_Angeles_mayoral_election";

/**
 * Parse one bullet-list <li> into a candidate record.
 *
 * Examples we need to handle:
 *   "Bryant Acosta, chief creative officer"
 *   "[Karen Bass](url), incumbent mayor"
 *   "[Nithya Raman](url), city councilmember from the 4th district..."
 *
 * Strategy: split on the FIRST comma. Everything before = the name;
 * everything after = the role. Footnote citations like "[3]" stripped.
 */
function candidateFromLi($: cheerio.CheerioAPI, li: Element): WikiCandidate | null {
  const $li = $(li);
  const text = $li.text().replace(/\[[^\]]+\]/g, "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 400) return null;
  const commaAt = text.indexOf(",");
  if (commaAt < 3) return null;
  const name = text.slice(0, commaAt).trim();
  const titleRaw = text.slice(commaAt + 1).trim();
  if (!name || name.length < 3 || name.length > 80) return null;
  // Skip obvious non-candidate bullets ("U.S. senators", "County officials", etc).
  if (/^(U\.S\.|state|county|local|individuals|organizations|political|labor|newspapers|former|current)/i.test(name)) {
    if (name.split(" ").length <= 4) return null; // category headers are short
  }

  const isIncumbent = /incumbent (mayor|.*?mayor)/i.test(titleRaw);
  // Currently held by Karen Bass — flag her for the "Currently held by" card.
  const currentTitle = titleRaw.slice(0, 200) || null;

  let wikipediaUrl: string | null = null;
  $li.find("a").each((_, a) => {
    if (wikipediaUrl) return;
    const linkText = $(a).text().trim();
    const href = $(a).attr("href");
    if (href && linkText && name.includes(linkText) && linkText.length >= 4) {
      wikipediaUrl = href.startsWith("/") ? `https://en.wikipedia.org${href}` : href;
    }
  });

  return {
    name,
    party: "UNAFFILIATED", // LA mayoral is nonpartisan
    currentTitle,
    withdrawn: $li.find("i").length > 0 && $li.find("i").first().text().includes(",") || false,
    wikipediaUrl,
    fromTable: false,
    // Squirreled away on the WikiCandidate for the sync layer to detect.
    // We don't add a new field to WikiCandidate; flag via title prefix
    // so the sync sees "incumbent" verbiage and sets incumbent=true.
    ...(isIncumbent ? { _incumbent: true } as never : {}),
  };
}

export interface LaMayorPage {
  candidates: (WikiCandidate & { incumbent?: boolean })[];
  sourceUrl: string;
}

/**
 * Walk every <li> on the page, parse each as a candidate, and KEEP only
 * the ones that look like real candidate entries. Wikipedia infobox-side
 * navigation and category lists generate noise but those bullets either
 * lack a comma (party lists) or have category-style names — we filter
 * them in `candidateFromLi`.
 *
 * We also bound the harvest: stop once we hit a section that says
 * "Endorsements" / "Polling" — everything below that is endorsements
 * (which look like candidate bullets but aren't).
 */
export function parseLaMayorPage(html: string): LaMayorPage {
  const $ = cheerio.load(html);
  const seq = new WeakMap<object, number>();
  let counter = 0;
  $("*").each((_, el) => { seq.set(el as unknown as object, counter++); });
  const seqOf = (el: Element): number => seq.get(el as unknown as object) ?? -1;

  // Find the first heading that signals end-of-candidate-list:
  // "Endorsements", "Polling", "Fundraising", "Results", etc.
  let stopAt = Number.POSITIVE_INFINITY;
  $("h2, h3").each((_, h) => {
    const t = $(h).text().toLowerCase();
    if (/(endorsements?|polling|fundrais|results|opinion poll|external links|references)/i.test(t)) {
      const p = seqOf(h);
      if (p < stopAt) stopAt = p;
    }
  });

  const out: LaMayorPage["candidates"] = [];
  const seen = new Set<string>();
  $("li").each((_, li) => {
    if (seqOf(li) >= stopAt) return;
    const c = candidateFromLi($, li);
    if (!c) return;
    const key = c.name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    // The `_incumbent` field is a structural cheat — extract it back out.
    const incumbent = (c as { _incumbent?: boolean })._incumbent === true;
    delete (c as { _incumbent?: boolean })._incumbent;
    out.push({ ...c, incumbent });
  });
  return { candidates: out, sourceUrl: PAGE_URL };
}

export async function fetchLaMayor(): Promise<LaMayorPage> {
  const html = await fetchHtml(PAGE_URL);
  return parseLaMayorPage(html);
}
