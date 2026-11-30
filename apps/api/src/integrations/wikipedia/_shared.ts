/**
 * Shared parser for Wikipedia per-district election pages.
 *
 * All three CA pages (US House, State Assembly, State Senate) follow the
 * same template: each district has a primary-election results <table>
 * whose <caption> matches a predictable pattern, plus a "declared
 * candidates" <ul> bullet list before the table. We anchor on the table
 * caption, extract candidates from both the table rows and the bullet
 * list, and de-dupe.
 *
 * The shape is identical across all three pages, so the only thing each
 * adapter needs to supply is the URL + the caption regex.
 */
import * as cheerio from "cheerio";
import type { Element } from "domhandler";

export interface WikiCandidate {
  name: string;
  party: string;
  currentTitle: string | null;
  withdrawn: boolean;
  wikipediaUrl: string | null;
  /**
   * True when the candidate appeared in the district's results/election
   * table (not only in the "declared candidates" bullet list). After the
   * primary, Wikipedia's per-district election table lists only the
   * candidates who advanced to the general election, so `fromTable`
   * doubles as "advanced to November" once the primary has passed.
   */
  fromTable: boolean;
}

export interface WikiDistrict {
  district: number;
  candidates: WikiCandidate[];
  sourceUrl: string;
}

export interface DistrictParserOpts {
  pageUrl: string;
  /** Regex that matches a district result-table caption. Must capture the district number in group 1. */
  captionRe: RegExp;
  /** Sanity cap on district numbers (52 for US House, 80 for Assembly, 40 for Senate). */
  maxDistrict: number;
}

export const PARTY_MAP: Record<string, string> = {
  "Democratic": "DEMOCRATIC", "Democrat": "DEMOCRATIC",
  "Republican": "REPUBLICAN",
  "Independent": "INDEPENDENT",
  "No party preference": "UNAFFILIATED", "No Party Preference": "UNAFFILIATED",
  "Green": "GREEN",
  "Libertarian": "LIBERTARIAN",
  "Peace and Freedom": "OTHER",
  "American Independent": "OTHER",
};

export async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "user-agent": "intelligent-voting-bot/0.1 (+https://github.com/intelligent-voting; contact: admin@example.com)",
      "accept": "text/html",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Wikipedia ${res.status} for ${url}`);
  return res.text();
}

function partyFromText(s: string): string | null {
  for (const [k, v] of Object.entries(PARTY_MAP)) {
    if (s.includes(k)) return v;
  }
  if (/\bDem(\b|\.)/i.test(s)) return "DEMOCRATIC";
  if (/\bRep(\b|\.)/i.test(s)) return "REPUBLICAN";
  return null;
}

function cleanName(s: string): string {
  return s
    .replace(/\[[^\]]+\]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\(incumbent\)/i, "")
    .replace(/^\s*[•●·]\s*/, "")
    .trim();
}

function nameFromRow($: cheerio.CheerioAPI, tr: Element): { name: string; wikipediaUrl: string | null } | null {
  const cells = $(tr).find("td").toArray();
  for (const td of cells) {
    const $td = $(td);
    const text = cleanName($td.text());
    if (!text) continue;
    if (/^[\d,.%\s\-+✓×–—]+$/.test(text)) continue;
    if (/^(Democratic|Democrat|Republican|Independent|Green|Libertarian|No party preference|D|R|I|G|L)$/i.test(text)) continue;
    if (/^total/i.test(text)) continue;
    if (text.length < 3 || text.length > 80) continue;
    if (/\bcandidate\b|\bvotes?\b|\bplurality\b|\bmargin\b/i.test(text)) continue;
    const link = $td.find("a").first();
    const href = link.attr("href");
    const wikipediaUrl = href && href.startsWith("/") ? `https://en.wikipedia.org${href}` : (href ?? null);
    return { name: text, wikipediaUrl };
  }
  return null;
}

function candidateFromLi($: cheerio.CheerioAPI, li: Element): WikiCandidate | null {
  const $li = $(li);
  const text = $li.text().replace(/\[[^\]]+\]/g, "").replace(/\s+/g, " ").trim();
  const m = text.match(/^([^()]+?)\s*\((Democratic|Democrat|Republican|Independent|No party preference|No Party Preference|Green|Libertarian|Peace and Freedom|American Independent)\)\s*,?\s*(.*)$/);
  if (!m) return null;
  const name = m[1]!.trim();
  if (name.length < 3 || name.length > 80) return null;
  const party = PARTY_MAP[m[2]!] ?? "OTHER";
  const titleRaw = (m[3] ?? "").trim().replace(/^,\s*/, "").split(/\s*\bfrom\b\s*the\b/i)[0]!.split(/\s+\(/)[0]!;
  const currentTitle = titleRaw.length >= 4 ? titleRaw.slice(0, 200) : null;
  const withdrawn = $li.find("i").length > 0 && $li.find("i").first().text().includes("(");
  let wikipediaUrl: string | null = null;
  $li.find("a").each((_, a) => {
    if (wikipediaUrl) return;
    const linkText = $(a).text().trim();
    const href = $(a).attr("href");
    if (href && linkText && name.includes(linkText) && linkText.length >= 4) {
      wikipediaUrl = href.startsWith("/") ? `https://en.wikipedia.org${href}` : href;
    }
  });
  return { name, party, currentTitle, withdrawn, wikipediaUrl, fromTable: false };
}

export function parseDistrictPage(html: string, opts: DistrictParserOpts): WikiDistrict[] {
  const $ = cheerio.load(html);
  const byDistrict = new Map<number, Map<string, WikiCandidate>>();

  const seq = new WeakMap<object, number>();
  let counter = 0;
  $("*").each((_, el) => { seq.set(el as unknown as object, counter++); });
  const seqOf = (el: Element): number => seq.get(el as unknown as object) ?? -1;

  type TableHit = { district: number; pos: number; element: Element };
  const tableHits: TableHit[] = [];

  $("table").each((_, table) => {
    const $table = $(table);
    const classAttr = $table.attr("class") ?? "";
    if (/infobox/i.test(classAttr)) return;
    const caption = $table.find("caption").first().text().trim();
    if (!caption) return;
    const m = caption.match(opts.captionRe);
    if (!m) return;
    const district = parseInt(m[1]!, 10);
    if (!Number.isFinite(district) || district < 1 || district > opts.maxDistrict) return;

    tableHits.push({ district, pos: seqOf(table), element: table });
    if (!byDistrict.has(district)) byDistrict.set(district, new Map());
    const acc = byDistrict.get(district)!;

    $table.find("tr").each((_, tr) => {
      const rowText = $(tr).text().replace(/\s+/g, " ").trim();
      if (!rowText) return;
      const party = partyFromText(rowText);
      if (!party) return;
      const named = nameFromRow($, tr);
      if (!named) return;
      const key = named.name.toLowerCase();
      if (acc.has(key)) return;
      const italic = $(tr).find("td i").length > 0;
      acc.set(key, {
        name: named.name,
        party,
        currentTitle: null,
        withdrawn: italic,
        wikipediaUrl: named.wikipediaUrl,
        fromTable: true,
      });
    });
  });

  tableHits.sort((a, b) => a.pos - b.pos);

  for (let i = 0; i < tableHits.length; i++) {
    const hit = tableHits[i]!;
    const prevHit = tableHits.slice(0, i).reverse().find((h) => h.district !== hit.district);
    const lowerPos = prevHit ? prevHit.pos : 0;
    const upperPos = hit.pos;

    if (!byDistrict.has(hit.district)) byDistrict.set(hit.district, new Map());
    const acc = byDistrict.get(hit.district)!;

    $("ul").each((_, ul) => {
      const p = seqOf(ul);
      if (p <= lowerPos || p >= upperPos) return;
      $(ul).find("> li").each((_, li) => {
        const c = candidateFromLi($, li);
        if (!c) return;
        const key = c.name.toLowerCase();
        const prior = acc.get(key);
        if (!prior) {
          acc.set(key, c);
        } else if (!prior.currentTitle && c.currentTitle) {
          acc.set(key, { ...prior, currentTitle: c.currentTitle, wikipediaUrl: prior.wikipediaUrl ?? c.wikipediaUrl, fromTable: prior.fromTable });
        }
      });
    });
  }

  const out: WikiDistrict[] = [];
  for (const [district, m] of byDistrict) {
    out.push({ district, candidates: [...m.values()], sourceUrl: opts.pageUrl });
  }
  return out.sort((a, b) => a.district - b.district);
}
