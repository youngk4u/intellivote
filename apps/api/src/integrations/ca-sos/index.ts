/**
 * California Secretary of State adapter.
 *
 * Strategy:
 *   1. Try to scrape the official CA SoS candidates page (HTML).
 *      Layouts change, links rot — this is best-effort.
 *   2. Fall back to a hand-curated JSON for the cycle (statewide execs
 *      and other races the scraper can't reliably get).
 *   3. Merge: scraped entries override curated when present.
 *
 * The curated JSON is intentionally explicit about its limitations
 * — every candidate has an `editorialStatus` field so the editor knows
 * which entries need re-verification.
 */
import * as cheerio from "cheerio";
import primary2026 from "./curated/2026-primary.json" with { type: "json" };
import general2026 from "./curated/2026-general.json" with { type: "json" };
import { currentPhase, type Phase } from "../../lib/cycle.js";

export interface CaCandidate {
  name: string;
  party: string;
  currentTitle?: string;
  incumbent?: boolean;
  source: "curated" | "scraped";
  editorialStatus?: string;
}

export interface CaRace {
  office: string;
  ocdId: string;
  candidates: CaCandidate[];
}

export interface CaCycle {
  phase: Phase;
  election: {
    name: string;
    date: string;
    jurisdictionOcdId: string;
  };
  races: CaRace[];
  scrapeAttempted: boolean;
  scrapeSucceeded: boolean;
  scrapeNote?: string;
}

const CA_SOS_BASE = "https://www.sos.ca.gov/elections";
// Note: these URLs are best-guesses at the official candidate listings.
// CA SoS reorganizes their URL structure between cycles — confirm before launch.
const CA_SOS_PATH: Record<Phase, string> = {
  primary: "/candidate-information/2026-statewide-direct-primary",
  general: "/candidate-information/2026-general-election",
};

/** Curated baseline per phase. After the June 2 primary the general file (top two per office) is the source of truth. */
const CURATED: Record<Phase, typeof primary2026 | typeof general2026> = {
  primary: primary2026,
  general: general2026,
};

async function tryScrape(phase: Phase): Promise<{ ok: boolean; races: CaRace[]; note: string }> {
  const url = `${CA_SOS_BASE}${CA_SOS_PATH[phase]}`;
  try {
    const res = await fetch(url, {
      headers: { "user-agent": "intelligent-voting-app/0.1 (https://example.org/contact)" },
    });
    if (!res.ok) return { ok: false, races: [], note: `HTTP ${res.status} from ${url}` };
    const html = await res.text();
    const races = parseCandidatesHtml(html);
    return {
      ok: races.length > 0,
      races,
      note: races.length > 0
        ? `Scraped ${races.length} race(s) from CA SoS`
        : `Scrape returned 0 races — selector may be stale`,
    };
  } catch (e) {
    return { ok: false, races: [], note: `Scrape fetch error: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/**
 * Best-effort HTML parser. We look for the most common pattern on CA
 * SoS election pages: an h2 / h3 with the office name, followed by a
 * table or list of candidates with party.
 *
 * Exported for testing.
 */
export function parseCandidatesHtml(html: string): CaRace[] {
  const $ = cheerio.load(html);
  const races: CaRace[] = [];

  $("h2, h3").each((_, heading) => {
    const office = $(heading).text().trim();
    if (!looksLikeStatewideOffice(office)) return;
    const candidates: CaCandidate[] = [];
    let node = $(heading).next();
    // Walk forward until the next heading, collecting candidate-like rows.
    while (node.length && !node.is("h2, h3")) {
      node.find("tr, li").each((__, row) => {
        const text = $(row).text().trim();
        const m = text.match(/^([A-Z][A-Za-z\s.'\-]+?)\s*(?:\((Democratic|Republican|Independent|Libertarian|Green|No Party Preference)\))?$/);
        if (m && m[1]) {
          candidates.push({
            name: m[1].trim(),
            party: normalizeParty(m[2]),
            source: "scraped",
          });
        }
      });
      node = node.next();
    }
    if (candidates.length > 0) {
      races.push({ office, ocdId: "ocd-division/country:us/state:ca", candidates });
    }
  });

  return races;
}

function looksLikeStatewideOffice(s: string): boolean {
  return /\b(governor|lieutenant governor|attorney general|secretary of state|treasurer|controller|insurance commissioner|superintendent of public instruction|board of equalization)\b/i
    .test(s);
}

function normalizeParty(raw?: string | null): string {
  if (!raw) return "UNAFFILIATED";
  const map: Record<string, string> = {
    "Democratic": "DEMOCRATIC",
    "Democrat": "DEMOCRATIC",
    "Republican": "REPUBLICAN",
    "Independent": "INDEPENDENT",
    "Libertarian": "LIBERTARIAN",
    "Green": "GREEN",
    "No Party Preference": "UNAFFILIATED",
  };
  return map[raw] ?? "OTHER";
}

/**
 * Public entry point. Always returns something usable; merges scraped
 * data over the curated baseline so the curated entries fill any gaps
 * the scraper misses.
 */
export async function fetchCaCycle(phase: Phase = currentPhase()): Promise<CaCycle> {
  const curated = CURATED[phase];
  const useSnapshot = process.env.IV_CA_SNAPSHOT_ONLY === "1";
  const scrape = useSnapshot
    ? { ok: false, races: [], note: "Using bundled editorial snapshot" }
    : await tryScrape(phase);

  // Merge: keyed by lowercase office name. Scraped wins on conflict.
  const byOffice = new Map<string, CaRace>();
  for (const r of curated.races as unknown as CaRace[]) {
    byOffice.set(r.office.toLowerCase(), {
      office: r.office,
      ocdId: r.ocdId,
      candidates: r.candidates.map((c) => ({ ...c, source: "curated" as const })),
    });
  }
  for (const r of scrape.races) {
    const existing = byOffice.get(r.office.toLowerCase());
    if (existing) existing.candidates = r.candidates; // scraped overrides
    else byOffice.set(r.office.toLowerCase(), r);
  }

  return {
    phase,
    election: curated.election,
    races: [...byOffice.values()],
    scrapeAttempted: !useSnapshot,
    scrapeSucceeded: scrape.ok,
    scrapeNote: scrape.note,
  };
}
