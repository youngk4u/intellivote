/**
 * Wikipedia per-candidate detail fetcher.
 *
 * Given a candidate's Wikipedia article URL, returns:
 *   - campaignUrl       — extracted from the infobox "Website" row
 *   - shortBio          — the lead paragraph of the article, cleaned
 *   - imageUrl          — the infobox photo, if any
 *
 * Used to enrich Candidate rows that we created from the CA House index
 * page (which carries name + party but not campaign-site URL).
 */
import * as cheerio from "cheerio";
import type { Element } from "domhandler";

const WEBSITE_LABEL_RE = /^(?:campaign\s*)?(?:official\s*)?websites?$/i;

export interface WikiCandidateDetail {
  campaignUrl: string | null;
  shortBio: string | null;
  imageUrl: string | null;
}

async function fetchHtml(url: string): Promise<string> {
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

function pickInfoboxField($: cheerio.CheerioAPI, $infobox: cheerio.Cheerio<Element>, labelRe: RegExp): cheerio.Cheerio<Element> | null {
  let found: cheerio.Cheerio<Element> | null = null;
  $infobox.find("tr").each((_, tr) => {
    if (found) return;
    const th = cheerio.load("<x></x>")(tr).find("th").first();
    // Use $-based traversal to keep the same Cheerio instance.
    const $tr = $(tr);
    const $th = $tr.find("th").first();
    const $td = $tr.find("td").first();
    const label = $th.text().replace(/\s+/g, " ").trim();
    if (label && labelRe.test(label) && $td.length) {
      found = $td;
    }
    void th;
  });
  return found;
}

export async function fetchCandidateDetail(articleUrl: string): Promise<WikiCandidateDetail> {
  const html = await fetchHtml(articleUrl);
  const $ = cheerio.load(html);

  // ---- Infobox (the right-rail biographical box) ----
  const $infobox = $("table.infobox").first();

  // Campaign / official website. Wikipedia uses a <th>Website</th> /
  // <td><a href>...</a></td> row in the politician infobox. Sometimes the
  // label is "Campaign website" or "Official website".
  let campaignUrl: string | null = null;
  if ($infobox.length) {
    const $cell = pickInfoboxField($, $infobox, WEBSITE_LABEL_RE);
    if ($cell) {
      // Prefer the FIRST external (non-wikipedia.org) link.
      $cell.find("a").each((_, a) => {
        if (campaignUrl) return;
        const href = $(a).attr("href");
        if (!href) return;
        // Skip wiki-internal anchors and links to wikipedia.org itself.
        if (href.startsWith("/") || href.startsWith("#")) return;
        if (/wikipedia\.org|wikimedia\.org/.test(href)) return;
        if (!/^https?:\/\//i.test(href)) return;
        campaignUrl = href;
      });
    }
  }

  // ---- Lead paragraph: the first <p> with substantial text inside the
  // body (skip empty stub paragraphs / cosmetic ones). Truncate to ~600 chars.
  let shortBio: string | null = null;
  $("#mw-content-text .mw-parser-output > p").each((_, p) => {
    if (shortBio) return;
    const t = $(p).text().replace(/\[\d+\]/g, "").replace(/\s+/g, " ").trim();
    if (t.length >= 80) {
      shortBio = t.length > 600 ? `${t.slice(0, 600)}…` : t;
    }
  });

  // ---- Photo from the infobox. ----
  let imageUrl: string | null = null;
  if ($infobox.length) {
    const $img = $infobox.find("img").first();
    const src = $img.attr("src");
    if (src) {
      imageUrl = src.startsWith("//") ? `https:${src}` : src;
    }
  }

  return { campaignUrl, shortBio, imageUrl };
}
