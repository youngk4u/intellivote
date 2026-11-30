/**
 * Wikipedia adapter — 2026 Los Angeles elections index page.
 *
 * Covers everything OTHER than Mayor (that's la-mayor.ts):
 *   - City Attorney            (at-large)
 *   - City Controller          (at-large)
 *   - City Council District N  (1, 3, 5, 7, 9, 11, 13, 15)
 *   - LAUSD Board District N   (2, 4, 6)
 *
 * Strategy: walk h2/h3 headings, identify race sections by text pattern,
 * collect the bullet <li> items that follow up to the next race-header.
 * Each <li> parses as `Name, role/description`. Incumbent flag detected
 * from "incumbent" language in the role string.
 *
 * Endorsement sub-sections look like candidate lists too, so we use the
 * presence of "incumbent" / "filed" / "former" / a known candidate-list
 * heading to differentiate. When in doubt we keep the bullet — the worst
 * outcome is a single duplicate row easy to spot in /admin/data.
 */
import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import { fetchHtml } from "./_shared.js";

export const PAGE_URL = "https://en.wikipedia.org/wiki/2026_Los_Angeles_elections";

export type RaceKind = "city-attorney" | "city-controller" | "city-council" | "lausd-board";

export interface LaCandidate {
  name: string;
  currentTitle: string | null;
  incumbent: boolean;
  withdrawn: boolean;
  wikipediaUrl: string | null;
}

export interface LaRace {
  kind: RaceKind;
  /** Office display name, e.g. "Los Angeles City Council" or "LAUSD Board of Education" */
  office: string;
  /** District number for council/board; null for at-large (attorney, controller). */
  district: number | null;
  /** OCDID suffix added after `state:ca/place:los_angeles` (or for school: `sboe:N`). */
  ocdid: string;
  candidates: LaCandidate[];
  sourceUrl: string;
}

const LA_OCDID = "ocd-division/country:us/state:ca/place:los_angeles";
const LAUSD_OCDID = "ocd-division/country:us/state:ca/sboe:los_angeles_unified";

/** Patterns we treat as the start of a race section. */
function classifyHeader(text: string): { kind: RaceKind; district: number | null } | null {
  const t = text.trim();
  if (/^city attorney/i.test(t)) return { kind: "city-attorney", district: null };
  if (/^(city )?controller/i.test(t)) return { kind: "city-controller", district: null };
  let m = t.match(/^(?:los angeles |la )?(?:city )?council\s*district\s*(\d+)/i);
  if (m) return { kind: "city-council", district: parseInt(m[1]!, 10) };
  m = t.match(/^district\s*(\d+)\s*(?:\(\s*city council|–\s*council)/i);
  if (m) return { kind: "city-council", district: parseInt(m[1]!, 10) };
  // Plain "District 1" / "District 3" appears inside the page under City Council.
  // We rely on context (we're in the City Council section) so we'll catch this in the parser proper.
  m = t.match(/^(?:la )?(?:board of education|lausd|school board)(?:\s*district\s*(\d+))?/i);
  if (m) return { kind: "lausd-board", district: m[1] ? parseInt(m[1], 10) : null };
  return null;
}

/** Parse one <li>: "Name, role" (with optional wiki link on the name). */
function candidateFromLi($: cheerio.CheerioAPI, li: Element): LaCandidate | null {
  const $li = $(li);
  const text = $li.text().replace(/\[[^\]]+\]/g, "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 400) return null;
  const commaAt = text.indexOf(",");
  if (commaAt < 3) {
    // No comma — could still be a candidate with no role, but skip noisy bullets.
    if (text.length < 5 || text.length > 60) return null;
    // Take the whole text as name.
    return { name: text, currentTitle: null, incumbent: false, withdrawn: false, wikipediaUrl: linkInLi($, li, text) };
  }
  const name = text.slice(0, commaAt).trim();
  const roleRaw = text.slice(commaAt + 1).trim();
  if (!name || name.length < 3 || name.length > 80) return null;
  // Skip category headers like "Labor unions", "Organizations", "Individuals" —
  // single capitalized word, no comma context.
  if (/^(labor unions|organizations|individuals|local|county|political|state|federal|former|current)$/i.test(name)) return null;
  // Skip bullets that are obviously endorser entries (e.g. "Adam Schiff, California").
  // Heuristic: if the role contains years like "(2024-present)" / "(2014-2018)" / "from CA-N", it's an endorser
  // not a candidate. Candidates typically have role/occupation strings.
  if (/\(\d{4}.\d{4}\)|\(\d{4}.present\)|from CA-\d/i.test(roleRaw) && !/incumbent|candidate|former councilmember/i.test(roleRaw)) {
    return null;
  }
  const incumbent = /^incumbent\b/i.test(roleRaw);
  const withdrawn = $li.find("i").length > 0 && $li.find("i").first().text().includes(",");
  const currentTitle = roleRaw.slice(0, 200) || null;
  return { name, currentTitle, incumbent, withdrawn, wikipediaUrl: linkInLi($, li, name) };
}

function linkInLi($: cheerio.CheerioAPI, li: Element, name: string): string | null {
  let url: string | null = null;
  $(li).find("a").each((_, a) => {
    if (url) return;
    const t = $(a).text().trim();
    const href = $(a).attr("href");
    if (href && t && name.includes(t) && t.length >= 4) {
      url = href.startsWith("/") ? `https://en.wikipedia.org${href}` : href;
    }
  });
  return url;
}

/**
 * Walk the page. Track which race we're currently in via the most-recent
 * recognized header. For each header, classify; for everything else, treat
 * <li> elements as candidates for the current race.
 *
 * We also use textual section markers (paragraphs like "The Nth district
 * encompasses..." or "LAUSD's Nth district includes...") because the
 * city council district headings on this page are often "District N" alone
 * (insufficient to disambiguate council vs LAUSD).
 */
export function parseLaElectionsPage(html: string): LaRace[] {
  const $ = cheerio.load(html);
  const seq = new WeakMap<object, number>();
  let counter = 0;
  $("*").each((_, el) => { seq.set(el as unknown as object, counter++); });
  const seqOf = (el: Element): number => seq.get(el as unknown as object) ?? -1;

  // Find a stop-pos at "References" / "External links" / "Notes"
  let stopAt = Number.POSITIVE_INFINITY;
  $("h2").each((_, h) => {
    const t = $(h).text().toLowerCase();
    if (/(references|external links|notes|see also)/i.test(t)) {
      const p = seqOf(h);
      if (p < stopAt) stopAt = p;
    }
  });

  // Iterate all relevant elements in document order, tracking current race.
  const races = new Map<string, LaRace>();
  let currentKind: RaceKind | null = null;
  let currentDistrict: number | null = null;

  // Distinguish council vs lausd districts via section context. We toggle
  // sectionGroup when we see a clearly-LAUSD-only h2 like "Board of Education".
  let sectionGroup: "council" | "lausd" | null = null;

  function raceKey(kind: RaceKind, district: number | null): string {
    return `${kind}::${district ?? "at-large"}`;
  }

  function getOrCreate(kind: RaceKind, district: number | null): LaRace {
    const key = raceKey(kind, district);
    let r = races.get(key);
    if (r) return r;
    const office =
      kind === "city-attorney" ? "Los Angeles City Attorney" :
      kind === "city-controller" ? "Los Angeles City Controller" :
      kind === "city-council" ? "Los Angeles City Council" :
      "LAUSD Board of Education";
    const ocdid =
      kind === "city-attorney" || kind === "city-controller" ? LA_OCDID :
      kind === "city-council" ? `${LA_OCDID}/council_district:${district}` :
      `${LAUSD_OCDID}/sboe_district:${district}`;
    r = { kind, office, district, ocdid, candidates: [], sourceUrl: PAGE_URL };
    races.set(key, r);
    return r;
  }

  $("body *").each((_, el) => {
    const p = seqOf(el);
    if (p >= stopAt) return false; // stop iterating once we hit references

    const tag = (el as Element).name;

    if (tag === "h2" || tag === "h3" || tag === "h4") {
      const text = $(el).text().trim();
      // Toggle section group when we hit a top-level "Board of Education" header.
      if (/board of education|lausd/i.test(text)) sectionGroup = "lausd";
      if (/city council/i.test(text)) sectionGroup = "council";

      const cls = classifyHeader(text);
      if (cls) {
        currentKind = cls.kind;
        currentDistrict = cls.district;
        return; // continue
      }
      // Bare "District N" — use section group context.
      const bareDistrict = text.match(/^district\s*(\d+)$/i);
      if (bareDistrict && sectionGroup) {
        currentKind = sectionGroup === "lausd" ? "lausd-board" : "city-council";
        currentDistrict = parseInt(bareDistrict[1]!, 10);
        return;
      }
      // "LAUSD's Nth district..." text appears as paragraphs but the boundary
      // is the preceding header. Otherwise treat unrecognized headers as
      // section-internal subsections (e.g. "Declared candidates" / "Endorsements").
      // We use them only to drop OUT of candidate-collection if they say
      // "Endorsements"; otherwise we keep going.
      if (/endorsements?|polling|fundrais|results/i.test(text)) {
        currentKind = null; // stop adding bullets to the current race until next race header
        currentDistrict = null;
      }
      return;
    }

    // Paragraphs sometimes carry "The Nth district encompasses..." which lets
    // us infer the current race even without a clean header.
    if (tag === "p") {
      const text = $(el).text().replace(/\s+/g, " ").trim();
      const m = text.match(/^(?:LAUSD's\s+)?(\d+)(?:st|nd|rd|th)?\s+district\b/i);
      if (m) {
        const dist = parseInt(m[1]!, 10);
        if (/lausd/i.test(text) || sectionGroup === "lausd") {
          currentKind = "lausd-board"; currentDistrict = dist;
        } else if (sectionGroup === "council") {
          currentKind = "city-council"; currentDistrict = dist;
        }
      }
      return;
    }

    if (tag === "li" && currentKind) {
      const cand = candidateFromLi($, el);
      if (!cand) return;
      const race = getOrCreate(currentKind, currentDistrict);
      // De-dup by lowercase name within race.
      if (race.candidates.some((c) => c.name.toLowerCase() === cand.name.toLowerCase())) return;
      race.candidates.push(cand);
    }
  });

  // Filter out races where we somehow ended up with 0 candidates.
  return [...races.values()].filter((r) => r.candidates.length > 0);
}

export async function fetchLaElections(): Promise<LaRace[]> {
  const html = await fetchHtml(PAGE_URL);
  return parseLaElectionsPage(html);
}
